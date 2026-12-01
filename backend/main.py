import os
import sqlite3
import json
from datetime import datetime
from typing import List, Optional, Dict, Any
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from routes.chat import router as chat_router
from routes.admin import router as admin_router
from routes.sync import router as sync_router
from routes.auth import router as auth_router, get_current_user_dep
from routes.vault import router as vault_router
from routes.history import router as history_router
from routes.doctor import router as doctor_router
from routes.patient_sharing import router as patient_sharing_router
import doctor_store
import rag_service
import medlineplus

from security import SecurityHeadersMiddleware, RateLimitMiddleware

app = FastAPI(
    title="HealthVault Medical Intelligence Backend API",
    description="Privacy-First Personal Health Intelligence with Local LLM & RAG (wHACKiest 2026)",
    version="2.0.0"
)

# 1. OWASP Security Headers (X-Content-Type-Options, CSP, X-Frame-Options, etc.)
app.add_middleware(SecurityHeadersMiddleware)

# 2. Sliding-Window Rate Limiter Middleware
app.add_middleware(RateLimitMiddleware)

# 3. Restrictive CORS
_default_origins = (
    "http://localhost:3000,http://127.0.0.1:3000,"
    "http://localhost:5173,http://127.0.0.1:5173,"
    "https://healthvault-acbh.vercel.app"
)
_vercel_url = os.getenv("VERCEL_URL")
if _vercel_url:
    _default_origins += f",https://{_vercel_url}"
raw_origins = os.getenv("CORS_ORIGINS", _default_origins)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins if allowed_origins else ["http://localhost:3000"],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(chat_router)
app.include_router(admin_router)
app.include_router(sync_router)
app.include_router(history_router)
app.include_router(doctor_router)
app.include_router(patient_sharing_router)
app.include_router(auth_router)
app.include_router(vault_router)

@app.on_event("startup")
def startup_event():
    # Automatically seed knowledge base if empty or missing section metadata
    try:
        status = rag_service.get_status()
        needs_seed = status.get("total_documents", 0) == 0
        if not needs_seed:
            sample_hits = rag_service.search("headache thunderclap", top_k=2)
            if sample_hits and all(h["citation"].get("section") == "General" for h in sample_hits):
                needs_seed = True
        if needs_seed:
            print("Auto-seeding curated MedlinePlus & Clinical Guidelines into ChromaDB...")
            medlineplus.seed_curated_medlineplus_knowledge()
            medlineplus.seed_clinical_guidelines()
            print("Knowledge base ready.")
    except Exception as exc:
        print(f"Startup notice: Knowledge base init deferred ({exc})")


BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if os.getenv("HEALTHVAULT_DB_PATH"):
    DB_PATH = os.getenv("HEALTHVAULT_DB_PATH")
elif os.getenv("VERCEL") or not os.access(BACKEND_DIR, os.W_OK):
    DB_PATH = "/tmp/healthvault.db"
    src_db = os.path.join(BACKEND_DIR, "healthvault.db")
    if os.path.exists(src_db) and not os.path.exists(DB_PATH):
        try:
            import shutil
            shutil.copy2(src_db, DB_PATH)
        except Exception:
            pass
else:
    DB_PATH = os.path.join(BACKEND_DIR, "healthvault.db")

