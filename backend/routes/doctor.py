"""
Doctor Portal API Router
Implements strict role-based authentication, verified clinician sessions,
patient-consent-scoped record access, AI-assisted clinical summaries,
clinician-authored notes/diagnoses, consultation management,
NFC card access (with audited emergency break-glass), and audit logging.
"""

import json
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

import clinical_snapshot
import doctor_ai_service
import doctor_store

router = APIRouter(prefix="/api/doctor", tags=["Doctor Portal"])


def _extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        return ""
    return authorization.split(" ", 1)[1].strip()


def require_verified_doctor(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    token = _extract_bearer_token(authorization)
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Authentication required: Missing Doctor Bearer token.",
        )
    doctor = doctor_store.get_doctor_by_token(token)
    if not doctor:
        raise HTTPException(
            status_code=403,
            detail="Forbidden: Invalid, expired, or unverified doctor session.",
        )
    return doctor


class DoctorLoginIn(BaseModel):
    email: str = Field(..., min_length=3, max_length=160)
    password: str = Field(..., min_length=1, max_length=200)


class AiSummaryRequestIn(BaseModel):
    focusQuery: str = ""
    forceRefresh: bool = False


class SnapshotReviewIn(BaseModel):
    reviewNotes: Optional[str] = None


class AiSummaryCorrectionIn(BaseModel):
    doctorCorrection: str = Field(..., min_length=1, max_length=8000)


class ClinicalNoteIn(BaseModel):
    consultationId: Optional[str] = None
    noteType: str = Field(default="consultation_note")
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1, max_length=8000)
    confirmedDiagnosis: Optional[str] = None
    treatmentPlan: Optional[str] = None
    followUpInstructions: Optional[str] = None
    reportTitle: Optional[str] = None
    reportSummary: Optional[str] = None


class ConsultationUpdateIn(BaseModel):
    status: str = Field(..., pattern="^(pending|confirmed|completed|rejected|cancelled)$")
    doctorNotes: Optional[str] = None
    followUpNotes: Optional[str] = None


class DoctorNfcAccessIn(BaseModel):
    nfcTagId: str = Field(..., min_length=3, max_length=128)
    emergencyOverride: bool = False
    emergencyReason: Optional[str] = None


