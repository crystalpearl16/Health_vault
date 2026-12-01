import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  Plus,
  CheckCircle2,
  Trash2,
  ClipboardCopy,
  AlertCircle,
  Sparkles,
  Stethoscope,
  PhoneCall,
  ExternalLink,
  BookOpen,
  Database,
  ShieldCheck,
  HelpCircle,
  AlertTriangle,
  RotateCcw
} from 'lucide-react';
import { DailyIssueLog, PersistedChatMessage } from '../types';
import {
  sendChatMessage,
  fetchChatbotStatus,
  MedicalCitation,
  ChatbotStatusResponse
} from '../utils/chatbotApi';
import { EmergencyBanner } from '../components/EmergencyBanner';
import { MedicalKnowledgeModal } from '../components/MedicalKnowledgeModal';
import { sanitizeInput } from '../utils/sanitize';

interface SymptomChatbotViewProps {
  dailyIssues: DailyIssueLog[];
  persistedMessages?: PersistedChatMessage[];
  onUpdateChatHistory?: (messages: PersistedChatMessage[]) => Promise<void>;
  onAddIssue: (issue: Omit<DailyIssueLog, 'id' | 'loggedAt'>) => Promise<void>;
  onToggleDiscussed: (id: string, discussed: boolean) => Promise<void>;
  onDeleteIssue: (id: string) => Promise<void>;
  onOpenCallNow: () => void;
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  timestamp: string;
  loggedSymptom?: string;
  isAiGenerated?: boolean;
  citations?: MedicalCitation[];
  followUpQuestions?: string[];
  isEmergency?: boolean;
  emergencyDetails?: any;
  error?: string | null;
  savedToDoctorNotes?: boolean;
}

const QUICK_SYMPTOMS = [
  { label: 'Headache', severity: 'mild' as const },
  { label: 'Fatigue / Tiredness', severity: 'mild' as const },
  { label: 'Mild Dizziness', severity: 'moderate' as const },
  { label: 'Nausea / Upset Stomach', severity: 'moderate' as const },
  { label: 'Trouble Sleeping', severity: 'mild' as const },
  { label: 'Joint / Muscle Ache', severity: 'mild' as const },
];

const SYMPTOM_KEYWORDS: { keyword: string; label: string }[] = [
  { keyword: 'headache', label: 'Headache' },
  { keyword: 'migraine', label: 'Migraine / Headache' },
  { keyword: 'dizzy', label: 'Dizziness' },
  { keyword: 'dizziness', label: 'Dizziness' },
  { keyword: 'nausea', label: 'Nausea' },
  { keyword: 'stomach', label: 'Stomach Discomfort' },
  { keyword: 'fatigue', label: 'Fatigue' },
  { keyword: 'tired', label: 'Fatigue / Tiredness' },
  { keyword: 'sleep', label: 'Trouble Sleeping' },
  { keyword: 'insomnia', label: 'Trouble Sleeping' },
  { keyword: 'pain', label: 'Body / Joint Pain' },
  { keyword: 'ache', label: 'Muscle / Body Ache' },
  { keyword: 'cough', label: 'Cough' },
  { keyword: 'fever', label: 'Feverishness' },
  { keyword: 'rash', label: 'Skin Rash' },
  { keyword: 'anxiety', label: 'Anxiety / Restlessness' },
];

const DEFAULT_WELCOME_MSG: ChatMessage = {
  id: 'welcome-1',
  sender: 'bot',
  text: "Hi! I'm your HealthVault Medical Information & Daily Check-in Assistant. I am grounded in verified clinical references (MedlinePlus and ICMR/WHO guidelines). Tell me any symptoms you're facing. I'll provide verified health information and help you save notes for your doctor consultation.",
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
};

