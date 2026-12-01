"""
Personalized Medical History Retrieval & Integrity Assessment
Retrieves ONLY relevant medical records for the authenticated/active local user,
enforces strict per-user isolation, detects missing or contradictory records,
and prepares safety flags for the independent safety layer and local Ollama prompt.
"""

import re
from typing import Any, Dict, List, Optional, Tuple

# Clinical symptom -> relevant medical history keyword clusters
SYMPTOM_DOMAIN_MAP: Dict[str, List[str]] = {
    "headache": [
        "headache", "migraine", "tension", "sinus", "blood pressure", "hypertension",
        "stroke", "aneurysm", "concussion", "head injury", "vision", "glaucoma",
        "pregnancy", "sumatriptan", "ibuprofen", "paracetamol", "acetaminophen", "aspirin",
        "caffeine", "sleep", "apnea", "bp", "neuro", "brain", "mri", "ct"
    ],
    "chest": [
        "chest", "heart", "cardiac", "coronary", "angina", "infarction", "myocardial",
        "attack", "stent", "bypass", "cabg", "arrhythmia", "atrial", "cholesterol",
        "hyperlipidemia", "hypertension", "blood pressure", "aspirin", "atorvastatin",
        "statin", "beta", "metoprolol", "clopidogrel", "ecg", "ekg", "troponin", "echo",
        "palpitation", "cardiology", "vascular"
    ],
    "breath": [
        "asthma", "copd", "bronchitis", "pneumonia", "inhaler", "albuterol", "salbutamol",
        "budesonide", "steroid", "respiratory", "lung", "pulmonary", "wheez", "shortness",
        "breath", "oxygen", "spo2", "allergy", "anaphylaxis", "heart failure", "ecg", "chest"
    ],
    "diabetes": [
        "diabetes", "diabetic", "glucose", "sugar", "hba1c", "a1c", "insulin", "metformin",
        "glimepiride", "hypoglycemia", "hyperglycemia", "endocrin", "thyroid", "kidney",
        "neuropathy", "fatigue", "dizzy", "thirst", "urination", "weight", "walking"
    ],
    "fatigue": [
        "fatigue", "tired", "anemia", "iron", "ferritin", "b12", "vitamin d", "thyroid",
        "hypothyroid", "diabetes", "glucose", "sleep", "apnea", "insomnia", "depression",
        "heart", "kidney", "liver", "metformin", "beta", "antihistamine", "hemoglobin"
    ],
    "dizz": [
        "dizzy", "dizziness", "vertigo", "faint", "syncope", "orthostatic", "blood pressure",
        "hypertension", "hypotension", "ear", "inner ear", "glucose", "diabetes", "anemia",
        "arrhythmia", "heart", "metformin", "antihypertensive", "amlodipine", "losartan"
    ],
    "nausea": [
        "nausea", "vomit", "stomach", "gastritis", "gerd", "reflux", "ulcer", "liver",
        "kidney", "gallbladder", "migraine", "metformin", "antibiotic", "nsaid", "ibuprofen",
        "glucose", "ketone", "pregnancy"
    ],
    "allergy": [
        "allergy", "allergic", "rash", "hive", "urticaria", "itch", "swell", "anaphylaxis",
        "penicillin", "amoxicillin", "sulfa", "aspirin", "ibuprofen", "nsaid", "peanut",
        "shellfish", "latex", "contrast", "epipen", "antihistamine"
    ],
}

_QUERY_STOPWORDS = {
    "i", "me", "my", "am", "is", "are", "the", "a", "an", "and", "or", "with", "since",
    "have", "has", "had", "been", "feel", "feeling", "experiencing", "today", "having",
    "some", "very", "really", "mild", "moderate", "severe", "pain", "issue", "problem"
}


def _extract_query_terms(query: str) -> set[str]:
    tokens = {
        t for t in re.findall(r"[a-z0-9]+", query.lower())
        if len(t) > 2 and t not in _QUERY_STOPWORDS
    }
    expanded = set(tokens)
    q_lower = query.lower()
    for trigger, domain_terms in SYMPTOM_DOMAIN_MAP.items():
        if trigger in q_lower or any(t.startswith(trigger) for t in tokens):
            expanded.update(domain_terms)
    # Cross-link high-level terms
    if any(w in q_lower for w in ["sugar", "glucose", "thirst", "hypo", "hyper"]):
        expanded.update(SYMPTOM_DOMAIN_MAP["diabetes"])
    if any(w in q_lower for w in ["wheez", "inhaler", "cough", "suffocat", "airway"]):
        expanded.update(SYMPTOM_DOMAIN_MAP["breath"])
    if any(w in q_lower for w in ["rash", "hive", "itch", "swell", "reaction"]):
        expanded.update(SYMPTOM_DOMAIN_MAP["allergy"])
    return expanded


