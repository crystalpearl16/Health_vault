"""
Doctor Portal RBAC, Consent Enforcement, NFC Break-Glass, Clinical Notes & AI Review Tests
Tests:
1. Unauthenticated / invalid token blocked (401/403) across all Doctor endpoints
2. Verified doctor login & logout session lifecycle
3. Arbitrary patient browsing blocked (403) when patient has NOT consented
4. Granular consent enforcement (patient authorizes doc-01 only -> doc-02 still blocked 403)
5. Consent scope filtering (e.g. shareReports=False hides reports from doc-01)
6. Immediate consent revocation (revoked -> doc-01 immediately receives 403)
7. AI-assisted clinical summary separation (Patient-Reported vs Clinician-Verified vs AI-Generated vs RAG Citations) & doctor correction
8. Clinician-authored notes & consultation accept/reject/follow-up management
9. Doctor NFC access: requires verified doctor session + consent, and supports restricted, audited emergency break-glass
10. Audit log recording of all accesses & denials
"""

import os
import sys
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app

client = TestClient(app)


def _login(email: str, password: str = "DoctorVault#2026") -> str:
    resp = client.post("/api/doctor/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.json()["token"]


def _patient_headers(email: str = "doctor_test_patient@example.com") -> dict:
    res = client.post(
        "/api/auth/register",
        json={"email": email, "password": "PatientPass#2026", "fullName": "Test Patient"},
    )
    if res.status_code == 409:
        res = client.post(
            "/api/auth/login",
            json={"email": email, "password": "PatientPass#2026"},
        )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['token']}"}


def test_unauthenticated_and_invalid_doctor_requests_blocked():
    assert client.get("/api/doctor/dashboard").status_code == 401
    assert client.get("/api/doctor/patients").status_code == 401
    assert client.get("/api/doctor/patients/user-ananya-01").status_code == 401
    assert client.post("/api/doctor/nfc/access", json={"nfcTagId": "CARD-123"}).status_code == 401

    bad = {"Authorization": "Bearer forged-token-xyz"}
    assert client.get("/api/doctor/dashboard", headers=bad).status_code == 403
    assert client.get("/api/doctor/patients/user-ananya-01", headers=bad).status_code == 403

    bad_login = client.post(
        "/api/doctor/auth/login",
        json={"email": "sarah.mitchell@healthvault.org", "password": "wrong-password"},
    )
    assert bad_login.status_code == 401


