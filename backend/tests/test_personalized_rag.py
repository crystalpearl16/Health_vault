"""
Integration Tests for Personalized Medical History + Existing RAG + Independent Safety Layer
Covers all required clinical, privacy, and RAG citation scenarios:
1. Existing RAG verification (ICMR, WHO, MedlinePlus section metadata & citations)
2. Headache with no known medical history
3. Headache with relevant previous medical history (selective retrieval)
4. Chest pain with previous heart disease
5. Chest pain without known heart disease (never treated as safe)
6. Diabetes with unusual glucose readings (elevated & critical thresholds)
7. Asthma with breathing difficulties
8. Known medication allergies
9. Missing and contradictory health records
10. Strict per-user isolation & consent gating
"""

import os
import sys
import tempfile
from unittest.mock import patch, AsyncMock
from fastapi.testclient import TestClient

os.environ.setdefault("CHROMA_PATH", tempfile.mkdtemp(prefix="hv_test_chroma_"))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app
import medlineplus
import rag_service
import history_retrieval
import safety
from routes.chat import construct_rag_prompt


def _ensure_seeded():
    medlineplus.seed_curated_medlineplus_knowledge()
    medlineplus.seed_clinical_guidelines()


def _mock_ollama_ok(*args, **kwargs):
    return {
        "success": True,
        "response": "1. Relevant Medical History & Why It Matters...\n2. What Medical References Say [1]...\n3. Warning Signs...\n4. Safe Next Steps...",
        "model": "llama3.2:1b",
        "error": None,
        "eval_count": 120,
    }


def test_existing_rag_sources_and_section_citations():
    _ensure_seeded()
    status = rag_service.get_status()
    titles = [d["title"] for d in status["documents"]]
    assert any("ICMR Standard Treatment Workflow" in t for t in titles)
    assert any("WHO Interagency Integrated Triage Tool" in t for t in titles)
    assert any("MedlinePlus" in t for t in titles)

    headache_hits = rag_service.search("throbbing headache with nausea and light sensitivity", top_k=3)
    assert len(headache_hits) >= 2
    assert any(h["citation"]["section"] != "General" for h in headache_hits)
    assert any("ICMR" in h["citation"]["title"] or "MedlinePlus" in h["citation"]["title"] for h in headache_hits)

    who_hits = rag_service.search("chest pain emergency triage circulation", top_k=2)
    assert len(who_hits) >= 1
    assert any("WHO" in h["citation"]["title"] for h in who_hits)


def test_scenario_headache_with_no_medical_history():
    _ensure_seeded()
    with TestClient(app) as client:
        with patch("ollama_client.generate_response", new=AsyncMock(side_effect=_mock_ollama_ok)):
            resp = client.post(
                "/api/chat",
                json={
                    "message": "I have a mild headache since morning",
                    "userId": "user-empty-01",
                    "historyConsentGranted": True,
                    "personalHistory": {"userId": "user-empty-01"},
                },
            )
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["isEmergency"] is False
    assert data["relevantHistoryUsed"] == []
    assert any("no personal medical history" in m.lower() for m in data["missingInfo"])
    assert len(data["citations"]) >= 1


