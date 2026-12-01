"""
Patient-Controlled Record Sharing, Consent Management & NFC Emergency Card Routes
Preserves strict patient ownership: doctors can ONLY access patient records
when an active consent or audited emergency NFC access exists.
"""

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import doctor_store

router = APIRouter(prefix="/api/patient", tags=["Patient Record Sharing & Consents"])


class PatientVaultSyncIn(BaseModel):
    patientId: str = Field(..., min_length=1, max_length=128)
    patientName: str = Field(..., min_length=1, max_length=128)
    patientNfcUid: Optional[str] = None
    profile: Dict[str, Any] = {}
    records: Dict[str, Any] = {}


class PatientConsentIn(BaseModel):
    id: Optional[str] = None
    patientId: str = Field(..., min_length=1, max_length=128)
    patientName: str = Field(..., min_length=1, max_length=128)
    doctorId: str = Field(..., min_length=1, max_length=128)
    doctorName: str = Field(default="")
    consultationId: Optional[str] = None
    shareMedications: bool = True
    shareMedicalHistory: bool = True
    shareReports: bool = True
    shareVitals: bool = True
    shareSymptoms: bool = True
    shareRecentLogs: bool = True
    shareHealthInsights: bool = False
    shareAiConversations: bool = False
    expiresAt: Optional[str] = None
    expiresInDays: Optional[int] = 30


class PatientNfcLinkIn(BaseModel):
    patientId: str = Field(..., min_length=1, max_length=128)
    patientName: str = Field(default="Patient")
    patientNfcUid: str = Field(..., min_length=3, max_length=128)


