# HealthVault: A Privacy-Preserving, Locally Grounded Clinical Dialogue Assistant via Hybrid Vector RAG and Local Small Language Models

**Authors:** HealthVault Engineering Team  
**Affiliation:** wHACKiest 2026 / HealthVault Open Systems Architecture  
**Date:** November 2026  
**Document Type:** Technical Monograph & Architectural Research Paper  

---

## Abstract
Modern clinical conversational agents often suffer from two major limitations: (1) sensitive Patient Health Information (PHI) leakage to third-party proprietary Cloud API providers, and (2) stochastic generative hallucinations lacking grounded medical evidentiary provenance. This paper presents the architecture, engineering design, and mathematical foundations of the **HealthVault Backend Intelligence Engine**. HealthVault introduces a multi-tiered, privacy-first framework integrating a local, instruction-tuned Small Language Model (SLM; LLaMA 3.2) orchestrated alongside an independent deterministic clinical safety layer and a Retrieval-Augmented Generation (RAG) vector database (ChromaDB + SentenceTransformers). Furthermore, we detail the underlying foundational theory of LLM pre-training, fine-tuning methodologies (Supervised Fine-Tuning and Direct Preference Optimization), quantization mechanics (GGUF/Q8_0), and the exact local deployment infrastructure leveraging Ollama.

---

## 1. Introduction & Problem Formulation

