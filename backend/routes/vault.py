"""
HealthVault Authenticated User Vault, Relational CRUD & Encrypted Document Storage
Every endpoint requires a valid Bearer session token and enforces strict user_id ownership.
Sensitive medical content and uploaded documents are encrypted at rest with AES-256-GCM.
"""

import json
import os
import sqlite3
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from routes.auth import get_current_user_dep
from routes.sync import _broadcast_room_update, _kv_credentials, _kv_set_room
import security

router = APIRouter(prefix="/api/vault", tags=["User Vault & Records"])

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_DOCUMENT_BYTES = 10 * 1024 * 1024  # 10 MB per document


def get_db_path() -> str:
    if os.getenv("VERCEL") or not os.access(BACKEND_DIR, os.W_OK):
        return "/tmp/healthvault.db"
    return os.path.join(BACKEND_DIR, "healthvault.db")


def _now_iso() -> str:
    return datetime.utcnow().isoformat() + "Z"


def init_vault_db() -> None:
    db_file = get_db_path()
    os.makedirs(os.path.dirname(db_file), exist_ok=True)
    conn = sqlite3.connect(db_file)
    try:
        c = conn.cursor()
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS user_profiles (
                user_id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                full_name TEXT NOT NULL,
                age INTEGER,
                date_of_birth TEXT,
                blood_group TEXT,
                allergies_enc TEXT,
                medical_conditions_enc TEXT,
                emergency_contact_enc TEXT,
                doctor_name TEXT,
                hospital_name TEXT,
                doctor_phone TEXT,
                onboarded INTEGER NOT NULL DEFAULT 1,
                demo_profile_type TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS medications (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                dosage_strength TEXT NOT NULL,
                dosage_instructions TEXT NOT NULL,
                schedule_type TEXT NOT NULL,
                time_slots_json TEXT NOT NULL,
                current_stock INTEGER NOT NULL,
                expected_daily_consumption REAL NOT NULL,
                notes_enc TEXT,
                nfc_tag_id TEXT,
                is_prn INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS dose_events (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                medication_id TEXT NOT NULL,
                medication_name TEXT NOT NULL,
                scheduled_time TEXT NOT NULL,
                logged_at TEXT NOT NULL,
                dose_status TEXT NOT NULL,
                method TEXT NOT NULL,
                notes TEXT,
                is_corrected INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS caregiver_configs (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                phone TEXT NOT NULL,
                escalation_enabled INTEGER NOT NULL DEFAULT 0,
                quiet_start TEXT NOT NULL,
                quiet_end TEXT NOT NULL,
                auto_call_enabled INTEGER NOT NULL DEFAULT 0,
                auto_call_delay_minutes INTEGER NOT NULL DEFAULT 5,
                consent_granted_at TEXT,
                consent_revoked_at TEXT,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS escalation_events (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                medication_id TEXT NOT NULL,
                medication_name TEXT NOT NULL,
                scheduled_time TEXT NOT NULL,
                triggered_at TEXT NOT NULL,
                grace_period_minutes INTEGER NOT NULL,
                status TEXT NOT NULL,
                reason TEXT NOT NULL,
                delivery_log TEXT,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS user_consultations (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                clinician_id TEXT NOT NULL,
                clinician_name TEXT NOT NULL,
                specialty TEXT NOT NULL,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                status TEXT NOT NULL,
                shared_consent_id TEXT,
                notes_enc TEXT,
                booked_at TEXT NOT NULL,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS record_sharing_consents (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                consultation_id TEXT,
                recipient_type TEXT NOT NULL,
                recipient_name TEXT NOT NULL,
                share_medications INTEGER NOT NULL DEFAULT 1,
                share_recent_logs INTEGER NOT NULL DEFAULT 1,
                share_health_insights INTEGER NOT NULL DEFAULT 0,
                granted_at TEXT NOT NULL,
                revoked_at TEXT,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS stock_adjustments (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                medication_id TEXT NOT NULL,
                medication_name TEXT NOT NULL,
                delta INTEGER NOT NULL,
                previous_stock INTEGER NOT NULL,
                new_stock INTEGER NOT NULL,
                reason TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS daily_issues (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                symptom TEXT NOT NULL,
                severity TEXT NOT NULL,
                notes_enc TEXT,
                reported_via TEXT NOT NULL,
                logged_at TEXT NOT NULL,
                discussed_with_doctor INTEGER NOT NULL DEFAULT 0,
                ai_generated INTEGER NOT NULL DEFAULT 0,
                source_citations_json TEXT,
                consent_given_to_save INTEGER NOT NULL DEFAULT 1,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS health_trackers_state (
                user_id TEXT PRIMARY KEY,
                trackers_json TEXT NOT NULL,
                biometrics_enc TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_history (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                sender TEXT NOT NULL,
                text_enc TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                metadata_json TEXT,
                seq INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS user_preferences (
                user_id TEXT PRIMARY KEY,
                preferences_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS user_medical_history_sections (
                user_id TEXT NOT NULL,
                section TEXT NOT NULL,
                payload_enc TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (user_id, section)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS user_documents (
                id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                doctor_name TEXT,
                hospital_name TEXT,
                report_date TEXT,
                notes_enc TEXT,
                original_filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                file_size INTEGER NOT NULL,
                encrypted_content BLOB NOT NULL,
                uploaded_at TEXT NOT NULL,
                PRIMARY KEY (id, user_id)
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS vault_state_meta (
                user_id TEXT PRIMARY KEY,
                version INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL,
                updated_by TEXT
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS encrypted_vaults (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                encrypted_payload TEXT NOT NULL,
                version TEXT NOT NULL,
                uploaded_at TEXT NOT NULL
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


try:
    init_vault_db()
except Exception:
    pass


def _enc(val: Optional[str], user_id: str) -> Optional[str]:
    if val is None or val == "":
        return val
    return security.encrypt_text(val, aad=user_id)


def _dec(val: Optional[str], user_id: str) -> Optional[str]:
    if val is None or val == "":
        return val
    try:
        return security.decrypt_text(val, aad=user_id)
    except Exception:
        return val


def _read_full_vault_for_user(conn: sqlite3.Connection, current_user: Dict[str, Any]) -> Dict[str, Any]:
    user_id = current_user["id"]
    c = conn.cursor()

    c.execute(
        """
        SELECT profile_id, full_name, age, date_of_birth, blood_group,
               allergies_enc, medical_conditions_enc, emergency_contact_enc,
               doctor_name, hospital_name, doctor_phone, onboarded, demo_profile_type,
               created_at, updated_at
        FROM user_profiles WHERE user_id = ?
        """,
        (user_id,),
    )
    prof_row = c.fetchone()
    user_profiles: List[Dict[str, Any]] = []
    if prof_row:
        user_profiles.append(
            {
                "id": prof_row[0],
                "fullName": prof_row[1],
                "age": prof_row[2] if prof_row[2] is not None else 30,
                "dateOfBirth": prof_row[3] or "",
                "bloodGroup": prof_row[4] or "",
                "allergies": _dec(prof_row[5], user_id) or "",
                "medicalConditions": _dec(prof_row[6], user_id) or "",
                "emergencyContact": _dec(prof_row[7], user_id) or "",
                "doctorName": prof_row[8] or "",
                "hospitalName": prof_row[9] or "",
                "doctorPhone": prof_row[10] or "",
                "onboarded": bool(prof_row[11]),
                "demoProfileType": prof_row[12] or undefined_none(),
                "createdAt": prof_row[13],
                "updatedAt": prof_row[14],
            }
        )

    c.execute(
        """
        SELECT id, name, dosage_strength, dosage_instructions, schedule_type,
               time_slots_json, current_stock, expected_daily_consumption, notes_enc,
               nfc_tag_id, is_prn, created_at, updated_at
        FROM medications WHERE user_id = ? ORDER BY created_at ASC
        """,
        (user_id,),
    )
    medications = [
        {
            "id": r[0],
            "name": r[1],
            "dosageStrength": r[2],
            "dosageInstructions": r[3],
            "scheduleType": r[4],
            "timeSlots": json.loads(r[5] or "[]"),
            "currentStock": r[6],
            "expectedDailyConsumption": r[7],
            "notes": _dec(r[8], user_id) or "",
            "nfcTagId": r[9],
            "isPRN": bool(r[10]),
            "createdAt": r[11],
            "updatedAt": r[12],
        }
        for r in c.fetchall()
    ]

    c.execute(
        """
        SELECT id, medication_id, medication_name, scheduled_time, logged_at,
               dose_status, method, notes, is_corrected
        FROM dose_events WHERE user_id = ? ORDER BY logged_at ASC
        """,
        (user_id,),
    )
    dose_events = [
        {
            "id": r[0],
            "medicationId": r[1],
            "medicationName": r[2],
            "scheduledTime": r[3],
            "loggedAt": r[4],
            "doseStatus": r[5],
            "method": r[6],
            "notes": r[7],
            "isCorrected": bool(r[8]),
        }
        for r in c.fetchall()
    ]

    c.execute(
        """
        SELECT id, name, phone, escalation_enabled, quiet_start, quiet_end,
               auto_call_enabled, auto_call_delay_minutes, consent_granted_at, consent_revoked_at
        FROM caregiver_configs WHERE user_id = ?
        """,
        (user_id,),
    )
    caregiver = [
        {
            "id": r[0],
            "name": r[1],
            "phone": r[2],
            "escalationEnabled": bool(r[3]),
            "quietStart": r[4],
            "quietEnd": r[5],
            "autoCallEnabled": bool(r[6]),
            "autoCallDelayMinutes": r[7],
            "consentGrantedAt": r[8],
            "consentRevokedAt": r[9],
        }
        for r in c.fetchall()
    ]

    c.execute(
        """
        SELECT id, medication_id, medication_name, scheduled_time, triggered_at,
               grace_period_minutes, status, reason, delivery_log
        FROM escalation_events WHERE user_id = ? ORDER BY triggered_at DESC
        """,
        (user_id,),
    )
    escalation_events = [
        {
            "id": r[0],
            "medicationId": r[1],
            "medicationName": r[2],
            "scheduledTime": r[3],
            "triggeredAt": r[4],
            "gracePeriodMinutes": r[5],
            "status": r[6],
            "reason": r[7],
            "deliveryLog": r[8],
        }
        for r in c.fetchall()
    ]

    c.execute(
        """
        SELECT id, clinician_id, clinician_name, specialty, date, time,
               status, shared_consent_id, notes_enc, booked_at
        FROM user_consultations WHERE user_id = ? ORDER BY booked_at DESC
        """,
        (user_id,),
    )
    consultations = [
        {
            "id": r[0],
            "clinicianId": r[1],
            "clinicianName": r[2],
            "specialty": r[3],
            "date": r[4],
            "time": r[5],
            "status": r[6],
            "sharedConsentId": r[7] or "",
            "notes": _dec(r[8], user_id) or "",
            "bookedAt": r[9],
        }
        for r in c.fetchall()
    ]

    c.execute(
        """
        SELECT id, consultation_id, recipient_type, recipient_name,
               share_medications, share_recent_logs, share_health_insights,
               granted_at, revoked_at
        FROM record_sharing_consents WHERE user_id = ? ORDER BY granted_at DESC
        """,
        (user_id,),
    )
    consents = [
        {
            "id": r[0],
            "consultationId": r[1],
            "recipientType": r[2],
            "recipientName": r[3],
            "shareMedications": bool(r[4]),
            "shareRecentLogs": bool(r[5]),
            "shareHealthInsights": bool(r[6]),
            "grantedAt": r[7],
            "revokedAt": r[8],
        }
        for r in c.fetchall()
    ]

    c.execute(
        """
        SELECT id, medication_id, medication_name, delta, previous_stock,
               new_stock, reason, timestamp
        FROM stock_adjustments WHERE user_id = ? ORDER BY timestamp ASC
        """,
        (user_id,),
    )
    stock_adjustments = [
        {
            "id": r[0],
            "medicationId": r[1],
            "medicationName": r[2],
            "delta": r[3],
            "previousStock": r[4],
            "newStock": r[5],
            "reason": r[6],
            "timestamp": r[7],
        }
        for r in c.fetchall()
    ]

    c.execute(
        """
        SELECT id, symptom, severity, notes_enc, reported_via, logged_at,
               discussed_with_doctor, ai_generated, source_citations_json, consent_given_to_save
        FROM daily_issues WHERE user_id = ? ORDER BY logged_at DESC
        """,
        (user_id,),
    )
    daily_issues = [
        {
            "id": r[0],
            "symptom": r[1],
            "severity": r[2],
            "notes": _dec(r[3], user_id) or "",
            "reportedVia": r[4],
            "loggedAt": r[5],
            "discussedWithDoctor": bool(r[6]),
            "aiGenerated": bool(r[7]),
            "sourceCitations": json.loads(r[8]) if r[8] else [],
            "consentGivenToSave": bool(r[9]),
        }
        for r in c.fetchall()
    ]

    c.execute(
        "SELECT trackers_json, biometrics_enc FROM health_trackers_state WHERE user_id = ?",
        (user_id,),
    )
    ht_row = c.fetchone()
    health_trackers = json.loads(ht_row[0]) if ht_row and ht_row[0] else None
    biometrics = (
        json.loads(_dec(ht_row[1], user_id) or "null")
        if ht_row and ht_row[1]
        else None
    )

    c.execute(
        """
        SELECT id, sender, text_enc, timestamp, metadata_json
        FROM chat_history WHERE user_id = ? ORDER BY seq ASC
        """,
        (user_id,),
    )
    chat_history = []
    for r in c.fetchall():
        meta = json.loads(r[4]) if r[4] else {}
        chat_history.append(
            {
                "id": r[0],
                "sender": r[1],
                "text": _dec(r[2], user_id) or "",
                "timestamp": r[3],
                **meta,
            }
        )

    c.execute(
        "SELECT preferences_json FROM user_preferences WHERE user_id = ?",
        (user_id,),
    )
    pref_row = c.fetchone()
    preferences = json.loads(pref_row[0]) if pref_row and pref_row[0] else {}

    c.execute(
        """
        SELECT id, title, category, doctor_name, hospital_name, report_date,
               notes_enc, original_filename, mime_type, file_size, uploaded_at
        FROM user_documents WHERE user_id = ? ORDER BY uploaded_at DESC
        """,
        (user_id,),
    )
    documents = [
        {
            "id": r[0],
            "title": r[1],
            "category": r[2],
            "doctorName": r[3] or "",
            "hospitalName": r[4] or "",
            "reportDate": r[5] or "",
            "notes": _dec(r[6], user_id) or "",
            "originalFilename": r[7],
            "mimeType": r[8],
            "fileSize": r[9],
            "uploadedAt": r[10],
        }
        for r in c.fetchall()
    ]

    c.execute(
        "SELECT section, payload_enc FROM user_medical_history_sections WHERE user_id = ?",
        (user_id,),
    )
    history_sections: Dict[str, Any] = {
        "medicalConditions": [],
        "surgeries": [],
        "medicationHistory": [],
        "allergies": [],
        "familyHistory": [],
        "uploadedReports": [],
        "bloodPressureReadings": [],
        "glucoseReadings": [],
        "heartRateReadings": [],
        "activityRecords": [],
        "aiConversations": [],
    }
    for sec_key, enc_val in c.fetchall():
        if sec_key in history_sections and enc_val:
            try:
                decoded = _dec(enc_val, user_id)
                if decoded:
                    parsed = json.loads(decoded)
                    if isinstance(parsed, list):
                        history_sections[sec_key] = parsed
            except Exception:
                pass

    c.execute(
        "SELECT version, updated_at, updated_by FROM vault_state_meta WHERE user_id = ?",
        (user_id,),
    )
    meta_row = c.fetchone()
    version = int(meta_row[0]) if meta_row else 0
    updated_at = meta_row[1] if meta_row else None
    updated_by = meta_row[2] if meta_row else None

    return {
        "exists": bool(
            meta_row
            or user_profiles
            or medications
            or dose_events
            or caregiver
            or consultations
            or daily_issues
            or documents
            or health_trackers
            or chat_history
            or any(history_sections.values())
        ),
        "userId": user_id,
        "version": version,
        "updatedAt": updated_at,
        "updatedBy": updated_by,
        "snapshot": {
            "userProfile": user_profiles,
            "medications": medications,
            "doseEvents": dose_events,
            "caregiver": caregiver,
            "escalationEvents": escalation_events,
            "consultations": consultations,
            "recordSharingConsents": consents,
            "stockAdjustments": stock_adjustments,
            "dailyIssues": daily_issues,
            "healthTrackers": health_trackers,
            "biometrics": biometrics,
            "chatHistory": chat_history,
            "preferences": preferences,
            **history_sections,
        },
        "documents": documents,
    }


def undefined_none():
    return None


def _write_full_vault_for_user(
    conn: sqlite3.Connection,
    user_id: str,
    snapshot: Dict[str, Any],
    device_id: str,
) -> tuple[int, str]:
    c = conn.cursor()
    now_iso = _now_iso()

    if "userProfile" in snapshot and isinstance(snapshot["userProfile"], list):
        c.execute("DELETE FROM user_profiles WHERE user_id = ?", (user_id,))
        for p in snapshot["userProfile"]:
            c.execute(
                """
                INSERT INTO user_profiles (
                    user_id, profile_id, full_name, age, date_of_birth, blood_group,
                    allergies_enc, medical_conditions_enc, emergency_contact_enc,
                    doctor_name, hospital_name, doctor_phone, onboarded, demo_profile_type,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    p.get("id") or user_id,
                    p.get("fullName") or "",
                    p.get("age"),
                    p.get("dateOfBirth") or "",
                    p.get("bloodGroup") or "",
                    _enc(p.get("allergies") or "", user_id),
                    _enc(p.get("medicalConditions") or "", user_id),
                    _enc(p.get("emergencyContact") or "", user_id),
                    p.get("doctorName") or "",
                    p.get("hospitalName") or "",
                    p.get("doctorPhone") or "",
                    1 if p.get("onboarded", True) else 0,
                    p.get("demoProfileType"),
                    p.get("createdAt") or now_iso,
                    now_iso,
                ),
            )
            # Also keep users.full_name synced with profile fullName
            if p.get("fullName"):
                c.execute(
                    "UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?",
                    (p["fullName"], now_iso, user_id),
                )

    if "medications" in snapshot and isinstance(snapshot["medications"], list):
        c.execute("DELETE FROM medications WHERE user_id = ?", (user_id,))
        for m in snapshot["medications"]:
            c.execute(
                """
                INSERT INTO medications (
                    id, user_id, name, dosage_strength, dosage_instructions,
                    schedule_type, time_slots_json, current_stock,
                    expected_daily_consumption, notes_enc, nfc_tag_id,
                    is_prn, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    m["id"],
                    user_id,
                    m.get("name") or "",
                    m.get("dosageStrength") or "",
                    m.get("dosageInstructions") or "",
                    m.get("scheduleType") or "daily",
                    json.dumps(m.get("timeSlots") or []),
                    int(m.get("currentStock", 0)),
                    float(m.get("expectedDailyConsumption", 0)),
                    _enc(m.get("notes") or "", user_id),
                    m.get("nfcTagId"),
                    1 if m.get("isPRN") else 0,
                    m.get("createdAt") or now_iso,
                    m.get("updatedAt") or now_iso,
                ),
            )

    if "doseEvents" in snapshot and isinstance(snapshot["doseEvents"], list):
        c.execute("DELETE FROM dose_events WHERE user_id = ?", (user_id,))
        for d in snapshot["doseEvents"]:
            c.execute(
                """
                INSERT INTO dose_events (
                    id, user_id, medication_id, medication_name, scheduled_time,
                    logged_at, dose_status, method, notes, is_corrected
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    d["id"],
                    user_id,
                    d.get("medicationId") or "",
                    d.get("medicationName") or "",
                    d.get("scheduledTime") or now_iso,
                    d.get("loggedAt") or now_iso,
                    d.get("doseStatus") or "confirmed",
                    d.get("method") or "manual",
                    d.get("notes"),
                    1 if d.get("isCorrected") else 0,
                ),
            )

    if "caregiver" in snapshot and isinstance(snapshot["caregiver"], list):
        c.execute("DELETE FROM caregiver_configs WHERE user_id = ?", (user_id,))
        for cg in snapshot["caregiver"]:
            c.execute(
                """
                INSERT INTO caregiver_configs (
                    id, user_id, name, phone, escalation_enabled, quiet_start, quiet_end,
                    auto_call_enabled, auto_call_delay_minutes, consent_granted_at,
                    consent_revoked_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    cg["id"],
                    user_id,
                    cg.get("name") or "",
                    cg.get("phone") or "",
                    1 if cg.get("escalationEnabled") else 0,
                    cg.get("quietStart") or "22:00",
                    cg.get("quietEnd") or "07:00",
                    1 if cg.get("autoCallEnabled") else 0,
                    int(cg.get("autoCallDelayMinutes", 5)),
                    cg.get("consentGrantedAt"),
                    cg.get("consentRevokedAt"),
                    now_iso,
                ),
            )

    if "escalationEvents" in snapshot and isinstance(snapshot["escalationEvents"], list):
        c.execute("DELETE FROM escalation_events WHERE user_id = ?", (user_id,))
        for e in snapshot["escalationEvents"]:
            c.execute(
                """
                INSERT INTO escalation_events (
                    id, user_id, medication_id, medication_name, scheduled_time,
                    triggered_at, grace_period_minutes, status, reason, delivery_log
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    e["id"],
                    user_id,
                    e.get("medicationId") or "",
                    e.get("medicationName") or "",
                    e.get("scheduledTime") or "",
                    e.get("triggeredAt") or now_iso,
                    int(e.get("gracePeriodMinutes", 30)),
                    e.get("status") or "pending",
                    e.get("reason") or "",
                    e.get("deliveryLog"),
                ),
            )

    if "consultations" in snapshot and isinstance(snapshot["consultations"], list):
        c.execute("DELETE FROM user_consultations WHERE user_id = ?", (user_id,))
        for b in snapshot["consultations"]:
            c.execute(
                """
                INSERT INTO user_consultations (
                    id, user_id, clinician_id, clinician_name, specialty,
                    date, time, status, shared_consent_id, notes_enc, booked_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    b["id"],
                    user_id,
                    b.get("clinicianId") or "",
                    b.get("clinicianName") or "",
                    b.get("specialty") or "",
                    b.get("date") or "",
                    b.get("time") or "",
                    b.get("status") or "confirmed",
                    b.get("sharedConsentId") or "",
                    _enc(b.get("notes") or "", user_id),
                    b.get("bookedAt") or now_iso,
                ),
            )

    if "recordSharingConsents" in snapshot and isinstance(snapshot["recordSharingConsents"], list):
        c.execute("DELETE FROM record_sharing_consents WHERE user_id = ?", (user_id,))
        for rc in snapshot["recordSharingConsents"]:
            c.execute(
                """
                INSERT INTO record_sharing_consents (
                    id, user_id, consultation_id, recipient_type, recipient_name,
                    share_medications, share_recent_logs, share_health_insights,
                    granted_at, revoked_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rc["id"],
                    user_id,
                    rc.get("consultationId"),
                    rc.get("recipientType") or "clinician",
                    rc.get("recipientName") or "",
                    1 if rc.get("shareMedications", True) else 0,
                    1 if rc.get("shareRecentLogs", True) else 0,
                    1 if rc.get("shareHealthInsights", False) else 0,
                    rc.get("grantedAt") or now_iso,
                    rc.get("revokedAt"),
                ),
            )

    if "stockAdjustments" in snapshot and isinstance(snapshot["stockAdjustments"], list):
        c.execute("DELETE FROM stock_adjustments WHERE user_id = ?", (user_id,))
        for sa in snapshot["stockAdjustments"]:
            c.execute(
                """
                INSERT INTO stock_adjustments (
                    id, user_id, medication_id, medication_name, delta,
                    previous_stock, new_stock, reason, timestamp
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sa["id"],
                    user_id,
                    sa.get("medicationId") or "",
                    sa.get("medicationName") or "",
                    int(sa.get("delta", 0)),
                    int(sa.get("previousStock", 0)),
                    int(sa.get("newStock", 0)),
                    sa.get("reason") or "manual_edit",
                    sa.get("timestamp") or now_iso,
                ),
            )

    if "dailyIssues" in snapshot and isinstance(snapshot["dailyIssues"], list):
        c.execute("DELETE FROM daily_issues WHERE user_id = ?", (user_id,))
        for di in snapshot["dailyIssues"]:
            c.execute(
                """
                INSERT INTO daily_issues (
                    id, user_id, symptom, severity, notes_enc, reported_via,
                    logged_at, discussed_with_doctor, ai_generated,
                    source_citations_json, consent_given_to_save
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    di["id"],
                    user_id,
                    di.get("symptom") or "",
                    di.get("severity") or "mild",
                    _enc(di.get("notes") or "", user_id),
                    di.get("reportedVia") or "quick_log",
                    di.get("loggedAt") or now_iso,
                    1 if di.get("discussedWithDoctor") else 0,
                    1 if di.get("aiGenerated") else 0,
                    json.dumps(di.get("sourceCitations") or []),
                    1 if di.get("consentGivenToSave", True) else 0,
                ),
            )

    if "healthTrackers" in snapshot or "biometrics" in snapshot:
        c.execute(
            "SELECT trackers_json, biometrics_enc FROM health_trackers_state WHERE user_id = ?",
            (user_id,),
        )
        prev = c.fetchone()
        trackers_json = (
            json.dumps(snapshot["healthTrackers"])
            if snapshot.get("healthTrackers") is not None
            else (prev[0] if prev else "null")
        )
        if snapshot.get("biometrics") is not None:
            biometrics_enc = _enc(json.dumps(snapshot["biometrics"]), user_id) or ""
        else:
            biometrics_enc = prev[1] if prev else ""
        c.execute(
            """
            INSERT INTO health_trackers_state (user_id, trackers_json, biometrics_enc, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                trackers_json = excluded.trackers_json,
                biometrics_enc = excluded.biometrics_enc,
                updated_at = excluded.updated_at
            """,
            (user_id, trackers_json, biometrics_enc, now_iso),
        )

    if "chatHistory" in snapshot and isinstance(snapshot["chatHistory"], list):
        c.execute("DELETE FROM chat_history WHERE user_id = ?", (user_id,))
        for idx, msg in enumerate(snapshot["chatHistory"]):
            meta = {
                k: v
                for k, v in msg.items()
                if k not in ("id", "sender", "text", "timestamp")
            }
            c.execute(
                """
                INSERT INTO chat_history (id, user_id, sender, text_enc, timestamp, metadata_json, seq)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    msg.get("id") or f"msg-{idx}-{uuid.uuid4().hex[:6]}",
                    user_id,
                    msg.get("sender") or "bot",
                    _enc(msg.get("text") or "", user_id) or "",
                    msg.get("timestamp") or "",
                    json.dumps(meta),
                    idx,
                ),
            )

    if "preferences" in snapshot and isinstance(snapshot["preferences"], dict):
        c.execute(
            """
            INSERT INTO user_preferences (user_id, preferences_json, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                preferences_json = excluded.preferences_json,
                updated_at = excluded.updated_at
            """,
            (user_id, json.dumps(snapshot["preferences"]), now_iso),
        )

    for sec_key in (
        "medicalConditions",
        "surgeries",
        "medicationHistory",
        "allergies",
        "familyHistory",
        "uploadedReports",
        "bloodPressureReadings",
        "glucoseReadings",
        "heartRateReadings",
        "activityRecords",
        "aiConversations",
    ):
        if sec_key in snapshot and isinstance(snapshot[sec_key], list):
            enc_payload = _enc(json.dumps(snapshot[sec_key]), user_id) or ""
            c.execute(
                """
                INSERT INTO user_medical_history_sections (user_id, section, payload_enc, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id, section) DO UPDATE SET
                    payload_enc = excluded.payload_enc,
                    updated_at = excluded.updated_at
                """,
                (user_id, sec_key, enc_payload, now_iso),
            )

    c.execute("SELECT version FROM vault_state_meta WHERE user_id = ?", (user_id,))
    meta_row = c.fetchone()
    new_version = (int(meta_row[0]) + 1) if meta_row else 1
    c.execute(
        """
        INSERT INTO vault_state_meta (user_id, version, updated_at, updated_by)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            version = excluded.version,
            updated_at = excluded.updated_at,
            updated_by = excluded.updated_by
        """,
        (user_id, new_version, now_iso, device_id),
    )

    return new_version, now_iso


class VaultSaveIn(BaseModel):
    deviceId: str = Field(default="dev-web", max_length=128)
    deviceLabel: str = Field(default="Web Browser", max_length=128)
    snapshot: Dict[str, Any]
    event: Optional[Dict[str, Any]] = None


class ProfileUpdateIn(BaseModel):
    id: Optional[str] = None
    fullName: str = Field(..., min_length=1, max_length=120)
    age: Optional[int] = 30
    dateOfBirth: Optional[str] = ""
    bloodGroup: Optional[str] = ""
    allergies: Optional[str] = ""
    medicalConditions: Optional[str] = ""
    emergencyContact: Optional[str] = ""
    doctorName: Optional[str] = ""
    hospitalName: Optional[str] = ""
    doctorPhone: Optional[str] = ""


class MedicationIn(BaseModel):
    id: Optional[str] = None
    name: str = Field(..., min_length=1, max_length=150)
    dosageStrength: str = Field(default="", max_length=80)
    dosageInstructions: str = Field(default="", max_length=500)
    scheduleType: str = Field(default="daily", max_length=40)
    timeSlots: List[str] = []
    currentStock: int = 0
    expectedDailyConsumption: float = 1.0
    notes: Optional[str] = ""
    nfcTagId: Optional[str] = None
    isPRN: bool = False


class VaultBackupIn(BaseModel):
    payload: Dict[str, Any]


@router.get("/full")
def get_full_vault(current_user: Dict[str, Any] = Depends(get_current_user_dep)):
    """Returns the complete, decrypted relational vault for the authenticated user."""
    init_vault_db()
    conn = sqlite3.connect(get_db_path())
    try:
        return _read_full_vault_for_user(conn, current_user)
    finally:
        conn.close()


@router.put("/full")
async def save_full_vault(
    body: VaultSaveIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    """
    Atomically saves the user's complete vault to relational SQLite tables,
    updates the encrypted sync room snapshot, and broadcasts live updates to paired devices.
    """
    init_vault_db()
    user_id = current_user["id"]
    room_code = current_user["syncRoomCode"]
    device_id = body.deviceId or current_user.get("deviceId") or "dev-web"

    conn = sqlite3.connect(get_db_path())
    try:
        new_version, now_iso = _write_full_vault_for_user(conn, user_id, body.snapshot, device_id)

        event_payload = dict(body.event) if body.event else {"eventId": f"evt-{uuid.uuid4().hex[:8]}", "type": "state_sync"}
        event_payload.setdefault("deviceId", device_id)
        event_payload.setdefault("deviceLabel", body.deviceLabel)
        event_payload.setdefault("syncedAt", now_iso)

        # Persist encrypted snapshot in sync_rooms for cross-device SSE/polling parity
        enc_snapshot = security.encrypt_text(json.dumps(body.snapshot), aad=room_code)
        c = conn.cursor()
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS sync_rooms (
                room_code TEXT PRIMARY KEY,
                version INTEGER NOT NULL DEFAULT 1,
                snapshot_json TEXT NOT NULL,
                last_event_json TEXT,
                updated_at TEXT NOT NULL,
                updated_by TEXT
            )
            """
        )
        c.execute("SELECT version FROM sync_rooms WHERE room_code = ?", (room_code,))
        sr_row = c.fetchone()
        sync_version = max(new_version, (sr_row[0] + 1) if sr_row else 1)
        c.execute(
            """
            INSERT INTO sync_rooms (room_code, version, snapshot_json, last_event_json, updated_at, updated_by)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(room_code) DO UPDATE SET
                version = excluded.version,
                snapshot_json = excluded.snapshot_json,
                last_event_json = excluded.last_event_json,
                updated_at = excluded.updated_at,
                updated_by = excluded.updated_by
            """,
            (room_code, sync_version, enc_snapshot, json.dumps(event_payload), now_iso, device_id),
        )
        conn.commit()
    finally:
        conn.close()

    kv_url, _ = _kv_credentials()
    if kv_url:
        try:
            await _kv_set_room(
                room_code,
                {
                    "version": sync_version,
                    "snapshot": body.snapshot,
                    "lastEvent": event_payload,
                    "updatedAt": now_iso,
                    "updatedBy": device_id,
                },
            )
        except Exception:
            pass

    await _broadcast_room_update(
        room_code,
        {
            "type": "sync_update",
            "roomCode": room_code,
            "version": sync_version,
            "snapshot": body.snapshot,
            "lastEvent": event_payload,
            "updatedAt": now_iso,
            "updatedBy": device_id,
        },
    )

    return {
        "success": True,
        "version": sync_version,
        "updatedAt": now_iso,
    }


@router.put("/profile")
def update_user_profile(
    body: ProfileUpdateIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    now_iso = _now_iso()
    conn = sqlite3.connect(get_db_path())
    try:
        c = conn.cursor()
        c.execute("SELECT created_at FROM user_profiles WHERE user_id = ?", (user_id,))
        row = c.fetchone()
        created_at = row[0] if row else now_iso

        c.execute(
            """
            INSERT INTO user_profiles (
                user_id, profile_id, full_name, age, date_of_birth, blood_group,
                allergies_enc, medical_conditions_enc, emergency_contact_enc,
                doctor_name, hospital_name, doctor_phone, onboarded, demo_profile_type,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                full_name = excluded.full_name,
                age = excluded.age,
                date_of_birth = excluded.date_of_birth,
                blood_group = excluded.blood_group,
                allergies_enc = excluded.allergies_enc,
                medical_conditions_enc = excluded.medical_conditions_enc,
                emergency_contact_enc = excluded.emergency_contact_enc,
                doctor_name = excluded.doctor_name,
                hospital_name = excluded.hospital_name,
                doctor_phone = excluded.doctor_phone,
                updated_at = excluded.updated_at
            """,
            (
                user_id,
                body.id or user_id,
                body.fullName.strip(),
                body.age,
                body.dateOfBirth or "",
                body.bloodGroup or "",
                _enc(body.allergies or "", user_id),
                _enc(body.medicalConditions or "", user_id),
                _enc(body.emergencyContact or "", user_id),
                body.doctorName or "",
                body.hospitalName or "",
                body.doctorPhone or "",
                created_at,
                now_iso,
            ),
        )
        c.execute(
            "UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?",
            (body.fullName.strip(), now_iso, user_id),
        )
        conn.commit()
    finally:
        conn.close()
    return {"success": True, "updatedAt": now_iso}


@router.post("/medications")
def create_medication(
    body: MedicationIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    med_id = body.id or f"med-{uuid.uuid4().hex[:10]}"
    now_iso = _now_iso()
    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO medications (
                id, user_id, name, dosage_strength, dosage_instructions,
                schedule_type, time_slots_json, current_stock,
                expected_daily_consumption, notes_enc, nfc_tag_id,
                is_prn, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                med_id,
                user_id,
                body.name,
                body.dosageStrength,
                body.dosageInstructions,
                body.scheduleType,
                json.dumps(body.timeSlots),
                body.currentStock,
                body.expectedDailyConsumption,
                _enc(body.notes or "", user_id),
                body.nfcTagId,
                1 if body.isPRN else 0,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
    finally:
        conn.close()
    return {"success": True, "id": med_id, "updatedAt": now_iso}


@router.put("/medications/{med_id}")
def update_medication(
    med_id: str,
    body: MedicationIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    now_iso = _now_iso()
    conn = sqlite3.connect(get_db_path())
    try:
        cur = conn.execute(
            """
            UPDATE medications
            SET name = ?, dosage_strength = ?, dosage_instructions = ?,
                schedule_type = ?, time_slots_json = ?, current_stock = ?,
                expected_daily_consumption = ?, notes_enc = ?, nfc_tag_id = ?,
                is_prn = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                body.name,
                body.dosageStrength,
                body.dosageInstructions,
                body.scheduleType,
                json.dumps(body.timeSlots),
                body.currentStock,
                body.expectedDailyConsumption,
                _enc(body.notes or "", user_id),
                body.nfcTagId,
                1 if body.isPRN else 0,
                now_iso,
                med_id,
                user_id,
            ),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Medication not found.")
        conn.commit()
    finally:
        conn.close()
    return {"success": True, "id": med_id, "updatedAt": now_iso}


@router.delete("/medications/{med_id}")
def delete_medication(
    med_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    conn = sqlite3.connect(get_db_path())
    try:
        cur = conn.execute(
            "DELETE FROM medications WHERE id = ? AND user_id = ?",
            (med_id, user_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Medication not found.")
        conn.commit()
    finally:
        conn.close()
    return {"success": True, "id": med_id}


@router.get("/documents")
def list_user_documents(current_user: Dict[str, Any] = Depends(get_current_user_dep)):
    init_vault_db()
    user_id = current_user["id"]
    conn = sqlite3.connect(get_db_path())
    try:
        c = conn.cursor()
        c.execute(
            """
            SELECT id, title, category, doctor_name, hospital_name, report_date,
                   notes_enc, original_filename, mime_type, file_size, uploaded_at
            FROM user_documents WHERE user_id = ? ORDER BY uploaded_at DESC
            """,
            (user_id,),
        )
        docs = [
            {
                "id": r[0],
                "title": r[1],
                "category": r[2],
                "doctorName": r[3] or "",
                "hospitalName": r[4] or "",
                "reportDate": r[5] or "",
                "notes": _dec(r[6], user_id) or "",
                "originalFilename": r[7],
                "mimeType": r[8],
                "fileSize": r[9],
                "uploadedAt": r[10],
            }
            for r in c.fetchall()
        ]
        return {"documents": docs}
    finally:
        conn.close()


@router.post("/documents")
async def upload_user_document(
    file: UploadFile = File(...),
    title: str = Form(...),
    category: str = Form("Lab Report"),
    doctorName: str = Form(""),
    hospitalName: str = Form(""),
    reportDate: str = Form(""),
    notes: str = Form(""),
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > MAX_DOCUMENT_BYTES:
        raise HTTPException(status_code=413, detail="Document exceeds 10 MB limit.")

    doc_id = f"doc-{uuid.uuid4().hex[:12]}"
    now_iso = _now_iso()
    enc_blob = security.encrypt_bytes(raw_bytes, aad=user_id.encode("utf-8"))
    safe_name = os.path.basename(file.filename or "report.pdf")[:180]
    mime_type = (file.content_type or "application/octet-stream")[:120]

    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO user_documents (
                id, user_id, title, category, doctor_name, hospital_name, report_date,
                notes_enc, original_filename, mime_type, file_size, encrypted_content, uploaded_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc_id,
                user_id,
                title.strip()[:160],
                category.strip()[:60],
                doctorName.strip()[:120],
                hospitalName.strip()[:120],
                reportDate.strip()[:40],
                _enc(notes.strip(), user_id),
                safe_name,
                mime_type,
                len(raw_bytes),
                enc_blob,
                now_iso,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "success": True,
        "document": {
            "id": doc_id,
            "title": title.strip()[:160],
            "category": category.strip()[:60],
            "doctorName": doctorName.strip()[:120],
            "hospitalName": hospitalName.strip()[:120],
            "reportDate": reportDate.strip()[:40],
            "notes": notes.strip(),
            "originalFilename": safe_name,
            "mimeType": mime_type,
            "fileSize": len(raw_bytes),
            "uploadedAt": now_iso,
        },
    }


@router.get("/documents/{doc_id}/download")
def download_user_document(
    doc_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    conn = sqlite3.connect(get_db_path())
    try:
        c = conn.cursor()
        c.execute(
            """
            SELECT original_filename, mime_type, encrypted_content
            FROM user_documents WHERE id = ? AND user_id = ?
            """,
            (doc_id, user_id),
        )
        row = c.fetchone()
    finally:
        conn.close()

    if not row:
        raise HTTPException(status_code=404, detail="Document not found.")

    plaintext = security.decrypt_bytes(row[2], aad=user_id.encode("utf-8"))
    safe_filename = row[0].replace('"', "")
    return Response(
        content=plaintext,
        media_type=row[1] or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{safe_filename}"'},
    )


@router.delete("/documents/{doc_id}")
def delete_user_document(
    doc_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    conn = sqlite3.connect(get_db_path())
    try:
        cur = conn.execute(
            "DELETE FROM user_documents WHERE id = ? AND user_id = ?",
            (doc_id, user_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Document not found.")
        conn.commit()
    finally:
        conn.close()
    return {"success": True, "id": doc_id}


@router.get("/backups")
def list_vault_backups(current_user: Dict[str, Any] = Depends(get_current_user_dep)):
    init_vault_db()
    user_id = current_user["id"]
    conn = sqlite3.connect(get_db_path())
    try:
        c = conn.cursor()
        c.execute(
            """
            SELECT id, version, uploaded_at
            FROM encrypted_vaults WHERE user_id = ? ORDER BY uploaded_at DESC
            """,
            (user_id,),
        )
        return {
            "backups": [
                {"id": r[0], "version": r[1], "uploadedAt": r[2]}
                for r in c.fetchall()
            ]
        }
    finally:
        conn.close()


@router.post("/backup")
def create_vault_backup(
    data: VaultBackupIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    vault_id = f"vault-{uuid.uuid4().hex[:12]}"
    now_str = _now_iso()
    enc_payload = security.encrypt_text(json.dumps(data.payload), aad=user_id)

    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute(
            "INSERT INTO encrypted_vaults VALUES (?, ?, ?, ?, ?)",
            (
                vault_id,
                user_id,
                enc_payload,
                str(data.payload.get("version", "1.0")),
                now_str,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "success": True,
        "vaultId": vault_id,
        "uploadedAt": now_str,
        "message": "Encrypted vault backup stored securely.",
    }


@router.get("/backups/{vault_id}")
def get_vault_backup(
    vault_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    init_vault_db()
    user_id = current_user["id"]
    conn = sqlite3.connect(get_db_path())
    try:
        c = conn.cursor()
        c.execute(
            "SELECT id, encrypted_payload, version, uploaded_at FROM encrypted_vaults WHERE id = ? AND user_id = ?",
            (vault_id, user_id),
        )
        row = c.fetchone()
    finally:
        conn.close()

    if not row:
        raise HTTPException(status_code=404, detail="Backup not found.")

    raw = security.decrypt_text(row[1], aad=user_id)
    return {
        "id": row[0],
        "payload": json.loads(raw),
        "version": row[2],
        "uploadedAt": row[3],
    }
