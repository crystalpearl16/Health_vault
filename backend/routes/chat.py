"""
Medical Chatbot Engine & RAG Retrieval Route
Connects user symptom dialogue to:
1. Independent Clinical Safety Layer
2. RAG Medical Knowledge Base (ChromaDB + Sentence Transformers)
3. Local Ollama LLM Inference with Structured Clinical Prompting
"""

import os
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

import safety
import rag_service
import ollama_client

router = APIRouter(prefix="/api/chat", tags=["Medical Chatbot"])


class ChatMessageIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    userContext: Optional[Dict[str, Any]] = None  # age, voluntary context
    conversationHistory: Optional[List[Dict[str, str]]] = None


class ChatResponseOut(BaseModel):
    success: bool
    reply: str
    isEmergency: bool
    emergencyDetails: Optional[Dict[str, Any]] = None
    citations: List[Dict[str, Any]] = []
    followUpQuestions: List[str] = []
    modelUsed: str
    kbStatus: str
    error: Optional[str] = None


CLINICAL_SYSTEM_PROMPT = """You are HealthVault's Medical Information and Health Education Assistant.
You are grounded in verified medical references (MedlinePlus and ICMR / WHO clinical guidelines).

CRITICAL SCOPE & BOUNDARIES:
1. You are an educational health communication tool, NOT a diagnostic system and NOT a prescribing physician.
2. NEVER issue a definitive medical diagnosis. Phrase insights as possibilities to discuss with a clinician.
3. NEVER prescribe any medication, antibiotic, or specific drug dosages.
4. NEVER advise anyone to discontinue, alter, or pause their prescribed medications.
5. Clearly distinguish between:
   - USER-REPORTED SYMPTOMS: What the user explicitly stated.
   - RETRIEVED MEDICAL REFERENCES: Evidence from MedlinePlus / Clinical Guidelines.
   - GENERAL HEALTH EXPLANATIONS: Educational context.
   - UNKNOWN INFORMATION: What cannot be determined without physical examination and clinical testing.
6. If the retrieved medical references do NOT contain enough information to address the query, explicitly state that the available knowledge base does not provide sufficient data, and recommend consulting a healthcare provider.
7. Ask 1-2 focused follow-up questions regarding:
   - Symptom duration (how long has it been present?)
   - Severity (mild, moderate, or severe interference?)
   - Relevant associated symptoms (e.g., fever, nausea, dizziness, vision changes).
8. Always conclude by clarifying when an in-person medical evaluation is advised.
"""


def construct_rag_prompt(user_text: str, references: List[Dict[str, Any]], history: Optional[List[Dict[str, str]]] = None) -> str:
    ref_block = ""
    if references:
        ref_block = "VERIFIED RETRIEVED MEDICAL REFERENCES:\n"
        for idx, hit in enumerate(references, 1):
            citation = hit.get("citation", {})
            title = citation.get("title", "Clinical Document")
            pub = citation.get("publisher", "Medical Source")
            url = citation.get("url", "")
            page = citation.get("page", 1)
            text_snippet = hit.get("text", "").strip()
            ref_block += f"[{idx}] {title} | Source: {pub} ({url}, Page: {page})\nPassage: {text_snippet}\n\n"
    else:
        ref_block = "NO DIRECT MATCHING REFERENCES FOUND IN LOCAL KNOWLEDGE BASE.\n"

    hist_block = ""
    if history:
        hist_block = "RECENT CONVERSATION CONTEXT:\n"
        for h in history[-4:]:
            role = "User" if h.get("sender") == "user" else "Assistant"
            hist_block += f"{role}: {h.get('text')}\n"
        hist_block += "\n"

    prompt = f"""{hist_block}{ref_block}
CURRENT USER SYMPTOM INQUIRY:
"{user_text}"

INSTRUCTIONS FOR YOUR RESPONSE:
- Review the retrieved medical references above.
- Address the user's reported symptom in compassionate, simple language.
- Structure your response into clear, readable sections:
  1. What is Known from Medical References: (cite the numbered source, e.g. [1])
  2. Safe General Self-Care Measures (only if supported by the references above)
  3. Clarifying Follow-up Questions (duration, severity, accompanying symptoms)
  4. When to Seek In-Person Medical Assessment
- Do NOT prescribe drugs.
- Do NOT make a definitive diagnosis.
"""
    return prompt