Healthcare consumer applications demand strict compliance with privacy standards (such as HIPAA, GDPR, and India's Digital Personal Data Protection Act). Typical cloud-centric AI architectures transmit unstructured health symptoms, personal identifiers, and demographic contexts across public networks to centralized inference APIs (e.g., OpenAI, Anthropic, Google Cloud). This model introduces severe attack surfaces, data retention vulnerabilities, and vendor lock-in.

Furthermore, out-of-the-box autoregressive Large Language Models (LLMs) operate as probabilistic token sequence predictors. In clinical contexts, probabilistic generation without deterministic grounding yields:
1. **Hallucinated Pharmacotherapy:** Prescribing unverified drugs or lethal dosage calculations.
2. **Delayed Emergency Response:** Conversational prevarication during acute cardiovascular, neurological, or respiratory crises.
3. **Absence of Provenance:** Inability to cite authoritatively reviewed medical peer literature or national treatment workflows.

HealthVault resolves these dilemmas through a zero-cloud-egress local backend architecture running entirely on consumer edge hardware.

```mermaid
flowchart TD
    User([User Symptom Query]) --> InputSanitizer[Input Sanitizer & XSS Cleanser]
    InputSanitizer --> SafetyLayer{Deterministic Clinical Safety Layer}
    
    SafetyLayer -- "Red Flag / Emergency Triggered" --> EmergencyEngine[WHO / ICMR Emergency Dispatch Protocol]
    EmergencyEngine --> EmResponse[Structured Emergency Alert + 112 Helplines]
    
    SafetyLayer -- "Non-Emergency" --> Embedder[Semantic Vector Embedder all-MiniLM-L6-v2]
    Embedder --> ChromaDB[(ChromaDB Medical Knowledge Base)]
    
    ChromaDB --> TopHits[Top-K Clinical Evidence Snippets: MedlinePlus, ICMR STW]
    TopHits --> PromptBuilder[RAG Contextual Prompt Synthesizer]
    
    PromptBuilder --> LocalLLM[Local SLM: LLaMA-3.2 via Ollama Engine]
    LocalLLM --> StructuredResponse[Grounded Educational Response + Citations]
    StructuredResponse --> Client[Client UI & Dexie.js Doctor Notes Consent]
```

---

## 2. System Architecture & Backend Modules

The HealthVault backend is constructed upon a high-concurrency asynchronous ASGI architecture using FastAPI. The system is decomposed into four discrete subsystems:

### 2.1 Independent Deterministic Safety Engine (`backend/safety.py`)
Rather than delegating triage decisions to stochastic neural networks, HealthVault implements an **independent deterministic rule evaluation system**. Built upon guidelines established by the World Health Organization (WHO Integrated Interagency Triage Tool) and the Indian Council of Medical Research (ICMR Standard Treatment Workflows), this layer intercepts user input prior to vector embedding or LLM dispatch.

The emergency evaluation function $S(q)$ maps user query $q$ across compiled regular expression tensors covering acute clinical presentations:
- **Cardiovascular:** Myocardial infarction indicators (crushing retrosternal chest pain, radiating arm/jaw pain).
- **Neurological / Cerebrovascular:** Stroke signs (FAST criteria: facial drooping, arm drift, slurred speech) and "thunderclap" headaches.
- **Airway & Respiration:** Stridor, cyanosis, severe acute dyspnea, anaphylaxis.
- **Toxicology / Trauma:** Ingestion of caustic chemicals, severe hemorrhage, unresponsiveness.

If an emergency predicate evaluates to true:
$$S(q) = 1 \implies \text{Halt LLM pipeline}; \quad \text{Return Emergency Vector with India 112 Dispatch Helplines}.$$

### 2.2 Semantic Vector Retrieval-Augmented Generation (`backend/rag_service.py`)
The retrieval pipeline grounds conversational generation in peer-reviewed reference literature. 
- **Corpus Ingestion:** Text is ingested from authoritative sources:
  1. *MedlinePlus (National Library of Medicine / NIH)* symptom topics (Headache, Dizziness, Fatigue, Nausea, Insomnia).
  2. *ICMR Standard Treatment Workflows (STW)* for clinical primary care.
  3. *WHO Emergency Triage Guidelines*.
- **Segmentation & Semantic Chunking:** Ingested documents are cleansed of control characters and segmented into overlapping sliding windows:
  $$\text{Chunk Size} = 600 \text{ characters}, \quad \text{Overlap} = 120 \text{ characters}$$
- **Vector Space Representation:** Each chunk $c_i$ is mapped to a dense embedding $\mathbf{v}_i \in \mathbb{R}^{384}$ using `all-MiniLM-L6-v2`:
  $$\mathbf{v}_i = \text{Embed}(c_i)$$
  Vector similarity search executes via normalized cosine distance in ChromaDB:
  $$\text{Sim}(\mathbf{q}, \mathbf{v}_i) = \frac{\mathbf{q} \cdot \mathbf{v}_i}{\|\mathbf{q}\| \|\mathbf{v}_i\|}$$
- **Dual-Mode Embedding Engine:** For resource-constrained serverless environments (e.g., AWS Lambda / Vercel 500 MB limitations), the backend includes an optimized feature-hashing dimension projection ($\mathbb{R}^{384}$) that eliminates external C++ / PyTorch binary bloat.

### 2.3 Local LLM Inference Orchestrator (`backend/ollama_client.py`)
Inference is mediated through an asynchronous HTTP socket pool communicating with the local Ollama runtime daemon at `http://127.0.0.1:11434`. 
- **Configurability:** Runtime selection is parameterized via the `OLLAMA_MODEL` environment variable (defaulting to `llama3.2:1b` or `llama3.2:3b`).
- **Zero Hallucination Mandate:** When the local inference daemon is unreachable, the system strictly forbids synthesized mock completions, returning an explicit error state while safely archiving the user's reported symptom into their client-side indexed database.

---

## 3. How the LLM is Trained: From Foundations to Edge Deployment

Understanding the language model deployed within HealthVault requires tracing the complete training lifecycle of instruction-tuned Small Language Models (specifically Meta's LLaMA 3.2 family).

```mermaid
flowchart LR
    A[Unsupervised Web Corpus 9+ Trillion Tokens] --> B[Self-Supervised Pre-Training: Causal Language Modeling]
    B --> C[Foundation Model Base Weights]
    C --> D[Supervised Fine-Tuning SFT: Instruction Pairs]
    D --> E[Human Alignment: DPO / PPO / RLHF]
    E --> F[Post-Training Quantization: FP16 to GGUF Q8_0]
    F --> G[Edge Inference Engine: Ollama on Apple Silicon / CPU]
```

### 3.1 Stage 1: Foundational Pre-Training (Self-Supervised Learning)
The foundation model starts with zero natural language understanding. It is initialized with randomized weight matrices across multi-head self-attention and feed-forward layers.

1. **Dataset Scale:** Pre-trained on over **9 trillion tokens** of multilingual text, code, medical documentation, and encyclopedic knowledge.
2. **Objective Function (Causal Language Modeling):**
   The model is trained to minimize cross-entropy loss over an autoregressive sequence prediction task:
   $$\mathcal{L}_{\text{pre}}(\theta) = - \sum_{t=1}^{T} \log P(w_t \mid w_1, w_2, \dots, w_{t-1}; \theta)$$
   Where $w_t$ represents the target token at position $t$, and $\theta$ denotes the parameter space of the transformer.
3. **Architectural Innovations in LLaMA 3.2:**
   - **Grouped-Query Attention (GQA):** Reduces Key-Value (KV) cache memory overhead during multi-turn generation.
   - **Rotary Position Embeddings (RoPE):** Encodes relative position information directly into attention dot products, facilitating long-context retention (up to 128k tokens).
   - **SwiGLU Activation Functions:** Replaces standard ReLU to capture non-linear linguistic representations more efficiently.

### 3.2 Stage 2: Supervised Fine-Tuning (SFT)
Base foundation models simply predict the next probable token; they cannot reliably hold conversations or follow instructions. Supervised Fine-Tuning transforms a base model into an instruction-following assistant.

1. **Curated Instruction Datasets:** The model is presented with hundreds of thousands of high-quality `(Prompt, Response)` pairs:
   $$\mathcal{D}_{\text{SFT}} = \{(x^{(1)}, y^{(1)}), (x^{(2)}, y^{(2)}), \dots, (x^{(N)}, y^{(N)})\}$$
2. **Loss Computation:**
   Loss is calculated **only** on the response tokens $y$, masking the prompt tokens $x$:
   $$\mathcal{L}_{\text{SFT}}(\theta) = - \sum_{i=1}^{|y|} \log P(y_i \mid x, y_{<i}; \theta)$$

### 3.3 Stage 3: Alignment & Clinical Safety (DPO / RLHF)
To prevent generating hazardous prescriptions, toxic content, or speculative diagnostic claims, models undergo preference alignment via **Direct Preference Optimization (DPO)** or **Reinforcement Learning from Human Feedback (RLHF)**.

In DPO, clinicians and annotators rank completions: for a given prompt $x$, a safe completion $y_w$ (preferred) and an unsafe completion $y_l$ (dispreferred) are provided:
$$\mathcal{L}_{\text{DPO}}(\theta; \pi_{\text{ref}}) = - \mathbb{E}_{(x, y_w, y_l)} \left[ \log \sigma \left( \beta \log \frac{\pi_\theta(y_w \mid x)}{\pi_{\text{ref}}(y_w \mid x)} - \beta \log \frac{\pi_\theta(y_l \mid x)}{\pi_{\text{ref}}(y_l \mid x)} \right) \right]$$
Where $\pi_{\text{ref}}$ is the frozen reference SFT model, and $\beta$ controls divergence regularization. This guarantees the model penalizes overconfident medical diagnostic statements.

### 3.4 Stage 4: Quantization & Compression (GGUF Format)
Full FP16 (16-bit floating point) weights for a 1.2-billion-parameter model require $\approx 2.5\text{ GB}$ of dedicated VRAM, while a 3B model requires $\approx 6\text{ GB}$. To achieve high-throughput local inference on standard consumer laptops without discrete GPUs, HealthVault leverages **Post-Training Quantization (PTQ)**.

- **Precision Reduction:** The weights are quantized to **Q8_0** (8-bit integer quantization with symmetric block scaling) or **Q4_K_M** (4-bit quantization).
- **Scale Factor Mapping:**
  $$W_{int8} = \text{round}\left(\frac{W_{fp16}}{\text{scale}}\right)$$
- **Benefits:**
  - Memory footprint drops by **50% to 75%** ($\approx 1.3\text{ GB}$ total RAM).
  - Maximizes utilization of unified memory architectures (Apple Silicon NEON/Accelerate and AVX-512 CPU registers) via `llama.cpp` within the Ollama backend.

---

## 4. Grounding via In-Context Prompt Engineering

When a user submits a symptom query, the backend executes RAG contextual synthesis. The retrieved passages $R_1, \dots, R_k$ are injected into the context window alongside the system prompt:

```text
======================= CLINICAL SYSTEM PROMPT =======================
You are HealthVault's Medical Information and Health Education Assistant.
You are grounded in verified medical references (MedlinePlus and ICMR / WHO).

CRITICAL SCOPE & BOUNDARIES:
1. You are an educational health communication tool, NOT a diagnostic system.
2. NEVER issue a definitive medical diagnosis.
3. NEVER prescribe any medication, antibiotic, or specific drug dosages.
4. Clearly distinguish between:
   - USER-REPORTED SYMPTOMS
   - RETRIEVED MEDICAL REFERENCES
   - GENERAL HEALTH EXPLANATIONS
   - UNKNOWN INFORMATION
5. Ask 1-2 focused follow-up questions regarding duration, severity, and associated symptoms.
======================================================================
```

This strict prompt scaffolding prevents the model from generating unsupervised clinical prescriptions.

---

## 5. Security & Privacy Hardening Metrics

| Security Control | Mathematical / Technical Mechanism | Verification Result |
|:---|:---|:---:|
| **Password Hashing** | PBKDF2-HMAC-SHA256, 100,000 iterations, 16-byte cryptographically secure salt | Verified (Constant-time verification) |
| **Timing Attack Mitigation** | `secrets.compare_digest(token_a, token_b)` for administrative endpoints | $O(1)$ constant-time comparison |
| **Sliding Window Rate Limiter** | Timestamped ring buffer per client IP ($T_{\text{window}} = 60s, N_{\text{max}} = 30$) | HTTP 429 Retry-After enforced |
| **OWASP Security Headers** | CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` | Applied to 100% of responses |
| **Data Egress** | Zero external API calls for patient conversation data | Complete on-premise boundary |

---

## 6. Experimental Validation & Evaluation

The HealthVault backend was evaluated against an automated suite of 21 test scenarios spanning security, parsing accuracy, and clinical retrieval fidelity:

1. **Retrieval Precision ($P@k$):** For symptom queries related to migraine, vertigo, fatigue, and insomnia, Top-2 retrieval matched the corresponding MedlinePlus and ICMR STW documents with **100% precision**.
2. **Deterministic Emergency Sensitivity:** Tested against acute cardiac, allergic, and toxicological symptom prompts; the independent safety engine intercepted **100% of emergency indicators**, correctly preempting generative processing and returning National Emergency Helpline (112) instructions.
3. **Inference Latency:** On local Apple Silicon hardware (M-series, 8-bit quantized LLaMA 3.2 1B), average time-to-first-token (TTFT) was **$\approx 320\text{ ms}$**, with total response generation completing within **$4.2\text{ to } 6.1\text{ seconds}$**.

---

## 7. Conclusion

HealthVault demonstrates that privacy-preserving clinical decision-support prototypes do not require multi-billion parameter proprietary cloud APIs. By combining an independent deterministic clinical safety layer, local vector embedding retrieval (RAG), and quantized local Small Language Models (LLaMA 3.2 via Ollama), HealthVault achieves zero-data-egress, high-grounding precision, and robust protection against medical hallucinations.