def _record_belongs_to_user(rec: Dict[str, Any], user_id: str) -> bool:
    rec_uid = rec.get("userId")
    if rec_uid is None or rec_uid == "":
        return True
    return str(rec_uid) == str(user_id)


def _filter_user_records(records: Any, user_id: str) -> Tuple[List[Dict[str, Any]], int]:
    if not isinstance(records, list):
        return [], 0
    kept: List[Dict[str, Any]] = []
    dropped = 0
    for r in records:
        if not isinstance(r, dict):
            continue
        if _record_belongs_to_user(r, user_id):
            kept.append(r)
        else:
            dropped += 1
    return kept, dropped


def _score_text_relevance(text: str, query_terms: set[str], raw_query: str) -> float:
    if not text:
        return 0.0
    lower = text.lower()
    body_tokens = set(re.findall(r"[a-z0-9]+", lower))
    raw_tokens = {
        t for t in re.findall(r"[a-z0-9]+", raw_query.lower())
        if len(t) > 2 and t not in _QUERY_STOPWORDS
    }

    def _matches(term: str) -> bool:
        if len(term) <= 3:
            return term in body_tokens
        return term in body_tokens or term in lower

    direct_hits = sum(1 for t in raw_tokens if _matches(t))
    domain_hits = sum(1 for t in query_terms if _matches(t))
    if direct_hits == 0 and domain_hits == 0:
        return 0.0
    return min(1.0, direct_hits * 0.45 + min(3, domain_hits) * 0.2)


def _format_meta_tag(rec: Dict[str, Any]) -> str:
    source = rec.get("source") or "patient_reported"
    date = rec.get("recordedDate") or rec.get("measuredAt") or rec.get("reportDate") or rec.get("date") or "Date unknown"
    if isinstance(date, str) and "T" in date:
        date = date.split("T", 1)[0]
    ver = rec.get("verificationStatus") or "unverified"
    return f"source={source}, date={date}, status={ver}"