def test_scenario_headache_with_relevant_previous_history():
    _ensure_seeded()
    history = {
        "userId": "user-ananya-01",
        "conditions": [
            {
                "id": "c1",
                "userId": "user-ananya-01",
                "name": "Episodic Migraine",
                "status": "previous",
                "notes": "Triggered by dehydration",
                "source": "clinician_verified",
                "recordedDate": "2023-06-18",
                "verificationStatus": "verified",
            }
        ],
        "surgeries": [
            {
                "id": "s1",
                "userId": "user-ananya-01",
                "procedure": "Appendectomy",
                "date": "2018-04-10",
                "source": "clinician_verified",
                "recordedDate": "2018-04-10",
                "verificationStatus": "verified",
            }
        ],
        "medications": [
            {
                "id": "m1",
                "userId": "user-ananya-01",
                "name": "Sumatriptan",
                "dosageStrength": "50 mg",
                "status": "previous",
                "instructions": "Used PRN for migraine",
                "source": "prescription",
                "recordedDate": "2023-07-01",
                "verificationStatus": "verified",
            }
        ],
        "allergies": [],
        "familyHistory": [
            {
                "id": "f1",
                "userId": "user-ananya-01",
                "relation": "Mother",
                "condition": "Migraine Headaches",
                "source": "patient_reported",
                "recordedDate": "2023-06-18",
                "verificationStatus": "verified",
            }
        ],
        "reports": [],
        "vitals": {
            "bloodPressure": [
                {
                    "id": "bp1",
                    "userId": "user-ananya-01",
                    "systolic": 118,
                    "diastolic": 76,
                    "measuredAt": "2026-12-01T09:00:00",
                    "source": "patient_reported",
                    "verificationStatus": "verified",
                }
            ],
            "glucose": [],
            "heartRate": [],
            "activity": [],
        },
    }

    with TestClient(app) as client:
        with patch("ollama_client.generate_response", new=AsyncMock(side_effect=_mock_ollama_ok)) as mock_gen:
            resp = client.post(
                "/api/chat",
                json={
                    "message": "I have a throbbing headache with mild nausea today",
                    "userId": "user-ananya-01",
                    "historyConsentGranted": True,
                    "personalHistory": history,
                },
            )
            prompt_sent = mock_gen.call_args.kwargs["prompt"]

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    summaries = " ".join(i["summary"] for i in data["relevantHistoryUsed"])
    assert "Migraine" in summaries
    assert "Sumatriptan" in summaries
    assert "118/76 mmHg" in summaries
    # Unrelated appendectomy should NOT be passed as relevant context
    assert "Appendectomy" not in prompt_sent
    assert len(data["citations"]) >= 1


def test_scenario_chest_pain_with_previous_heart_disease():
    history = {
        "userId": "user-vikram-02",
        "conditions": [
            {
                "id": "c-cad",
                "userId": "user-vikram-02",
                "name": "Coronary Artery Disease & Prior Heart Attack",
                "status": "previous",
                "source": "clinician_verified",
                "recordedDate": "2022-08-19",
                "verificationStatus": "verified",
            }
        ],
        "surgeries": [
            {
                "id": "s-stent",
                "userId": "user-vikram-02",
                "procedure": "Coronary Stent Placement",
                "date": "2022-09-02",
                "source": "clinician_verified",
                "recordedDate": "2022-09-02",
                "verificationStatus": "verified",
            }
        ],
        "medications": [],
        "allergies": [],
        "familyHistory": [],
        "reports": [],
        "vitals": {"bloodPressure": [], "glucose": [], "heartRate": [], "activity": []},
    }

    with TestClient(app) as client:
        resp = client.post(
            "/api/chat",
            json={
                "message": "I have chest pain right now",
                "userId": "user-vikram-02",
                "historyConsentGranted": True,
                "personalHistory": history,
            },
        )
    assert resp.status_code == 200
    data = resp.json()
    assert data["isEmergency"] is True
    assert data["modelUsed"] == "SafetyEngine-Deterministic"
    assert "112" in data["reply"]
    assert "HIGH-RISK CARDIAC HISTORY" in data["reply"]


def test_scenario_chest_pain_without_known_heart_disease():
    with TestClient(app) as client:
        resp = client.post(
            "/api/chat",
            json={
                "message": "I am having chest pain",
                "userId": "user-clean-03",
                "historyConsentGranted": True,
                "personalHistory": {"userId": "user-clean-03", "conditions": []},
            },
        )
    assert resp.status_code == 200
    data = resp.json()
    assert data["isEmergency"] is True
    assert data["modelUsed"] == "SafetyEngine-Deterministic"
    assert "112" in data["reply"]
    assert "no prior heart disease is recorded" in data["reply"].lower()