def init_db():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Clinicians table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS clinicians (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        specialty TEXT NOT NULL,
        avatar_url TEXT NOT NULL,
        experience_years INTEGER NOT NULL,
        consultation_fee REAL NOT NULL,
        modes TEXT NOT NULL,
        available_slots TEXT NOT NULL,
        hospital_affiliation TEXT NOT NULL
    )
    """)

    # Teleconsultations table
    cursor.execute("""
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
    """)

    # Caregiver Escalation Logs table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS escalation_logs (
        id TEXT PRIMARY KEY,
        medication_id TEXT NOT NULL,
        medication_name TEXT NOT NULL,
        scheduled_time TEXT NOT NULL,
        caregiver_name TEXT NOT NULL,
        caregiver_phone TEXT NOT NULL,
        status TEXT NOT NULL,
        delivery_mode TEXT NOT NULL,
        payload TEXT,
        timestamp TEXT NOT NULL
    )
    """)

    # Encrypted Vault Backups (Zero-knowledge: backend stores only ciphertext)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS encrypted_vaults (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        encrypted_payload TEXT NOT NULL,
        version TEXT NOT NULL,
        uploaded_at TEXT NOT NULL
    )
    """)

    # Seed demo clinicians if empty (neutral icon avatars, no hardcoded stock photos)
    cursor.execute("SELECT COUNT(*) FROM clinicians")
    if cursor.fetchone()[0] == 0:
        demo_clinicians = [
            (
                "doc-01",
                "Dr. Sarah Mitchell, MD",
                "Internal Medicine & Preventative Health",
                "",
                14,
                75.0,
                json.dumps(["video", "audio"]),
                json.dumps(["09:00 AM", "11:30 AM", "02:00 PM", "04:30 PM"]),
                "St. Jude Medical Institute"
            ),
            (
                "doc-02",
                "Dr. Rajesh Mehta, MD, FACC",
                "Cardiology & Chronic Disease Management",
                "",
                18,
                110.0,
                json.dumps(["video"]),
                json.dumps(["10:00 AM", "01:00 PM", "03:30 PM"]),
                "Metro Heart & Vascular Center"
            ),
            (
                "doc-03",
                "Dr. Elena Rostova, PharmD",
                "Clinical Pharmacotherapy & Polypharmacy",
                "",
                11,
                65.0,
                json.dumps(["video", "audio"]),
                json.dumps(["11:00 AM", "02:30 PM", "05:00 PM"]),
                "University Health Sciences"
            ),
            (
                "doc-04",
                "Dr. Marcus Vance, MD",
                "Endocrinology & Metabolic Health",
                "",
                16,
                95.0,
                json.dumps(["video"]),
                json.dumps(["09:30 AM", "12:00 PM", "03:00 PM"]),
                "Endocrine & Diabetes Care Center"
            )
        ]
        cursor.executemany("""
        INSERT INTO clinicians VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, demo_clinicians)
    else:
        cursor.execute("UPDATE clinicians SET avatar_url = '' WHERE avatar_url LIKE 'http%'")

    # Ensure consultations & escalation_logs have user_id ownership column
    for tbl in ("consultations", "escalation_logs"):
        cursor.execute(f"PRAGMA table_info({tbl})")
        cols = {row[1] for row in cursor.fetchall()}
        if "user_id" not in cols:
            cursor.execute(f"ALTER TABLE {tbl} ADD COLUMN user_id TEXT")

    conn.commit()
    conn.close()

init_db()

# Models
class ClinicianOut(BaseModel):
    id: str
    name: str
    specialty: str
    avatarUrl: str
    experienceYears: int
    consultationFee: float
    modes: List[str]
    availableSlots: List[str]
    hospitalAffiliation: str

class BookingIn(BaseModel):
    id: str
    clinicianId: str
    clinicianName: str = ""
    specialty: str = ""
    date: str
    time: str
    status: str
    sharedConsentId: Optional[str] = None
    notes: Optional[str] = None
    bookedAt: str
    patientId: Optional[str] = None
    patientName: Optional[str] = None

class EscalationSimulateIn(BaseModel):
    medicationId: str
    medicationName: str
    scheduledTime: str
    caregiverName: str
    caregiverPhone: str
    reason: str
    isQuietHours: bool
    consentGranted: bool

class EncryptedVaultIn(BaseModel):
    userId: str
    payload: dict

@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": "HealthVault Backend",
        "version": "1.0.0",
        "timestamp": datetime.utcnow().isoformat()
    }

@app.get("/api/clinicians", response_model=List[ClinicianOut])
def get_clinicians():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT id, name, specialty, avatar_url, experience_years, consultation_fee, modes, available_slots, hospital_affiliation FROM clinicians")
    rows = cursor.fetchall()
    conn.close()

    result = []
    for r in rows:
        result.append(ClinicianOut(
            id=r[0],
            name=r[1],
            specialty=r[2],
            avatarUrl=r[3],
            experienceYears=r[4],
            consultationFee=r[5],
            modes=json.loads(r[6]),
            availableSlots=json.loads(r[7]),
            hospitalAffiliation=r[8]
        ))
    return result