def retrieve_relevant_history(
    user_id: str,
    query: str,
    history_payload: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Filters, isolates by user_id, scores relevance, and checks for contradictions/missing info.
    Returns structured context for both the deterministic safety engine and Ollama prompt.
    """
    if not history_payload or not isinstance(history_payload, dict):
        return {
            "userId": user_id,
            "hasAnyRecords": False,
            "relevantItems": [],
            "contradictions": [],
            "missingInfo": ["No personal medical history records are currently stored or shared."],
            "unverifiedItems": [],
            "isolatedDroppedCount": 0,
            "safetyFlags": {},
        }

    # Payload-level userId isolation check
    payload_uid = history_payload.get("userId")
    if payload_uid and str(payload_uid) != str(user_id):
        return {
            "userId": user_id,
            "hasAnyRecords": False,
            "relevantItems": [],
            "contradictions": [],
            "missingInfo": ["User isolation check rejected mismatched profile payload."],
            "unverifiedItems": [],
            "isolatedDroppedCount": 1,
            "safetyFlags": {},
        }

    dropped_total = 0
    conditions, d1 = _filter_user_records(history_payload.get("conditions"), user_id)
    surgeries, d2 = _filter_user_records(history_payload.get("surgeries"), user_id)
    medications, d3 = _filter_user_records(history_payload.get("medications"), user_id)
    allergies, d4 = _filter_user_records(history_payload.get("allergies"), user_id)
    family_history, d5 = _filter_user_records(history_payload.get("familyHistory"), user_id)
    reports, d6 = _filter_user_records(history_payload.get("reports"), user_id)

    vitals = history_payload.get("vitals") or {}
    bp_list, d7 = _filter_user_records(vitals.get("bloodPressure"), user_id)
    glucose_list, d8 = _filter_user_records(vitals.get("glucose"), user_id)
    hr_list, d9 = _filter_user_records(vitals.get("heartRate"), user_id)
    activity_list, d10 = _filter_user_records(vitals.get("activity"), user_id)
    dropped_total = d1 + d2 + d3 + d4 + d5 + d6 + d7 + d8 + d9 + d10

    has_any_records = any([
        conditions, surgeries, medications, allergies, family_history,
        reports, bp_list, glucose_list, hr_list, activity_list
    ])

    query_terms = _extract_query_terms(query)
    q_lower = query.lower()
    relevant_items: List[Dict[str, Any]] = []
    unverified_items: List[str] = []

    def add_item(category: str, summary: str, rec: Dict[str, Any], why: str, score: float):
        ver = rec.get("verificationStatus") or "unverified"
        if ver != "verified":
            unverified_items.append(f"{category}: {summary} ({ver})")
        relevant_items.append({
            "category": category,
            "summary": summary,
            "source": rec.get("source") or "patient_reported",
            "recordedDate": rec.get("recordedDate") or rec.get("measuredAt") or rec.get("reportDate") or rec.get("date") or "Unknown",
            "verificationStatus": ver,
            "whyRelevant": why,
            "score": round(score, 3),
        })

    # --- 1. Conditions (Active & Previous) ---
    has_cardiac_history = False
    cardiac_parts: List[str] = []
    has_resp_history = False
    resp_parts: List[str] = []
    has_diabetes_history = False

    for c in conditions:
        name = str(c.get("name") or "").strip()
        status = c.get("status") or "active"
        notes = str(c.get("notes") or "")
        blob = f"{name} {status} {notes}".lower()

        if any(k in blob for k in ["heart", "cardiac", "coronary", "angina", "myocardial", "infarction", "arrhythmia", "heart failure"]):
            has_cardiac_history = True
            cardiac_parts.append(f"{name} ({status})")
        if any(k in blob for k in ["asthma", "copd", "bronch", "pulmonary", "emphysema"]):
            has_resp_history = True
            resp_parts.append(f"{name} ({status})")
        if "diabet" in blob:
            has_diabetes_history = True

        score = _score_text_relevance(blob, query_terms, query)
        if score > 0:
            add_item(
                "Medical Condition" if status == "active" else "Previous Medical Condition",
                f"{name} [{status}]{f' — {notes}' if notes else ''}",
                c,
                f"Matches symptom context ({status} condition)",
                score + (0.15 if status == "active" else 0.05),
            )

    # --- 2. Surgeries & Hospitalizations ---
    for s in surgeries:
        proc = str(s.get("procedure") or "").strip()
        notes = str(s.get("notes") or "")
        facility = str(s.get("facility") or "")
        blob = f"{proc} {notes} {facility}".lower()
        if any(k in blob for k in ["heart", "cardiac", "stent", "bypass", "cabg", "angioplasty", "pacemaker"]):
            has_cardiac_history = True
            cardiac_parts.append(proc)
        score = _score_text_relevance(blob, query_terms, query)
        if score > 0:
            add_item(
                "Surgery / Hospitalization",
                f"{proc}{f' at {facility}' if facility else ''}{f' — {notes}' if notes else ''}",
                s,
                "Relevant prior surgery or hospitalization",
                score,
            )

    # --- 3. Medications (Current & Previous) ---
    for m in medications:
        name = str(m.get("name") or "").strip()
        strength = str(m.get("dosageStrength") or "").strip()
        status = m.get("status") or "current"
        notes = str(m.get("notes") or m.get("dosageInstructions") or "")
        blob = f"{name} {strength} {notes}".lower()
        score = _score_text_relevance(blob, query_terms, query)
        # Always include current active medications if query asks about meds/side-effects or has moderate relevance
        if score > 0 or (status == "current" and any(w in q_lower for w in ["med", "pill", "tablet", "drug", "dose", "side effect"])):
            add_item(
                "Current Medication" if status == "current" else "Previous Medication",
                f"{name}{f' ({strength})' if strength else ''} [{status}]",
                m,
                "Medication interaction / side-effect / regimen context",
                max(score, 0.35),
            )

    # --- 4. Allergies ---
    matched_allergies: List[str] = []
    has_allergy_symptom = any(w in q_lower for w in ["rash", "hive", "itch", "swell", "allergy", "allergic", "reaction", "breath", "wheez", "throat"])
    for a in allergies:
        allergen = str(a.get("allergen") or "").strip()
        reaction = str(a.get("reaction") or "").strip()
        severity = str(a.get("severity") or "moderate")
        blob = f"{allergen} {reaction}".lower()
        direct_allergen_hit = allergen.lower() in q_lower if allergen else False
        if direct_allergen_hit:
            matched_allergies.append(allergen)
        score = _score_text_relevance(blob, query_terms, query)
        if direct_allergen_hit or has_allergy_symptom or score > 0 or any(w in q_lower for w in ["med", "pain", "antibiotic", "headache"]):
            add_item(
                "Allergy",
                f"{allergen} — Reaction: {reaction or 'unspecified'} ({severity})",
                a,
                "Direct allergen or drug-safety relevance" if direct_allergen_hit else "Safety check against allergies",
                0.95 if direct_allergen_hit else max(score, 0.4),
            )

    # --- 5. Family Medical History ---
    for f in family_history:
        rel = str(f.get("relation") or "").strip()
        cond = str(f.get("condition") or "").strip()
        notes = str(f.get("notes") or "")
        blob = f"{rel} {cond} {notes}".lower()
        score = _score_text_relevance(blob, query_terms, query)
        if score > 0:
            add_item(
                "Family Medical History",
                f"{rel}: {cond}{f' — {notes}' if notes else ''}",
                f,
                "Relevant familial risk factor",
                score,
            )

    # --- 6. Uploaded Medical Reports ---
    for r in reports:
        title = str(r.get("title") or "").strip()
        summary_txt = str(r.get("summaryText") or "").strip()
        extracted_txt = str(r.get("extractedText") or "").strip()
        blob = f"{title} {summary_txt} {extracted_txt}".lower()
        score = _score_text_relevance(blob, query_terms, query)
        if score > 0:
            snippet = (summary_txt or extracted_txt)[:280]
            add_item(
                "Uploaded Medical Report",
                f"{title}: {snippet}",
                r,
                "Relevant findings from uploaded report",
                score + 0.1,
            )

    # --- 7. Recent Measurements (BP, Glucose, Heart Rate, Walking/Activity) ---
    latest_sbp: Optional[float] = None
    latest_dbp: Optional[float] = None
    if bp_list:
        bp_sorted = sorted(bp_list, key=lambda x: str(x.get("measuredAt") or ""), reverse=True)
        latest_bp = bp_sorted[0]
        try:
            latest_sbp = float(latest_bp.get("systolic", 0))
            latest_dbp = float(latest_bp.get("diastolic", 0))
        except (TypeError, ValueError):
            latest_sbp = latest_dbp = None
        is_bp_abnormal = bool(latest_sbp and latest_dbp and (latest_sbp >= 140 or latest_dbp >= 90 or latest_sbp < 90))
        bp_relevant = is_bp_abnormal or any(w in q_lower for w in ["headache", "chest", "dizzy", "pressure", "bp", "heart", "breath", "fatigue"])
        if bp_relevant and latest_sbp and latest_dbp:
            add_item(
                "Blood Pressure Reading",
                f"{int(latest_sbp)}/{int(latest_dbp)} mmHg" + (" (elevated)" if latest_sbp >= 140 or latest_dbp >= 90 else " (low)" if latest_sbp < 90 else ""),
                latest_bp,
                "Relevant cardiovascular / headache vital sign",
                0.8 if is_bp_abnormal else 0.55,
            )

    latest_glucose: Optional[float] = None
    if glucose_list:
        g_sorted = sorted(glucose_list, key=lambda x: str(x.get("measuredAt") or ""), reverse=True)
        latest_g = g_sorted[0]
        try:
            latest_glucose = float(latest_g.get("valueMgDl", 0))
        except (TypeError, ValueError):
            latest_glucose = None
        is_g_abnormal = bool(latest_glucose is not None and (latest_glucose < 70 or latest_glucose >= 180))
        g_relevant = is_g_abnormal or has_diabetes_history or any(
            w in q_lower for w in ["diabet", "sugar", "glucose", "fatigue", "tired", "dizzy", "thirst", "nausea", "shak", "sweat"]
        )
        if g_relevant and latest_glucose is not None:
            ctx_lbl = latest_g.get("context") or "reading"
            tag = "critically low" if latest_glucose < 54 else "low" if latest_glucose < 70 else "very high" if latest_glucose >= 300 else "elevated" if latest_glucose >= 180 else "within typical range"
            add_item(
                "Glucose Reading",
                f"{latest_glucose:g} mg/dL ({ctx_lbl}, {tag})",
                latest_g,
                "Relevant glycemic / metabolic measurement",
                0.9 if is_g_abnormal else 0.55,
            )

    if hr_list:
        hr_sorted = sorted(hr_list, key=lambda x: str(x.get("measuredAt") or ""), reverse=True)
        latest_hr = hr_sorted[0]
        try:
            bpm = float(latest_hr.get("bpm", 0))
        except (TypeError, ValueError):
            bpm = 0
        is_hr_abnormal = bpm > 0 and (bpm < 50 or bpm > 110)
        if is_hr_abnormal or any(w in q_lower for w in ["chest", "heart", "dizzy", "breath", "fatigue", "palpitation", "asthma"]):
            if bpm > 0:
                add_item(
                    "Heart Rate Reading",
                    f"{int(bpm)} bpm ({latest_hr.get('context') or 'resting'})" + (" — abnormal rate" if is_hr_abnormal else ""),
                    latest_hr,
                    "Relevant cardiac / systemic rate measurement",
                    0.75 if is_hr_abnormal else 0.45,
                )

    if activity_list and any(w in q_lower for w in ["fatigue", "tired", "sleep", "diabetes", "sugar", "chest", "breath", "walk", "exercise", "headache"]):
        act_sorted = sorted(activity_list, key=lambda x: str(x.get("recordedDate") or ""), reverse=True)
        latest_act = act_sorted[0]
        steps = latest_act.get("steps")
        mins = latest_act.get("durationMinutes")
        add_item(
            "Walking & Activity Record",
            f"{steps if steps is not None else 'N/A'} steps{f' ({mins} min)' if mins else ''}",
            latest_act,
            "Recent physical activity / exertion context",
            0.35,
        )

    # --- 8. Detect Contradictory & Missing Records ---
    contradictions: List[str] = []
    cond_status_by_name: Dict[str, set[str]] = {}
    for c in conditions:
        cname = str(c.get("name") or "").strip().lower()
        if not cname:
            continue
        cond_status_by_name.setdefault(cname, set()).add(str(c.get("status") or "active"))
    for cname, statuses in cond_status_by_name.items():
        if "active" in statuses and "previous" in statuses:
            contradictions.append(
                f"Condition '{cname.title()}' appears as both active and previous/resolved — verify current status."
            )

    # Contradiction: "no allergies" recorded alongside actual allergies
    allergy_names = [str(a.get("allergen") or "").strip().lower() for a in allergies]
    if any(x in ("none", "no known allergies", "nkda") for x in allergy_names) and any(
        x not in ("none", "no known allergies", "nkda", "") for x in allergy_names
    ):
        contradictions.append(
            "Allergy list contains both 'No known allergies' and specific recorded allergens — review and correct."
        )

    # Contradiction: extreme swings in same-day glucose readings or unverified anomalous vitals
    if len(glucose_list) >= 2:
        g_vals = []
        for g in glucose_list[:4]:
            try:
                g_vals.append(float(g.get("valueMgDl", 0)))
            except (TypeError, ValueError):
                pass
        if g_vals and (max(g_vals) - min(g_vals)) >= 200:
            contradictions.append(
                f"Wide variance in recent glucose readings ({min(g_vals):g} to {max(g_vals):g} mg/dL) — verify meter accuracy or entry units."
            )

    # Contradiction: systolic <= diastolic BP
    for bp in bp_list:
        try:
            sbp = float(bp.get("systolic", 0))
            dbp = float(bp.get("diastolic", 0))
            if sbp > 0 and dbp > 0 and sbp <= dbp:
                contradictions.append(
                    f"Contradictory blood pressure entry ({int(sbp)}/{int(dbp)} mmHg: systolic <= diastolic) — needs correction."
                )
                break
        except (TypeError, ValueError):
            pass

    missing_info: List[str] = []
    if not has_any_records:
        missing_info.append("No personal medical history records have been added yet.")
    else:
        if any(w in q_lower for w in ["headache", "chest", "dizzy"]) and not bp_list:
            missing_info.append("No blood pressure readings recorded.")
        if any(w in q_lower for w in ["diabet", "sugar", "glucose", "fatigue", "dizzy"]) and not glucose_list:
            missing_info.append("No blood glucose readings recorded.")
        if not allergies:
            missing_info.append("Allergy status has not been documented yet.")

    relevant_items.sort(key=lambda x: x["score"], reverse=True)
    # Keep top 10 most relevant items so only relevant context reaches Ollama
    top_relevant = relevant_items[:10]

    return {
        "userId": user_id,
        "hasAnyRecords": has_any_records,
        "relevantItems": top_relevant,
        "contradictions": contradictions,
        "missingInfo": missing_info,
        "unverifiedItems": unverified_items[:6],
        "isolatedDroppedCount": dropped_total,
        "safetyFlags": {
            "hasCardiacHistory": has_cardiac_history,
            "cardiacSummary": "; ".join(cardiac_parts) if cardiac_parts else "",
            "hasAsthmaOrRespiratory": has_resp_history,
            "respiratorySummary": "; ".join(resp_parts) if resp_parts else "",
            "hasDiabetesHistory": has_diabetes_history,
            "latestGlucoseMgDl": latest_glucose,
            "latestSystolic": latest_sbp,
            "latestDiastolic": latest_dbp,
            "matchedAllergies": matched_allergies,
            "hasAllergyReactionSymptom": has_allergy_symptom,
            "hasAnyAllergy": len([a for a in allergy_names if a not in ("none", "no known allergies", "nkda", "")]) > 0,
        },
    }
