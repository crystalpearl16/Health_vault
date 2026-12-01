"""
Medical Chatbot Engine & Personalized RAG Retrieval Route
Architecture:
Existing Medical RAG (ICMR, WHO, MedlinePlus)
  + User Personal Medical History Retrieval (consent-gated, user-isolated)
  + Independent Deterministic Safety Assessment
  -> Local Ollama Inference -> Personalized Health Response
"""

import asyncio
import time
from typing import List, Dict, Any, Optional, Tuple
from fastapi import APIRouter
from pydantic import BaseModel, Field

import safety
import rag_service
import ollama_client
import history_retrieval

router = APIRouter(prefix="/api/chat", tags=["Medical Chatbot"])

# Request-lifecycle deduplication keyed strictly by (userId, requestId) so identical
# symptom text sent intentionally across separate turns is NEVER suppressed.
_INFLIGHT_REQUESTS: Dict[Tuple[str, str], asyncio.Future] = {}
_RECENT_RESPONSES: Dict[Tuple[str, str], Tuple[float, "ChatResponseOut"]] = {}
_REQUEST_TTL_SECONDS = 60.0


class ChatMessageIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    requestId: Optional[str] = Field(default=None, max_length=128)
    userId: Optional[str] = None
    userContext: Optional[Dict[str, Any]] = None
    conversationHistory: Optional[List[Dict[str, str]]] = None
    historyConsentGranted: bool = False
    personalHistory: Optional[Dict[str, Any]] = None


class ChatResponseOut(BaseModel):
    success: bool
    reply: str
    isEmergency: bool
    emergencyDetails: Optional[Dict[str, Any]] = None
    citations: List[Dict[str, Any]] = []
    followUpQuestions: List[str] = []
    relevantHistoryUsed: List[Dict[str, Any]] = []
    clinicalWarnings: List[str] = []
    missingInfo: List[str] = []
    contradictions: List[str] = []
    historyConsentActive: bool = False
    modelUsed: str
    kbStatus: str
    error: Optional[str] = None


CLINICAL_SYSTEM_PROMPT = """You are a Health Education Summarizer for HealthVault.
Your role is strictly educational: summarize the retrieved MedlinePlus, ICMR, and WHO reference excerpts and explain how the user's recorded personal health context relates to those educational facts.
Always:
- State that you are sharing educational reference information for discussion with a clinician (never diagnose or prescribe).
- Explain which retrieved personal health records are relevant and why they matter.
- Cite the provided reference passages as [1], [2], etc.
- Mention any missing, unverified, or contradictory records clearly.
- Highlight warning signs and advise professional medical evaluation.
- End with a short 3-4 line plain-language summary explaining in simple words what safe comfort steps can help the patient get relief from their symptoms.
"""


