"""
AI-Assisted Clinical Review Service for Verified Doctors
Integrates existing Ollama LLM + ChromaDB Medical RAG (ICMR, WHO, MedlinePlus)
with authorized patient records.

Strictly enforces separation of:
1. Patient-reported information
2. Clinician-verified information
3. AI-generated observations (never autonomous diagnosis or prescription)
4. Medical reference passages (cited)
"""

import hashlib
import json
import re
import secrets
import sqlite3
from typing import Any, Dict, List

import clinical_snapshot
import doctor_store
import history_retrieval
import ollama_client
import rag_service
import safety

DOCTOR_CLINICAL_SYSTEM_PROMPT = """You are a Clinical Snapshot Summarization Assistant supporting a verified physician inside HealthVault.
You are strictly an assistive summarization tool—you MUST NOT diagnose, prescribe, invent facts, or replace the physician's clinical judgment.
CRITICAL SAFETY RULES:
- Use ONLY the authorized patient facts supplied in the prompt. NEVER invent history, diagnoses, vitals, medications, or reports.
- NEVER infer an unrecorded diagnosis or label the patient as "stable" or "unstable".
- If allergies, vitals, or history are missing/withheld, state that explicitly rather than assuming normal or absent.
- Clearly distinguish Patient-Reported facts from Clinician-Verified/Lab/Prescription facts.

Format your output using EXACTLY these 6 section headings:
### 1. Relevant Medical History
### 2. Current Medications
### 3. Allergies and Adverse Reactions
### 4. Recent Health Information
### 5. Relevant Recent Events
### 6. Information Requiring Clarification
Include concise [1], [2] citations to the provided medical reference sources where relevant.
"""


def _parse_snapshot_sections(raw_text: str) -> Dict[str, str]:
    headings = [
        ("relevantMedicalHistory", r"###\s*1\.\s*Relevant Medical History"),
        ("currentMedications", r"###\s*2\.\s*Current Medications"),
        ("allergiesAndReactions", r"###\s*3\.\s*Allergies and Adverse Reactions"),
        ("recentHealthInformation", r"###\s*4\.\s*Recent Health Information"),
        ("relevantRecentEvents", r"###\s*5\.\s*Relevant Recent Events"),
        ("informationRequiringClarification", r"###\s*6\.\s*Information Requiring Clarification"),
    ]
    matches: List[tuple[int, str, int]] = []
    for key, pattern in headings:
        m = re.search(pattern, raw_text, flags=re.IGNORECASE)
        if m:
            matches.append((m.start(), key, m.end()))
    matches.sort(key=lambda x: x[0])

    sections: Dict[str, str] = {}
    for idx, (_, key, body_start) in enumerate(matches):
        body_end = matches[idx + 1][0] if idx + 1 < len(matches) else len(raw_text)
        sections[key] = raw_text[body_start:body_end].strip()
    return sections


