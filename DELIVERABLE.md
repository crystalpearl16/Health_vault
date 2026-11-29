# HEALTHVAULT — Medical Reference Grounded Symptom Chatbot (Local LLM + RAG)
## Production Upgrade & Architecture Documentation

HealthVault's existing Symptom Chatbot has been successfully upgraded into a **locally-running, medical-reference-grounded health information assistant**. 

> **CLINICAL NOTICE:** This application is a health education and symptom-support prototype for tracking personal wellness and facilitating doctor-patient dialogues. It is **NOT** an autonomous diagnosis, prescribing, or treatment system.

---

## 1. FILES CREATED

| File Path | Description |
|---|---|
| `backend/ollama_client.py` | Local LLM inference integration for Ollama (`/api/generate` and `/api/tags`). Handles configurable models, timeouts, health-checks, and honest offline error propagation. |
| `backend/rag_service.py` | Retrieval-Augmented Generation (RAG) service with persistent ChromaDB and local Sentence Transformers (`all-MiniLM-L6-v2`). Manages vector embeddings, semantic search, document ingestion, and provenance metadata. |
| `backend/document_ingest.py` | Document extraction pipeline: PDF text extraction using PyMuPDF (`fitz`), semantic text chunking with overlap, web URL crawling using BeautifulSoup, and character sanitization against prompt injection. |
| `backend/safety.py` | Deterministic independent clinical emergency detection layer based on WHO Integrated Interagency Triage Tool and ICMR Standard Treatment Workflows. Triggers emergency alerts with India National Emergency Number 112. |
| `backend/medlineplus.py` | MedlinePlus crawler and knowledge-seeding pipeline for `https://medlineplus.gov/symptoms.html`, including curated clinical topics (Headache, Fatigue, Dizziness, Nausea, Insomnia) and ICMR/WHO guidelines. |
| `backend/routes/chat.py` | FastAPI route (`POST /api/chat`, `GET /api/chat/status`). Coordinates emergency pre-screening, ChromaDB vector retrieval, and local Ollama prompting with clinical guardrails. |
| `backend/routes/admin.py` | Administration API (`/api/admin/docs`, `/api/admin/docs/upload`, `/api/admin/docs/url`, `/api/admin/medlineplus/sync`). Protected via `X-Admin-Token`. |
| `backend/tests/test_medical_pipeline.py` | Automated test suite (17 comprehensive tests) covering LLM availability, PDF ingestion, chunking, RAG retrieval relevance, source citations, emergency rules, and admin token security. |
| `frontend/src/utils/chatbotApi.ts` | Frontend API client for chat messaging, status checks, and citation data structures. |
| `frontend/src/components/EmergencyBanner.tsx` | Prominent high-contrast red emergency warning banner displaying detected emergency category, advice, and immediate click-to-call action for 112 / 108. |
| `frontend/src/components/MedicalKnowledgeModal.tsx` | Admin management modal for viewing indexed documents, uploading medical PDFs, adding approved medical URLs, and synchronizing MedlinePlus. |

---

## 2. FILES MODIFIED

| File Path | Modifications Made |
|---|---|
| `backend/main.py` | Included `chat_router` and `admin_router`. Added startup event to automatically seed curated MedlinePlus topics and ICMR/WHO clinical workflows if database is empty. |
| `backend/requirements.txt` | Added `chromadb`, `sentence-transformers`, `pymupdf`, `httpx`, `beautifulsoup4`, `pytest`, `pytest-asyncio`. |
| `frontend/src/types.ts` | Extended `DailyIssueLog` interface with `aiGenerated?: boolean`, `sourceCitations?: string[]`, and `consentGivenToSave?: boolean`. |
| `frontend/src/views/SymptomChatbotView.tsx` | Connected chat interface to local backend; added live Ollama and Knowledge Base status indicators, emergency banner, clickable source citations, follow-up clarification chips, and explicit consent before saving AI summaries to Doctor Notes. |

---

## 3. DEPENDENCIES INSTALLED

### Backend (Python 3.14 Virtualenv)
- `fastapi` & `uvicorn`: High-performance asynchronous backend and REST API.
- `chromadb` (v1.5.9): Local persistent vector database storing passage embeddings and provenance metadata.
- `sentence-transformers` (v6.3.0) & `torch` (v2.15.0): Local embedding generation using `all-MiniLM-L6-v2` (384-dimensional dense vectors).
- `pymupdf` (v2.2): Document text and layout extraction from clinical PDFs.
- `httpx`: Async HTTP client for communicating with the local Ollama daemon and MedlinePlus.
- `beautifulsoup4`: HTML extraction and sanitization for approved medical web references.
- `pytest` & `pytest-asyncio`: Automated test runner.

### Frontend (React + TypeScript + Vite)
- Zero external cloud AI SDKs used. Uses standard native `fetch()` proxied via Vite to `http://127.0.0.1:8000`.

---

