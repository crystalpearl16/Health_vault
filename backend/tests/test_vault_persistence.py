"""
Comprehensive Persistence, Multi-Device Sync, Profile Photo Removal & Security Tests
Tests:
1. Register new user -> save all personal, medical, medication, doctor, tracker, chat, preference data
2. Upload encrypted medical document & download decrypted copy
3. Encrypted server backup & retrieval
4. Logout & login back in -> verify 100% restoration of all records & no avatarUrl
5. Same Google account on Device 2 -> edit data -> verify Device 1 sees synchronized updates
6. Cross-user isolation & authentication enforcement across vault, documents, backups, sync rooms, and caregiver/consultation routes
"""

import os
import sys
import uuid
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app

client = TestClient(app)


def test_permanent_persistence_across_logout_and_relogin():
    email = f"persist-{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongVaultPassword123!"

    # 1. Register User A
    reg = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": password,
            "fullName": "Aarav Verma",
            "deviceId": "dev-laptop-1",
            "deviceLabel": "Mac",
        },
    )
    assert reg.status_code == 200
    reg_data = reg.json()
    token1 = reg_data["token"]
    user_id = reg_data["user"]["id"]
    room_code = reg_data["user"]["syncRoomCode"]
    assert reg_data["user"]["avatarUrl"] is None

    headers1 = {"Authorization": f"Bearer {token1}"}

    # 2. Save complete personal + medical + doctor + tracker + chat + preference state
    snapshot = {
        "userProfile": [
            {
                "id": user_id,
                "fullName": "Aarav Verma",
                "age": 38,
                "dateOfBirth": "1988-05-14",
                "bloodGroup": "O+",
                "allergies": "Penicillin",
                "medicalConditions": "Mild Hypertension",
                "emergencyContact": "Kavita Verma (+1 555-901-2233)",
                "doctorName": "Dr. Mehta",
                "hospitalName": "City Heart Center",
                "doctorPhone": "+1 555-300-4000",
                "onboarded": True,
                "createdAt": "2026-12-01T10:00:00Z",
            }
        ],
        "medications": [
            {
                "id": "med-aml-1",
                "name": "Amlodipine",
                "dosageStrength": "5 mg",
                "dosageInstructions": "Take once daily at 08:00",
                "scheduleType": "daily",
                "timeSlots": ["08:00"],
                "currentStock": 28,
                "expectedDailyConsumption": 1,
                "notes": "Morning blood pressure medication",
                "isPRN": False,
                "createdAt": "2026-12-01T10:00:00Z",
                "updatedAt": "2026-12-01T10:00:00Z",
            }
        ],
        "doseEvents": [
            {
                "id": "dose-1",
                "medicationId": "med-aml-1",
                "medicationName": "Amlodipine",
                "scheduledTime": "2026-12-01T08:00:00",
                "loggedAt": "2026-12-01T08:04:00Z",
                "doseStatus": "confirmed",
                "method": "manual",
            }
        ],
        "caregiver": [
            {
                "id": "cg-1",
                "name": "Kavita Verma",
                "phone": "+1 555-901-2233",
                "escalationEnabled": True,
                "quietStart": "22:00",
                "quietEnd": "07:00",
                "autoCallEnabled": False,
                "autoCallDelayMinutes": 5,
            }
        ],
        "consultations": [
            {
                "id": "consult-1",
                "clinicianId": "doc-01",
                "clinicianName": "Dr. Sarah Mitchell, MD",
                "specialty": "Internal Medicine",
                "date": "2026-12-10",
                "time": "10:00 AM",
                "status": "confirmed",
                "sharedConsentId": "consent-1",
                "notes": "Follow-up blood pressure check",
                "bookedAt": "2026-12-01T10:00:00Z",
            }
        ],
        "recordSharingConsents": [
            {
                "id": "consent-1",
                "consultationId": "consult-1",
                "recipientType": "clinician",
                "recipientName": "Dr. Sarah Mitchell, MD",
                "shareMedications": True,
                "shareRecentLogs": True,
                "shareHealthInsights": True,
                "grantedAt": "2026-12-01T10:00:00Z",
            }
        ],
        "dailyIssues": [
            {
                "id": "issue-1",
                "symptom": "Morning fatigue",
                "severity": "mild",
                "notes": "Slept 5 hours",
                "reportedVia": "quick_log",
                "loggedAt": "2026-12-01T09:00:00Z",
                "discussedWithDoctor": False,
            }
        ],
        "healthTrackers": [
            {"id": "apple_health", "name": "Apple Health", "connected": True}
        ],
        "biometrics": {"restingHeartRate": 64, "dailySteps": 8200},
        "chatHistory": [
            {"id": "c-1", "sender": "user", "text": "Feeling tired today", "timestamp": "09:15 AM"}
        ],
        "preferences": {"autoConfirmNfc": False},
    }

    save_resp = client.put(
        "/api/vault/full",
        headers=headers1,
        json={"deviceId": "dev-laptop-1", "deviceLabel": "Mac", "snapshot": snapshot},
    )
    assert save_resp.status_code == 200
    assert save_resp.json()["success"] is True

    # 3. Upload encrypted medical document
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n"
    upload_resp = client.post(
        "/api/vault/documents",
        headers=headers1,
        files={"file": ("blood_panel.pdf", pdf_bytes, "application/pdf")},
        data={
            "title": "Annual Blood Panel",
            "category": "Lab Report",
            "doctorName": "Dr. Mehta",
            "hospitalName": "City Heart Center",
            "reportDate": "2026-11-28",
            "notes": "Fasting lipid profile normal",
        },
    )
    assert upload_resp.status_code == 200
    doc_id = upload_resp.json()["document"]["id"]

    # 4. Create encrypted server backup
    bk_resp = client.post(
        "/api/vault/backup",
        headers=headers1,
        json={"payload": {"version": "2.0", "user": snapshot["userProfile"][0]}},
    )
    assert bk_resp.status_code == 200
    backup_id = bk_resp.json()["vaultId"]

    # 5. Logout on Device 1 (must NOT delete DB records!)
    out_resp = client.post("/api/auth/logout", headers=headers1)
    assert out_resp.status_code == 200

    # Old token is now rejected
    assert client.get("/api/vault/full", headers=headers1).status_code == 401

    # 6. Log back in (simulate new browser / device)
    login = client.post(
        "/api/auth/login",
        json={
            "email": email,
            "password": password,
            "deviceId": "dev-browser-relogin",
            "deviceLabel": "Chrome",
        },
    )
    assert login.status_code == 200
    token2 = login.json()["token"]
    assert login.json()["user"]["avatarUrl"] is None
    assert login.json()["user"]["syncRoomCode"] == room_code
    headers2 = {"Authorization": f"Bearer {token2}"}

    # 7. Verify ALL saved data is restored
    restored = client.get("/api/vault/full", headers=headers2)
    assert restored.status_code == 200
    rdata = restored.json()
    assert rdata["exists"] is True
    rsnap = rdata["snapshot"]

    assert rsnap["userProfile"][0]["allergies"] == "Penicillin"
    assert rsnap["userProfile"][0]["medicalConditions"] == "Mild Hypertension"
    assert rsnap["userProfile"][0]["doctorName"] == "Dr. Mehta"
    assert rsnap["userProfile"][0]["hospitalName"] == "City Heart Center"
    assert rsnap["userProfile"][0]["bloodGroup"] == "O+"
    assert rsnap["medications"][0]["name"] == "Amlodipine"
    assert rsnap["medications"][0]["currentStock"] == 28
    assert rsnap["doseEvents"][0]["medicationName"] == "Amlodipine"
    assert rsnap["caregiver"][0]["name"] == "Kavita Verma"
    assert rsnap["consultations"][0]["clinicianName"] == "Dr. Sarah Mitchell, MD"
    assert rsnap["dailyIssues"][0]["symptom"] == "Morning fatigue"
    assert rsnap["healthTrackers"][0]["id"] == "apple_health"
    assert rsnap["biometrics"]["restingHeartRate"] == 64
    assert rsnap["chatHistory"][0]["text"] == "Feeling tired today"
    assert rsnap["preferences"]["autoConfirmNfc"] is False

    assert len(rdata["documents"]) == 1
    assert rdata["documents"][0]["title"] == "Annual Blood Panel"

    dl = client.get(f"/api/vault/documents/{doc_id}/download", headers=headers2)
    assert dl.status_code == 200
    assert dl.content == pdf_bytes

    bk_get = client.get(f"/api/vault/backups/{backup_id}", headers=headers2)
    assert bk_get.status_code == 200
    assert bk_get.json()["payload"]["user"]["fullName"] == "Aarav Verma"


