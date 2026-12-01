"""
Shared Doctor Portal & Patient Authorization Store (Single SQLite Database: healthvault.db)
Manages:
1. Verified Doctor accounts (PBKDF2-SHA256) & Bearer session tokens
2. Patient canonical records vault & granular revocable consent records
3. Restricted & audited Doctor NFC Card access (+ emergency break-glass)
4. Clinician-authored clinical notes, diagnoses & uploaded reports
5. AI-assisted clinical summaries (labelled AI-generated, editable by doctors)
6. Immutable Doctor Audit Logs
7. Existing `consultations` table extension (patient_id, status updates, follow-ups)
"""

import hashlib
import json
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import security

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))


def get_db_path() -> str:
    override = os.getenv("HEALTHVAULT_DB_PATH")
    if override:
        return override
    if os.getenv("VERCEL") or not os.access(BACKEND_DIR, os.W_OK):
        return "/tmp/healthvault.db"
    return os.path.join(BACKEND_DIR, "healthvault.db")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _ensure_column(cursor: sqlite3.Cursor, table: str, column: str, ddl: str) -> None:
    cursor.execute(f"PRAGMA table_info({table})")
    cols = {row[1] for row in cursor.fetchall()}
    if column not in cols:
        cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def init_doctor_db() -> None:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()

        # 1. Verified Doctor Accounts
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS doctors (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                name TEXT NOT NULL,
                specialty TEXT NOT NULL,
                hospital_affiliation TEXT NOT NULL,
                license_number TEXT NOT NULL,
                verification_status TEXT NOT NULL DEFAULT 'verified',
                role TEXT NOT NULL DEFAULT 'doctor',
                avatar_url TEXT,
                created_at TEXT NOT NULL
            )
            """
        )

        # 2. Expiring Bearer Sessions
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS doctor_sessions (
                token_hash TEXT PRIMARY KEY,
                doctor_id TEXT NOT NULL,
                role TEXT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                revoked INTEGER NOT NULL DEFAULT 0
            )
            """
        )

        # 3. Single Canonical Patient Records Vault (no duplicate medical tables)
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS patient_records_vault (
                patient_id TEXT PRIMARY KEY,
                patient_name TEXT NOT NULL,
                patient_nfc_uid TEXT,
                profile_json TEXT NOT NULL,
                records_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        # 4. Granular Revocable Patient Consents
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS patient_consents (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                patient_name TEXT NOT NULL,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                consultation_id TEXT,
                share_medications INTEGER NOT NULL DEFAULT 1,
                share_medical_history INTEGER NOT NULL DEFAULT 1,
                share_reports INTEGER NOT NULL DEFAULT 1,
                share_vitals INTEGER NOT NULL DEFAULT 1,
                share_symptoms INTEGER NOT NULL DEFAULT 1,
                share_recent_logs INTEGER NOT NULL DEFAULT 1,
                share_health_insights INTEGER NOT NULL DEFAULT 0,
                share_ai_conversations INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'active',
                granted_at TEXT NOT NULL,
                expires_at TEXT,
                revoked_at TEXT
            )
            """
        )
        _ensure_column(cursor, "patient_consents", "share_ai_conversations", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(cursor, "patient_consents", "expires_at", "TEXT")

        # 5. Time-Boxed Emergency NFC Break-Glass Access
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS emergency_access_grants (
                id TEXT PRIMARY KEY,
                doctor_id TEXT NOT NULL,
                patient_id TEXT NOT NULL,
                patient_nfc_uid TEXT NOT NULL,
                reason TEXT NOT NULL,
                granted_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            )
            """
        )

        # 6. Doctor-Authored Clinical Notes & Diagnoses
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS clinical_notes (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                consultation_id TEXT,
                note_type TEXT NOT NULL,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                confirmed_diagnosis TEXT,
                treatment_plan TEXT,
                follow_up_instructions TEXT,
                report_attachment_json TEXT,
                author_type TEXT NOT NULL DEFAULT 'clinician',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        # 7. AI-Assisted Clinical Summaries (strictly labelled AI-generated, editable by doctor)
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS doctor_ai_summaries (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                doctor_id TEXT NOT NULL,
                ai_generated INTEGER NOT NULL DEFAULT 1,
                model_used TEXT NOT NULL,
                summary_json TEXT NOT NULL,
                doctor_correction TEXT,
                corrected_by_doctor_id TEXT,
                corrected_at TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        _ensure_column(cursor, "doctor_ai_summaries", "context_hash", "TEXT")
        _ensure_column(cursor, "doctor_ai_summaries", "focus_query", "TEXT")
        _ensure_column(cursor, "doctor_ai_summaries", "source_refs_json", "TEXT")

        # 8. Clinician Snapshot & Safety Review Checkoffs
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS patient_snapshot_reviews (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                reviewed_snapshot_hash TEXT NOT NULL,
                review_notes TEXT,
                reviewed_at TEXT NOT NULL
            )
            """
        )

        # 9. Immutable Doctor Audit Logs
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS doctor_audit_logs (
                id TEXT PRIMARY KEY,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                patient_id TEXT,
                action TEXT NOT NULL,
                access_mode TEXT NOT NULL,
                details TEXT,
                timestamp TEXT NOT NULL
            )
            """
        )

        # Extend existing `consultations` table safely if needed
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS consultations (
                id TEXT PRIMARY KEY,
                clinician_id TEXT NOT NULL,
                clinician_name TEXT NOT NULL,
                specialty TEXT NOT NULL,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                status TEXT NOT NULL,
                shared_consent_id TEXT,
                notes TEXT,
                booked_at TEXT NOT NULL
            )
            """
        )
        _ensure_column(cursor, "consultations", "patient_id", "TEXT")
        _ensure_column(cursor, "consultations", "patient_name", "TEXT")
        _ensure_column(cursor, "consultations", "doctor_notes", "TEXT")
        _ensure_column(cursor, "consultations", "follow_up_notes", "TEXT")
        _ensure_column(cursor, "consultations", "updated_at", "TEXT")

        # Seed verified clinicians matching existing `clinicians` directory (doc-01..doc-04)
        cursor.execute("SELECT COUNT(*) FROM doctors")
        if cursor.fetchone()[0] == 0:
            demo_pass = os.getenv("DEMO_DOCTOR_PASSWORD", "DoctorVault#2026")
            pw_hash = security.hash_password(demo_pass)
            now_str = utc_now_iso()
            verified_doctors = [
                (
                    "doc-01",
                    "sarah.mitchell@healthvault.org",
                    pw_hash,
                    "Dr. Sarah Mitchell, MD",
                    "Internal Medicine & Preventative Care",
                    "St. Jude Medical Institute",
                    "MED-REG-2012-8841",
                    "verified",
                    "doctor",
                    "https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150&auto=format&fit=crop&q=80",
                    now_str,
                ),
                (
                    "doc-02",
                    "rajesh.mehta@healthvault.org",
                    pw_hash,
                    "Dr. Rajesh Mehta, MD, FACC",
                    "Cardiology & Chronic Disease Management",
                    "Metro Heart & Vascular Center",
                    "MED-REG-2008-4419",
                    "verified",
                    "doctor",
                    "https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80",
                    now_str,
                ),
                (
                    "doc-03",
                    "elena.rostova@healthvault.org",
                    pw_hash,
                    "Dr. Elena Rostova, PharmD",
                    "Clinical Pharmacotherapy & Polypharmacy",
                    "University Health Sciences",
                    "PHARM-REG-2015-3190",
                    "verified",
                    "doctor",
                    "https://images.unsplash.com/photo-1594824813515-7798365444a1?w=150&auto=format&fit=crop&q=80",
                    now_str,
                ),
                (
                    "doc-04",
                    "marcus.vance@healthvault.org",
                    pw_hash,
                    "Dr. Marcus Vance, MD",
                    "Endocrinology & Metabolic Health",
                    "Endocrine & Diabetes Care Center",
                    "MED-REG-2010-6724",
                    "verified",
                    "doctor",
                    "https://images.unsplash.com/photo-1537368910025-700350fe46c7?w=150&auto=format&fit=crop&q=80",
                    now_str,
                ),
            ]
            cursor.executemany(
                """
                INSERT INTO doctors (
                    id, email, password_hash, name, specialty,
                    hospital_affiliation, license_number, verification_status,
                    role, avatar_url, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                verified_doctors,
            )

        conn.commit()
    finally:
        conn.close()


init_doctor_db()


def log_audit(
    doctor_id: str,
    doctor_name: str,
    action: str,
    access_mode: str = "standard",
    patient_id: Optional[str] = None,
    details: Optional[str] = None,
) -> str:
    audit_id = f"aud-{int(datetime.now(timezone.utc).timestamp() * 1000)}-{secrets.token_hex(3)}"
    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO doctor_audit_logs (
                id, doctor_id, doctor_name, patient_id, action, access_mode, details, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (audit_id, doctor_id, doctor_name, patient_id, action, access_mode, details, utc_now_iso()),
        )
        conn.commit()
    finally:
        conn.close()
    return audit_id


def authenticate_doctor(email: str, password: str) -> Optional[Dict[str, Any]]:
    init_doctor_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, email, password_hash, name, specialty, hospital_affiliation,
                   license_number, verification_status, role, avatar_url
            FROM doctors WHERE LOWER(email) = LOWER(?)
            """,
            (email.strip(),),
        )
        row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return None

    (
        doc_id,
        doc_email,
        pw_hash,
        name,
        specialty,
        hospital,
        license_no,
        ver_status,
        role,
        avatar_url,
    ) = row

    if not security.verify_password(password, pw_hash):
        log_audit(doc_id, name, "doctor_login_failed", "denied", details="Invalid password attempt")
        return None

    if ver_status != "verified" or role != "doctor":
        log_audit(doc_id, name, "doctor_login_blocked", "denied", details=f"Account status={ver_status}")
        return {"blocked": True, "verificationStatus": ver_status}

    raw_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(hours=12)

    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO doctor_sessions (token_hash, doctor_id, role, created_at, expires_at, revoked)
            VALUES (?, ?, 'doctor', ?, ?, 0)
            """,
            (_hash_token(raw_token), doc_id, now.isoformat(), expires.isoformat()),
        )
        conn.commit()
    finally:
        conn.close()

    log_audit(doc_id, name, "doctor_login", "auth", details="Verified clinician session established")

    return {
        "token": raw_token,
        "expiresAt": expires.isoformat(),
        "doctor": {
            "id": doc_id,
            "email": doc_email,
            "name": name,
            "specialty": specialty,
            "hospitalAffiliation": hospital,
            "licenseNumber": license_no,
            "verificationStatus": ver_status,
            "role": role,
            "avatarUrl": avatar_url,
        },
    }