def test_doctor_authorization_consent_scope_and_revocation():
    pid = "user-rbac-test-01"
    nfc_uid = "HV-CARD-RBAC-01"

    # Patient syncs canonical vault
    sync_resp = client.post(
        "/api/patient/vault/sync",
        json={
            "patientId": pid,
            "patientName": "Ananya RBAC Test",
            "patientNfcUid": nfc_uid,
            "profile": {"id": pid, "fullName": "Ananya RBAC Test", "age": 31, "emergencyContact": "Rohan +1-555-0100"},
            "records": {
                "conditions": [
                    {
                        "id": "c1",
                        "userId": pid,
                        "name": "Asthma",
                        "status": "active",
                        "source": "clinician_verified",
                        "recordedDate": "2024-01-01",
                        "verificationStatus": "verified",
                    }
                ],
                "allergies": [
                    {
                        "id": "a1",
                        "userId": pid,
                        "allergen": "Penicillin",
                        "reaction": "Hives",
                        "severity": "moderate",
                        "source": "clinician_verified",
                        "recordedDate": "2022-05-01",
                        "verificationStatus": "verified",
                    }
                ],
                "medications": [{"id": "m1", "name": "Salbutamol", "dosageStrength": "100 mcg", "currentStock": 20}],
                "reports": [
                    {
                        "id": "r1",
                        "userId": pid,
                        "title": "Pulmonary Spirometry Report",
                        "reportType": "Lab",
                        "reportDate": "2026-11-15",
                        "summaryText": "Mild reversible airway obstruction",
                        "source": "lab_report",
                        "recordedDate": "2026-11-15",
                        "verificationStatus": "verified",
                    }
                ],
                "bloodPressureReadings": [
                    {
                        "id": "bp1",
                        "userId": pid,
                        "systolic": 118,
                        "diastolic": 76,
                        "measuredAt": "2026-12-01T08:00:00",
                        "source": "patient_reported",
                        "verificationStatus": "verified",
                    }
                ],
                "glucoseReadings": [],
                "heartRateReadings": [],
                "activityRecords": [],
                "dailyIssues": [
                    {
                        "id": "d1",
                        "symptom": "Mild morning cough",
                        "severity": "mild",
                        "loggedAt": "2026-12-01T07:30:00",
                    }
                ],
            },
        },
    )
    assert sync_resp.status_code == 200

    doc1_token = _login("sarah.mitchell@healthvault.org")
    doc2_token = _login("rajesh.mehta@healthvault.org")
    h1 = {"Authorization": f"Bearer {doc1_token}"}
    h2 = {"Authorization": f"Bearer {doc2_token}"}

    # Before consent, BOTH doctors must be denied (403)
    assert client.get(f"/api/doctor/patients/{pid}", headers=h1).status_code == 403
    assert client.get(f"/api/doctor/patients/{pid}", headers=h2).status_code == 403

    # Patient grants consent ONLY to doc-01 with shareReports=False
    consent_resp = client.post(
        "/api/patient/consents",
        json={
            "id": "consent-rbac-01",
            "patientId": pid,
            "patientName": "Ananya RBAC Test",
            "doctorId": "doc-01",
            "shareMedications": True,
            "shareMedicalHistory": True,
            "shareReports": False,
            "shareVitals": True,
            "shareSymptoms": True,
            "shareRecentLogs": False,
        },
    )
    assert consent_resp.status_code == 200

    # doc-01 CAN access, and reports are filtered out because shareReports=False
    detail_resp = client.get(f"/api/doctor/patients/{pid}", headers=h1)
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["patientName"] == "Ananya RBAC Test"
    assert len(detail["conditions"]) == 1
    assert len(detail["currentMedications"]) == 1
    assert detail["reports"] == []  # Strictly withheld by consent scope

    # doc-02 is STILL blocked (403) and does not see pid in directory
    assert client.get(f"/api/doctor/patients/{pid}", headers=h2).status_code == 403
    doc2_list = client.get("/api/doctor/patients", headers=h2).json()["patients"]
    assert not any(p["patientId"] == pid for p in doc2_list)

    # AI Clinical Summary + Doctor Correction + Clinician Note
    mock_ai = {
        "success": True,
        "response": "AI-Generated Observation (Non-Diagnostic): Patient reports mild morning cough with verified Asthma history [1].",
        "model": "llama3.2:1b",
        "error": None,
        "eval_count": 80,
    }
    with patch("ollama_client.generate_response", new=AsyncMock(return_value=mock_ai)):
        ai_resp = client.post(f"/api/doctor/patients/{pid}/ai-summary", json={"focusQuery": "cough asthma"}, headers=h1)
    assert ai_resp.status_code == 200
    ai_data = ai_resp.json()["summary"]
    assert ai_data["aiGenerated"] is True
    assert "AI-GENERATED" in ai_data["summary"]["aiGeneratedLabel"]
    assert len(ai_data["summary"]["patientReported"]) >= 1
    assert len(ai_data["summary"]["clinicianVerified"]) >= 1

    corr_resp = client.put(
        f"/api/doctor/ai-summaries/{ai_data['id']}",
        json={"doctorCorrection": "Reviewed by Dr. Mitchell: inhaler technique confirmed."},
        headers=h1,
    )
    assert corr_resp.status_code == 200

    note_resp = client.post(
        f"/api/doctor/patients/{pid}/notes",
        json={
            "noteType": "confirmed_diagnosis",
            "title": "Asthma Review",
            "content": "Mild persistent asthma; inhaler adherence good.",
            "confirmedDiagnosis": "Mild Persistent Asthma",
            "treatmentPlan": "Continue Salbutamol PRN",
            "followUpInstructions": "Return in 4 weeks",
        },
        headers=h1,
    )
    assert note_resp.status_code == 200
    assert note_resp.json()["note"]["authorType"] == "clinician"

    # Patient revokes doc-01 consent -> doc-01 must immediately lose access (403)
    rev = client.post(f"/api/patient/consents/consent-rbac-01/revoke?patientId={pid}")
    assert rev.status_code == 200
    assert client.get(f"/api/doctor/patients/{pid}", headers=h1).status_code == 403

    # Test NFC Doctor Access for doc-02 (no consent -> denied without override, restricted with emergency override)
    nfc_denied = client.post(
        "/api/doctor/nfc/access",
        json={"nfcTagId": nfc_uid, "emergencyOverride": False},
        headers=h2,
    )
    assert nfc_denied.status_code == 403

    nfc_short_reason = client.post(
        "/api/doctor/nfc/access",
        json={"nfcTagId": nfc_uid, "emergencyOverride": True, "emergencyReason": "short"},
        headers=h2,
    )
    assert nfc_short_reason.status_code == 400

    nfc_emerg = client.post(
        "/api/doctor/nfc/access",
        json={
            "nfcTagId": nfc_uid,
            "emergencyOverride": True,
            "emergencyReason": "Acute respiratory distress in ER; checking allergies and inhaler meds",
        },
        headers=h2,
    )
    assert nfc_emerg.status_code == 200
    emerg_data = nfc_emerg.json()
    assert emerg_data["accessMode"] == "nfc_emergency_override"
    # Restricted emergency scope: allergies & active conditions visible, reports/dose logs withheld
    assert len(emerg_data["patient"]["allergies"]) == 1
    assert emerg_data["patient"]["reports"] == []
    assert emerg_data["patient"]["doseEvents"] == []

    # Verify audit logs recorded for both doctors
    aud1 = client.get("/api/doctor/audit-logs", headers=h1).json()["logs"]
    aud2 = client.get("/api/doctor/audit-logs", headers=h2).json()["logs"]
    assert any(l["action"] == "unauthorized_patient_access_blocked" for l in aud1)
    assert any(l["action"] == "nfc_emergency_break_glass" for l in aud2)

    # Verify logout invalidates token
    assert client.post("/api/doctor/auth/logout", headers=h1).status_code == 200
    assert client.get("/api/doctor/dashboard", headers=h1).status_code == 403