@router.post("/vault/sync")
def sync_patient_vault_for_sharing(payload: PatientVaultSyncIn):
    """
    Stores/updates the canonical patient vault in healthvault.db ONLY when
    called by the patient client (for authorized clinician / NFC emergency access).
    """
    doctor_store.init_doctor_db()
    now_iso = doctor_store.utc_now_iso()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT patient_nfc_uid FROM patient_records_vault WHERE patient_id = ?",
            (payload.patientId,),
        )
        existing = cursor.fetchone()
        nfc_uid = payload.patientNfcUid or (existing[0] if existing else f"HV-CARD-{payload.patientId[-6:].upper()}")

        cursor.execute(
            """
            INSERT INTO patient_records_vault (
                patient_id, patient_name, patient_nfc_uid, profile_json, records_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(patient_id) DO UPDATE SET
                patient_name = excluded.patient_name,
                patient_nfc_uid = COALESCE(?, patient_records_vault.patient_nfc_uid),
                profile_json = excluded.profile_json,
                records_json = excluded.records_json,
                updated_at = excluded.updated_at
            """,
            (
                payload.patientId,
                payload.patientName,
                nfc_uid,
                json.dumps(payload.profile),
                json.dumps(payload.records),
                now_iso,
                payload.patientNfcUid,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "success": True,
        "patientId": payload.patientId,
        "patientNfcUid": nfc_uid,
        "updatedAt": now_iso,
    }


@router.post("/consents")
def grant_doctor_consent(payload: PatientConsentIn):
    doctor_store.init_doctor_db()
    now_dt = datetime.now(timezone.utc)
    now_iso = now_dt.isoformat()
    consent_id = payload.id or f"consent-{int(now_dt.timestamp() * 1000)}"
    expires_at = payload.expiresAt
    if not expires_at and payload.expiresInDays and payload.expiresInDays > 0:
        expires_at = (now_dt + timedelta(days=payload.expiresInDays)).isoformat()

    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        doc_name = payload.doctorName
        if not doc_name:
            cursor.execute("SELECT name FROM doctors WHERE id = ?", (payload.doctorId,))
            row = cursor.fetchone()
            doc_name = row[0] if row else payload.doctorId

        cursor.execute(
            """
            INSERT OR REPLACE INTO patient_consents (
                id, patient_id, patient_name, doctor_id, doctor_name, consultation_id,
                share_medications, share_medical_history, share_reports, share_vitals,
                share_symptoms, share_recent_logs, share_health_insights,
                share_ai_conversations, status, granted_at, expires_at, revoked_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, NULL)
            """,
            (
                consent_id,
                payload.patientId,
                payload.patientName,
                payload.doctorId,
                doc_name,
                payload.consultationId,
                int(payload.shareMedications),
                int(payload.shareMedicalHistory),
                int(payload.shareReports),
                int(payload.shareVitals),
                int(payload.shareSymptoms),
                int(payload.shareRecentLogs),
                int(payload.shareHealthInsights),
                int(payload.shareAiConversations),
                now_iso,
                expires_at,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "success": True,
        "consentId": consent_id,
        "status": "active",
        "expiresAt": expires_at,
    }


@router.post("/consents/{consent_id}/revoke")
@router.delete("/consents/{consent_id}")
def revoke_doctor_consent(consent_id: str, patientId: Optional[str] = None):
    doctor_store.init_doctor_db()
    now_iso = doctor_store.utc_now_iso()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        if patientId:
            cursor.execute(
                "UPDATE patient_consents SET status = 'revoked', revoked_at = ? WHERE id = ? AND patient_id = ?",
                (now_iso, consent_id, patientId),
            )
        else:
            cursor.execute(
                "UPDATE patient_consents SET status = 'revoked', revoked_at = ? WHERE id = ?",
                (now_iso, consent_id),
            )
        conn.commit()
    finally:
        conn.close()

    return {"success": True, "consentId": consent_id, "status": "revoked"}


@router.post("/nfc-card")
def link_patient_nfc_card(payload: PatientNfcLinkIn):
    doctor_store.init_doctor_db()
    now_iso = doctor_store.utc_now_iso()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT patient_id FROM patient_records_vault WHERE patient_id = ?",
            (payload.patientId,),
        )
        if cursor.fetchone():
            cursor.execute(
                "UPDATE patient_records_vault SET patient_nfc_uid = ?, updated_at = ? WHERE patient_id = ?",
                (payload.patientNfcUid.strip(), now_iso, payload.patientId),
            )
        else:
            cursor.execute(
                """
                INSERT INTO patient_records_vault (
                    patient_id, patient_name, patient_nfc_uid, profile_json, records_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.patientId,
                    payload.patientName,
                    payload.patientNfcUid.strip(),
                    json.dumps({"fullName": payload.patientName}),
                    json.dumps({}),
                    now_iso,
                ),
            )
        conn.commit()
    finally:
        conn.close()

    return {"success": True, "patientId": payload.patientId, "patientNfcUid": payload.patientNfcUid.strip()}


@router.get("/overview/{patient_id}")
def get_patient_doctor_activity(patient_id: str):
    """
    Returns this patient's active/revoked doctor consents, NFC card UID,
    clinician-authored notes/diagnoses, consultation updates, and doctor access audit trail.
    """
    doctor_store.init_doctor_db()
    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT patient_nfc_uid FROM patient_records_vault WHERE patient_id = ?",
            (patient_id,),
        )
        vrow = cursor.fetchone()
        nfc_uid = vrow[0] if vrow else None

        cursor.execute(
            """
            SELECT id, doctor_id, doctor_name, consultation_id,
                   share_medications, share_medical_history, share_reports,
                   share_vitals, share_symptoms, share_recent_logs, share_health_insights,
                   share_ai_conversations, status, granted_at, expires_at, revoked_at
            FROM patient_consents
            WHERE patient_id = ?
            ORDER BY granted_at DESC
            """,
            (patient_id,),
        )
        consents = [
            {
                "id": r[0],
                "doctorId": r[1],
                "doctorName": r[2],
                "consultationId": r[3],
                "shareMedications": bool(r[4]),
                "shareMedicalHistory": bool(r[5]),
                "shareReports": bool(r[6]),
                "shareVitals": bool(r[7]),
                "shareSymptoms": bool(r[8]),
                "shareRecentLogs": bool(r[9]),
                "shareHealthInsights": bool(r[10]),
                "shareAiConversations": bool(r[11]),
                "status": r[12],
                "grantedAt": r[13],
                "expiresAt": r[14],
                "revokedAt": r[15],
            }
            for r in cursor.fetchall()
        ]

        cursor.execute(
            """
            SELECT id, doctor_id, doctor_name, note_type, title, content,
                   confirmed_diagnosis, treatment_plan, follow_up_instructions,
                   created_at
            FROM clinical_notes
            WHERE patient_id = ?
            ORDER BY created_at DESC
            """,
            (patient_id,),
        )
        clinical_notes = [
            {
                "id": n[0],
                "doctorId": n[1],
                "doctorName": n[2],
                "noteType": n[3],
                "title": n[4],
                "content": n[5],
                "confirmedDiagnosis": n[6],
                "treatmentPlan": n[7],
                "followUpInstructions": n[8],
                "createdAt": n[9],
            }
            for n in cursor.fetchall()
        ]

        cursor.execute(
            """
            SELECT id, clinician_id, clinician_name, date, time, status, doctor_notes, follow_up_notes, updated_at
            FROM consultations
            WHERE patient_id = ?
            ORDER BY booked_at DESC
            """,
            (patient_id,),
        )
        consultations = [
            {
                "id": c[0],
                "clinicianId": c[1],
                "clinicianName": c[2],
                "date": c[3],
                "time": c[4],
                "status": c[5],
                "doctorNotes": c[6],
                "followUpNotes": c[7],
                "updatedAt": c[8],
            }
            for c in cursor.fetchall()
        ]

        cursor.execute(
            """
            SELECT id, doctor_name, action, access_mode, details, timestamp
            FROM doctor_audit_logs
            WHERE patient_id = ?
            ORDER BY timestamp DESC LIMIT 25
            """,
            (patient_id,),
        )
        audit_logs = [
            {
                "id": a[0],
                "doctorName": a[1],
                "action": a[2],
                "accessMode": a[3],
                "details": a[4],
                "timestamp": a[5],
            }
            for a in cursor.fetchall()
        ]
    finally:
        conn.close()

    return {
        "patientId": patient_id,
        "patientNfcUid": nfc_uid,
        "consents": consents,
        "clinicalNotes": clinical_notes,
        "consultations": consultations,
        "auditLogs": audit_logs,
    }