def test_scenario_diabetes_with_unusual_glucose_readings():
    _ensure_seeded()
    # 1. Elevated glucose (245 mg/dL) -> clinical warning + retrieved diabetes context
    diabetes_history = {
        "userId": "user-vikram-02",
        "conditions": [
            {
                "id": "c-dm",
                "userId": "user-vikram-02",
                "name": "Type 2 Diabetes",
                "status": "active",
                "source": "clinician_verified",
                "recordedDate": "2021-05-10",
                "verificationStatus": "verified",
            }
        ],
        "surgeries": [],
        "medications": [
            {
                "id": "m-met",
                "userId": "user-vikram-02",
                "name": "Metformin",
                "dosageStrength": "500 mg",
                "status": "current",
                "source": "prescription",
                "recordedDate": "2026-11-01",
                "verificationStatus": "verified",
            }
        ],
        "allergies": [],
        "familyHistory": [],
        "reports": [],
        "vitals": {
            "bloodPressure": [],
            "glucose": [
                {
                    "id": "g-high",
                    "userId": "user-vikram-02",
                    "valueMgDl": 245,
                    "context": "post_meal",
                    "measuredAt": "2026-12-01T14:00:00",
                    "source": "wearable_sync",
                    "verificationStatus": "verified",
                }
            ],
            "heartRate": [],
            "activity": [],
        },
    }

    with TestClient(app) as client:
        with patch("ollama_client.generate_response", new=AsyncMock(side_effect=_mock_ollama_ok)):
            resp = client.post(
                "/api/chat",
                json={
                    "message": "I am feeling unusual fatigue and thirst today",
                    "userId": "user-vikram-02",
                    "historyConsentGranted": True,
                    "personalHistory": diabetes_history,
                },
            )
    assert resp.status_code == 200
    data = resp.json()
    assert data["isEmergency"] is False
    assert any("245" in w for w in data["clinicalWarnings"])
    assert any("Glucose Reading" == i["category"] for i in data["relevantHistoryUsed"])

    # 2. Critically low glucose (48 mg/dL) -> deterministic emergency
    diabetes_history["vitals"]["glucose"][0]["valueMgDl"] = 48
    ctx = history_retrieval.retrieve_relevant_history("user-vikram-02", "feeling dizzy and shaky", diabetes_history)
    sec = safety.evaluate_safety("feeling dizzy and shaky", medical_context=ctx)
    assert sec["is_emergency"] is True
    assert "Hypoglycemia" in sec["category"]


def test_scenario_asthma_with_breathing_difficulties():
    asthma_history = {
        "userId": "user-asthma-04",
        "conditions": [
            {
                "id": "c-asthma",
                "userId": "user-asthma-04",
                "name": "Asthma",
                "status": "active",
                "source": "clinician_verified",
                "recordedDate": "2020-01-15",
                "verificationStatus": "verified",
            }
        ],
        "surgeries": [],
        "medications": [
            {
                "id": "m-inh",
                "userId": "user-asthma-04",
                "name": "Salbutamol Inhaler",
                "status": "current",
                "source": "prescription",
                "recordedDate": "2026-10-01",
                "verificationStatus": "verified",
            }
        ],
        "allergies": [],
        "familyHistory": [],
        "reports": [],
        "vitals": {"bloodPressure": [], "glucose": [], "heartRate": [], "activity": []},
    }

    with TestClient(app) as client:
        resp = client.post(
            "/api/chat",
            json={
                "message": "I am having breathing difficulties and wheezing",
                "userId": "user-asthma-04",
                "historyConsentGranted": True,
                "personalHistory": asthma_history,
            },
        )
    assert resp.status_code == 200
    data = resp.json()
    assert data["isEmergency"] is True
    assert data["emergencyDetails"]["category"] == "Airway & Breathing"
    assert "RESPIRATORY HISTORY CONTEXT" in data["reply"]