@router.get("/directory")
def get_verified_clinician_directory():
    """Returns non-sensitive verified clinician profiles (no credentials, no patient data)."""
    doctor_store.init_doctor_db()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, email, name, specialty, hospital_affiliation, license_number, verification_status, avatar_url
            FROM doctors WHERE verification_status = 'verified' ORDER BY id ASC
            """
        )
        rows = cursor.fetchall()
    finally:
        conn.close()

    return {
        "doctors": [
            {
                "id": r[0],
                "email": r[1],
                "name": r[2],
                "specialty": r[3],
                "hospitalAffiliation": r[4],
                "licenseNumber": r[5],
                "verificationStatus": r[6],
                "avatarUrl": r[7],
            }
            for r in rows
        ]
    }


@router.post("/auth/login")
def doctor_login(payload: DoctorLoginIn):
    res = doctor_store.authenticate_doctor(payload.email, payload.password)
    if not res:
        raise HTTPException(status_code=401, detail="Invalid clinician email or password.")
    if res.get("blocked"):
        raise HTTPException(
            status_code=403,
            detail=f"Clinician account is not verified (status={res.get('verificationStatus')}).",
        )
    return {
        "success": True,
        "token": res["token"],
        "expiresAt": res["expiresAt"],
        "role": "doctor",
        "doctor": res["doctor"],
    }


@router.post("/auth/logout")
def doctor_logout(
    authorization: Optional[str] = Header(None),
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    token = _extract_bearer_token(authorization)
    doctor_store.revoke_doctor_session(token)
    doctor_store.log_audit(doctor["id"], doctor["name"], "doctor_logout", "auth")
    return {"success": True}


@router.get("/auth/me")
def doctor_me(doctor: Dict[str, Any] = Depends(require_verified_doctor)):
    return {"authenticated": True, "role": "doctor", "doctor": doctor}


@router.get("/dashboard")
def get_doctor_dashboard(doctor: Dict[str, Any] = Depends(require_verified_doctor)):
    """
    Returns clinical dashboard metrics strictly scoped to authorized patients & this doctor's consultations.
    Never exposes unauthorized patient identities or records.
    """
    doc_id = doctor["id"]
    now_iso = doctor_store.utc_now_iso()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()

        # Authorized patient IDs (verified via active non-expired consent or active emergency grant)
        cursor.execute(
            "SELECT DISTINCT patient_id FROM patient_consents WHERE doctor_id = ? AND status = 'active'",
            (doc_id,),
        )
        candidate_ids = {r[0] for r in cursor.fetchall()}

        cursor.execute(
            "SELECT DISTINCT patient_id FROM emergency_access_grants WHERE doctor_id = ?",
            (doc_id,),
        )
        for r in cursor.fetchall():
            candidate_ids.add(r[0])

        authorized_scope_map: Dict[str, tuple] = {}
        for pid in sorted(candidate_ids):
            ok, mode, scope = doctor_store.check_doctor_patient_authorization(doc_id, pid)
            if ok:
                authorized_scope_map[pid] = (mode, scope)
        authorized_ids = set(authorized_scope_map.keys())

        # Pending & total consultations for this doctor
        cursor.execute(
            """
            SELECT id, date, time, status, patient_id, patient_name, notes, booked_at, updated_at
            FROM consultations
            WHERE clinician_id = ?
            ORDER BY booked_at DESC
            """,
            (doc_id,),
        )
        consults = cursor.fetchall()
        pending_count = sum(1 for c in consults if c[3] in ("pending", "confirmed"))

        recent_consult_activity = []
        for c in consults[:6]:
            pid = c[4]
            is_auth = bool(pid and pid in authorized_ids)
            recent_consult_activity.append({
                "id": c[0],
                "date": c[1],
                "time": c[2],
                "status": c[3],
                "patientId": pid if is_auth else None,
                "patientLabel": c[5] if is_auth else "Authorized Consultation Slot (Consent Pending)",
                "notes": c[6] if is_auth else None,
                "bookedAt": c[7],
                "updatedAt": c[8],
            })

        # Count recent updates & reports awaiting review across authorized patients ONLY
        recent_updates: List[Dict[str, Any]] = []
        reports_awaiting_review = 0

        for pid, (mode, scope) in authorized_scope_map.items():
            proj = doctor_store.project_patient_record(pid, doc_id, scope, mode)
            if not proj:
                continue

            if scope.get("shareReports"):
                reps = proj.get("reports", [])
                reports_awaiting_review += sum(
                    1 for r in reps if r.get("verificationStatus") != "verified" or not r.get("reviewedByDoctor")
                )

            latest_c = proj["consultations"][0] if proj.get("consultations") else None
            recent_updates.append({
                "patientId": pid,
                "patientName": proj["patientName"],
                "profilePhoto": proj["basicInfo"].get("profilePhoto"),
                "age": proj["basicInfo"].get("age"),
                "accessMode": mode,
                "updatedAt": proj["updatedAt"],
                "symptomCount": len(proj.get("dailyIssues", [])),
                "reportCount": len(proj.get("reports", [])),
                "conditionsSummary": [
                    {"name": c.get("name"), "status": c.get("status")}
                    for c in proj.get("conditions", [])[:4]
                ],
                "latestConsultationStatus": latest_c.get("status") if latest_c else None,
            })

        recent_updates.sort(key=lambda x: str(x.get("updatedAt") or ""), reverse=True)
    finally:
        conn.close()

    doctor_store.log_audit(doc_id, doctor["name"], "view_dashboard", "standard")

    return {
        "totalAuthorizedPatients": len(authorized_ids),
        "pendingConsultations": pending_count,
        "recentUpdatesCount": len(recent_updates),
        "reportsAwaitingReview": reports_awaiting_review,
        "recentPatientUpdates": recent_updates[:6],
        "recentConsultationActivity": recent_consult_activity,
        "generatedAt": now_iso,
    }


@router.get("/patients")
def list_authorized_patients(doctor: Dict[str, Any] = Depends(require_verified_doctor)):
    """Lists ONLY patients who have actively authorized this verified doctor."""
    doc_id = doctor["id"]
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT DISTINCT patient_id FROM patient_consents
            WHERE doctor_id = ? AND status = 'active'
            """,
            (doc_id,),
        )
        candidate_ids = {r[0] for r in cursor.fetchall()}

        cursor.execute(
            "SELECT DISTINCT patient_id FROM emergency_access_grants WHERE doctor_id = ?",
            (doc_id,),
        )
        for r in cursor.fetchall():
            candidate_ids.add(r[0])

        patients: List[Dict[str, Any]] = []
        for pid in sorted(candidate_ids):
            ok, mode, scope = doctor_store.check_doctor_patient_authorization(doc_id, pid)
            if not ok:
                continue
            proj = doctor_store.project_patient_record(pid, doc_id, scope, mode)
            if not proj:
                continue
            latest_c = proj["consultations"][0] if proj.get("consultations") else None
            c_meta = proj.get("consentMeta") or {}
            patients.append({
                "patientId": pid,
                "patientName": proj["patientName"],
                "age": proj["basicInfo"].get("age"),
                "profilePhoto": proj["basicInfo"].get("profilePhoto"),
                "accessMode": mode,
                "consentScope": scope,
                "consultationId": c_meta.get("consultationId") or (latest_c.get("id") if latest_c else None),
                "expiresAt": c_meta.get("expiresAt"),
                "updatedAt": proj["updatedAt"],
                "conditionsSummary": [
                    {"name": c.get("name"), "status": c.get("status")}
                    for c in proj.get("conditions", [])
                ],
                "latestConsultation": (
                    {
                        "id": latest_c.get("id"),
                        "date": latest_c.get("date"),
                        "time": latest_c.get("time"),
                        "status": latest_c.get("status"),
                    }
                    if latest_c
                    else None
                ),
                "activeConditionsCount": len([c for c in proj["conditions"] if c.get("status") == "active"]),
                "medicationsCount": len(proj["currentMedications"]),
                "allergiesCount": len(proj["allergies"]),
                "reportsCount": len(proj["reports"]),
                "recentSymptomsCount": len(proj["dailyIssues"]),
                "aiConversationsCount": len(proj.get("aiConversations", [])),
            })
    finally:
        conn.close()

    doctor_store.log_audit(doc_id, doctor["name"], "list_authorized_patients", "standard", details=f"count={len(patients)}")
    return {"patients": patients}


