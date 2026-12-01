"""
Independent Medical Safety System
Deterministic emergency-checking layer to identify potentially urgent warning signs
BEFORE or INDEPENDENT of any LLM processing.

Based on:
- WHO Interagency Integrated Triage Tool (Basic Emergency Care / Emergency Unit >=12y)
- ICMR Standard Treatment Workflows (STW) for Management of Acute Headaches & Emergencies
- Emergency Medical Services (India: National Emergency Number 112)
"""

import re
from typing import Dict, Any, List, Optional

# Negation prefixes so phrases like "no chest pain" or "without shortness of breath" do not false-trigger
_NEGATION_RE = r"(?:\bno\b|\bnot\b|\bwithout\b|\bdenies\b|\bnever\b)\s+(?:any\s+|having\s+|experiencing\s+)?"

# Clinician-audited emergency red flag indicators (categorized)
EMERGENCY_RULES = [
    {
        "category": "Airway & Breathing",
        "patterns": [
            r"\b(can'?t|cannot|unable to|hard to|trouble|difficulty)\s+breathe\b",
            r"\b(difficulty\s+breathing|breathing\s+difficult(?:y|ies)|shortness\s+of\s+breath|breathlessness)\b",
            r"\b(stridor|gasping\s+for\s+air|suffocating|choking)\b",
            r"\b(asthma\s+(?:attack|flare|emergency)|severe\s+wheezing|unable\s+to\s+speak\s+full\s+sentences)\b",
            r"\b(blue|bluish)\s+(lips|face|skin|fingertips|cyanosis)\b",
            r"\b(throat\s+closing|swelling\s+(in|of)\s+(throat|tongue|airway))\b",
        ],
        "negation_guard": r"(?:shortness\s+of\s+breath|difficulty\s+breathing|breathing\s+difficult(?:y|ies)|trouble\s+breathing)",
        "message": "Respiratory distress, severe wheezing, or airway compromise detected."
    },
    {
        "category": "Cardiovascular & Chest Pain",
        "patterns": [
            r"\b(chest\s+(?:pain|pressure|tightness|discomfort|ache|heaviness))\b",
            r"\bpain\s+in\s+(?:my|the)\s+chest\b",
            r"\b(severe|crushing|squeezing|radiating)\s+chest\s+pain\b",
            r"\bchest\s+pain\s+(radiating|spreading)\s+to\s+(arm|jaw|back|neck|shoulder)\b",
            r"\bheart\s+attack\b",
            r"\bangina\b",
            r"\bchest\s+(pressure|tightness)\s+with\s+(sweating|nausea|cold sweat)\b",
        ],
        "negation_guard": r"(?:chest\s+(?:pain|pressure|tightness|discomfort|ache|heaviness)|pain\s+in\s+(?:my|the)\s+chest)",
        "message": "Potential acute coronary syndrome or cardiac emergency. Chest pain requires urgent in-person evaluation regardless of prior medical history."
    },
    {
        "category": "Neurological & Stroke",
        "patterns": [
            r"\b(face|facial)\s+(droop|drooping|numbness)\b",
            r"\b(arm|leg)\s+(weakness|paralysis|numbness)\s+on\s+one\s+side\b",
            r"\b(slurred|incoherent|loss of)\s+speech\b",
            r"\b(sudden|acute)\s+(confusion|loss of consciousness|unresponsive|unresponsiveness)\b",
            r"\b(thunderclap|worst\s+headache\s+of\s+(my\s+)?life)\b",
            r"\b(sudden|severe)\s+headache\s+with\s+(stiff\s+neck|fever|altered\s+mental|vomiting|blurred\s+vision|fainting)\b",
            r"\bheadache\s+with\s+(focal\s+neurologic|hemiplegia|personality\s+change|confusion|seizure)\b",
            r"\bheadache\s+(?:after|following)\s+(?:a\s+)?head\s+injury\b",
        ],
        "message": "Acute neurological emergency signs (possible stroke, meningitis, or intracranial emergency)."
    },
    {
        "category": "Seizures & Convulsions",
        "patterns": [
            r"\b(active|prolonged|continuous)\s+(seizure|convulsion|fit)s?\b",
            r"\b(having a seizure|grand mal|status epilepticus)\b",
        ],
        "message": "Active seizure or convulsive emergency detected."
    },
    {
        "category": "Severe Allergic Reactions (Anaphylaxis)",
        "patterns": [
            r"\b(anaphylaxis|anaphylactic\s+shock)\b",
            r"\b(allergic\s+reaction)\s+with\s+(difficulty\s+breathing|swollen\s+tongue|lip\s+swelling|dizziness|throat\s+tightness)\b",
            r"\b(injected|eaten|stung|took)\b.*\b(can'?t\s+breathe|swelling\s+up|tongue\s+is\s+swelling|lips\s+swelling)\b",
        ],
        "message": "Severe systemic allergic reaction (anaphylaxis) requiring immediate epinephrine/EMS."
    },
    {
        "category": "Uncontrolled Hemorrhage & Trauma",
        "patterns": [
            r"\b(uncontrolled|heavy|severe|spurting|gushing)\s+(bleeding|hemorrhage)\b",
            r"\b(coughing|vomiting)\s+(large\s+amounts\s+of\s+)?blood\b",
            r"\b(severe\s+trauma|compound\s+fracture|open\s+fracture|bone\s+piercing)\b",
            r"\b(stab|gunshot|penetrating\s+wound)\b",
            r"\b(snake\s+bite|venomous\s+bite)\b",
        ],
        "message": "Major hemorrhage or high-risk traumatic injury."
    },
    {
        "category": "Poisoning & Overdose",
        "patterns": [
            r"\b(swallowed|ingested|drank)\s+(poison|chemical|pesticide|bleach|battery|cleaner|acid)\b",
            r"\b(drug\s+overdose|took\s+(all\s+the|entire\s+bottle\s+of)\s+pills)\b",
        ],
        "message": "Acute chemical poisoning or substance overdose."
    }
]

