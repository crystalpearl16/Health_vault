/**
 * Chatbot & Medical Knowledge Base API Client
 * Connects frontend to local FastAPI backend (/api/chat, /api/admin)
 */

export interface MedicalCitation {
  title: string;
  publisher: string;
  url?: string;
  page?: number;
  section?: string;
  doc_type?: string;
  publication_date?: string;
}

export interface RelevantHistoryItem {
  category: string;
  summary: string;
  source: string;
  recordedDate: string;
  verificationStatus: string;
  whyRelevant: string;
  score: number;
}

export interface PersonalHistoryPayload {
  userId: string;
  conditions: any[];
  surgeries: any[];
  medications: any[];
  allergies: any[];
  familyHistory: any[];
  reports: any[];
  vitals: {
    bloodPressure: any[];
    glucose: any[];
    heartRate: any[];
    activity: any[];
  };
}

export interface ChatApiResponse {
  success: boolean;
  reply: string;
  isEmergency: boolean;
  emergencyDetails?: {
    is_emergency: boolean;
    category: string;
    warning_title: string;
    explanation: string;
    recommendation: string;
    primary_action: string;
    emergency_contacts: Record<string, string>;
  };
  citations: MedicalCitation[];
  followUpQuestions: string[];
  relevantHistoryUsed?: RelevantHistoryItem[];
  clinicalWarnings?: string[];
  missingInfo?: string[];
  contradictions?: string[];
  historyConsentActive?: boolean;
  modelUsed: string;
  kbStatus: string;
  error?: string | null;
}

export interface ChatbotStatusResponse {
  ollama: {
    is_running: boolean;
    host: string;
    configured_model: string;
    available_models: string[];
    model_installed?: boolean;
    error?: string;
  };
  knowledge_base: {
    status: string;
    total_documents: number;
    total_chunks: number;
    embedding_model: string;
    storage_path: string;
  };
}

export async function sendChatMessage(
  message: string,
  history?: { sender: 'bot' | 'user'; text: string }[],
  options?: {
    requestId?: string;
    userId?: string;
    historyConsentGranted?: boolean;
    personalHistory?: PersonalHistoryPayload;
  }
): Promise<ChatApiResponse> {
  try {
    const consentGranted = Boolean(options?.historyConsentGranted);
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        requestId: options?.requestId,
        userId: options?.userId,
        conversationHistory: history,
        historyConsentGranted: consentGranted,
        personalHistory: consentGranted ? options?.personalHistory : undefined,
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        success: false,
        reply: '',
        isEmergency: false,
        citations: [],
        followUpQuestions: [],
        modelUsed: 'unknown',
        kbStatus: 'offline',
        error: errData.detail || `Server returned HTTP ${res.status}`,
      };
    }

    return await res.json();
  } catch (err: any) {
    return {
      success: false,
      reply: '',
      isEmergency: false,
      citations: [],
      followUpQuestions: [],
      modelUsed: 'offline',
      kbStatus: 'offline',
      error: `Network connection to local backend failed: ${err.message}`,
    };
  }
}

export async function fetchChatbotStatus(): Promise<ChatbotStatusResponse | null> {
  try {
    const res = await fetch('/api/chat/status');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