def get_doctor_by_token(token: str) -> Optional[Dict[str, Any]]:
    if not token:
        return None
    init_doctor_db()
    t_hash = _hash_token(token)
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT s.doctor_id, s.role, s.expires_at, s.revoked,
                   d.email, d.name, d.specialty, d.hospital_affiliation,
                   d.license_number, d.verification_status, d.avatar_url
            FROM doctor_sessions s
            JOIN doctors d ON d.id = s.doctor_id
            WHERE s.token_hash = ?
            """,
            (t_hash,),
        )
        row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return None

    (
        doc_id,
        role,
        expires_at,
        revoked,
        email,
        name,
        specialty,
        hospital,
        license_no,
        ver_status,
        avatar_url,
    ) = row

    if revoked or role != "doctor" or ver_status != "verified":
        return None

    try:
        if datetime.fromisoformat(expires_at) < datetime.now(timezone.utc):
            return None
    except ValueError:
        return None

    return {
        "id": doc_id,
        "role": role,
        "email": email,
        "name": name,
        "specialty": specialty,
        "hospitalAffiliation": hospital,
        "licenseNumber": license_no,
        "verificationStatus": ver_status,
        "avatarUrl": avatar_url,
    }


def get_latest_snapshot_review(patient_id: str) -> Optional[Dict[str, Any]]:
    init_doctor_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, patient_id, doctor_id, doctor_name, reviewed_snapshot_hash, review_notes, reviewed_at
            FROM patient_snapshot_reviews
            WHERE patient_id = ?
            ORDER BY reviewed_at DESC LIMIT 1
            """,
            (patient_id,),
        )
        row = cursor.fetchone()
    finally:
        conn.close()
    if not row:
        return None
    return {
        "id": row[0],
        "patientId": row[1],
        "doctorId": row[2],
        "doctorName": row[3],
        "reviewedSnapshotHash": row[4],
        "reviewNotes": row[5],
        "reviewedAt": row[6],
    }


