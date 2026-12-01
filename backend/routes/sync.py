"""
Cross-Device Real-Time Sync Router (Phone <-> Mac)
Provides:
1. Room-based account snapshot synchronization (SQLite locally, optional Upstash/Vercel KV in serverless)
2. Real-time Server-Sent Events (SSE) stream for instant NFC tap & dose reflection
3. Lightweight incremental polling fallback (sinceVersion) for serverless/proxy environments
4. Local LAN IP discovery to generate instant QR pairing links on the same Wi-Fi
"""

import asyncio
import json
import os
import re
import socket
import sqlite3
import time
from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, Optional, Set

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from routes.auth import optional_current_user_dep
import security

router = APIRouter(prefix="/api/sync", tags=["Cross-Device Sync"])

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _kv_credentials() -> tuple[Optional[str], Optional[str]]:
    url = os.getenv("KV_REST_API_URL") or os.getenv("UPSTASH_REDIS_REST_URL")
    token = os.getenv("KV_REST_API_TOKEN") or os.getenv("UPSTASH_REDIS_REST_TOKEN")
    if url and token:
        return url.rstrip("/"), token
    return None, None


def get_db_path() -> str:
    override = os.getenv("HEALTHVAULT_DB_PATH")
    if override:
        return override
    if os.getenv("VERCEL") or not os.access(BACKEND_DIR, os.W_OK):
        return "/tmp/healthvault.db"
    return os.path.join(BACKEND_DIR, "healthvault.db")


def init_sync_db() -> None:
    db_file = get_db_path()
    os.makedirs(os.path.dirname(db_file), exist_ok=True)
    conn = sqlite3.connect(db_file)
    try:
        cursor = conn.cursor()
        cursor.execute(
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
        conn.commit()
    finally:
        conn.close()


try:
    init_sync_db()
except Exception:
    pass

# Active SSE subscribers per room: room_code -> set of asyncio.Queue
_room_subscribers: Dict[str, Set[asyncio.Queue]] = defaultdict(set)


def normalize_room_code(raw_code: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_-]", "", (raw_code or "").strip().upper())
    if len(cleaned) < 3 or len(cleaned) > 32:
        raise HTTPException(
            status_code=400,
            detail="Sync code must be 3-32 alphanumeric characters (letters, numbers, '-' or '_').",
        )
    return cleaned


def _detect_lan_ips() -> list[str]:
    ips: list[str] = []
    # Probe default route interface without sending network packets
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.1)
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        sock.close()
        if ip and not ip.startswith("127."):
            ips.append(ip)
    except Exception:
        pass

    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            addr = info[4][0]
            if addr and not addr.startswith("127.") and addr not in ips:
                ips.append(addr)
    except Exception:
        pass

    return ips


class SyncPushIn(BaseModel):
    deviceId: str = Field(..., min_length=1, max_length=128)
    deviceLabel: str = Field(default="Browser Device", max_length=128)
    snapshot: Dict[str, Any]
    event: Optional[Dict[str, Any]] = None


async def _kv_get_room(code: str) -> Optional[Dict[str, Any]]:
    url, token = _kv_credentials()
    if not url or not token:
        return None
    key = f"hv_sync:{code}"
    async with httpx.AsyncClient(timeout=4.0) as client:
        resp = await client.get(
            f"{url}/get/{key}",
            headers={"Authorization": f"Bearer {token}"},
        )
        if resp.status_code != 200:
            return None
        result = resp.json().get("result")
        if not result:
            return None
        return json.loads(result) if isinstance(result, str) else result


async def _kv_set_room(code: str, record: Dict[str, Any]) -> bool:
    url, token = _kv_credentials()
    if not url or not token:
        return False
    key = f"hv_sync:{code}"
    async with httpx.AsyncClient(timeout=4.0) as client:
        resp = await client.post(
            f"{url}/set/{key}",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            json=json.dumps(record),
        )
        return resp.status_code == 200


async def _broadcast_room_update(room_code: str, payload: Dict[str, Any]) -> None:
    subscribers = list(_room_subscribers.get(room_code, set()))
    for queue in subscribers:
        try:
            queue.put_nowait(payload)
        except asyncio.QueueFull:
            try:
                queue.get_nowait()
                queue.put_nowait(payload)
            except Exception:
                pass


@router.get("/info")
def get_sync_info():
    """Returns local LAN IP addresses so Mac can generate a scannable Phone QR link."""
    ips = _detect_lan_ips()
    return {
        "localIp": ips[0] if ips else None,
        "lanIps": ips,
        "serverTime": datetime.utcnow().isoformat() + "Z",
        "serverless": bool(os.getenv("VERCEL")),
    }


def _enforce_room_access(code: str, current_user: Optional[Dict[str, Any]]) -> None:
    """User-bound rooms (HVU-*) require authentication and matching ownership."""
    if code.startswith("HVU-"):
        if not current_user:
            raise HTTPException(status_code=401, detail="Authentication required for user sync room.")
        if current_user.get("syncRoomCode") != code:
            raise HTTPException(status_code=403, detail="Forbidden: You do not own this sync room.")