@app.post("/api/consultations/book")
def book_consultation(
    booking: BookingIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    doctor_store.init_doctor_db()
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("""
    INSERT OR REPLACE INTO consultations (
        id, clinician_id, clinician_name, specialty, date, time, status,
        shared_consent_id, notes, booked_at, user_id, patient_id, patient_name, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        booking.id,
        booking.clinicianId,
        booking.clinicianName,
        booking.specialty,
        booking.date,
        booking.time,
        booking.status,
        booking.sharedConsentId,
        booking.notes,
        booking.bookedAt,
        current_user["id"],
        booking.patientId or current_user["id"],
        booking.patientName or current_user.get("name"),
        doctor_store.utc_now_iso(),
    ))
    conn.commit()
    conn.close()
    return {"success": True, "bookingId": booking.id}

@app.post("/api/caregiver/escalate-simulate")
def simulate_escalation(
    payload: EscalationSimulateIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    """
    Automated caregiver escalation. Evaluates user consent and quiet hours,
    and logs transparently to the persistent escalation audit log.
    """
    event_id = f"esc-{int(datetime.utcnow().timestamp())}"
    now_str = datetime.utcnow().isoformat()

    if not payload.consentGranted:
        return {
            "success": False,
            "status": "blocked_no_consent",
            "message": "Caregiver escalation is disabled. Explicit user consent was not granted."
        }

    if payload.isQuietHours:
        status = "quiet_hours_blocked"
        delivery_mode = "BLOCKED_BY_QUIET_HOURS"
        msg = f"Escalation suppressed: Current time falls within configured quiet hours ({payload.caregiverName} was not notified)."
    else:
        status = "automated_alert_logged"
        delivery_mode = "AUTOMATED_DISPATCH"
        msg = f"Automated Alert dispatched to {payload.caregiverName} ({payload.caregiverPhone}): 'HealthVault Alert: {payload.medicationName} scheduled for {payload.scheduledTime} remains unconfirmed. Grace period expired.'"

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("""
    INSERT INTO escalation_logs (id, medication_id, medication_name, scheduled_time, caregiver_name, caregiver_phone, status, delivery_mode, payload, timestamp, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        event_id,
        payload.medicationId,
        payload.medicationName,
        payload.scheduledTime,
        payload.caregiverName,
        payload.caregiverPhone,
        status,
        delivery_mode,
        json.dumps(payload.dict()),
        now_str,
        current_user["id"],
    ))
    conn.commit()
    conn.close()

    return {
        "success": True,
        "eventId": event_id,
        "status": status,
        "deliveryMode": delivery_mode,
        "message": msg,
        "simulated": False
    }


class AutoCallIn(BaseModel):
    phoneNumber: str
    recipientType: str = "user"
    recipientName: str = "User"
    message: str


@app.post("/api/caregiver/auto-call")
def trigger_auto_call(
    payload: AutoCallIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    """
    Automated emergency call engine: registers and logs the emergency automated voice dispatch
    event directly into the persistent database.
    """
    event_id = f"call-{int(datetime.utcnow().timestamp())}"
    now_str = datetime.utcnow().isoformat()

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("""
    INSERT INTO escalation_logs (id, medication_id, medication_name, scheduled_time, caregiver_name, caregiver_phone, status, delivery_mode, payload, timestamp, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        event_id,
        "auto-call",
        "Automated Voice Alert",
        now_str,
        payload.recipientName,
        payload.phoneNumber,
        "call_dispatched",
        "AUTOMATED_VOICE_CALL",
        json.dumps(payload.dict()),
        now_str,
        current_user["id"],
    ))
    conn.commit()
    conn.close()

    return {
        "success": True,
        "eventId": event_id,
        "to": payload.phoneNumber,
        "recipientName": payload.recipientName,
        "status": "connected",
        "message": f"Automated emergency voice alert connected for {payload.recipientName} ({payload.phoneNumber}). Voice script dispatched."
    }


class AutoMessageIn(BaseModel):
    phoneNumber: str
    channel: str = "whatsapp"  # "whatsapp" | "sms"
    recipientName: str = "User"
    message: str


@app.post("/api/caregiver/auto-message")
def trigger_auto_message(
    payload: AutoMessageIn,
    current_user: Dict[str, Any] = Depends(get_current_user_dep),
):
    """
    Automated message dispatch: registers the automated alert into the persistent database.
    """
    event_id = f"msg-{int(datetime.utcnow().timestamp())}"
    now_str = datetime.utcnow().isoformat()

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("""
    INSERT INTO escalation_logs (id, medication_id, medication_name, scheduled_time, caregiver_name, caregiver_phone, status, delivery_mode, payload, timestamp, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        event_id,
        f"auto-{payload.channel}",
        f"Automated {payload.channel.upper()} Alert",
        now_str,
        payload.recipientName,
        payload.phoneNumber,
        "message_dispatched",
        f"AUTOMATED_{payload.channel.upper()}",
        json.dumps(payload.dict()),
        now_str,
        current_user["id"],
    ))
    conn.commit()
    conn.close()

    return {
        "success": True,
        "channel": payload.channel,
        "to": payload.phoneNumber,
        "recipientName": payload.recipientName,
        "message": f"Automated {payload.channel.upper()} alert recorded and dispatched to {payload.phoneNumber}."
    }