def test_scenario_known_medication_allergies():
    _ensure_seeded()
    allergy_history = {
        "userId": "user-allergy-05",
        "conditions": [],
        "surgeries": [],
        "medications": [],
        "allergies": [
            {
                "id": "a1",
                "userId": "user-allergy-05",
                "allergen": "Penicillin",
                "reaction": "Hives and rash",
                "severity": "moderate",
                "source": "clinician_verified",
                "recordedDate": "2022-04-01",
                "verificationStatus": "verified",
            }
        ],
        "familyHistory": [],
        "reports": [],
        "vitals": {"bloodPressure": [], "glucose": [], "heartRate": [], "activity": []},
    }

    with TestClient(app) as client:
        with patch("ollama_client.generate_response", new=AsyncMock(side_effect=_mock_ollama_ok)):
            resp = client.post(
                "/api/chat",
                json={
                    "message": "I took penicillin and developed a rash and itching",
                    "userId": "user-allergy-05",
                    "historyConsentGranted": True,
                    "personalHistory": allergy_history,
                },
            )
    assert resp.status_code == 200
    data = resp.json()
    assert any("Penicillin" in w for w in data["clinicalWarnings"])
    assert any(i["category"] == "Allergy" and "Penicillin" in i["summary"] for i in data["relevantHistoryUsed"])


def test_scenario_missing_and_contradictory_records_and_user_isolation():
    mixed_history = {
        "userId": "user-ananya-01",
        "conditions": [
            {
                "id": "c-a",
                "userId": "user-ananya-01",
                "name": "Asthma",
                "status": "active",
                "source": "patient_reported",
                "recordedDate": "2025-01-01",
                "verificationStatus": "unverified",
            },
            {
                "id": "c-p",
                "userId": "user-ananya-01",
                "name": "Asthma",
                "status": "previous",
                "source": "patient_reported",
                "recordedDate": "2020-01-01",
                "verificationStatus": "verified",
            },
            {
                "id": "c-leak",
                "userId": "other-user-99",
                "name": "Leaked Secret Condition",
                "status": "active",
                "source": "clinician_verified",
                "recordedDate": "2026-01-01",
                "verificationStatus": "verified",
            },
        ],
        "surgeries": [],
        "medications": [],
        "allergies": [
            {
                "id": "a-none",
                "userId": "user-ananya-01",
                "allergen": "No known allergies",
                "reaction": "None",
                "severity": "mild",
                "source": "patient_reported",
                "recordedDate": "2024-01-01",
                "verificationStatus": "unverified",
            },
            {
                "id": "a-pen",
                "userId": "user-ananya-01",
                "allergen": "Penicillin",
                "reaction": "Hives",
                "severity": "moderate",
                "source": "clinician_verified",
                "recordedDate": "2025-01-01",
                "verificationStatus": "verified",
            },
        ],
        "familyHistory": [],
        "reports": [],
        "vitals": {
            "bloodPressure": [
                {
                    "id": "bp-bad",
                    "userId": "user-ananya-01",
                    "systolic": 80,
                    "diastolic": 120,
                    "measuredAt": "2026-12-01T08:00:00",
                    "source": "patient_reported",
                    "verificationStatus": "needs_review",
                }
            ],
            "glucose": [],
            "heartRate": [],
            "activity": [],
        },
    }

    ctx = history_retrieval.retrieve_relevant_history(
        user_id="user-ananya-01",
        query="headache, fatigue and asthma",
        history_payload=mixed_history,
    )
    assert ctx["isolatedDroppedCount"] == 1
    assert not any("Leaked Secret Condition" in i["summary"] for i in ctx["relevantItems"])
    assert len(ctx["contradictions"]) >= 3  # Asthma active+previous, allergy conflict, BP systolic<=diastolic
    assert any("glucose" in m.lower() for m in ctx["missingInfo"])
    assert len(ctx["unverifiedItems"]) >= 1

    # Consent disabled must exclude all personal history from prompt
    prompt_no_consent = construct_rag_prompt(
        user_text="headache",
        references=[],
        personal_context=None,
        history_consent_granted=False,
    )
    assert "disabled" in prompt_no_consent.lower()
    assert "Asthma" not in prompt_no_consent
    assert "simple relief summary" in prompt_no_consent.lower()