@router.get("/room/{room_code}")
async def get_sync_room(
    room_code: str,
    sinceVersion: Optional[int] = None,
    current_user: Optional[Dict[str, Any]] = Depends(optional_current_user_dep),
):
    code = normalize_room_code(room_code)
    _enforce_room_access(code, current_user)

    # Try KV store first when configured (for multi-instance Vercel serverless)
    kv_url, _ = _kv_credentials()
    if kv_url:
        try:
            record = await _kv_get_room(code)
            if record:
                version = int(record.get("version", 1))
                if sinceVersion is not None and version <= sinceVersion:
                    return {
                        "exists": True,
                        "changed": False,
                        "roomCode": code,
                        "version": version,
                        "updatedAt": record.get("updatedAt"),
                        "updatedBy": record.get("updatedBy"),
                    }
                return {
                    "exists": True,
                    "changed": True,
                    "roomCode": code,
                    "version": version,
                    "snapshot": record.get("snapshot"),
                    "lastEvent": record.get("lastEvent"),
                    "updatedAt": record.get("updatedAt"),
                    "updatedBy": record.get("updatedBy"),
                }
        except Exception:
            pass

    init_sync_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT version, snapshot_json, last_event_json, updated_at, updated_by FROM sync_rooms WHERE room_code = ?",
            (code,),
        )
        row = cursor.fetchone()
    finally:
        conn.close()

    if not row:
        return {
            "exists": False,
            "changed": False,
            "roomCode": code,
            "version": 0,
        }

    version, snapshot_json, last_event_json, updated_at, updated_by = row

    if sinceVersion is not None and version <= sinceVersion:
        return {
            "exists": True,
            "changed": False,
            "roomCode": code,
            "version": version,
            "updatedAt": updated_at,
            "updatedBy": updated_by,
        }

    decrypted_snapshot = security.decrypt_text(snapshot_json, aad=code)
    return {
        "exists": True,
        "changed": True,
        "roomCode": code,
        "version": version,
        "snapshot": json.loads(decrypted_snapshot),
        "lastEvent": json.loads(last_event_json) if last_event_json else None,
        "updatedAt": updated_at,
        "updatedBy": updated_by,
    }


@router.post("/room/{room_code}")
async def push_sync_room(
    room_code: str,
    body: SyncPushIn,
    current_user: Optional[Dict[str, Any]] = Depends(optional_current_user_dep),
):
    code = normalize_room_code(room_code)
    _enforce_room_access(code, current_user)
    now_iso = datetime.utcnow().isoformat() + "Z"

    event_payload = dict(body.event) if body.event else None
    if event_payload is not None:
        event_payload.setdefault("deviceId", body.deviceId)
        event_payload.setdefault("deviceLabel", body.deviceLabel)
        event_payload.setdefault("syncedAt", now_iso)

    snapshot_str = security.encrypt_text(json.dumps(body.snapshot), aad=code)
    event_str = json.dumps(event_payload) if event_payload is not None else None

    new_version = 1
    kv_url, _ = _kv_credentials()
    if kv_url:
        try:
            existing_kv = await _kv_get_room(code)
            if existing_kv:
                new_version = int(existing_kv.get("version", 0)) + 1
            await _kv_set_room(
                code,
                {
                    "version": new_version,
                    "snapshot": body.snapshot,
                    "lastEvent": event_payload,
                    "updatedAt": now_iso,
                    "updatedBy": body.deviceId,
                },
            )
        except Exception:
            pass

    init_sync_db()
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT version FROM sync_rooms WHERE room_code = ?", (code,))
        existing = cursor.fetchone()
        sqlite_version = (existing[0] + 1) if existing else 1
        if not kv_url:
            new_version = sqlite_version
        else:
            new_version = max(new_version, sqlite_version)

        cursor.execute(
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
            (code, new_version, snapshot_str, event_str, now_iso, body.deviceId),
        )
        conn.commit()
    finally:
        conn.close()

    broadcast_payload = {
        "type": "sync_update",
        "roomCode": code,
        "version": new_version,
        "snapshot": body.snapshot,
        "lastEvent": event_payload,
        "updatedAt": now_iso,
        "updatedBy": body.deviceId,
    }
    await _broadcast_room_update(code, broadcast_payload)

    return {
        "success": True,
        "roomCode": code,
        "version": new_version,
        "updatedAt": now_iso,
    }


@router.get("/room/{room_code}/stream")
async def stream_sync_room(
    room_code: str,
    request: Request,
    current_user: Optional[Dict[str, Any]] = Depends(optional_current_user_dep),
):
    code = normalize_room_code(room_code)
    _enforce_room_access(code, current_user)
    queue: asyncio.Queue = asyncio.Queue(maxsize=32)
    _room_subscribers[code].add(queue)
    is_serverless = bool(os.getenv("VERCEL"))
    started_at = time.monotonic()

    async def event_generator():
        try:
            init_payload = json.dumps(
                {"roomCode": code, "status": "connected", "serverless": is_serverless}
            )
            yield f"event: connected\ndata: {init_payload}\n\n"

            while True:
                if await request.is_disconnected():
                    break
                # End cleanly before Vercel serverless invocation timeout
                if is_serverless and (time.monotonic() - started_at) > 20.0:
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=10.0)
                    yield f"event: sync_update\ndata: {json.dumps(msg)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            _room_subscribers[code].discard(queue)
            if not _room_subscribers[code]:
                _room_subscribers.pop(code, None)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