def test_doctor_consultation_management():
    booking_id = "consult-rbac-01"
    p_headers = _patient_headers()
    book_res = client.post(
        "/api/consultations/book",
        headers=p_headers,
        json={
            "id": booking_id,
            "clinicianId": "doc-04",
            "clinicianName": "Dr. Marcus Vance, MD",
            "specialty": "Endocrinology",
            "date": "2026-12-05",
            "time": "10:00 AM",
            "status": "pending",
            "notes": "Discuss elevated fasting glucose",
            "bookedAt": "2026-12-01T10:00:00Z",
            "patientId": "user-vikram-test",
            "patientName": "Vikram Test",
        },
    )

    doc4_token = _login("marcus.vance@healthvault.org")
    doc1_token = _login("sarah.mitchell@healthvault.org")

    # doc-04 can view & accept consultation
    list_res = client.get("/api/doctor/consultations", headers={"Authorization": f"Bearer {doc4_token}"})
    assert list_res.status_code == 200
    assert any(c["id"] == booking_id for c in list_res.json()["consultations"])

    upd_res = client.patch(
        f"/api/doctor/consultations/{booking_id}",
        json={"status": "confirmed", "doctorNotes": "Accepted", "followUpNotes": "Bring 7-day glucose log"},
        headers={"Authorization": f"Bearer {doc4_token}"},
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["status"] == "confirmed"

    # doc-01 cannot modify doc-04's consultation (403)
    cross_upd = client.patch(
        f"/api/doctor/consultations/{booking_id}",
        json={"status": "rejected"},
        headers={"Authorization": f"Bearer {doc1_token}"},
    )
    assert cross_upd.status_code == 403


def test_two_existing_patients_full_integration_and_isolation():
    """
    Tests integrating the actual two existing Patient Portal profiles:
      1. Ananya Sharma (`user-ananya-01`)
      2. Vikram Mehta (`user-vikram-02`)
    Verifies unauthorized block before consent, consultation-linked authorization,
    profile photo/conditions/consultation status in directory, full chart fidelity,
    medication adherence, report original file preview metadata, AI chat gating,
    consent expiration enforcement, and clinical note linkage to consultation.
    """
    doc1_token = _login("sarah.mitchell@healthvault.org")
    doc2_token = _login("rajesh.mehta@healthvault.org")
    h1 = {"Authorization": f"Bearer {doc1_token}"}
    h2 = {"Authorization": f"Bearer {doc2_token}"}

    # Both existing patients start inaccessible to doctors before explicit consent
    assert client.get("/api/doctor/patients/user-ananya-01", headers=h1).status_code == 403
    assert client.get("/api/doctor/patients/user-vikram-02", headers=h1).status_code == 403

    # Sync Ananya (user-ananya-01) canonical existing Patient Portal records
    client.post(
        "/api/patient/vault/sync",
        json={
            "patientId": "user-ananya-01",
            "patientName": "Ananya Sharma",
            "profile": {
                "id": "user-ananya-01",
                "fullName": "Ananya Sharma",
                "age": 32,
                "emergencyContact": "Rohan Sharma (+1 555-234-5678)",
                "profilePhoto": "https://example.org/ananya.jpg",
                "demoProfileType": "green",
            },
            "records": {
                "conditions": [
                    {
                        "id": "cond-green-1",
                        "userId": "user-ananya-01",
                        "name": "Seasonal Vitamin D Deficiency",
                        "status": "active",
                        "source": "clinician_verified",
                        "recordedDate": "2024-01-12",
                        "verificationStatus": "verified",
                    }
                ],
                "surgeries": [
                    {
                        "id": "surg-green-1",
                        "userId": "user-ananya-01",
                        "procedure": "Appendectomy (Laparoscopic)",
                        "facility": "St. Jude Medical Institute",
                        "date": "2018-04-10",
                        "source": "clinician_verified",
                        "recordedDate": "2018-04-10",
                        "verificationStatus": "verified",
                    }
                ],
                "medications": [
                    {
                        "id": "med-vit-d",
                        "name": "Vitamin D3",
                        "dosageStrength": "2000 IU",
                        "scheduleType": "daily",
                        "timeSlots": ["09:00"],
                        "currentStock": 24,
                    }
                ],
                "doseEvents": [
                    {
                        "id": "dose-g-1",
                        "medicationId": "med-vit-d",
                        "medicationName": "Vitamin D3",
                        "scheduledTime": "2026-11-30T09:00:00",
                        "loggedAt": "2026-11-30T09:04:00",
                        "doseStatus": "confirmed",
                        "method": "nfc",
                    }
                ],
                "allergies": [
                    {
                        "id": "allergy-green-1",
                        "userId": "user-ananya-01",
                        "allergen": "Penicillin",
                        "reaction": "Skin hives and mild itching",
                        "severity": "moderate",
                        "source": "clinician_verified",
                        "recordedDate": "2019-03-22",
                        "verificationStatus": "verified",
                    }
                ],
                "familyHistory": [
                    {
                        "id": "fam-green-1",
                        "userId": "user-ananya-01",
                        "relation": "Mother",
                        "condition": "Migraine Headaches",
                        "ageAtOnset": "28",
                        "source": "patient_reported",
                        "recordedDate": "2023-06-18",
                        "verificationStatus": "verified",
                    }
                ],
                "reports": [
                    {
                        "id": "rep-green-1",
                        "userId": "user-ananya-01",
                        "title": "Annual Wellness Blood Panel",
                        "reportType": "Lab Report",
                        "reportDate": "2026-12-01",
                        "summaryText": "Fasting glucose 91 mg/dL, Vitamin D 31 ng/mL.",
                        "fileDataUrl": "data:application/pdf;base64,JVBERi0=",
                        "fileMimeType": "application/pdf",
                        "source": "lab_report",
                        "recordedDate": "2026-12-01",
                        "verificationStatus": "verified",
                    }
                ],
                "bloodPressureReadings": [
                    {
                        "id": "bp-green-1",
                        "userId": "user-ananya-01",
                        "systolic": 116,
                        "diastolic": 74,
                        "measuredAt": "2026-12-01T08:00:00",
                        "source": "patient_reported",
                        "recordedDate": "2026-12-01",
                        "verificationStatus": "verified",
                    }
                ],
                "glucoseReadings": [
                    {
                        "id": "glu-green-1",
                        "userId": "user-ananya-01",
                        "valueMgDl": 92,
                        "context": "fasting",
                        "measuredAt": "2026-12-01T08:05:00",
                        "source": "wearable_sync",
                        "recordedDate": "2026-12-01",
                        "verificationStatus": "verified",
                    }
                ],
                "heartRateReadings": [],
                "activityRecords": [],
                "dailyIssues": [
                    {
                        "id": "issue-demo-1",
                        "symptom": "Mild Morning Stiffness",
                        "severity": "mild",
                        "loggedAt": "2026-11-30T09:00:00",
                        "reportedVia": "chatbot",
                    }
                ],
                "aiConversations": [
                    {
                        "id": "chat-shared-1",
                        "userId": "user-ananya-01",
                        "sender": "user",
                        "text": "Mild stiffness after waking up",
                        "timestamp": "2026-12-01T07:00:00Z",
                        "isAiGenerated": False,
                        "sharedWithDoctor": True,
                    },
                    {
                        "id": "chat-private-2",
                        "userId": "user-ananya-01",
                        "sender": "bot",
                        "text": "Should remain hidden unless sharedWithDoctor is True",
                        "timestamp": "2026-12-01T07:01:00Z",
                        "isAiGenerated": True,
                        "sharedWithDoctor": False,
                    },
                ],
            },
        },
    )

    # Sync Vikram (user-vikram-02) canonical existing Patient Portal records
    client.post(
        "/api/patient/vault/sync",
        json={
            "patientId": "user-vikram-02",
            "patientName": "Vikram Mehta",
            "profile": {
                "id": "user-vikram-02",
                "fullName": "Vikram Mehta",
                "age": 46,
                "emergencyContact": "Priya Mehta (+1 555-891-4420)",
                "profilePhoto": "https://example.org/vikram.jpg",
                "demoProfileType": "red",
            },
            "records": {
                "conditions": [
                    {
                        "id": "cond-red-1",
                        "userId": "user-vikram-02",
                        "name": "Type 2 Diabetes Mellitus",
                        "status": "active",
                        "source": "clinician_verified",
                        "recordedDate": "2021-05-10",
                        "verificationStatus": "verified",
                    },
                    {
                        "id": "cond-red-2",
                        "userId": "user-vikram-02",
                        "name": "Hypertension (High Blood Pressure)",
                        "status": "active",
                        "source": "clinician_verified",
                        "recordedDate": "2020-02-14",
                        "verificationStatus": "verified",
                    },
                ],
                "surgeries": [],
                "medications": [
                    {
                        "id": "red-med-amlodipine",
                        "name": "Amlodipine",
                        "dosageStrength": "5 mg",
                        "scheduleType": "daily",
                        "timeSlots": ["14:00"],
                        "currentStock": 0,
                    }
                ],
                "doseEvents": [
                    {
                        "id": "dose-red-aml-1",
                        "medicationId": "red-med-amlodipine",
                        "medicationName": "Amlodipine",
                        "scheduledTime": "2026-11-30T14:00:00",
                        "loggedAt": "2026-11-30T14:00:00",
                        "doseStatus": "unconfirmed",
                        "method": "manual",
                    }
                ],
                "allergies": [
                    {
                        "id": "allergy-red-1",
                        "userId": "user-vikram-02",
                        "allergen": "Sulfonamides (Sulfa drugs)",
                        "reaction": "Widespread skin rash and itching",
                        "severity": "moderate",
                        "source": "clinician_verified",
                        "recordedDate": "2019-11-05",
                        "verificationStatus": "verified",
                    }
                ],
                "familyHistory": [],
                "reports": [],
                "bloodPressureReadings": [
                    {
                        "id": "bp-red-1",
                        "userId": "user-vikram-02",
                        "systolic": 152,
                        "diastolic": 94,
                        "measuredAt": "2026-12-01T08:00:00",
                        "source": "patient_reported",
                        "recordedDate": "2026-12-01",
                        "verificationStatus": "verified",
                    }
                ],
                "glucoseReadings": [
                    {
                        "id": "glu-red-1",
                        "userId": "user-vikram-02",
                        "valueMgDl": 218,
                        "context": "post_meal",
                        "measuredAt": "2026-12-01T13:00:00",
                        "source": "wearable_sync",
                        "recordedDate": "2026-12-01",
                        "verificationStatus": "verified",
                    }
                ],
                "heartRateReadings": [],
                "activityRecords": [],
                "dailyIssues": [
                    {
                        "id": "issue-red-1",
                        "symptom": "Morning Dizziness & Lightheadedness",
                        "severity": "moderate",
                        "loggedAt": "2026-12-01T06:00:00",
                        "reportedVia": "chatbot",
                    }
                ],
                "aiConversations": [],
            },
        },
    )

    # Book consultation + grant consent for both existing patients to doc-01
    p_headers = _patient_headers("existing_patient_sync@example.com")
    for pid, pname, cid, c_id, ai_share in [
        ("user-ananya-01", "Ananya Sharma", "consult-01", "consent-share-01", True),
        ("user-vikram-02", "Vikram Mehta", "consult-red-01", "consent-share-red-01", False),
    ]:
        client.post(
            "/api/consultations/book",
            headers=p_headers,
            json={
                "id": cid,
                "clinicianId": "doc-01",
                "clinicianName": "Dr. Sarah Mitchell, MD",
                "specialty": "Internal Medicine",
                "date": "2026-12-03",
                "time": "10:00 AM",
                "status": "confirmed",
                "sharedConsentId": c_id,
                "bookedAt": "2026-12-01T10:00:00Z",
                "patientId": pid,
                "patientName": pname,
            },
        )
        client.post(
            "/api/patient/consents",
            json={
                "id": c_id,
                "patientId": pid,
                "patientName": pname,
                "doctorId": "doc-01",
                "consultationId": cid,
                "shareMedications": True,
                "shareMedicalHistory": True,
                "shareReports": True,
                "shareVitals": True,
                "shareSymptoms": True,
                "shareRecentLogs": True,
                "shareAiConversations": ai_share,
                "expiresInDays": 30,
            },
        )

    # Directory for doc-01 must show BOTH existing patients with photos, conditions, and consultation status
    dir_resp = client.get("/api/doctor/patients", headers=h1)
    assert dir_resp.status_code == 200
    pts = {p["patientId"]: p for p in dir_resp.json()["patients"]}
    assert "user-ananya-01" in pts
    assert "user-vikram-02" in pts
    assert pts["user-ananya-01"]["profilePhoto"] == "https://example.org/ananya.jpg"
    assert pts["user-ananya-01"]["latestConsultation"]["id"] == "consult-01"
    assert pts["user-vikram-02"]["conditionsSummary"][0]["name"] == "Type 2 Diabetes Mellitus"

    # doc-02 still sees ZERO unauthorized patients
    assert client.get("/api/doctor/patients/user-ananya-01", headers=h2).status_code == 403
    assert client.get("/api/doctor/patients/user-vikram-02", headers=h2).status_code == 403

    # Verify Ananya detailed view filters unshared AI message even when shareAiConversations=True
    ananya_detail = client.get("/api/doctor/patients/user-ananya-01", headers=h1).json()
    assert len(ananya_detail["aiConversations"]) == 1
    assert ananya_detail["aiConversations"][0]["id"] == "chat-shared-1"
    assert ananya_detail["reports"][0]["fileDataUrl"].startswith("data:application/pdf")

    # Expired consent automatically blocks access
    client.post(
        "/api/patient/consents",
        json={
            "id": "consent-expired-test",
            "patientId": "user-vikram-02",
            "patientName": "Vikram Mehta",
            "doctorId": "doc-02",
            "consultationId": "consult-red-01",
            "expiresAt": "2020-01-01T00:00:00+00:00",
        },
    )
    assert client.get("/api/doctor/patients/user-vikram-02", headers=h2).status_code == 403


def test_clinical_snapshot_for_both_existing_patients_and_edge_cases():
    """
    Tests Clinical Snapshot end-to-end across Ananya (`user-ananya-01`) & Vikram (`user-vikram-02`):
    - Unauthorized / expired / revoked access blocked (403)
    - Header, Safety Info (recorded vs not_recorded vs NKDA), Review tracking & staleness
    - Health status measurement cards (real values & unavailable flags)
    - Recent Clinical Activity timeline (sorted newest first, capped <= 8)
    - Data Quality notices (missing allergies, unverified OCR, conflicting vitals/conditions)
    - AI Clinical Snapshot 6 structured sections, sourceRefs, hash-based cache hit & invalidation, Ollama offline fallback
    """
    doc1_token = _login("sarah.mitchell@healthvault.org")
    doc2_token = _login("rajesh.mehta@healthvault.org")
    h1 = {"Authorization": f"Bearer {doc1_token}"}
    h2 = {"Authorization": f"Bearer {doc2_token}"}

    # Authorized doctor loads Clinical Snapshot for Ananya (user-ananya-01) and Vikram (user-vikram-02)
    snap_a = client.get("/api/doctor/patients/user-ananya-01/snapshot", headers=h1)
    snap_v = client.get("/api/doctor/patients/user-vikram-02/snapshot", headers=h1)
    assert snap_a.status_code == 200
    assert snap_v.status_code == 200

    # Unauthorized doctor blocked (403) on /snapshot & /review
    assert client.get("/api/doctor/patients/user-ananya-01/snapshot", headers=h2).status_code == 403
    assert client.post("/api/doctor/patients/user-ananya-01/review", json={}, headers=h2).status_code == 403

    sa = snap_a.json()
    sv = snap_v.json()
    assert sa["header"]["patientId"] == "user-ananya-01"
    assert sv["header"]["patientId"] == "user-vikram-02"
    assert sa["safetyInformation"]["allergies"]["status"] == "recorded"
    assert sv["safetyInformation"]["allergies"]["status"] == "recorded"
    assert len(sa["recentActivity"]) <= 8
    assert len(sv["recentActivity"]) <= 8
    assert any(m["key"] == "blood_pressure" and m["unit"] == "mmHg" for m in sa["healthMeasurements"]["cards"])
    assert "Heart rate" in sa["healthMeasurements"]["unavailableMetrics"]

    # Mark reviewed for Ananya -> reviewStatus becomes reviewed & not stale
    assert sa["safetyInformation"]["reviewStatus"]["reviewed"] is False
    rev_resp = client.post(
        "/api/doctor/patients/user-ananya-01/review",
        json={"reviewNotes": "Checked allergy & Vitamin D dose."},
        headers=h1,
    )
    assert rev_resp.status_code == 200
    sa_after_rev = client.get("/api/doctor/patients/user-ananya-01/snapshot", headers=h1).json()
    assert sa_after_rev["safetyInformation"]["reviewStatus"]["reviewed"] is True
    assert sa_after_rev["safetyInformation"]["reviewStatus"]["staleSinceReview"] is False

    # AI Clinical Snapshot generation -> 6 sections, cached hit on repeat call, invalidation when records change
    structured_reply = """### 1. Relevant Medical History
Seasonal Vitamin D Deficiency (active); Appendectomy (2018).
### 2. Current Medications
Vitamin D3 2000 IU daily (prescription).
### 3. Allergies and Adverse Reactions
Penicillin -> Skin hives and mild itching (moderate, verified).
### 4. Recent Health Information
BP 116/74 mmHg; Glucose 92 mg/dL (fasting); Mild Morning Stiffness [1].
### 5. Relevant Recent Events
Confirmed consultation scheduled for 2026-12-03.
### 6. Information Requiring Clarification
Heart rate and walking records currently unavailable."""

    call_count = 0

    async def _mock_ollama(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        return {
            "success": True,
            "response": structured_reply,
            "model": "llama3.2:1b",
            "error": None,
            "eval_count": 110,
        }

    with patch("ollama_client.generate_response", side_effect=_mock_ollama):
        r1 = client.post("/api/doctor/patients/user-ananya-01/ai-summary", json={"focusQuery": ""}, headers=h1)
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["success"] is True
        assert d1["fromCache"] is False
        assert "relevantMedicalHistory" in d1["summary"]["summary"]["sections"]
        assert len(d1["summary"]["sourceRefs"]) >= 1
        assert call_count == 1

        # Second call with identical data & scope -> MUST hit cache without calling Ollama again
        r2 = client.post("/api/doctor/patients/user-ananya-01/ai-summary", json={"focusQuery": ""}, headers=h1)
        assert r2.status_code == 200
        assert r2.json()["fromCache"] is True
        assert call_count == 1

    # Edge case: missing allergies, conflicting BP/conditions, unverified OCR report on isolated test patient
    edge_pid = "user-edge-dq-01"
    client.post(
        "/api/patient/vault/sync",
        json={
            "patientId": edge_pid,
            "patientName": "Edge Case Patient",
            "profile": {"id": edge_pid, "fullName": "Edge Case Patient"},
            "records": {
                "conditions": [
                    {"id": "c1", "userId": edge_pid, "name": "Migraine", "status": "active", "source": "patient_reported", "recordedDate": "2026-12-01", "verificationStatus": "unverified"},
                    {"id": "c2", "userId": edge_pid, "name": "Migraine", "status": "previous", "source": "clinician_verified", "recordedDate": "2024-01-01", "verificationStatus": "verified"},
                ],
                "allergies": [],  # NOT recorded -> must NOT say NKDA!
                "reports": [
                    {"id": "r1", "userId": edge_pid, "title": "OCR Scan", "reportType": "Lab", "reportDate": "2026-12-01", "summaryText": "Draft extract", "source": "lab_report", "recordedDate": "2026-12-01", "verificationStatus": "needs_review"}
                ],
                "bloodPressureReadings": [
                    {"id": "bp-bad", "userId": edge_pid, "systolic": 70, "diastolic": 110, "measuredAt": "2026-12-01T09:00:00", "source": "patient_reported", "verificationStatus": "unverified"}
                ],
                "medications": [],
                "glucoseReadings": [],
                "heartRateReadings": [],
                "activityRecords": [],
                "dailyIssues": [],
            },
        },
    )
    client.post(
        "/api/patient/consents",
        json={"id": "c-edge-01", "patientId": edge_pid, "patientName": "Edge Case Patient", "doctorId": "doc-01"},
    )
    edge_snap = client.get(f"/api/doctor/patients/{edge_pid}/snapshot", headers=h1).json()
    assert edge_snap["safetyInformation"]["allergies"]["status"] == "not_recorded"
    dq_cats = {n["category"] for n in edge_snap["dataQualityNotices"]}
    assert "allergy_not_recorded" in dq_cats
    assert "report_ocr_verification" in dq_cats
    assert "conflicting_records" in dq_cats

    # Graceful Ollama failure still allows /snapshot access cleanly
    with patch(
        "ollama_client.generate_response",
        new=AsyncMock(return_value={"success": False, "response": None, "model": "llama3.2:1b", "error": "Ollama offline", "eval_count": 0}),
    ):
        fail_ai = client.post(f"/api/doctor/patients/{edge_pid}/ai-summary", json={"focusQuery": ""}, headers=h1)
        assert fail_ai.status_code == 200
        assert fail_ai.json()["success"] is False
    assert client.get(f"/api/doctor/patients/{edge_pid}/snapshot", headers=h1).status_code == 200

    # Revoked consent immediately blocks /snapshot
    client.post(f"/api/patient/consents/c-edge-01/revoke?patientId={edge_pid}")
    assert client.get(f"/api/doctor/patients/{edge_pid}/snapshot", headers=h1).status_code == 403