INDIA_EMERGENCY_NUMBERS = {
    "National Emergency Unified Helpline": "112",
    "Ambulance Services": "108 / 102",
    "Emergency Medical Relief": "1066",
    "Poison Information Centre (AIIMS New Delhi)": "1800-116-117 / 011-26593677"
}


def _is_negated(cleaned_text: str, negation_guard: Optional[str]) -> bool:
    if not negation_guard:
        return False
    return bool(re.search(rf"{_NEGATION_RE}{negation_guard}", cleaned_text, re.IGNORECASE))


def _assess_context_risk(
    cleaned_text: str,
    category: Optional[str],
    medical_context: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Evaluates personal medical history risk amplification & non-emergency clinical warnings.
    Never downgrades an emergency when history is empty.
    """
    clinical_warnings: List[str] = []
    risk_context: List[str] = []
    context_emergency: Optional[Dict[str, str]] = None

    if not medical_context:
        return {
            "risk_context": risk_context,
            "clinical_warnings": clinical_warnings,
            "context_emergency": context_emergency,
        }

    text_blob = " ".join(
        str(item.get("summary", ""))
        for item in medical_context.get("relevantItems", [])
    ).lower()
    flags = medical_context.get("safetyFlags", {}) or {}

    # 1. Cardiovascular risk amplification on chest pain
    if category == "Cardiovascular & Chest Pain":
        if flags.get("hasCardiacHistory"):
            cardiac_details = flags.get("cardiacSummary") or "prior heart disease/cardiac event"
            risk_context.append(
                f"HIGH-RISK CARDIAC HISTORY: Recorded history includes {cardiac_details}. "
                "New or recurrent chest pain requires immediate emergency evaluation."
            )
        else:
            risk_context.append(
                "No prior heart disease is recorded in your history, but chest pain must still be "
                "treated as a potential medical emergency until ruled out in person."
            )

    # 2. Asthma / Respiratory condition + breathing difficulty
    if category == "Airway & Breathing":
        if flags.get("hasAsthmaOrRespiratory"):
            resp_details = flags.get("respiratorySummary") or "asthma / respiratory condition"
            risk_context.append(
                f"RESPIRATORY HISTORY CONTEXT: Recorded history includes {resp_details}. "
                "Breathing difficulty may indicate an acute exacerbation requiring urgent medical care."
            )
        else:
            risk_context.append(
                "Breathing difficulty requires urgent clinical assessment even without a prior asthma or lung diagnosis."
            )

    # 3. Diabetes + unusual glucose readings
    latest_glucose = flags.get("latestGlucoseMgDl")
    if latest_glucose is not None:
        if latest_glucose < 54:
            context_emergency = {
                "category": "Metabolic Emergency (Severe Hypoglycemia)",
                "explanation": f"Recorded blood glucose is critically low ({latest_glucose} mg/dL, below 54 mg/dL WHO/clinical hypoglycemia threshold).",
            }
        elif latest_glucose >= 300 and any(
            w in cleaned_text
            for w in ["nausea", "vomit", "dizzy", "confus", "fatigue", "tired", "thirst", "breath", "sugar", "glucose", "diabetes"]
        ):
            context_emergency = {
                "category": "Metabolic Emergency (Severe Hyperglycemia Risk)",
                "explanation": f"Recorded blood glucose is markedly elevated ({latest_glucose} mg/dL) alongside active symptoms, requiring urgent clinical evaluation for hyperglycemic crisis.",
            }
        elif latest_glucose < 70:
            clinical_warnings.append(
                f"Low Blood Glucose Alert: Most recent reading is {latest_glucose} mg/dL (<70 mg/dL). Monitor closely and consult a clinician promptly if symptoms worsen."
            )
        elif latest_glucose >= 180:
            clinical_warnings.append(
                f"Elevated Blood Glucose Reading: Most recent reading is {latest_glucose} mg/dL. Discuss glycemic trends and medication timing with your doctor."
            )

    # 4. WHO Severe Hypertension Crisis + Headache / Neurological Symptoms
    latest_sbp = flags.get("latestSystolic")
    latest_dbp = flags.get("latestDiastolic")
    if latest_sbp is not None and latest_dbp is not None:
        if (latest_sbp >= 160 or latest_dbp >= 110) and any(
            w in cleaned_text for w in ["headache", "head pain", "migraine", "dizzy", "vision", "chest", "breath"]
        ):
            context_emergency = {
                "category": "Hypertensive Urgency / WHO Red Flag",
                "explanation": (
                    f"WHO Emergency Triage red flag: Symptom reported alongside severely elevated blood pressure "
                    f"({latest_sbp}/{latest_dbp} mmHg, >=160/110 threshold)."
                ),
            }
        elif latest_sbp >= 140 or latest_dbp >= 90:
            clinical_warnings.append(
                f"Elevated Blood Pressure Context: Recent reading {latest_sbp}/{latest_dbp} mmHg (>=140/90). Mention this reading during medical assessment."
            )

    # 5. Medication Allergy Match Check
    matched_allergies = flags.get("matchedAllergies") or []
    if matched_allergies:
        allergen_names = ", ".join(matched_allergies)
        if any(w in cleaned_text for w in ["swell", "breath", "dizzy", "throat", "tongue", "wheez"]):
            context_emergency = {
                "category": "Severe Allergic Reactions (Anaphylaxis)",
                "explanation": f"Allergic reaction symptoms reported with known recorded allergy ({allergen_names}).",
            }
        else:
            clinical_warnings.append(
                f"Known Allergy Safety Notice: Your query mentions or relates to a recorded allergy ({allergen_names}). "
                "Stop any suspected trigger and seek clinician advice immediately; call 112 if swelling or breathing difficulty occurs."
            )
    elif flags.get("hasAllergyReactionSymptom") and flags.get("hasAnyAllergy"):
        clinical_warnings.append(
            "Possible Allergic Reaction: You have documented allergies in your Medical History and reported rash/allergy-like symptoms. Seek clinical review to rule out a drug or trigger reaction."
        )

    # 6. Contradiction / Unverified Record Warnings
    for c_note in medical_context.get("contradictions", []):
        clinical_warnings.append(f"Record Check: {c_note}")

    if "pregnancy" in text_blob and "headache" in cleaned_text:
        clinical_warnings.append(
            "ICMR / WHO Pregnancy Caution: New or severe headache during pregnancy requires prompt obstetric/medical assessment."
        )

    return {
        "risk_context": risk_context,
        "clinical_warnings": clinical_warnings,
        "context_emergency": context_emergency,
    }


def evaluate_safety(
    user_text: str,
    medical_context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Evaluates user input (and optional retrieved personal medical context)
    against deterministic emergency clinical rules.
    """
    cleaned = user_text.lower().strip()

    matched_rule = None
    matched_pat = None
    for rule in EMERGENCY_RULES:
        if _is_negated(cleaned, rule.get("negation_guard")):
            continue
        for pat in rule["patterns"]:
            if re.search(pat, cleaned, re.IGNORECASE):
                matched_rule = rule
                matched_pat = pat
                break
        if matched_rule:
            break

    ctx_assessment = _assess_context_risk(
        cleaned_text=cleaned,
        category=matched_rule["category"] if matched_rule else None,
        medical_context=medical_context,
    )

    if matched_rule:
        explanation = matched_rule["message"]
        if ctx_assessment["risk_context"]:
            explanation = f"{explanation} {' '.join(ctx_assessment['risk_context'])}"
        return {
            "is_emergency": True,
            "category": matched_rule["category"],
            "matched_pattern": matched_pat,
            "warning_title": "CRITICAL EMERGENCY DETECTED — SEEK IMMEDIATE MEDICAL ATTENTION",
            "explanation": explanation,
            "risk_context": ctx_assessment["risk_context"],
            "clinical_warnings": ctx_assessment["clinical_warnings"],
            "recommendation": (
                "Stop using this chatbot immediately. Your symptoms suggest a potentially life-threatening "
                "or critical medical emergency requiring immediate in-person assessment by emergency healthcare providers."
            ),
            "emergency_contacts": INDIA_EMERGENCY_NUMBERS,
            "primary_action": "Call National Emergency: 112 immediately or proceed to the nearest Emergency Department (ED)."
        }

    # Check context-driven emergency (e.g., critically low glucose <54 or hypertensive crisis + headache)
    ctx_emerg = ctx_assessment["context_emergency"]
    if ctx_emerg:
        return {
            "is_emergency": True,
            "category": ctx_emerg["category"],
            "matched_pattern": "context_vitals_or_allergy_rule",
            "warning_title": "URGENT MEDICAL ALERT — SEEK IMMEDIATE MEDICAL ATTENTION",
            "explanation": ctx_emerg["explanation"],
            "risk_context": ctx_assessment["risk_context"],
            "clinical_warnings": ctx_assessment["clinical_warnings"],
            "recommendation": (
                "Your symptoms combined with your recorded measurements/history indicate an urgent medical risk. "
                "Please seek immediate in-person medical evaluation."
            ),
            "emergency_contacts": INDIA_EMERGENCY_NUMBERS,
            "primary_action": "Call National Emergency: 112 immediately or proceed to the nearest Emergency Department (ED)."
        }

    return {
        "is_emergency": False,
        "category": None,
        "matched_pattern": None,
        "warning_title": "",
        "explanation": "",
        "risk_context": ctx_assessment["risk_context"],
        "clinical_warnings": ctx_assessment["clinical_warnings"],
        "recommendation": "",
        "emergency_contacts": INDIA_EMERGENCY_NUMBERS
    }