def construct_rag_prompt(
    user_text: str,
    references: List[Dict[str, Any]],
    history: Optional[List[Dict[str, str]]] = None,
    personal_context: Optional[Dict[str, Any]] = None,
    clinical_warnings: Optional[List[str]] = None,
    history_consent_granted: bool = False,
) -> str:
    ref_block = ""
    if references:
        ref_block = "VERIFIED MEDICAL REFERENCES (cite using [1], [2], etc.):\n"
        for idx, hit in enumerate(references, 1):
            citation = hit.get("citation", {})
            title = citation.get("title", "Clinical Document")
            pub = citation.get("publisher", "Medical Source")
            section = citation.get("section", "General")
            text_snippet = hit.get("text", "").strip()
            ref_block += f"[{idx}] {title} ({pub}, Section: {section}):\n{text_snippet}\n\n"
    else:
        ref_block = "MEDICAL REFERENCES: No direct matching passage was found in the local knowledge base.\n\n"

    personal_block = ""
    if not history_consent_granted:
        personal_block = (
            "PERSONAL MEDICAL HISTORY: Disabled (user has not granted consent).\n\n"
        )
    elif personal_context:
        rel_items = personal_context.get("relevantItems") or []
        personal_block = "RELEVANT PERSONAL MEDICAL HISTORY:\n"
        if rel_items:
            for item in rel_items:
                personal_block += (
                    f"- {item.get('category')}: {item.get('summary')} "
                    f"(source: {item.get('source')}, date: {str(item.get('recordedDate'))[:10]}, "
                    f"status: {item.get('verificationStatus')}; relevance: {item.get('whyRelevant')})\n"
                )
        else:
            personal_block += "- No matching personal medical history records are on file.\n"

        if clinical_warnings:
            personal_block += "Notable Readings / Alerts:\n"
            for w in clinical_warnings:
                personal_block += f"- {w}\n"

        contradictions = personal_context.get("contradictions") or []
        if contradictions:
            personal_block += "Record Contradictions to Note:\n"
            for c in contradictions:
                personal_block += f"- {c}\n"

        missing = personal_context.get("missingInfo") or []
        if missing:
            personal_block += "Missing Information:\n"
            for m in missing:
                personal_block += f"- {m}\n"

        unverified = personal_context.get("unverifiedItems") or []
        if unverified:
            personal_block += "Unverified Records:\n"
            for u in unverified:
                personal_block += f"- {u}\n"
        personal_block += "\n"

    hist_block = ""
    if history:
        hist_block = "RECENT CONVERSATION:\n"
        for h in history[-4:]:
            role = "User" if h.get("sender") == "user" else "Assistant"
            hist_block += f"{role}: {h.get('text')}\n"
        hist_block += "\n"

    prompt = f"""{hist_block}{personal_block}{ref_block}
USER QUESTION: "{user_text}"

Write a compassionate, clear educational response organized into these 5 short sections:
1. Relevant Medical History & Why It Matters (explain which items above relate to the symptom and why, plus any missing, unverified, or contradictory records)
2. What Medical References Say (summarize the references above and cite [1], [2], etc.)
3. Warning Signs & When to Seek Care (mention red flags and abnormal readings)
4. Safe Next Steps & Follow-Up Questions (1-2 clarifying questions and recommending medical evaluation)
5. Simple Relief Summary (In Plain Words): Write 3-4 short, everyday sentences telling the patient clearly what safe comfort steps from the references above can help relieve their symptoms (for example rest, hydration, posture/sleep habits, or avoiding triggers—never prescribing drugs or giving false reassurance), and remind them to see a doctor if symptoms continue or worsen.
"""
    return prompt