export const SymptomChatbotView: React.FC<SymptomChatbotViewProps> = ({
  dailyIssues,
  persistedMessages,
  onUpdateChatHistory,
  onAddIssue,
  onToggleDiscussed,
  onDeleteIssue,
  onOpenCallNow,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(
    persistedMessages && persistedMessages.length > 0
      ? (persistedMessages as ChatMessage[])
      : [DEFAULT_WELCOME_MSG]
  );

  useEffect(() => {
    if (persistedMessages && persistedMessages.length > 0) {
      setMessages(persistedMessages as ChatMessage[]);
    }
  }, [persistedMessages]);

  const updateAndPersistMessages = (updater: (prev: ChatMessage[]) => ChatMessage[]) => {
    setMessages((prev) => {
      const next = updater(prev);
      onUpdateChatHistory?.(next as PersistedChatMessage[]);
      return next;
    });
  };
  const [chatInput, setChatInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentEmergency, setCurrentEmergency] = useState<any | null>(null);
  const [statusData, setStatusData] = useState<ChatbotStatusResponse | null>(null);
  const [isKbModalOpen, setIsKbModalOpen] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Manual quick-add form state in the right panel
  const [manualSymptom, setManualSymptom] = useState('');
  const [manualSeverity, setManualSeverity] = useState<'mild' | 'moderate' | 'severe'>('mild');
  const [manualNotes, setManualNotes] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Poll status on mount
  const refreshStatus = async () => {
    const data = await fetchChatbotStatus();
    setStatusData(data);
  };

  useEffect(() => {
    refreshStatus();
    const interval = setInterval(refreshStatus, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing]);

  const detectSeverity = (text: string): 'mild' | 'moderate' | 'severe' => {
    const lower = text.toLowerCase();
    if (lower.includes('severe') || lower.includes('intense') || lower.includes('terrible') || lower.includes('very bad')) {
      return 'severe';
    }
    if (lower.includes('moderate') || lower.includes('bad') || lower.includes('annoying') || lower.includes('strong')) {
      return 'moderate';
    }
    return 'mild';
  };

  const detectSymptomLabel = (text: string): string => {
    const lower = text.toLowerCase();
    for (const item of SYMPTOM_KEYWORDS) {
      if (lower.includes(item.keyword)) return item.label;
    }
    const trimmed = text.trim();
    return trimmed.length > 42 ? `${trimmed.slice(0, 42)}...` : trimmed;
  };

  const handleSendMessage = async (textOverride?: string, presetSeverity?: 'mild' | 'moderate' | 'severe') => {
    const raw = sanitizeInput(textOverride ?? chatInput);
    if (!raw || isProcessing) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: raw,
      timestamp: nowTime,
    };

    if (!textOverride) setChatInput('');

    const detectedSymptom = detectSymptomLabel(raw);
    const detectedSeverity = presetSeverity ?? detectSeverity(raw);

    // Save user symptom to Doctor Visit Journal
    await onAddIssue({
      symptom: detectedSymptom,
      severity: detectedSeverity,
      notes: textOverride ? `Reported via quick chip: ${raw}` : raw,
      reportedVia: 'chatbot',
      discussedWithDoctor: false,
      aiGenerated: false,
    });

    updateAndPersistMessages(prev => [...prev, userMsg]);
    setIsProcessing(true);

    // Call Local LLM + RAG backend
    const apiRes = await sendChatMessage(
      raw,
      messages.map(m => ({ sender: m.sender, text: m.text }))
    );

    setIsProcessing(false);

    if (apiRes.isEmergency) {
      setCurrentEmergency(apiRes.emergencyDetails);
      const emergencyMsg: ChatMessage = {
        id: `b-${Date.now() + 1}`,
        sender: 'bot',
        text: apiRes.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isEmergency: true,
        emergencyDetails: apiRes.emergencyDetails,
        citations: apiRes.citations,
      };
      updateAndPersistMessages(prev => [...prev, emergencyMsg]);
      return;
    }

    if (!apiRes.success) {
      // Clear honest offline error without fake responses
      const errorBotMsg: ChatMessage = {
        id: `b-${Date.now() + 1}`,
        sender: 'bot',
        text: `⚠️ **Local AI Model Status:**\n\n${apiRes.error || 'The local LLM service is currently unavailable.'}\n\n*Your reported symptom "${detectedSymptom}" was safely recorded in your local Doctor Visit Journal.*`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        loggedSymptom: detectedSymptom,
        error: apiRes.error,
        citations: apiRes.citations,
      };
      updateAndPersistMessages(prev => [...prev, errorBotMsg]);
      return;
    }

    // Success response with citations and follow-up questions
    const successBotMsg: ChatMessage = {
      id: `b-${Date.now() + 1}`,
      sender: 'bot',
      text: apiRes.reply,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      loggedSymptom: detectedSymptom,
      isAiGenerated: true,
      citations: apiRes.citations,
      followUpQuestions: apiRes.followUpQuestions,
      savedToDoctorNotes: false,
    };

    updateAndPersistMessages(prev => [...prev, successBotMsg]);
  };

  const handleSaveAiRecommendationToNotes = async (msg: ChatMessage) => {
    if (!msg.loggedSymptom && !msg.text) return;
    await onAddIssue({
      symptom: msg.loggedSymptom || 'AI Health Information Summary',
      severity: 'mild',
      notes: `Grounded AI Reference: ${msg.text.slice(0, 240)}... [Citations: ${msg.citations?.map(c => c.title).join(', ') || 'MedlinePlus'}]`,
      reportedVia: 'ai_symptom_assistant',
      discussedWithDoctor: false,
      aiGenerated: true,
      sourceCitations: msg.citations?.map(c => c.title),
      consentGivenToSave: true,
    });

    updateAndPersistMessages(prev =>
      prev.map(m => (m.id === msg.id ? { ...m, savedToDoctorNotes: true } : m))
    );
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSymptom = sanitizeInput(manualSymptom);
    if (!cleanSymptom) return;
    await onAddIssue({
      symptom: cleanSymptom,
      severity: manualSeverity,
      notes: sanitizeInput(manualNotes) || undefined,
      reportedVia: 'quick_log',
      discussedWithDoctor: false,
      aiGenerated: false,
    });
    setManualSymptom('');
    setManualNotes('');
    setManualSeverity('mild');
  };

  const handleCopySummary = () => {
    const pending = dailyIssues.filter(i => !i.discussedWithDoctor);
    const lines = pending.map(
      i => `• ${i.symptom} (${i.severity}) — ${new Date(i.loggedAt).toLocaleDateString()}${i.notes ? `: ${i.notes}` : ''}`
    );
    const text = lines.length
      ? `HealthVault — Daily Issues to Discuss with Doctor:\n${lines.join('\n')}`
      : 'No pending daily issues logged.';
    navigator.clipboard?.writeText(text);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
              Medical Reference Assistant & Daily Issue Journal
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
              Local LLM + RAG
            </span>
          </div>
          <p className="text-xs text-charcoal-500">
            Natural-language symptom guidance grounded in verified MedlinePlus, ICMR & WHO references.
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            type="button"
            onClick={() => setIsKbModalOpen(true)}
            className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-surface border border-charcoal-200 hover:border-emerald-300 text-charcoal-700 text-xs font-semibold shadow-2xs transition-all hover:bg-emerald-50/50"
          >
            <Database className="w-3.5 h-3.5 text-emerald-700" />
            <span>Knowledge Base ({statusData?.knowledge_base?.total_documents || 7} Sources)</span>
          </button>

          <button
            type="button"
            onClick={onOpenCallNow}
            className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-all"
          >
            <PhoneCall className="w-4 h-4" />
            <span>Demo Auto-Call</span>
          </button>
        </div>
      </div>

      {/* Emergency Alert Banner if triggered */}
      {currentEmergency && (
        <EmergencyBanner
          category={currentEmergency.category}
          explanation={currentEmergency.explanation}
          primaryAction={currentEmergency.primary_action}
          onDismiss={() => setCurrentEmergency(null)}
        />
      )}

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left (7 cols): Interactive Grounded Chatbot */}
        <div className="lg:col-span-7 bg-surface rounded-2xl border border-charcoal-100 shadow-xs flex flex-col h-[650px] overflow-hidden">
          {/* Chatbot Sub-header with LLM & KB Status Indicators */}
          <div className="px-5 py-3 border-b border-charcoal-100 bg-emerald-50/60 flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-800 text-white flex items-center justify-center shadow-xs">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h2 className="text-xs font-bold text-charcoal-900">HealthVault Medical Assistant</h2>
                  {/* Ollama Status Chip */}
                  <span
                    className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[9px] font-bold ${
                      statusData?.ollama?.is_running
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        statusData?.ollama?.is_running ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                      }`}
                    />
                    <span>
                      {statusData?.ollama?.is_running
                        ? `Ollama: ${statusData.ollama.configured_model}`
                        : 'Ollama: Offline (Start `ollama serve`)'}
                    </span>
                  </span>
                </div>
                <span className="text-[10px] text-emerald-700 font-medium">
                  Grounded in MedlinePlus & Clinical Guidelines · No Cloud Data Egress
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center space-x-1">
                <ShieldCheck className="w-3 h-3 text-emerald-700" />
                <span>Local & Private</span>
              </span>
            </div>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-background/30">
            {messages.map(msg => (
              <div
                key={msg.id}
                className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl p-4 text-xs leading-relaxed shadow-2xs space-y-2 ${
                    msg.sender === 'user'
                      ? 'bg-emerald-800 text-white rounded-br-sm'
                      : msg.isEmergency
                      ? 'bg-rose-50 border-2 border-rose-300 text-rose-950 rounded-bl-sm'
                      : 'bg-white border border-charcoal-100 text-charcoal-800 rounded-bl-sm'
                  }`}
                >
                  {/* Sender Tag */}
                  {msg.sender === 'bot' && (
                    <div className="flex items-center justify-between pb-1 border-b border-charcoal-100/60">
                      <span className="text-[10px] font-bold tracking-wider uppercase text-emerald-800 flex items-center space-x-1">
                        <BookOpen className="w-3 h-3 text-emerald-600" />
                        <span>Medical Information Assistant</span>
                      </span>
                      {msg.isAiGenerated && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-mono">
                          Grounded RAG
                        </span>
                      )}
                    </div>
                  )}

                  {/* Message Body (Markdown-like formatting) */}
                  <div className="whitespace-pre-line text-xs font-normal">
                    {msg.text}
                  </div>

                  {/* Verified Medical Reference Citations */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-charcoal-100/80 space-y-1">
                      <span className="text-[10px] font-bold text-charcoal-600 uppercase tracking-wider flex items-center space-x-1">
                        <BookOpen className="w-3 h-3 text-emerald-700" />
                        <span>Referenced Medical Sources:</span>
                      </span>
                      <div className="flex flex-col gap-1">
                        {msg.citations.map((cite, idx) => (
                          <div
                            key={idx}
                            className="text-[10px] bg-charcoal-50 p-1.5 rounded-lg border border-charcoal-100 flex items-center justify-between"
                          >
                            <span className="text-charcoal-700 font-medium">
                              [{idx + 1}] {cite.title} ({cite.publisher})
                            </span>
                            {cite.url && (
                              <a
                                href={cite.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-emerald-700 hover:text-emerald-900 inline-flex items-center space-x-0.5 ml-1 shrink-0"
                              >
                                <span>View</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Clarifying Follow-up Question Chips */}
                  {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                    <div className="pt-2 border-t border-charcoal-100/60 space-y-1.5">
                      <span className="text-[10px] font-bold text-charcoal-500 flex items-center space-x-1">
                        <HelpCircle className="w-3 h-3 text-emerald-600" />
                        <span>Follow-up Clarifications (Tap to answer):</span>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.followUpQuestions.map((q, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSendMessage(q)}
                            className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[10px] text-emerald-900 font-medium border border-emerald-200 transition-colors text-left"
                          >
                            ↳ {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Explicit Consent to Save AI Summary to Doctor Notes */}
                  {msg.sender === 'bot' && !msg.isEmergency && !msg.error && (
                    <div className="pt-2 border-t border-charcoal-100 flex items-center justify-between text-[10px]">
                      {msg.savedToDoctorNotes ? (
                        <div className="flex items-center space-x-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Saved to Doctor Visit Journal</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSaveAiRecommendationToNotes(msg)}
                          className="px-2.5 py-1 rounded-lg bg-charcoal-900 hover:bg-charcoal-800 text-white font-semibold flex items-center space-x-1 transition-all"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Save this note for Doctor Visit</span>
                        </button>
                      )}
                      <span className="text-charcoal-400 text-[9px]">{msg.timestamp}</span>
                    </div>
                  )}

                  {/* Timestamp for user message */}
                  {msg.sender === 'user' && (
                    <span className="block text-[9px] mt-1 text-emerald-200 text-right">
                      {msg.timestamp}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {isProcessing && (
              <div className="flex justify-start">
                <div className="bg-white border border-charcoal-100 rounded-2xl px-4 py-3 text-xs text-charcoal-600 flex items-center space-x-2 shadow-2xs">
                  <div className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                  <span>Consulting medical knowledge base & local model...</span>
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Quick-Tap Common Daily Issues */}
          <div className="px-4 py-2 border-t border-charcoal-100 bg-charcoal-50/70">
            <p className="text-[10px] font-semibold text-charcoal-500 mb-1.5 flex items-center space-x-1">
              <Sparkles className="w-3 h-3 text-emerald-700" />
              <span>Quick Report Common Daily Issues:</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SYMPTOMS.map(item => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleSendMessage(`I'm experiencing ${item.label.toLowerCase()} today.`, item.severity)}
                  className="px-2.5 py-1 rounded-full bg-white hover:bg-emerald-50 border border-charcoal-200 hover:border-emerald-300 text-[11px] font-medium text-charcoal-700 transition-colors shadow-2xs"
                >
                  + {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Chat Input Form */}
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-3 border-t border-charcoal-100 bg-white flex items-center space-x-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              placeholder="Describe your symptoms (e.g. 'throbbing headache with mild nausea since morning')..."
              disabled={isProcessing}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden disabled:bg-charcoal-50"
            />
            <button
              type="submit"
              disabled={isProcessing || !chatInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>

        {/* Right (5 cols): Dedicated Daily Issues Space for Doctor Visit */}
        <div className="lg:col-span-5 space-y-4">
          {/* Quick Manual Input Card */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-2.5">
              <h2 className="text-xs font-bold text-charcoal-900 uppercase tracking-wider flex items-center space-x-1.5">
                <Plus className="w-4 h-4 text-emerald-700" />
                <span>Quick Add Daily Problem</span>
              </h2>
            </div>

            <form onSubmit={handleManualAdd} className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={manualSymptom}
                  onChange={e => setManualSymptom(e.target.value)}
                  placeholder="e.g. Headache, Back pain"
                  className="col-span-2 px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
                <select
                  value={manualSeverity}
                  onChange={e => setManualSeverity(e.target.value as 'mild' | 'moderate' | 'severe')}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 text-xs bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                >
                  <option value="mild">Mild</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                </select>
              </div>
              <input
                type="text"
                value={manualNotes}
                onChange={e => setManualNotes(e.target.value)}
                placeholder="Optional note (when it started, after which med, etc.)"
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-xs font-bold transition-colors"
              >
                Save to Doctor Notes
              </button>
            </form>
          </div>

          {/* Saved Daily Issues List */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 shadow-xs overflow-hidden flex flex-col max-h-[440px]">
            <div className="px-5 py-3.5 border-b border-charcoal-100 bg-background/50 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Stethoscope className="w-4 h-4 text-emerald-700" />
                <span className="text-xs font-bold text-charcoal-900">
                  Issues to Tell Your Doctor ({dailyIssues.filter(i => !i.discussedWithDoctor).length})
                </span>
              </div>

              {dailyIssues.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="inline-flex items-center space-x-1 text-[11px] text-emerald-800 font-semibold hover:underline"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  <span>{copiedSummary ? 'Copied!' : 'Copy List'}</span>
                </button>
              )}
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-2.5">
              {dailyIssues.length === 0 ? (
                <div className="py-8 text-center text-charcoal-400 space-y-1">
                  <AlertCircle className="w-6 h-6 mx-auto text-charcoal-300" />
                  <p className="text-xs">No daily symptoms logged yet.</p>
                  <p className="text-[10px]">Tell the chatbot or add one manually above.</p>
                </div>
              ) : (
                dailyIssues.map(issue => (
                  <div
                    key={issue.id}
                    className={`p-3 rounded-xl border transition-all ${
                      issue.discussedWithDoctor
                        ? 'bg-charcoal-50/70 border-charcoal-200 opacity-60'
                        : 'bg-white border-charcoal-100 shadow-2xs hover:border-emerald-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-xs text-charcoal-900">{issue.symptom}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              issue.severity === 'severe'
                                ? 'bg-rose-100 text-rose-800'
                                : issue.severity === 'moderate'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {issue.severity}
                          </span>
                          {issue.aiGenerated && (
                            <span className="px-1.5 py-0.2 rounded text-[8px] font-bold uppercase bg-purple-100 text-purple-800">
                              AI Summary
                            </span>
                          )}
                        </div>

                        {issue.notes && (
                          <p className="text-[11px] text-charcoal-600 line-clamp-2">{issue.notes}</p>
                        )}

                        <span className="text-[9px] text-charcoal-400 block">
                          Logged: {new Date(issue.loggedAt).toLocaleDateString()} at{' '}
                          {new Date(issue.loggedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleDiscussed(issue.id, !issue.discussedWithDoctor)}
                          title={issue.discussedWithDoctor ? 'Mark pending' : 'Mark discussed with doctor'}
                          className={`p-1.5 rounded-lg border text-xs transition-colors ${
                            issue.discussedWithDoctor
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-charcoal-50 text-charcoal-500 border-charcoal-200 hover:bg-emerald-50 hover:text-emerald-800'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteIssue(issue.id)}
                          className="p-1.5 rounded-lg text-charcoal-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Admin Medical Knowledge Base Modal */}
      <MedicalKnowledgeModal
        isOpen={isKbModalOpen}
        onClose={() => setIsKbModalOpen(false)}
        onRefreshKb={refreshStatus}
      />
    </div>
  );
};
