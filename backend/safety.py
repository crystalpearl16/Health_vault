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

# Clinician-audited emergency red flag indicators (categorized)
EMERGENCY_RULES = [
    {
        "category": "Airway & Breathing",
        "patterns": [
            r"\b(can'?t|cannot|unable to)\s+breathe\b",
            r"\b(severe|extreme)\s+(shortness of breath|difficulty breathing|breathlessness)\b",
            r"\b(stridor|gasping for air|suffocating|choking)\b",
            r"\b(blue|bluish)\s+(lips|face|skin|fingertips|cyanosis)\b",
            r"\b(throat\s+closing|swelling\s+(in|of)\s+(throat|tongue|airway))\b",
        ],
        "message": "Severe respiratory distress or airway compromise detected."
    },
    {
        "category": "Cardiovascular & Chest Pain",
        "patterns": [
            r"\b(severe|crushing|squeezing|radiating)\s+chest\s+pain\b",
            r"\bchest\s+pain\s+(radiating|spreading)\s+to\s+(arm|jaw|back|neck|shoulder)\b",
            r"\bheart\s+attack\b",
            r"\bchest\s+(pressure|tightness)\s+with\s+(sweating|nausea|cold sweat)\b",
        ],
        "message": "Potential acute coronary syndrome or severe chest emergency."
    },
    {
        "category": "Neurological & Stroke",
        "patterns": [
            r"\b(face|facial)\s+(droop|drooping|numbness)\b",
            r"\b(arm|leg)\s+(weakness|paralysis|numbness)\s+on\s+one\s+side\b",
            r"\b(slurred|incoherent|loss of)\s+speech\b",
            r"\b(sudden|acute)\s+(confusion|loss of consciousness|unresponsive|unresponsiveness)\b",
            r"\b(thunderclap|worst\s+headache\s+of\s+(my\s+)?life)\b",
            r"\b(sudden|severe)\s+headache\s+with\s+(stiff\s+neck|fever|altered\s+mental|vomiting)\b",
            r"\bheadache\s+with\s+(focal\s+neurologic|hemiplegia|personality\s+change)\b",
        ],
        "message": "Acute neurological emergency signs (possible stroke or intracranial hemorrhage)."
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
            r"\b(allergic\s+reaction)\s+with\s+(difficulty\s+breathing|swollen\s+tongue|lip\s+swelling|dizziness)\b",
            r"\b(injected|eaten|stung)\s+and\s+(can'?t\s+breathe|swelling\s+up)\b",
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

def evaluate_safety(user_text: str) -> Dict[str, Any]:
    """
    Evaluates user input against deterministic emergency clinical rules.
    Returns:
    {
        "is_emergency": bool,
        "category": str or None,
        "matched_pattern": str or None,
        "warning_title": str,
        "recommendation": str,
        "emergency_contacts": dict
    }
    """
    cleaned = user_text.lower().strip()
    
    for rule in EMERGENCY_RULES:
        for pat in rule["patterns"]:
            if re.search(pat, cleaned, re.IGNORECASE):
                return {
                    "is_emergency": True,
                    "category": rule["category"],
                    "matched_pattern": pat,
                    "warning_title": "CRITICAL EMERGENCY DETECTED — SEEK IMMEDIATE MEDICAL ATTENTION",
                    "explanation": rule["message"],
                    "recommendation": (
                        "Stop using this chatbot immediately. Your symptoms suggest a potentially life-threatening "
                        "or critical medical emergency requiring immediate in-person assessment by emergency healthcare providers."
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
        "recommendation": "",
        "emergency_contacts": INDIA_EMERGENCY_NUMBERS
    }