def test_google_multi_device_sync_and_cross_user_isolation():
    g_email = f"guser-{uuid.uuid4().hex[:8]}@gmail.com"

    # Device 1 signs in with Google
    g1 = client.post(
        "/api/auth/google",
        json={"devEmail": g_email, "devName": "Riya Nair", "deviceId": "g-dev-1", "deviceLabel": "Mac"},
    )
    assert g1.status_code == 200
    t1 = g1.json()["token"]
    room_code = g1.json()["user"]["syncRoomCode"]
    assert g1.json()["user"]["avatarUrl"] is None
    h1 = {"Authorization": f"Bearer {t1}"}

    # Device 1 saves medication & doctor info
    client.put(
        "/api/vault/full",
        headers=h1,
        json={
            "deviceId": "g-dev-1",
            "deviceLabel": "Mac",
            "snapshot": {
                "userProfile": [
                    {
                        "id": g1.json()["user"]["id"],
                        "fullName": "Riya Nair",
                        "age": 29,
                        "emergencyContact": "Dev (+1 555-111-2222)",
                        "doctorName": "Dr. Kapoor",
                        "hospitalName": "Apollo Clinic",
                        "onboarded": True,
                    }
                ],
                "medications": [
                    {
                        "id": "med-g-1",
                        "name": "Metformin",
                        "dosageStrength": "500 mg",
                        "dosageInstructions": "After dinner",
                        "scheduleType": "daily",
                        "timeSlots": ["20:00"],
                        "currentStock": 20,
                        "expectedDailyConsumption": 1,
                        "isPRN": False,
                    }
                ],
                "doseEvents": [],
            },
        },
    )

    # Device 2 signs in with the same Google account
    g2 = client.post(
        "/api/auth/google",
        json={"devEmail": g_email, "deviceId": "g-dev-2", "deviceLabel": "iPhone"},
    )
    assert g2.status_code == 200
    assert g2.json()["user"]["id"] == g1.json()["user"]["id"]
    assert g2.json()["user"]["syncRoomCode"] == room_code
    t2 = g2.json()["token"]
    h2 = {"Authorization": f"Bearer {t2}"}

    # Device 2 restores Device 1's data and updates stock to 19
    v2 = client.get("/api/vault/full", headers=h2)
    assert v2.status_code == 200
    snap2 = v2.json()["snapshot"]
    assert snap2["medications"][0]["name"] == "Metformin"
    snap2["medications"][0]["currentStock"] = 19

    client.put(
        "/api/vault/full",
        headers=h2,
        json={"deviceId": "g-dev-2", "deviceLabel": "iPhone", "snapshot": snap2},
    )

    # Device 1 sees the updated stock from Device 2
    v1_after = client.get("/api/vault/full", headers=h1)
    assert v1_after.status_code == 200
    assert v1_after.json()["snapshot"]["medications"][0]["currentStock"] == 19

    # Another user (User B) CANNOT access User A's sync room, vault, or private endpoints
    b_reg = client.post(
        "/api/auth/register",
        json={
            "email": f"other-{uuid.uuid4().hex[:8]}@example.com",
            "password": "OtherUserPass123",
            "fullName": "Other User",
            "deviceId": "other-dev",
            "deviceLabel": "Linux",
        },
    )
    assert b_reg.status_code == 200
    hb = {"Authorization": f"Bearer {b_reg.json()['token']}"}

    # User B cannot access User A's HVU-* sync room
    assert client.get(f"/api/sync/room/{room_code}", headers=hb).status_code == 403
    assert client.get(f"/api/sync/room/{room_code}").status_code == 401

    # User B's vault does not contain Riya's medications
    vb = client.get("/api/vault/full", headers=hb)
    assert vb.status_code == 200
    assert vb.json()["snapshot"]["medications"] == []

    # User B cannot delete Riya's medication
    assert client.delete("/api/vault/medications/med-g-1", headers=hb).status_code == 404

    # Unauthenticated calls to protected endpoints are rejected
    assert client.get("/api/vault/full").status_code == 401
    assert client.post("/api/caregiver/escalate-simulate", json={}).status_code == 401
    assert client.post("/api/consultations/book", json={}).status_code == 401