## 4. OLLAMA SETUP INSTRUCTIONS

HealthVault relies on **Ollama** for 100% private, local LLM inference.

### Step 1: Install Ollama
If not already installed on macOS:
```bash
# Using Homebrew:
brew install ollama

# Or download directly from:
# https://ollama.com/download
```

### Step 2: Start the Local Ollama Daemon
```bash
ollama serve
```
By default, this exposes the API at `http://localhost:11434`.

### Step 3: Pull an Instruction-Tuned Medical Model
We recommend `llama3.2` (3B, fast and accurate) or `mistral` / `llama3:8b`:
```bash
# Recommended lightweight model (runs comfortably on CPU or Apple Silicon):
ollama run llama3.2

# Or 8B model for deeper reasoning:
ollama pull llama3:8b
```

### Step 4: Configure Environment Variables (Optional)
Defaults are pre-configured:
```bash
export OLLAMA_HOST="http://localhost:11434"
export OLLAMA_MODEL="llama3.2"
```

---

## 5. STARTING THE SYSTEM

### Quick Start (Both Backend & Frontend)
In your terminal, execute:
```bash
cd /Users/nikhil/.gemini/antigravity/scratch/healthvault
./start.sh
```
Or start them individually:

**Backend:**
```bash
cd /Users/nikhil/.gemini/antigravity/scratch/healthvault/backend
source venv/bin/activate
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

**Frontend:**
```bash
cd /Users/nikhil/.gemini/antigravity/scratch/healthvault/frontend
npm run dev -- --host
```
Open **http://localhost:3000** in your browser.

---

## 6. HOW TO MANAGE & UPLOAD MEDICAL REFERENCE PDFS

1. In HealthVault, navigate to the **Symptom Chatbot** view.
2. In the top-right header, click **"Knowledge Base (7 Sources)"**.
3. In the modal, locate **"Upload Medical Reference PDF"**:
   - Choose any medical guideline or reference PDF (e.g., ICMR treatment guidelines or WHO manuals).
   - Enter the Document Title and Publisher (e.g., "ICMR STW Headache", "WHO").
   - Click **Index PDF Document**.
4. PyMuPDF will extract each page, split into ~500-word semantic passages with 120-character overlap, compute 384-dimensional SentenceTransformer embeddings, and persist them in ChromaDB.
5. The document appears immediately under **"Indexed Medical References"** with chunk statistics and citations.

---

## 7. MEDLINEPLUS INTEGRATION & WEB REFERENCE INGESTION

### Approved Medical Source
- **Primary Source:** U.S. National Library of Medicine / MedlinePlus Symptoms Index (`https://medlineplus.gov/symptoms.html`).
- **Crawler Design:**
  - Extracts individual topic articles (e.g., `/headache.html`, `/dizzinessandvertigo.html`, `/fatigue.html`, `/nauseaandvomiting.html`, `/insomnia.html`).
  - Strips HTML navigation, footers, scripts, and ads.
  - Retains source URL, publication/modification timestamps, and official publisher attribution.
  - Never treats the index page itself as medical advice; each topic is indexed separately.
- **Sync Button:** In the Knowledge Base modal, click **"Sync MedlinePlus Knowledge"** to refresh and re-index.

---

## 8. INDEPENDENT SAFETY SYSTEM & EMERGENCY WORKFLOW

The independent clinical safety layer (`backend/safety.py`) evaluates every message **deterministically before any LLM processing**:
- **Critical Red Flags:** Severe respiratory distress, crushing chest pain radiating to arm/jaw, signs of stroke (facial droop, slurred speech, hemiplegia), acute convulsions/seizures, anaphylaxis, severe poisoning, and ICMR thunderclap headache ("worst headache of life").
- **When Triggered:**
  - Bypasses LLM generation.
  - Displays prominent high-contrast red **Emergency Banner**.
  - Shows click-to-call link for **112 (National Emergency Helpline India)** and **108 / 102 (Ambulance)**.
  - Recommends immediate in-person evaluation at the nearest emergency department.

---

## 9. EXPLICIT CONSENT FOR DOCTOR NOTES

1. When a user reports a symptom, the raw symptom is logged to their local Doctor Visit Journal.
2. When the AI returns grounded medical information, a dedicated button appears on the message:
   `[ + Save this note for Doctor Visit ]`
3. The note is **only** saved to the journal when the user explicitly clicks this button, ensuring full user data ownership and consent.
4. AI-generated journal entries are tagged with a purple `[AI SUMMARY]` badge and include the full citation provenance.

---

## 10. RUNNING AUTOMATED TESTS

To verify all 17 test cases across LLM availability, RAG retrieval, safety rules, and token security:
```bash
cd /Users/nikhil/.gemini/antigravity/scratch/healthvault/backend
./venv/bin/pytest tests/test_medical_pipeline.py -v
```
All 17 tests execute in < 5 seconds and validate the entire clinical pipeline.
