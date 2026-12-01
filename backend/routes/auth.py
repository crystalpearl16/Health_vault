"""
HealthVault Authentication & Multi-Device Session Router
Supports:
1. Email + Password registration & login (PBKDF2-HMAC-SHA256)
2. Google OAuth Sign-In (Google ID Token / Access Token verification) + Local Dev Google fallback when GOOGLE_CLIENT_ID is unset
3. Account-bound deterministic sync_room_code so logging into 2+ devices with the same account syncs automatically
4. Active device session tracking & heartbeat
"""

import hashlib
import os
import re
import secrets
import sqlite3
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from security import hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SESSION_TTL_DAYS = 30
SYNC_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


def get_db_path() -> str:
    if os.getenv("VERCEL") or not os.access(BACKEND_DIR, os.W_OK):
        return "/tmp/healthvault.db"
    return os.path.join(BACKEND_DIR, "healthvault.db")


def init_auth_db() -> None:
    db_file = get_db_path()
    os.makedirs(os.path.dirname(db_file), exist_ok=True)
    conn = sqlite3.connect(db_file)
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL,
                password_hash TEXT,
                auth_provider TEXT NOT NULL DEFAULT 'local',
                google_sub TEXT UNIQUE,
                avatar_url TEXT,
                sync_room_code TEXT UNIQUE NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                device_id TEXT NOT NULL,
                device_label TEXT NOT NULL,
                created_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            )
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS auth_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


try:
    init_auth_db()
except Exception:
    pass


def _now_iso() -> str:
    return datetime.utcnow().isoformat() + "Z"


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _generate_sync_room_code() -> str:
    part = "".join(SYNC_ALPHABET[secrets.randbelow(len(SYNC_ALPHABET))] for _ in range(8))
    return f"HVU-{part}"


def _normalize_email(raw: str) -> str:
    email = (raw or "").strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    return email


def _get_google_client_id() -> Optional[str]:
    env_val = (os.getenv("GOOGLE_CLIENT_ID") or os.getenv("VITE_GOOGLE_CLIENT_ID") or "").strip()
    if env_val:
        return env_val
    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT value FROM auth_settings WHERE key = 'google_client_id'")
        row = cursor.fetchone()
        if row and row[0].strip():
            return row[0].strip()
    finally:
        conn.close()
    return None


def _user_row_to_dict(row: tuple) -> Dict[str, Any]:
    return {
        "id": row[0],
        "email": row[1],
        "fullName": row[2],
        "authProvider": row[4],
        "avatarUrl": row[6],
        "syncRoomCode": row[7],
        "createdAt": row[8],
    }


def _create_session(
    conn: sqlite3.Connection,
    user_id: str,
    device_id: str,
    device_label: str,
) -> str:
    raw_token = secrets.token_urlsafe(32)
    token_hash = _hash_token(raw_token)
    now = datetime.utcnow()
    now_iso = now.isoformat() + "Z"
    expires_iso = (now + timedelta(days=SESSION_TTL_DAYS)).isoformat() + "Z"

    clean_device_id = (device_id or "dev-unknown").strip()[:128]
    clean_label = (device_label or "Web Browser").strip()[:128]

    cursor = conn.cursor()
    # Clean expired sessions & replace any previous session from the exact same device_id for this user
    cursor.execute("DELETE FROM auth_sessions WHERE expires_at < ?", (now_iso,))
    cursor.execute(
        "DELETE FROM auth_sessions WHERE user_id = ? AND device_id = ?",
        (user_id, clean_device_id),
    )
    cursor.execute(
        """
        INSERT INTO auth_sessions (token_hash, user_id, device_id, device_label, created_at, last_seen_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (token_hash, user_id, clean_device_id, clean_label, now_iso, now_iso, expires_iso),
    )
    return raw_token


def _list_active_devices(
    conn: sqlite3.Connection, user_id: str, current_token_hash: Optional[str] = None
) -> List[Dict[str, Any]]:
    now_iso = _now_iso()
    cursor = conn.cursor()
    cursor.execute(
        """
        SELECT token_hash, device_id, device_label, created_at, last_seen_at
        FROM auth_sessions
        WHERE user_id = ? AND expires_at >= ?
        ORDER BY last_seen_at DESC
        """,
        (user_id, now_iso),
    )
    devices: List[Dict[str, Any]] = []
    for row in cursor.fetchall():
        devices.append(
            {
                "deviceId": row[1],
                "deviceLabel": row[2],
                "connectedAt": row[3],
                "lastSeenAt": row[4],
                "isCurrent": bool(current_token_hash and row[0] == current_token_hash),
            }
        )
    return devices


def _extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required.")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Invalid authorization token.")
    return token


def _resolve_session(conn: sqlite3.Connection, raw_token: str) -> tuple[Dict[str, Any], str, str]:
    token_hash = _hash_token(raw_token)
    now_iso = _now_iso()
    cursor = conn.cursor()
    cursor.execute(
        """
        SELECT s.user_id, s.device_id, s.expires_at,
               u.id, u.email, u.full_name, u.password_hash, u.auth_provider, u.google_sub, u.avatar_url, u.sync_room_code, u.created_at
        FROM auth_sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (token_hash,),
    )
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Session expired or invalid. Please sign in again.")
    if row[2] < now_iso:
        cursor.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash,))
        conn.commit()
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")

    cursor.execute(
        "UPDATE auth_sessions SET last_seen_at = ? WHERE token_hash = ?",
        (now_iso, token_hash),
    )
    user_dict = _user_row_to_dict(row[3:])
    return user_dict, token_hash, row[1]