def _build_authorized_source_refs(patient_record: Dict[str, Any]) -> List[Dict[str, Any]]:
    refs: List[Dict[str, Any]] = []
    scope = patient_record.get("consentScope") or {}

    if scope.get("shareMedicalHistory"):
        for c in patient_record.get("conditions", [])[:4]:
            refs.append({
                "label": f"Condition: {c.get('name')} ({c.get('status')})",
                "category": "condition",
                "targetTab": "overview",
                "source": c.get("source") or "patient_reported",
                "date": c.get("recordedDate"),
                "verificationStatus": c.get("verificationStatus") or "unverified",
            })
        for a in patient_record.get("allergies", [])[:4]:
            refs.append({
                "label": f"Allergy: {a.get('allergen')} ({a.get('severity')})",
                "category": "allergy",
                "targetTab": "overview",
                "source": a.get("source") or "patient_reported",
                "date": a.get("recordedDate"),
                "verificationStatus": a.get("verificationStatus") or "unverified",
            })
    if scope.get("shareMedications"):
        for m in patient_record.get("currentMedications", [])[:5]:
            refs.append({
                "label": f"Medication: {m.get('name')} {m.get('dosageStrength', '')}",
                "category": "medication",
                "targetTab": "meds",
                "source": "prescription",
                "date": str(m.get("updatedAt") or "")[:10],
                "verificationStatus": "verified",
            })
    if scope.get("shareReports"):
        for r in patient_record.get("reports", [])[:4]:
            refs.append({
                "label": f"Report: {r.get('title')}",
                "category": "report",
                "targetTab": "reports",
                "source": r.get("source") or "lab_report",
                "date": r.get("reportDate") or r.get("recordedDate"),
                "verificationStatus": r.get("verificationStatus") or "unverified",
            })
    if scope.get("shareVitals"):
        for b in patient_record.get("bloodPressureReadings", [])[:2]:
            refs.append({
                "label": f"BP: {b.get('systolic')}/{b.get('diastolic')} mmHg",
                "category": "vital",
                "targetTab": "overview",
                "source": b.get("source") or "patient_reported",
                "date": str(b.get("measuredAt") or "")[:10],
                "verificationStatus": b.get("verificationStatus") or "unverified",
            })
        for g in patient_record.get("glucoseReadings", [])[:2]:
            refs.append({
                "label": f"Glucose: {g.get('valueMgDl')} mg/dL",
                "category": "vital",
                "targetTab": "overview",
                "source": g.get("source") or "wearable_sync",
                "date": str(g.get("measuredAt") or "")[:10],
                "verificationStatus": g.get("verificationStatus") or "unverified",
            })
    if scope.get("shareSymptoms"):
        for s in patient_record.get("dailyIssues", [])[:3]:
            refs.append({
                "label": f"Symptom: {s.get('symptom')} ({s.get('severity')})",
                "category": "symptom",
                "targetTab": "symptoms_ai",
                "source": "patient_reported",
                "date": str(s.get("loggedAt") or "")[:10],
                "verificationStatus": "unverified",
            })
    for c in patient_record.get("consultations", [])[:2]:
        refs.append({
            "label": f"Consultation: {c.get('date')} ({c.get('status')})",
            "category": "consultation",
            "targetTab": "consultations",
            "source": "clinician_consultation",
            "date": c.get("date"),
            "verificationStatus": "verified",
        })
    return refs