async def _execute_chat_pipeline(payload: ChatMessageIn) -> ChatResponseOut:
    user_query = payload.message.strip()
    active_user_id = (payload.userId or "local-user").strip()

    # 1. PERSONALIZED MEDICAL HISTORY RETRIEVAL (strictly consent-gated & user-isolated)
    personal_context: Optional[Dict[str, Any]] = None
    if payload.historyConsentGranted and payload.personalHistory:
        personal_context = history_retrieval.retrieve_relevant_history(
            user_id=active_user_id,
            query=user_query,
            history_payload=payload.personalHistory,
        )

    relevant_items = personal_context.get("relevantItems", []) if personal_context else []
    missing_info = personal_context.get("missingInfo", []) if personal_context else []
    contradictions = personal_context.get("contradictions", []) if personal_context else []

    # 2. INDEPENDENT DETERMINISTIC SAFETY LAYER (Checked BEFORE LLM generation)
    safety_result = safety.evaluate_safety(user_query, medical_context=personal_context)
    clinical_warnings = safety_result.get("clinical_warnings", [])

    if safety_result["is_emergency"]:
        risk_ctx_lines = safety_result.get("risk_context") or []
        risk_ctx_block = (
            "\n\n**Relevant Risk Context:** " + " ".join(risk_ctx_lines)
            if risk_ctx_lines
            else ""
        )
        emergency_reply = (
            f"⚠️ **EMERGENCY WARNING: {safety_result['category'].upper()}**\n\n"
            f"{safety_result['explanation']}{risk_ctx_block}\n\n"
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
                "section": "Triage Priority Categories"
            }],
            followUpQuestions=[],
            relevantHistoryUsed=relevant_items,
            clinicalWarnings=clinical_warnings,
            missingInfo=missing_info,
            contradictions=contradictions,
            historyConsentActive=bool(payload.historyConsentGranted and personal_context is not None),
            modelUsed="SafetyEngine-Deterministic",
            kbStatus="Active",
            error=None
        )

    # 3. EXISTING MEDICAL RAG RETRIEVAL (ICMR, WHO, MedlinePlus)
    retrieved_hits = rag_service.search(user_query, top_k=3)
    citations = [h["citation"] for h in retrieved_hits if "citation" in h]

    # 4. LOCAL OLLAMA INFERENCE WITH PERSONALIZED CONTEXT
    rag_prompt = construct_rag_prompt(
        user_text=user_query,
        references=retrieved_hits,
        history=payload.conversationHistory,
        personal_context=personal_context,
        clinical_warnings=clinical_warnings,
        history_consent_granted=payload.historyConsentGranted,
    )
    llm_result = await ollama_client.generate_response(
        prompt=rag_prompt,
        system_prompt=CLINICAL_SYSTEM_PROMPT
    )

    if not llm_result["success"]:
        return ChatResponseOut(
            success=False,
            reply="",
            isEmergency=False,
            emergencyDetails=None,
            citations=citations,
            followUpQuestions=[],
            relevantHistoryUsed=relevant_items,
            clinicalWarnings=clinical_warnings,
            missingInfo=missing_info,
            contradictions=contradictions,
            historyConsentActive=bool(payload.historyConsentGranted and personal_context is not None),
            modelUsed=llm_result["model"],
            kbStatus=f"Retrieved {len(retrieved_hits)} references",
            error=llm_result["error"]
        )

    response_text = llm_result["response"]

    follow_ups = []
    if "how long" not in user_query.lower() and "days" not in user_query.lower():
        follow_ups.append("How long have you been experiencing this symptom?")
    if "mild" not in user_query.lower() and "severe" not in user_query.lower():
        follow_ups.append("How severe is the discomfort on a scale of 1 to 10?")
    if personal_context and any("blood pressure" in m.lower() for m in missing_info):
        follow_ups.append("Have you checked your blood pressure recently?")
    elif personal_context and any("glucose" in m.lower() for m in missing_info):
        follow_ups.append("Have you checked your blood glucose recently?")
    else:
        follow_ups.append("Are there any associated symptoms like fever, nausea, or dizziness?")

    return ChatResponseOut(
        success=True,
        reply=response_text,
        isEmergency=False,
        emergencyDetails=None,
        citations=citations,
        followUpQuestions=follow_ups[:2],
        relevantHistoryUsed=relevant_items,
        clinicalWarnings=clinical_warnings,
        missingInfo=missing_info,
        contradictions=contradictions,
        historyConsentActive=bool(payload.historyConsentGranted and personal_context is not None),
        modelUsed=llm_result["model"],
        kbStatus=f"Active ({len(retrieved_hits)} references retrieved)",
        error=None
    )


@router.post("", response_model=ChatResponseOut)
async def process_chat_message(payload: ChatMessageIn):
    req_id = (payload.requestId or "").strip()
    active_user_id = (payload.userId or "local-user").strip()

    if not req_id:
        return await _execute_chat_pipeline(payload)

    key = (active_user_id, req_id)
    now = time.monotonic()

    # Evict stale cached request results
    expired_keys = [k for k, (ts, _) in _RECENT_RESPONSES.items() if now - ts > _REQUEST_TTL_SECONDS]
    for k in expired_keys:
        _RECENT_RESPONSES.pop(k, None)

    if key in _RECENT_RESPONSES:
        return _RECENT_RESPONSES[key][1]

    if key in _INFLIGHT_REQUESTS:
        return await asyncio.shield(_INFLIGHT_REQUESTS[key])

    loop = asyncio.get_running_loop()
    fut: asyncio.Future = loop.create_future()
    _INFLIGHT_REQUESTS[key] = fut
    try:
        result = await _execute_chat_pipeline(payload)
        if result.success:
            if len(_RECENT_RESPONSES) >= 128:
                oldest_key = min(_RECENT_RESPONSES.items(), key=lambda item: item[1][0])[0]
                _RECENT_RESPONSES.pop(oldest_key, None)
            _RECENT_RESPONSES[key] = (time.monotonic(), result)
        fut.set_result(result)
        return result
    except Exception as exc:
        if not fut.done():
            fut.set_exception(exc)
        raise
    finally:
        _INFLIGHT_REQUESTS.pop(key, None)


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