class RegisterIn(BaseModel):
    email: str
    password: str = Field(..., min_length=6, max_length=128)
    fullName: str = Field(..., min_length=1, max_length=120)
    deviceId: str = Field(default="dev-web", max_length=128)
    deviceLabel: str = Field(default="Web Browser", max_length=128)


class LoginIn(BaseModel):
    email: str
    password: str = Field(..., min_length=1, max_length=128)
    deviceId: str = Field(default="dev-web", max_length=128)
    deviceLabel: str = Field(default="Web Browser", max_length=128)


class GoogleAuthIn(BaseModel):
    idToken: Optional[str] = None
    accessToken: Optional[str] = None
    devEmail: Optional[str] = None
    devName: Optional[str] = None
    deviceId: str = Field(default="dev-web", max_length=128)
    deviceLabel: str = Field(default="Web Browser", max_length=128)


class GoogleConfigIn(BaseModel):
    googleClientId: str = Field(..., max_length=256)


class HeartbeatIn(BaseModel):
    deviceLabel: Optional[str] = Field(default=None, max_length=128)


@router.get("/config")
def get_auth_config():
    client_id = _get_google_client_id()
    return {
        "googleClientId": client_id,
        "googleEnabled": bool(client_id),
    }


@router.post("/config/google")
def save_google_client_id(body: GoogleConfigIn):
    client_id = body.googleClientId.strip()
    if client_id and not client_id.endswith(".apps.googleusercontent.com"):
        raise HTTPException(
            status_code=400,
            detail="Google Client ID should end with .apps.googleusercontent.com",
        )
    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        if client_id:
            cursor.execute(
                """
                INSERT INTO auth_settings (key, value, updated_at)
                VALUES ('google_client_id', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (client_id, _now_iso()),
            )
        else:
            cursor.execute("DELETE FROM auth_settings WHERE key = 'google_client_id'")
        conn.commit()
    finally:
        conn.close()
    return {"success": True, "googleClientId": client_id or None, "googleEnabled": bool(client_id)}


@router.post("/register")
def register_user(body: RegisterIn):
    email = _normalize_email(body.email)
    full_name = body.fullName.strip()
    if not full_name:
        raise HTTPException(status_code=400, detail="Full name is required.")

    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM users WHERE email = ?", (email,))
        if cursor.fetchone():
            raise HTTPException(
                status_code=409,
                detail="An account with this email already exists. Please sign in instead.",
            )

        user_id = f"usr-{uuid.uuid4().hex[:12]}"
        sync_room_code = _generate_sync_room_code()
        now_iso = _now_iso()
        pw_hash = hash_password(body.password)

        cursor.execute(
            """
            INSERT INTO users (id, email, full_name, password_hash, auth_provider, google_sub, avatar_url, sync_room_code, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'local', NULL, NULL, ?, ?, ?)
            """,
            (user_id, email, full_name, pw_hash, sync_room_code, now_iso, now_iso),
        )

        token = _create_session(conn, user_id, body.deviceId, body.deviceLabel)
        conn.commit()

        cursor.execute("SELECT * FROM users WHERE id = ?", (user_id,))
        user_dict = _user_row_to_dict(cursor.fetchone())
        devices = _list_active_devices(conn, user_id, _hash_token(token))
    finally:
        conn.close()

    return {"token": token, "user": user_dict, "activeDevices": devices}


@router.post("/login")
def login_user(body: LoginIn):
    email = _normalize_email(body.email)
    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=401, detail="Invalid email or password.")

        stored_hash = row[3]
        if not stored_hash:
            raise HTTPException(
                status_code=401,
                detail="This account uses Google Sign-In. Please click 'Continue with Google'.",
            )

        if not verify_password(body.password, stored_hash):
            raise HTTPException(status_code=401, detail="Invalid email or password.")

        user_id = row[0]
        token = _create_session(conn, user_id, body.deviceId, body.deviceLabel)
        conn.commit()

        user_dict = _user_row_to_dict(row)
        devices = _list_active_devices(conn, user_id, _hash_token(token))
    finally:
        conn.close()

    return {"token": token, "user": user_dict, "activeDevices": devices}


@router.post("/google")
async def login_with_google(body: GoogleAuthIn):
    configured_client_id = _get_google_client_id()
    google_sub: Optional[str] = None
    email: Optional[str] = None
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None
    provider_label = "google"

    if body.idToken:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": body.idToken},
            )
        if resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid or expired Google ID token.")
        info = resp.json()
        if configured_client_id and info.get("aud") != configured_client_id:
            raise HTTPException(status_code=401, detail="Google token audience mismatch.")
        verified = str(info.get("email_verified", "")).lower() == "true"
        if not verified or not info.get("email") or not info.get("sub"):
            raise HTTPException(status_code=401, detail="Google account email is not verified.")
        google_sub = str(info["sub"])
        email = _normalize_email(info["email"])
        full_name = (info.get("name") or email.split("@")[0]).strip()
        avatar_url = info.get("picture")
    elif body.accessToken:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {body.accessToken}"},
            )
        if resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid or expired Google access token.")
        info = resp.json()
        if not info.get("email_verified") or not info.get("email") or not info.get("sub"):
            raise HTTPException(status_code=401, detail="Google account email is not verified.")
        google_sub = str(info["sub"])
        email = _normalize_email(info["email"])
        full_name = (info.get("name") or email.split("@")[0]).strip()
        avatar_url = info.get("picture")
    elif body.devEmail:
        if configured_client_id:
            raise HTTPException(
                status_code=400,
                detail="Google OAuth Client ID is active. Please use the Google Sign-In button.",
            )
        email = _normalize_email(body.devEmail)
        full_name = (body.devName or email.split("@")[0].replace(".", " ").title()).strip()
        provider_label = "google_dev"
    else:
        raise HTTPException(status_code=400, detail="Google credential is required.")

    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        row = None
        if google_sub:
            cursor.execute("SELECT * FROM users WHERE google_sub = ?", (google_sub,))
            row = cursor.fetchone()
        if not row:
            cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
            row = cursor.fetchone()

        now_iso = _now_iso()
        if row:
            user_id = row[0]
            existing_provider = row[4]
            new_provider = (
                "local+google"
                if existing_provider == "local" and google_sub
                else (provider_label if google_sub else existing_provider)
            )
            cursor.execute(
                """
                UPDATE users
                SET google_sub = COALESCE(google_sub, ?),
                    avatar_url = COALESCE(?, avatar_url),
                    full_name = CASE WHEN full_name = '' THEN ? ELSE full_name END,
                    auth_provider = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (google_sub, avatar_url, full_name, new_provider, now_iso, user_id),
            )
        else:
            user_id = f"usr-{uuid.uuid4().hex[:12]}"
            sync_room_code = _generate_sync_room_code()
            cursor.execute(
                """
                INSERT INTO users (id, email, full_name, password_hash, auth_provider, google_sub, avatar_url, sync_room_code, created_at, updated_at)
                VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    email,
                    full_name,
                    provider_label,
                    google_sub,
                    avatar_url,
                    sync_room_code,
                    now_iso,
                    now_iso,
                ),
            )

        token = _create_session(conn, user_id, body.deviceId, body.deviceLabel)
        conn.commit()

        cursor.execute("SELECT * FROM users WHERE id = ?", (user_id,))
        user_dict = _user_row_to_dict(cursor.fetchone())
        devices = _list_active_devices(conn, user_id, _hash_token(token))
    finally:
        conn.close()

    return {
        "token": token,
        "user": user_dict,
        "activeDevices": devices,
        "isDevGoogle": provider_label == "google_dev",
    }


@router.get("/me")
def get_current_user(authorization: Optional[str] = Header(default=None)):
    raw_token = _extract_bearer_token(authorization)
    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        user_dict, token_hash, _ = _resolve_session(conn, raw_token)
        conn.commit()
        devices = _list_active_devices(conn, user_dict["id"], token_hash)
    finally:
        conn.close()
    return {"user": user_dict, "activeDevices": devices}


@router.post("/heartbeat")
def session_heartbeat(
    body: Optional[HeartbeatIn] = None,
    authorization: Optional[str] = Header(default=None),
):
    raw_token = _extract_bearer_token(authorization)
    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        user_dict, token_hash, _ = _resolve_session(conn, raw_token)
        if body and body.deviceLabel:
            conn.execute(
                "UPDATE auth_sessions SET device_label = ? WHERE token_hash = ?",
                (body.deviceLabel.strip()[:128], token_hash),
            )
        conn.commit()
        devices = _list_active_devices(conn, user_dict["id"], token_hash)
    finally:
        conn.close()
    return {"ok": True, "activeDevices": devices}


@router.post("/logout")
def logout_current_device(authorization: Optional[str] = Header(default=None)):
    raw_token = _extract_bearer_token(authorization)
    token_hash = _hash_token(raw_token)
    init_auth_db()
    conn = sqlite3.connect(get_db_path())
    try:
        conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash,))
        conn.commit()
    finally:
        conn.close()
    return {"success": True}
