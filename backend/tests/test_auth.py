"""
Authentication & 2-Device Account Sync Tests
Tests:
1. Registration, login, password validation
2. Same account logged in on 2 devices shares syncRoomCode & tracks both activeDevices
3. Pushing state from Device 1 and pulling from Device 2 via account syncRoomCode
4. Google Dev Sign-In across 2 devices + /api/auth/config
5. Single-device logout preserves other device session
"""

import os
import sys
import uuid
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app

client = TestClient(app)


def test_register_and_two_device_login_sync():
    email = f"syncuser-{uuid.uuid4().hex[:8]}@example.com"
    password = "SecurePassword123"

    # Device 1 registers
    reg_resp = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": password,
            "fullName": "Ananya Sharma",
            "deviceId": "dev-mac-test-1",
            "deviceLabel": "Mac",
        },
    )
    assert reg_resp.status_code == 200
    reg_data = reg_resp.json()
    assert reg_data["user"]["email"] == email
    room_code = reg_data["user"]["syncRoomCode"]
    assert room_code.startswith("HVU-")
    token1 = reg_data["token"]
    assert len(reg_data["activeDevices"]) == 1

    # Device 1 pushes a medication snapshot to the account sync room
    push_resp = client.post(
        f"/api/sync/room/{room_code}",
        json={
            "deviceId": "dev-mac-test-1",
            "deviceLabel": "Mac",
            "snapshot": {
                "userProfile": [{"id": reg_data["user"]["id"], "fullName": "Ananya Sharma"}],
                "medications": [{"id": "med-1", "name": "Vitamin D3", "currentStock": 30}],
                "doseEvents": [],
            },
            "event": {"eventId": "evt-1", "type": "state_sync"},
        },
    )
    assert push_resp.status_code == 200

    # Device 2 logs in with the same credentials
    login_resp = client.post(
        "/api/auth/login",
        json={
            "email": email,
            "password": password,
            "deviceId": "dev-phone-test-2",
            "deviceLabel": "iPhone",
        },
    )
    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert login_data["user"]["syncRoomCode"] == room_code
    token2 = login_data["token"]
    device_ids = {d["deviceId"] for d in login_data["activeDevices"]}
    assert device_ids == {"dev-mac-test-1", "dev-phone-test-2"}

    # Device 2 pulls the synced snapshot using the account's syncRoomCode
    pull_resp = client.get(f"/api/sync/room/{room_code}")
    assert pull_resp.status_code == 200
    pull_data = pull_resp.json()
    assert pull_data["exists"] is True
    assert pull_data["snapshot"]["medications"][0]["name"] == "Vitamin D3"

    # Device 1 logs out; Device 2 stays authenticated
    logout_resp = client.post(
        "/api/auth/logout",
        headers={"Authorization": f"Bearer {token1}"},
    )
    assert logout_resp.status_code == 200

    me1 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token1}"})
    assert me1.status_code == 401

    me2 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token2}"})
    assert me2.status_code == 200
    assert len(me2.json()["activeDevices"]) == 1


def test_google_dev_login_two_devices():
    cfg_resp = client.get("/api/auth/config")
    assert cfg_resp.status_code == 200
    assert "googleEnabled" in cfg_resp.json()

    g_email = f"googleuser-{uuid.uuid4().hex[:8]}@gmail.com"
    r1 = client.post(
        "/api/auth/google",
        json={
            "devEmail": g_email,
            "devName": "Google Test User",
            "deviceId": "dev-g-1",
            "deviceLabel": "Mac",
        },
    )
    assert r1.status_code == 200
    room1 = r1.json()["user"]["syncRoomCode"]

    r2 = client.post(
        "/api/auth/google",
        json={
            "devEmail": g_email,
            "deviceId": "dev-g-2",
            "deviceLabel": "Android Phone",
        },
    )
    assert r2.status_code == 200
    assert r2.json()["user"]["syncRoomCode"] == room1
    assert len(r2.json()["activeDevices"]) == 2