async def generate_clinical_summary_for_doctor(
    doctor: Dict[str, Any],
    patient_record: Dict[str, Any],
    focus_query: str = "",
    force_refresh: bool = False,
) -> Dict[str, Any]:
    patient_id = patient_record["patientId"]
    norm_focus = focus_query.strip()
    context_hash = clinical_snapshot.compute_snapshot_context_hash(patient_record)

    # Return cached AI Clinical Snapshot unless data/scope changed or doctor explicitly requested refresh
    if not force_refresh:
        conn = sqlite3.connect(doctor_store.get_db_path())
        try:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT id, patient_id, doctor_id, ai_generated, model_used, summary_json,
                       doctor_correction, corrected_by_doctor_id, corrected_at, created_at,
                       context_hash, focus_query, source_refs_json
                FROM doctor_ai_summaries
                WHERE patient_id = ? AND doctor_id = ? AND context_hash = ? AND COALESCE(focus_query, '') = ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (patient_id, doctor["id"], context_hash, norm_focus),
            )
            cached = cursor.fetchone()
        finally:
            conn.close()

        if cached:
            return {
                "success": True,
                "fromCache": True,
                "summary": {
                    "id": cached[0],
                    "patientId": cached[1],
                    "doctorId": cached[2],
                    "aiGenerated": bool(cached[3]),
                    "modelUsed": cached[4],
                    "summary": json.loads(cached[5]),
                    "doctorCorrection": cached[6],
                    "correctedByDoctorId": cached[7],
                    "correctedAt": cached[8],
                    "createdAt": cached[9],
                    "contextHash": cached[10],
                    "focusQuery": cached[11],
                    "sourceRefs": json.loads(cached[12]) if cached[12] else [],
                    "fromCache": True,
                },
            }

    symptoms = patient_record.get("dailyIssues") or []
    symptom_text = norm_focus or "; ".join(
        f"{s.get('symptom')} ({s.get('severity')})" for s in symptoms[:5]
    ) or "routine clinical review"

    # Build personalHistory shape compatible with existing history_retrieval
    history_payload = {
        "userId": patient_id,
        "conditions": patient_record.get("conditions", []),
        "surgeries": patient_record.get("surgeries", []),
        "medications": [
            *[
                {
                    "userId": patient_id,
                    "name": m.get("name"),
                    "dosageStrength": m.get("dosageStrength"),
                    "status": "current",
                    "source": "prescription",
                    "recordedDate": m.get("updatedAt") or m.get("createdAt"),
                    "verificationStatus": "verified",
                }
                for m in patient_record.get("currentMedications", [])
            ],
            *patient_record.get("medicationHistory", []),
        ],
        "allergies": patient_record.get("allergies", []),
        "familyHistory": patient_record.get("familyHistory", []),
        "reports": patient_record.get("reports", []),
        "vitals": {
            "bloodPressure": patient_record.get("bloodPressureReadings", []),
            "glucose": patient_record.get("glucoseReadings", []),
            "heartRate": patient_record.get("heartRateReadings", []),
            "activity": patient_record.get("activityRecords", []),
        },
    }

    retrieved_ctx = history_retrieval.retrieve_relevant_history(
        user_id=patient_id,
        query=symptom_text,
        history_payload=history_payload,
    )
    safety_res = safety.evaluate_safety(symptom_text, medical_context=retrieved_ctx)

    # Retrieve supporting medical references from existing RAG (ICMR, WHO, MedlinePlus)
    rag_query = symptom_text
    if patient_record.get("conditions"):
        cond_names = " ".join(str(c.get("name", "")) for c in patient_record["conditions"][:3])
        rag_query = f"{symptom_text} {cond_names}".strip()
    rag_hits = rag_service.search(rag_query, top_k=3)
    citations = [h["citation"] for h in rag_hits if "citation" in h]

    # Partition patient-reported vs clinician-verified items deterministically
    patient_reported_items: List[str] = [
        f"Symptom: {s.get('symptom')} ({s.get('severity')}) — {s.get('notes') or 'No notes'} [{s.get('loggedAt', '')[:10]}]"
        for s in symptoms[:8]
    ]
    clinician_verified_items: List[str] = []

    def _classify_records(items: List[Dict[str, Any]], label: str, formatter):
        for rec in items:
            src = rec.get("source") or "patient_reported"
            ver = rec.get("verificationStatus") or "unverified"
            dt = str(rec.get("recordedDate") or rec.get("measuredAt") or rec.get("reportDate") or rec.get("date") or "")[:10]
            line = f"[{label}] {formatter(rec)} (source={src}, date={dt}, status={ver})"
            if src in ("clinician_verified", "lab_report", "prescription") or ver == "verified":
                clinician_verified_items.append(line)
            else:
                patient_reported_items.append(line)

    def _fmt_surgery(s: Dict[str, Any]) -> str:
        fac = f" at {s.get('facility')}" if s.get("facility") else ""
        nt = f" — {s.get('notes')}" if s.get("notes") else ""
        return f"{s.get('procedure')}{fac}{nt}"

    def _fmt_family(f: Dict[str, Any]) -> str:
        age = f" (onset age {f.get('ageAtOnset')})" if f.get("ageAtOnset") else ""
        return f"{f.get('relation')}: {f.get('condition')}{age}"

    _classify_records(patient_record.get("conditions", []), "Condition", lambda c: f"{c.get('name')} ({c.get('status')})")
    _classify_records(patient_record.get("surgeries", []), "Surgery/Hospitalization", _fmt_surgery)
    _classify_records(patient_record.get("allergies", []), "Allergy", lambda a: f"{a.get('allergen')} -> {a.get('reaction')} ({a.get('severity')})")
    _classify_records(patient_record.get("familyHistory", []), "Family History", _fmt_family)
    _classify_records(patient_record.get("reports", []), "Report", lambda r: f"{r.get('title')} [{r.get('reportType')}]: {r.get('summaryText')}")
    _classify_records(patient_record.get("bloodPressureReadings", [])[:5], "BP", lambda b: f"{b.get('systolic')}/{b.get('diastolic')} mmHg")
    _classify_records(patient_record.get("glucoseReadings", [])[:5], "Glucose", lambda g: f"{g.get('valueMgDl')} mg/dL ({g.get('context')})")
    _classify_records(patient_record.get("heartRateReadings", [])[:5], "HR", lambda h: f"{h.get('bpm')} bpm ({h.get('context')})")
    _classify_records(patient_record.get("activityRecords", [])[:5], "Activity", lambda a: f"{a.get('steps')} steps ({a.get('activityType') or 'Walking'})")

    dose_events = patient_record.get("doseEvents", [])
    adherence_line = None
    if dose_events:
        confirmed_cnt = sum(1 for d in dose_events if d.get("doseStatus") == "confirmed")
        total_cnt = len(dose_events)
        pct = round((confirmed_cnt / total_cnt) * 100) if total_cnt else 0
        adherence_line = f"{pct}% adherence ({confirmed_cnt}/{total_cnt} recent scheduled doses confirmed)"
        patient_reported_items.append(f"[Adherence Log] {adherence_line}")

    for m in patient_record.get("currentMedications", []):
        stock_note = "DEPLETED" if (m.get("currentStock") == 0 and not m.get("isPRN")) else f"stock={m.get('currentStock')}"
        clinician_verified_items.append(
            f"[Active Med] {m.get('name')} {m.get('dosageStrength', '')} — {m.get('scheduleType', 'daily')} ({stock_note})"
        )
    _classify_records(patient_record.get("medicationHistory", []), "Prior Medication", lambda m: f"{m.get('name')} {m.get('dosageStrength', '')} ({m.get('status')})")

    for c in patient_record.get("consultations", [])[:4]:
        clinician_verified_items.append(
            f"[Consultation {c.get('status', '').upper()} · {c.get('date')} {c.get('time')}] {c.get('clinicianName')}: {c.get('notes') or 'Scheduled review'}"
        )
    for n in patient_record.get("clinicalNotes", [])[:4]:
        clinician_verified_items.append(
            f"[Prior Clinician Note by {n.get('doctorName')}] {n.get('title')}: {n.get('confirmedDiagnosis') or n.get('content')}"
        )

    ai_chats = patient_record.get("aiConversations", [])
    if ai_chats:
        for ch in ai_chats[:4]:
            tag = "Patient Chat Prompt" if ch.get("sender") == "user" else "AI Assistant Response (Non-Diagnostic)"
            patient_reported_items.append(f"[{tag} · {str(ch.get('timestamp', ''))[:16]}] {str(ch.get('text', ''))[:160]}")

    missing_items = list(retrieved_ctx.get("missingInfo", []))
    scope = patient_record.get("consentScope") or {}
    if scope.get("shareMedicalHistory") and not patient_record.get("allergies"):
        missing_items.append("No allergy information is recorded — verify medication and environmental allergies with the patient.")
    if scope.get("shareMedications") and not patient_record.get("doseEvents"):
        missing_items.append("No medication adherence dose logs are shared or recorded.")

    ref_text = "\n".join(
        f"[{idx}] {h['citation'].get('title')} (Section: {h['citation'].get('section')}): {h['text']}"
        for idx, h in enumerate(rag_hits, 1)
    ) or "No matching clinical reference passages retrieved."

    prompt = f"""CLINICAL REVIEW BRIEF FOR {doctor['name']} ({doctor['specialty']}):
Patient: {patient_record['patientName']} (ID: {patient_id}, Age: {patient_record['basicInfo'].get('age') or 'Unknown'})
Access Scope: {patient_record['accessMode']}

PATIENT-REPORTED INFORMATION (Symptoms, Self-Logs, Adherence, Unverified Entries):
{chr(10).join('- ' + x for x in patient_reported_items) or '- None recorded'}

CLINICIAN-VERIFIED / PRESCRIPTION / LAB INFORMATION (Conditions, Surgeries, Rx, Labs, Consultations):
{chr(10).join('- ' + x for x in clinician_verified_items) or '- None recorded'}

DETERMINISTIC SAFETY, ADHERENCE & RECORD FLAGS:
- Emergency Triggered: {safety_res.get('is_emergency')} ({safety_res.get('explanation') or 'None'})
- Clinical Warnings: {', '.join(safety_res.get('clinical_warnings', [])) or 'None'}
- Adherence Summary: {adherence_line or 'Not shared or no dose logs'}
- Contradictions: {', '.join(retrieved_ctx.get('contradictions', [])) or 'None'}
- Missing Information: {', '.join(missing_items) or 'None'}

VERIFIED MEDICAL REFERENCES (ICMR / WHO / MedlinePlus):
{ref_text}

Summarize concisely for the reviewing clinician covering: (1) Relevant medical history & surgeries, (2) Current reported symptoms, (3) Current medications & adherence/stock alerts, (4) Allergies, (5) Relevant reports, (6) Recent measurements & trends, (7) Missing/outdated information, and (8) Medical references [1], [2]. Keep AI-Generated Observations strictly separate from patient-reported and clinician-verified data, and do not diagnose or prescribe.
"""

    llm_res = await ollama_client.generate_response(
        prompt=prompt,
        system_prompt=DOCTOR_CLINICAL_SYSTEM_PROMPT,
    )

    if not llm_res["success"]:
        return {
            "success": False,
            "error": llm_res["error"],
            "modelUsed": llm_res["model"],
            "citations": citations,
        }

    summary_id = f"aisum-{int(doctor_store.datetime.now(doctor_store.timezone.utc).timestamp() * 1000)}-{secrets.token_hex(3)}"
    now_iso = doctor_store.utc_now_iso()
    parsed_sections = _parse_snapshot_sections(llm_res["response"])
    source_refs = _build_authorized_source_refs(patient_record)

    # Guarantee structured sections exist using strictly authorized source facts if model skipped a heading
    sections = {
        "relevantMedicalHistory": parsed_sections.get("relevantMedicalHistory")
        or ("No documented medical history or conditions shared." if not patient_record.get("conditions") and not patient_record.get("surgeries") else "; ".join(f"{c.get('name')} ({c.get('status')})" for c in patient_record.get("conditions", []))),
        "currentMedications": parsed_sections.get("currentMedications")
        or ("No current medications documented." if not patient_record.get("currentMedications") else "; ".join(f"{m.get('name')} {m.get('dosageStrength', '')} ({m.get('scheduleType')})" for m in patient_record.get("currentMedications", []))),
        "allergiesAndReactions": parsed_sections.get("allergiesAndReactions")
        or ("Not recorded (do not assume absence of allergies)." if not patient_record.get("allergies") else "; ".join(f"{a.get('allergen')} -> {a.get('reaction')} ({a.get('severity')})" for a in patient_record.get("allergies", []))),
        "recentHealthInformation": parsed_sections.get("recentHealthInformation")
        or "See authorized measurements, symptom logs, and reports in the Clinical Snapshot.",
        "relevantRecentEvents": parsed_sections.get("relevantRecentEvents")
        or ("See recent consultation, measurement, and report timestamps in Recent Clinical Activity."),
        "informationRequiringClarification": parsed_sections.get("informationRequiringClarification")
        or ("; ".join(missing_items) if missing_items else "No missing or conflicting items flagged."),
    }

    structured = {
        "aiGeneratedLabel": "AI-GENERATED CLINICAL SNAPSHOT — FOR PHYSICIAN REVIEW ONLY (NOT A DIAGNOSIS OR DOCTOR NOTE)",
        "patientReported": patient_reported_items,
        "clinicianVerified": clinician_verified_items,
        "aiObservations": llm_res["response"],
        "sections": sections,
        "adherenceSummary": adherence_line,
        "clinicalWarnings": safety_res.get("clinical_warnings", []),
        "emergencyFlag": safety_res.get("is_emergency", False),
        "contradictions": retrieved_ctx.get("contradictions", []),
        "missingInformation": missing_items,
        "medicalReferences": citations,
    }

    conn = sqlite3.connect(doctor_store.get_db_path())
    try:
        conn.execute(
            """
            INSERT INTO doctor_ai_summaries (
                id, patient_id, doctor_id, ai_generated, model_used,
                summary_json, context_hash, focus_query, source_refs_json, created_at
            ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
            """,
            (
                summary_id,
                patient_id,
                doctor["id"],
                llm_res["model"],
                json.dumps(structured),
                context_hash,
                norm_focus,
                json.dumps(source_refs),
                now_iso,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    doctor_store.log_audit(
        doctor["id"],
        doctor["name"],
        "generate_ai_clinical_summary",
        patient_record["accessMode"],
        patient_id=patient_id,
        details=f"Model={llm_res['model']}, Citations={len(citations)}, Hash={context_hash[:12]}",
    )

    return {
        "success": True,
        "fromCache": False,
        "summary": {
            "id": summary_id,
            "patientId": patient_id,
            "doctorId": doctor["id"],
            "aiGenerated": True,
            "modelUsed": llm_res["model"],
            "summary": structured,
            "contextHash": context_hash,
            "focusQuery": norm_focus,
            "sourceRefs": source_refs,
            "fromCache": False,
            "doctorCorrection": None,
            "correctedByDoctorId": None,
            "correctedAt": None,
            "createdAt": now_iso,
        },
    }
