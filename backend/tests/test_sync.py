"""
Cross-device Sync API Tests (Phone <-> Mac)
Tests:
1. /api/sync/info LAN discovery endpoint
2. Room creation, push, pull, and version increments
3. Incremental polling via ?sinceVersion=N
4. NFC tap event propagation in lastEvent
5. Invalid room code validation
"""

import os
import sys
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app

client = TestClient(app)


def test_sync_info_endpoint():
    resp = client.get("/api/sync/info")
    assert resp.status_code == 200
    data = resp.json()
    assert "lanIps" in data
    assert "serverTime" in data


def test_sync_room_push_and_pull():
    room_code = "HV-TEST1"
    # Push initial snapshot from Mac
    mac_payload = {
        "deviceId": "dev-mac-01",
        "deviceLabel": "Mac",
        "snapshot": {
            "userProfile": [{"id": "u1", "fullName": "Ananya Sharma"}],
            "medications": [{"id": "m1", "name": "Vitamin D3", "currentStock": 24, "nfcTagId": "TAG-123"}],
            "doseEvents": [],
        },
        "event": {
            "eventId": "evt-init-1",
            "type": "state_sync",
        },
    }
    push_resp = client.post(f"/api/sync/room/{room_code}", json=mac_payload)
    assert push_resp.status_code == 200
    push_data = push_resp.json()
    assert push_data["success"] is True
    v1 = push_data["version"]
    assert v1 >= 1

    # Phone polls with no sinceVersion
    pull_resp = client.get(f"/api/sync/room/{room_code}")
    assert pull_resp.status_code == 200
    pull_data = pull_resp.json()
    assert pull_data["exists"] is True
    assert pull_data["changed"] is True
    assert pull_data["version"] == v1
    assert pull_data["snapshot"]["medications"][0]["name"] == "Vitamin D3"

    # Polling with sinceVersion == v1 returns changed=False
    inc_resp = client.get(f"/api/sync/room/{room_code}?sinceVersion={v1}")
    assert inc_resp.status_code == 200
    assert inc_resp.json()["changed"] is False

    # Phone taps NFC card and pushes dose event
    phone_payload = {
        "deviceId": "dev-phone-02",
        "deviceLabel": "Android Phone",
        "snapshot": {
            "userProfile": [{"id": "u1", "fullName": "Ananya Sharma"}],
            "medications": [{"id": "m1", "name": "Vitamin D3", "currentStock": 23, "nfcTagId": "TAG-123"}],
            "doseEvents": [{"id": "dose-1", "medicationId": "m1", "method": "nfc"}],
        },
        "event": {
            "eventId": "evt-nfc-1",
            "type": "nfc_tap",
            "doseEventId": "dose-1",
            "medicationId": "m1",
            "medicationName": "Vitamin D3",
            "remainingStock": 23,
            "method": "nfc",
        },
    }
    tap_resp = client.post(f"/api/sync/room/{room_code.lower()}", json=phone_payload)
    assert tap_resp.status_code == 200
    v2 = tap_resp.json()["version"]
    assert v2 == v1 + 1

    # Mac checks incremental poll since v1 and sees NFC tap from phone
    mac_poll = client.get(f"/api/sync/room/{room_code}?sinceVersion={v1}")
    assert mac_poll.status_code == 200
    mac_data = mac_poll.json()
    assert mac_data["changed"] is True
    assert mac_data["updatedBy"] == "dev-phone-02"
    assert mac_data["lastEvent"]["type"] == "nfc_tap"
    assert mac_data["lastEvent"]["deviceLabel"] == "Android Phone"
    assert mac_data["snapshot"]["medications"][0]["currentStock"] == 23


def test_sync_invalid_room_code():
    resp = client.get("/api/sync/room/x")
    assert resp.status_code == 400