@router.get("/patients/{patient_id}")
def get_authorized_patient_detail(
    patient_id: str,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    doc_id = doctor["id"]
    ok, mode, scope = doctor_store.check_doctor_patient_authorization(doc_id, patient_id)
    if not ok:
        doctor_store.log_audit(
            doc_id,
            doctor["name"],
            "unauthorized_patient_access_blocked",
            "denied",
            patient_id=patient_id,
            details="No active patient consent or emergency grant",
        )
        raise HTTPException(
            status_code=403,
            detail="Access Denied: Patient has not granted record-sharing consent to this clinician.",
        )

    record = doctor_store.project_patient_record(patient_id, doc_id, scope, mode)
    if not record:
        raise HTTPException(status_code=404, detail="Patient record vault not found.")

    doctor_store.log_audit(
        doc_id,
        doctor["name"],
        "view_patient_record",
        mode,
        patient_id=patient_id,
        details=f"scope={','.join(k for k, v in scope.items() if v)}",
    )
    return record


@router.get("/patients/{patient_id}/snapshot")
def get_patient_clinical_snapshot(
    patient_id: str,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    """
    Returns the complete, permission-scoped Clinical Snapshot for 30-second clinician orientation.
    Loads independently of AI generation (returns cached AI snapshot if present without forcing regeneration).
    """
    doc_id = doctor["id"]
    ok, mode, scope = doctor_store.check_doctor_patient_authorization(doc_id, patient_id)
    if not ok:
        doctor_store.log_audit(
            doc_id,
            doctor["name"],
            "unauthorized_snapshot_access_blocked",
            "denied",
            patient_id=patient_id,
            details="No active patient consent or emergency grant",
        )
        raise HTTPException(
            status_code=403,
            detail="Access Denied: Patient has not granted record-sharing consent to this clinician.",
        )

    record = doctor_store.project_patient_record(patient_id, doc_id, scope, mode)
    if not record:
        raise HTTPException(status_code=404, detail="Patient record vault not found.")

    latest_review = doctor_store.get_latest_snapshot_review(patient_id)
    snapshot = clinical_snapshot.build_clinical_snapshot(record, latest_review)

    doctor_store.log_audit(
        doc_id,
        doctor["name"],
        "view_clinical_snapshot",
        mode,
        patient_id=patient_id,
        details=f"scope={','.join(k for k, v in scope.items() if v)}",
    )
    return snapshot


@router.post("/patients/{patient_id}/review")
def mark_patient_snapshot_reviewed(
    patient_id: str,
    payload: SnapshotReviewIn,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    """
    Records explicit clinician review confirmation for the current patient snapshot/safety state.
    """
    doc_id = doctor["id"]
    ok, mode, scope = doctor_store.check_doctor_patient_authorization(doc_id, patient_id)
    if not ok:
        doctor_store.log_audit(
            doc_id,
            doctor["name"],
            "unauthorized_review_blocked",
            "denied",
            patient_id=patient_id,
        )
        raise HTTPException(status_code=403, detail="Access Denied: Patient consent required.")

    record = doctor_store.project_patient_record(patient_id, doc_id, scope, mode)
    if not record:
        raise HTTPException(status_code=404, detail="Patient record vault not found.")

    current_hash = clinical_snapshot.compute_snapshot_context_hash(record)
    review = doctor_store.record_snapshot_review(
        patient_id=patient_id,
        doctor_id=doc_id,
        doctor_name=doctor["name"],
        snapshot_hash=current_hash,
        review_notes=payload.reviewNotes.strip() if payload.reviewNotes else None,
    )
    doctor_store.log_audit(
        doc_id,
        doctor["name"],
        "review_clinical_snapshot",
        mode,
        patient_id=patient_id,
        details=f"Hash={current_hash[:12]}",
    )
    return {"success": True, "review": review}


@router.post("/patients/{patient_id}/ai-summary")
async def generate_patient_ai_summary(
    patient_id: str,
    payload: AiSummaryRequestIn,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    doc_id = doctor["id"]
    ok, mode, scope = doctor_store.check_doctor_patient_authorization(doc_id, patient_id)
    if not ok:
        doctor_store.log_audit(doc_id, doctor["name"], "unauthorized_ai_summary_blocked", "denied", patient_id=patient_id)
        raise HTTPException(status_code=403, detail="Access Denied: Patient consent required.")

    record = doctor_store.project_patient_record(patient_id, doc_id, scope, mode)
    if not record:
        raise HTTPException(status_code=404, detail="Patient record vault not found.")

    result = await doctor_ai_service.generate_clinical_summary_for_doctor(
        doctor=doctor,
        patient_record=record,
        focus_query=payload.focusQuery,
        force_refresh=payload.forceRefresh,
    )
    if not result.get("success"):
        return {
            "success": False,
            "error": result.get("error"),
            "modelUsed": result.get("modelUsed"),
            "citations": result.get("citations", []),
        }
    return result


@router.put("/ai-summaries/{summary_id}")
def correct_ai_summary(
    summary_id: str,
    payload: AiSummaryCorrectionIn,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    """Allows the verified clinician to edit/correct an AI-generated summary without hiding AI origin."""
    now_iso = doctor_store.utc_now_iso()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT patient_id, doctor_id FROM doctor_ai_summaries WHERE id = ?",
            (summary_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="AI summary not found.")
        patient_id, owner_doc_id = row
        if owner_doc_id != doctor["id"]:
            raise HTTPException(status_code=403, detail="Forbidden: Only the reviewing doctor can update this summary.")

        cursor.execute(
            """
            UPDATE doctor_ai_summaries
            SET doctor_correction = ?, corrected_by_doctor_id = ?, corrected_at = ?
            WHERE id = ?
            """,
            (payload.doctorCorrection.strip(), doctor["id"], now_iso, summary_id),
        )
        conn.commit()
    finally:
        conn.close()

    doctor_store.log_audit(
        doctor["id"],
        doctor["name"],
        "correct_ai_summary",
        "standard",
        patient_id=patient_id,
        details=f"summaryId={summary_id}",
    )
    return {"success": True, "summaryId": summary_id, "correctedAt": now_iso}


@router.post("/patients/{patient_id}/notes")
def add_clinician_note(
    patient_id: str,
    payload: ClinicalNoteIn,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    """
    Clinician-authored notes, observations, confirmed diagnoses, treatment recommendations,
    follow-up instructions, and additional clinician-uploaded reports.
    Always authored strictly by the verified doctor (author_type='clinician').
    """
    doc_id = doctor["id"]
    ok, mode, _ = doctor_store.check_doctor_patient_authorization(doc_id, patient_id)
    if not ok:
        doctor_store.log_audit(doc_id, doctor["name"], "unauthorized_note_blocked", "denied", patient_id=patient_id)
        raise HTTPException(status_code=403, detail="Access Denied: Patient consent required to author clinical notes.")

    note_id = f"cnote-{int(datetime.now(timezone.utc).timestamp() * 1000)}-{secrets.token_hex(3)}"
    now_iso = doctor_store.utc_now_iso()
    attachment = None
    if payload.reportTitle and payload.reportSummary:
        attachment = {
            "title": payload.reportTitle.strip(),
            "summary": payload.reportSummary.strip(),
            "uploadedBy": doctor["name"],
            "uploadedAt": now_iso,
        }

    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO clinical_notes (
                id, patient_id, doctor_id, doctor_name, consultation_id, note_type,
                title, content, confirmed_diagnosis, treatment_plan,
                follow_up_instructions, report_attachment_json, author_type,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'clinician', ?, ?)
            """,
            (
                note_id,
                patient_id,
                doc_id,
                doctor["name"],
                payload.consultationId,
                payload.noteType,
                payload.title.strip(),
                payload.content.strip(),
                payload.confirmedDiagnosis.strip() if payload.confirmedDiagnosis else None,
                payload.treatmentPlan.strip() if payload.treatmentPlan else None,
                payload.followUpInstructions.strip() if payload.followUpInstructions else None,
                json.dumps(attachment) if attachment else None,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    doctor_store.log_audit(
        doc_id,
        doctor["name"],
        f"author_clinical_note:{payload.noteType}",
        mode,
        patient_id=patient_id,
        details=payload.title.strip(),
    )

    return {
        "success": True,
        "note": {
            "id": note_id,
            "patientId": patient_id,
            "doctorId": doc_id,
            "doctorName": doctor["name"],
            "consultationId": payload.consultationId,
            "noteType": payload.noteType,
            "title": payload.title.strip(),
            "content": payload.content.strip(),
            "confirmedDiagnosis": payload.confirmedDiagnosis.strip() if payload.confirmedDiagnosis else None,
            "treatmentPlan": payload.treatmentPlan.strip() if payload.treatmentPlan else None,
            "followUpInstructions": payload.followUpInstructions.strip() if payload.followUpInstructions else None,
            "reportAttachment": attachment,
            "authorType": "clinician",
            "createdAt": now_iso,
            "updatedAt": now_iso,
        },
    }


@router.get("/consultations")
def list_doctor_consultations(doctor: Dict[str, Any] = Depends(require_verified_doctor)):
    doc_id = doctor["id"]
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, clinician_id, clinician_name, specialty, date, time, status,
                   shared_consent_id, notes, booked_at, patient_id, patient_name,
                   doctor_notes, follow_up_notes, updated_at
            FROM consultations
            WHERE clinician_id = ?
            ORDER BY booked_at DESC
            """,
            (doc_id,),
        )
        rows = cursor.fetchall()
    finally:
        conn.close()

    items = []
    for r in rows:
        pid = r[10]
        is_auth = False
        if pid:
            is_auth, _, _ = doctor_store.check_doctor_patient_authorization(doc_id, pid)
        items.append({
            "id": r[0],
            "clinicianId": r[1],
            "clinicianName": r[2],
            "specialty": r[3],
            "date": r[4],
            "time": r[5],
            "status": r[6],
            "sharedConsentId": r[7],
            "notes": r[8] if is_auth else None,
            "bookedAt": r[9],
            "patientId": pid if is_auth else None,
            "patientName": r[11] if is_auth else "Authorized Patient (Consent Required for Details)",
            "authorized": is_auth,
            "doctorNotes": r[12],
            "followUpNotes": r[13],
            "updatedAt": r[14],
        })

    return {"consultations": items}


@router.patch("/consultations/{consultation_id}")
def update_doctor_consultation(
    consultation_id: str,
    payload: ConsultationUpdateIn,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    doc_id = doctor["id"]
    now_iso = doctor_store.utc_now_iso()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT clinician_id, patient_id FROM consultations WHERE id = ?",
            (consultation_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Consultation not found.")
        if row[0] != doc_id:
            raise HTTPException(status_code=403, detail="Forbidden: Consultation belongs to another clinician.")

        cursor.execute(
            """
            UPDATE consultations
            SET status = ?, doctor_notes = COALESCE(?, doctor_notes),
                follow_up_notes = COALESCE(?, follow_up_notes), updated_at = ?
            WHERE id = ?
            """,
            (payload.status, payload.doctorNotes, payload.followUpNotes, now_iso, consultation_id),
        )
        if payload.status in ("rejected", "cancelled"):
            cursor.execute(
                """
                UPDATE patient_consents
                SET status = 'revoked', revoked_at = ?
                WHERE consultation_id = ? AND doctor_id = ? AND status = 'active'
                """,
                (now_iso, consultation_id, doc_id),
            )
        conn.commit()
    finally:
        conn.close()

    doctor_store.log_audit(
        doc_id,
        doctor["name"],
        f"update_consultation:{payload.status}",
        "standard",
        patient_id=row[1],
        details=f"consultationId={consultation_id}",
    )
    return {"success": True, "consultationId": consultation_id, "status": payload.status, "updatedAt": now_iso}


@router.post("/nfc/access")
def doctor_nfc_patient_access(
    payload: DoctorNfcAccessIn,
    doctor: Dict[str, Any] = Depends(require_verified_doctor),
):
    """
    Authorized Doctor NFC Card Reader endpoint.
    Requires authenticated doctor Bearer token + valid patient NFC card UID.
    Never trusts the NFC reader alone as proof of doctor identity.
    """
    doc_id = doctor["id"]
    tag = payload.nfcTagId.strip()
    clean_tag = tag.replace(":", "").replace("-", "").lower()

    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT patient_id, patient_name, patient_nfc_uid FROM patient_records_vault"
        )
        matched_patient = None
        for pid, pname, p_nfc in cursor.fetchall():
            if not p_nfc:
                continue
            p_clean = p_nfc.replace(":", "").replace("-", "").lower()
            if p_nfc.lower() == tag.lower() or p_clean == clean_tag:
                matched_patient = (pid, pname, p_nfc)
                break
    finally:
        conn.close()

    if not matched_patient:
        doctor_store.log_audit(
            doc_id,
            doctor["name"],
            "nfc_scan_unmatched",
            "denied",
            details=f"Unregistered NFC tag={tag}",
        )
        raise HTTPException(status_code=404, detail="No patient emergency card matches this NFC tag.")

    pid, pname, p_nfc = matched_patient
    ok, mode, scope = doctor_store.check_doctor_patient_authorization(doc_id, pid)

    if ok:
        record = doctor_store.project_patient_record(pid, doc_id, scope, "nfc_authorized" if mode == "consent" else mode)
        doctor_store.log_audit(
            doc_id,
            doctor["name"],
            "nfc_patient_access",
            "nfc_authorized",
            patient_id=pid,
            details=f"Card={p_nfc}; Authorized via {mode}",
        )
        return {"success": True, "accessMode": "nfc_authorized", "patient": record}

    # Not previously authorized by patient
    if not payload.emergencyOverride:
        doctor_store.log_audit(
            doc_id,
            doctor["name"],
            "nfc_access_requires_consent_or_emergency",
            "denied",
            patient_id=pid,
            details=f"Card={p_nfc}; No prior patient consent",
        )
        raise HTTPException(
            status_code=403,
            detail="Patient has not authorized this clinician. Use audited Emergency Break-Glass with a clinical justification if urgent.",
        )

    reason = (payload.emergencyReason or "").strip()
    if len(reason) < 10:
        raise HTTPException(
            status_code=400,
            detail="Emergency Break-Glass requires a clinical justification of at least 10 characters.",
        )

    grant_id = f"emerg-{int(datetime.now(timezone.utc).timestamp() * 1000)}-{secrets.token_hex(3)}"
    now = datetime.now(timezone.utc)
    expires = now + timedelta(hours=2)

    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO emergency_access_grants (
                id, doctor_id, patient_id, patient_nfc_uid, reason, granted_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (grant_id, doc_id, pid, p_nfc, reason, now.isoformat(), expires.isoformat()),
        )
        conn.commit()
    finally:
        conn.close()

    ok_e, mode_e, scope_e = doctor_store.check_doctor_patient_authorization(doc_id, pid)
    record = doctor_store.project_patient_record(pid, doc_id, scope_e, mode_e)
    doctor_store.log_audit(
        doc_id,
        doctor["name"],
        "nfc_emergency_break_glass",
        "nfc_emergency_override",
        patient_id=pid,
        details=f"Card={p_nfc}; Reason={reason}; Expires={expires.isoformat()}",
    )

    return {
        "success": True,
        "accessMode": "nfc_emergency_override",
        "emergencyExpiresAt": expires.isoformat(),
        "patient": record,
    }


@router.get("/audit-logs")
def get_doctor_audit_logs(doctor: Dict[str, Any] = Depends(require_verified_doctor)):
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, doctor_id, doctor_name, patient_id, action, access_mode, details, timestamp
            FROM doctor_audit_logs
            WHERE doctor_id = ?
            ORDER BY timestamp DESC LIMIT 100
            """,
            (doctor["id"],),
        )
        rows = cursor.fetchall()
    finally:
        conn.close()

    return {
        "logs": [
            {
                "id": r[0],
                "doctorId": r[1],
                "doctorName": r[2],
                "patientId": r[3],
                "action": r[4],
                "accessMode": r[5],
                "details": r[6],
                "timestamp": r[7],
            }
            for r in rows
        ]
    }