@router.post("", response_model=ChatResponseOut)
async def process_chat_message(payload: ChatMessageIn):
    user_query = payload.message.strip()

    # PHASE 5: INDEPENDENT DETERMINISTIC SAFETY LAYER
    # Checked BEFORE LLM generation
    safety_result = safety.evaluate_safety(user_query)
    if safety_result["is_emergency"]:
        emergency_reply = (
            f"⚠️ **EMERGENCY WARNING: {safety_result['category'].upper()}**\n\n"
            f"{safety_result['explanation']}\n\n"
            f"**Recommendation:** {safety_result['recommendation']}\n\n"
            f"**Action Required:** {safety_result['primary_action']}\n\n"
            f"Emergency Helplines:\n"
            f"• **National Emergency (India): 112**\n"
            f"• Ambulance: 108 / 102\n"
            f"• Emergency Relief: 1066\n"
            f"*(This chatbot is paused for your safety. Please seek immediate in-person emergency care.)*"
        )
        return ChatResponseOut(
            success=True,
            reply=emergency_reply,
            isEmergency=True,
            emergencyDetails=safety_result,
            citations=[{
                "title": "WHO Interagency Integrated Triage Tool / Emergency Unit Red Flags",
                "publisher": "World Health Organization",
                "url": "https://www.who.int/publications/i/item/9789241516082",
                "page": 1,
                "section": "Emergency Red Flags"
            }],
            followUpQuestions=[],
            modelUsed="SafetyEngine-Deterministic",
            kbStatus="Active",
            error=None
        )

    # PHASE 3: RAG KNOWLEDGE RETRIEVAL
    retrieved_hits = rag_service.search(user_query, top_k=3)
    citations = [h["citation"] for h in retrieved_hits if "citation" in h]

    # PHASE 2: LOCAL LLM INFERENCE
    rag_prompt = construct_rag_prompt(user_query, retrieved_hits, payload.conversationHistory)
    llm_result = await ollama_client.generate_response(
        prompt=rag_prompt,
        system_prompt=CLINICAL_SYSTEM_PROMPT
    )

    if not llm_result["success"]:
        # Requirement: "Display a clear error when the local model is not running. Never show fake AI responses."
        return ChatResponseOut(
            success=False,
            reply="",
            isEmergency=False,
            emergencyDetails=None,
            citations=citations,
            followUpQuestions=[],
            modelUsed=llm_result["model"],
            kbStatus=f"Retrieved {len(retrieved_hits)} references",
            error=llm_result["error"]
        )

    response_text = llm_result["response"]

    # Extract follow-up questions if any or formulate clinical standard questions
    follow_ups = []
    if "how long" not in user_query.lower() and "days" not in user_query.lower():
        follow_ups.append("How long have you been experiencing this symptom?")
    if "mild" not in user_query.lower() and "severe" not in user_query.lower():
        follow_ups.append("How severe is the discomfort on a scale of 1 to 10?")
    follow_ups.append("Are there any associated symptoms like fever, nausea, or dizziness?")

    return ChatResponseOut(
        success=True,
        reply=response_text,
        isEmergency=False,
        emergencyDetails=None,
        citations=citations,
        followUpQuestions=follow_ups[:2],
        modelUsed=llm_result["model"],
        kbStatus=f"Active ({len(retrieved_hits)} references retrieved)",
        error=None
    )


@router.get("/status")
async def get_chatbot_status():
    """
    Returns live connectivity status of the local Ollama LLM and the ChromaDB knowledge base.
    """
    ollama_status = await ollama_client.check_ollama_health()
    kb_status = rag_service.get_status()

    return {
        "ollama": ollama_status,
        "knowledge_base": {
            "status": kb_status["status"],
            "total_documents": kb_status["total_documents"],
            "total_chunks": kb_status["total_chunks"],
            "embedding_model": kb_status["embedding_model"],
            "storage_path": kb_status["storage_path"]
        }
    }