def record_snapshot_review(
    patient_id: str,
    doctor_id: str,
    doctor_name: str,
    snapshot_hash: str,
    review_notes: Optional[str] = None,
) -> Dict[str, Any]:
    init_doctor_db()
    rev_id = f"rev-{int(datetime.now(timezone.utc).timestamp() * 1000)}-{secrets.token_hex(3)}"
    now_iso = utc_now_iso()
    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO patient_snapshot_reviews (
                id, patient_id, doctor_id, doctor_name, reviewed_snapshot_hash, review_notes, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (rev_id, patient_id, doctor_id, doctor_name, snapshot_hash, review_notes, now_iso),
        )
        conn.commit()
    finally:
        conn.close()
    return {
        "id": rev_id,
        "patientId": patient_id,
        "doctorId": doctor_id,
        "doctorName": doctor_name,
        "reviewedSnapshotHash": snapshot_hash,
        "reviewNotes": review_notes,
        "reviewedAt": now_iso,
    }


def revoke_doctor_session(token: str) -> None:
    if not token:
        return
    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute("UPDATE doctor_sessions SET revoked = 1 WHERE token_hash = ?", (_hash_token(token),))
        conn.commit()
    finally:
        conn.close()


def _parse_iso_dt(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def get_active_consent_meta(doctor_id: str, patient_id: str) -> Optional[Dict[str, Any]]:
    init_doctor_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, consultation_id, granted_at, expires_at
            FROM patient_consents
            WHERE doctor_id = ? AND patient_id = ? AND status = 'active'
            ORDER BY granted_at DESC
            """,
            (doctor_id, patient_id),
        )
        now = datetime.now(timezone.utc)
        for cid, consult_id, granted_at, expires_at in cursor.fetchall():
            exp_dt = _parse_iso_dt(expires_at)
            if exp_dt is not None and exp_dt <= now:
                continue
            return {
                "consentId": cid,
                "consultationId": consult_id,
                "grantedAt": granted_at,
                "expiresAt": expires_at,
            }
    finally:
        conn.close()
    return None


def check_doctor_patient_authorization(
    doctor_id: str, patient_id: str
) -> Tuple[bool, str, Dict[str, bool]]:
    """
    Checks whether `doctor_id` is authorized to view `patient_id`.
    Enforces non-expired active consent or active time-boxed emergency NFC grant.
    Returns: (authorized, access_mode, scope_flags)
    """
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        # 1. Active, non-expired explicit patient consent
        cursor.execute(
            """
            SELECT id, share_medications, share_medical_history, share_reports,
                   share_vitals, share_symptoms, share_recent_logs,
                   share_health_insights, share_ai_conversations, expires_at
            FROM patient_consents
            WHERE doctor_id = ? AND patient_id = ? AND status = 'active'
            ORDER BY granted_at DESC
            """,
            (doctor_id, patient_id),
        )
        now = datetime.now(timezone.utc)
        for row in cursor.fetchall():
            consent_id = row[0]
            exp_dt = _parse_iso_dt(row[9])
            if exp_dt is not None and exp_dt <= now:
                cursor.execute(
                    "UPDATE patient_consents SET status = 'expired' WHERE id = ?",
                    (consent_id,),
                )
                conn.commit()
                continue
            return (
                True,
                "consent",
                {
                    "shareMedications": bool(row[1]),
                    "shareMedicalHistory": bool(row[2]),
                    "shareReports": bool(row[3]),
                    "shareVitals": bool(row[4]),
                    "shareSymptoms": bool(row[5]),
                    "shareRecentLogs": bool(row[6]),
                    "shareHealthInsights": bool(row[7]),
                    "shareAiConversations": bool(row[8]),
                },
            )

        # 2. Active time-boxed emergency NFC break-glass grant
        cursor.execute(
            """
            SELECT expires_at FROM emergency_access_grants
            WHERE doctor_id = ? AND patient_id = ?
            ORDER BY granted_at DESC LIMIT 1
            """,
            (doctor_id, patient_id),
        )
        emerg_row = cursor.fetchone()
        if emerg_row:
            exp_dt = _parse_iso_dt(emerg_row[0])
            if exp_dt is not None and exp_dt > now:
                # Restricted emergency scope: medications, allergies/conditions, NOT full logs/reports/AI chats
                return (
                    True,
                    "emergency_nfc",
                    {
                        "shareMedications": True,
                        "shareMedicalHistory": True,
                        "shareReports": False,
                        "shareVitals": True,
                        "shareSymptoms": True,
                        "shareRecentLogs": False,
                        "shareHealthInsights": False,
                        "shareAiConversations": False,
                    },
                )
    finally:
        conn.close()

    return False, "none", {}


def project_patient_record(
    patient_id: str,
    doctor_id: str,
    scope: Dict[str, bool],
    access_mode: str,
) -> Optional[Dict[str, Any]]:
    """
    Projects ONLY the authorized slices of the canonical patient record vault.
    """
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT patient_name, patient_nfc_uid, profile_json, records_json, updated_at FROM patient_records_vault WHERE patient_id = ?",
            (patient_id,),
        )
        vault_row = cursor.fetchone()
        if not vault_row:
            return None

        patient_name, nfc_uid, profile_json, records_json, updated_at = vault_row
        profile = json.loads(profile_json)
        records = json.loads(records_json)

        # Fetch consultations for this patient (own consultations + prior consultations only if history is shared)
        allow_all_consults = 1 if (scope.get("shareMedicalHistory") and access_mode != "emergency_nfc") else 0
        cursor.execute(
            """
            SELECT id, clinician_id, clinician_name, specialty, date, time, status,
                   shared_consent_id, notes, booked_at, patient_id, patient_name,
                   doctor_notes, follow_up_notes, updated_at
            FROM consultations
            WHERE patient_id = ? AND (clinician_id = ? OR ? = 1)
            ORDER BY booked_at DESC
            """,
            (patient_id, doctor_id, allow_all_consults),
        )
        consult_rows = cursor.fetchall()
        consultations = [
            {
                "id": r[0],
                "clinicianId": r[1],
                "clinicianName": r[2],
                "specialty": r[3],
                "date": r[4],
                "time": r[5],
                "status": r[6],
                "sharedConsentId": r[7],
                "notes": r[8],
                "bookedAt": r[9],
                "patientId": r[10] or patient_id,
                "patientName": r[11] or patient_name,
                "doctorNotes": r[12],
                "followUpNotes": r[13],
                "updatedAt": r[14],
            }
            for r in consult_rows
        ]

        # Fetch doctor-authored clinical notes for this patient
        cursor.execute(
            """
            SELECT id, patient_id, doctor_id, doctor_name, consultation_id, note_type,
                   title, content, confirmed_diagnosis, treatment_plan,
                   follow_up_instructions, report_attachment_json, author_type,
                   created_at, updated_at
            FROM clinical_notes
            WHERE patient_id = ?
            ORDER BY created_at DESC
            """,
            (patient_id,),
        )
        notes_rows = cursor.fetchall()
        clinical_notes = [
            {
                "id": n[0],
                "patientId": n[1],
                "doctorId": n[2],
                "doctorName": n[3],
                "consultationId": n[4],
                "noteType": n[5],
                "title": n[6],
                "content": n[7],
                "confirmedDiagnosis": n[8],
                "treatmentPlan": n[9],
                "followUpInstructions": n[10],
                "reportAttachment": json.loads(n[11]) if n[11] else None,
                "authorType": n[12],
                "createdAt": n[13],
                "updatedAt": n[14],
            }
            for n in notes_rows
        ]

        # Latest AI clinical summary for this patient & doctor
        cursor.execute(
            """
            SELECT id, patient_id, doctor_id, ai_generated, model_used, summary_json,
                   doctor_correction, corrected_by_doctor_id, corrected_at, created_at,
                   context_hash, focus_query, source_refs_json
            FROM doctor_ai_summaries
            WHERE patient_id = ? AND doctor_id = ?
            ORDER BY created_at DESC LIMIT 1
            """,
            (patient_id, doctor_id),
        )
        ai_row = cursor.fetchone()
        latest_ai_summary = None
        if ai_row:
            latest_ai_summary = {
                "id": ai_row[0],
                "patientId": ai_row[1],
                "doctorId": ai_row[2],
                "aiGenerated": bool(ai_row[3]),
                "modelUsed": ai_row[4],
                "summary": json.loads(ai_row[5]),
                "doctorCorrection": ai_row[6],
                "correctedByDoctorId": ai_row[7],
                "correctedAt": ai_row[8],
                "createdAt": ai_row[9],
                "contextHash": ai_row[10],
                "focusQuery": ai_row[11],
                "sourceRefs": json.loads(ai_row[12]) if ai_row[12] else [],
            }
    finally:
        conn.close()

    def _only_user(items: Any) -> List[Dict[str, Any]]:
        if not isinstance(items, list):
            return []
        return [x for x in items if isinstance(x, dict) and (not x.get("userId") or str(x.get("userId")) == str(patient_id))]

    # In emergency NFC break-glass mode, restrict to critical allergies & active conditions only
    raw_conditions = _only_user(records.get("conditions"))
    if access_mode == "emergency_nfc":
        raw_conditions = [c for c in raw_conditions if c.get("status") == "active"]

    consent_meta = get_active_consent_meta(doctor_id, patient_id) if access_mode in ("consent", "nfc_authorized") else None

    shared_ai_chats: List[Dict[str, Any]] = []
    if scope.get("shareAiConversations") and access_mode != "emergency_nfc":
        shared_ai_chats = [
            msg
            for msg in _only_user(records.get("aiConversations"))
            if msg.get("sharedWithDoctor") is True
        ]

    return {
        "patientId": patient_id,
        "patientName": patient_name,
        "patientNfcUid": nfc_uid,
        "accessMode": access_mode,
        "consentScope": scope,
        "consentMeta": consent_meta,
        "updatedAt": updated_at,
        "basicInfo": {
            "id": patient_id,
            "fullName": profile.get("fullName") or patient_name,
            "age": profile.get("age"),
            "emergencyContact": profile.get("emergencyContact"),
            "profilePhoto": profile.get("profilePhoto"),
            "demoProfileType": profile.get("demoProfileType"),
        },
        "conditions": raw_conditions if scope.get("shareMedicalHistory") else [],
        "surgeries": _only_user(records.get("surgeries")) if (scope.get("shareMedicalHistory") and access_mode != "emergency_nfc") else [],
        "allergies": _only_user(records.get("allergies")) if scope.get("shareMedicalHistory") else [],
        "familyHistory": _only_user(records.get("familyHistory")) if (scope.get("shareMedicalHistory") and access_mode != "emergency_nfc") else [],
        "currentMedications": records.get("medications", []) if scope.get("shareMedications") else [],
        "medicationHistory": _only_user(records.get("medicationHistory")) if (scope.get("shareMedications") and access_mode != "emergency_nfc") else [],
        "doseEvents": records.get("doseEvents", [])[-30:] if scope.get("shareRecentLogs") else [],
        "reports": _only_user(records.get("reports")) if scope.get("shareReports") else [],
        "bloodPressureReadings": _only_user(records.get("bloodPressureReadings")) if scope.get("shareVitals") else [],
        "glucoseReadings": _only_user(records.get("glucoseReadings")) if scope.get("shareVitals") else [],
        "heartRateReadings": _only_user(records.get("heartRateReadings")) if scope.get("shareVitals") else [],
        "activityRecords": _only_user(records.get("activityRecords")) if (scope.get("shareVitals") and access_mode != "emergency_nfc") else [],
        "dailyIssues": records.get("dailyIssues", []) if scope.get("shareSymptoms") else [],
        "aiConversations": shared_ai_chats,
        "consultations": consultations,
        "clinicalNotes": clinical_notes,
        "latestAiSummary": latest_ai_summary,
    }
