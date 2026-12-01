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

    # Device 1 pushes a medication snapshot to the account sync room (authenticated)
    push_resp = client.post(
        f"/api/sync/room/{room_code}",
        headers={"Authorization": f"Bearer {token1}"},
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

    # Device 2 pulls the synced snapshot using the account's syncRoomCode (authenticated)
    pull_resp = client.get(
        f"/api/sync/room/{room_code}",
        headers={"Authorization": f"Bearer {token2}"},
    )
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


def test_pair_code_and_password_reset_cross_device_login():
    email = f"pairuser-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "InitialPass123",
            "fullName": "Pair User",
            "deviceId": "dev-1",
            "deviceLabel": "Mac",
        },
    )
    assert reg.status_code == 200
    t1 = reg.json()["token"]
    room = reg.json()["user"]["syncRoomCode"]

    # Device 1 generates a 6-digit pairing code
    pair_res = client.post("/api/auth/pair-code", headers={"Authorization": f"Bearer {t1}"})
    assert pair_res.status_code == 200
    code = pair_res.json()["pairCode"]
    assert len(code) == 6

    # Device 2 signs in using the 6-digit pairing code
    p_login = client.post(
        "/api/auth/pair-login",
        json={"pairCode": code, "deviceId": "dev-2", "deviceLabel": "iPhone"},
    )
    assert p_login.status_code == 200
    assert p_login.json()["user"]["syncRoomCode"] == room

    # Password reset works cleanly and logs in
    reset_res = client.post(
        "/api/auth/reset-password",
        json={
            "email": email,
            "newPassword": "UpdatedPass456",
            "deviceId": "dev-3",
            "deviceLabel": "iPad",
        },
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["user"]["syncRoomCode"] == room

    login_res = client.post(
        "/api/auth/login",
        json={"email": email, "password": "UpdatedPass456", "deviceId": "dev-4", "deviceLabel": "Chrome"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["syncRoomCode"] == room
