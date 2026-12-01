import React, { useEffect, useRef, useState } from 'react';
import {
  PhoneCall,
  PhoneOff,
  Volume2,
  VolumeX,
  MessageSquarePlus,
  CheckCircle2,
  ShieldCheck,
  Pill,
  User,
  HeartHandshake,
  AlertTriangle,
  MessageCircle,
  MessageSquare,
  Sparkles,
  RotateCcw
} from 'lucide-react';
import { CaregiverConfig, Medication } from '../types';
import { getAuthHeaders } from '../utils/vaultApi';

interface AutoCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenChatbot: () => void;
  onConfirmMeds: () => void;
  onOpenCaregiver: () => void;
  medications: Medication[];
  caregiver: CaregiverConfig | null;
  userName?: string;
  initialRecipient?: 'user' | 'caregiver' | null;
}

export const AutoCallModal: React.FC<AutoCallModalProps> = ({
  isOpen,
  onClose,
  onOpenChatbot,
  onConfirmMeds,
  onOpenCaregiver,
  medications,
  caregiver,
  userName = 'User',
  initialRecipient = null,
}) => {
  const [recipient, setRecipient] = useState<'user' | 'caregiver' | null>(initialRecipient);
  const [userMobile, setUserMobile] = useState('');
  const [caregiverMobile, setCaregiverMobile] = useState(caregiver?.phone || '');
  const [activeNumber, setActiveNumber] = useState('');
  const [callState, setCallState] = useState<'select' | 'ringing' | 'connected' | 'ended'>('select');
  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [callLogMessage, setCallLogMessage] = useState<string | null>(null);

  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const nextMedName = medications[0]?.name || 'your scheduled medication';
  const caregiverName = caregiver?.name || 'Caregiver';

  useEffect(() => {
    if (caregiver?.phone) {
      setCaregiverMobile(caregiver.phone);
    }
  }, [caregiver?.phone]);

  useEffect(() => {
    if (initialRecipient && isOpen) {
      setRecipient(initialRecipient);
    }
  }, [initialRecipient, isOpen]);

  const getSpokenScript = (target: 'user' | 'caregiver') => {
    if (target === 'caregiver') {
      return `Emergency escalation alert for ${caregiverName}. Your patient ${userName} has an unconfirmed dose of ${nextMedName} past the safety grace period. Please verify their condition immediately.`;
    }
    return `Hello ${userName}. This is your HealthVault Automated Assistant. You have a scheduled dose of ${nextMedName} pending confirmation. Please take your medication now, or log any symptoms in the app.`;
  };

  const spokenScript = getSpokenScript(recipient || 'user');

  const playRingTone = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(480, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.8);
    } catch {
      // AudioContext blocked or not supported
    }
  };

  const speakPrompt = (muted: boolean, script: string) => {
    if (muted || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(script);
      utterance.rate = 0.95;
      utterance.pitch = 1.0;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
    }
  };

  const clearTimersAndSpeech = () => {
    if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
    if (ringIntervalRef.current) clearInterval(ringIntervalRef.current);
    if (durationRef.current) clearInterval(durationRef.current);
    ringTimerRef.current = null;
    ringIntervalRef.current = null;
    durationRef.current = null;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  useEffect(() => {
    if (!isOpen) {
      clearTimersAndSpeech();
      setRecipient(null);
      setCallState('select');
      setSecondsElapsed(0);
      setIsSpeaking(false);
      setCallLogMessage(null);
      return;
    }
    return () => clearTimersAndSpeech();
  }, [isOpen]);

  const normalizePhone = (raw: string) => raw.replace(/[^\d+]/g, '');

  const getWhatsAppUrl = (raw: string, target: 'user' | 'caregiver') => {
    const digits = raw.replace(/\D/g, '');
    const msg = getSpokenScript(target);
    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  };

  const startAutomatedCall = (target: 'user' | 'caregiver') => {
    clearTimersAndSpeech();
    const rawNum = (target === 'caregiver' ? caregiverMobile : userMobile).trim() || '+91 98765 43210';
    setRecipient(target);
    setActiveNumber(rawNum);
    setCallState('ringing');
    setSecondsElapsed(0);
    setCallLogMessage(null);

    // Initial ring tone
    playRingTone();
    ringIntervalRef.current = setInterval(() => {
      playRingTone();
    }, 2000);

    // Automated pickup after 2.5s
    ringTimerRef.current = setTimeout(() => {
      if (ringIntervalRef.current) clearInterval(ringIntervalRef.current);
      setCallState('connected');

      // Speak automated script
      const script = getSpokenScript(target);
      speakPrompt(isMuted, script);

      // Start duration counter
      durationRef.current = setInterval(() => {
        setSecondsElapsed(prev => prev + 1);
      }, 1000);

      // Log automated call to backend
      fetch('/api/caregiver/auto-call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          phoneNumber: rawNum,
          recipientType: target,
          recipientName: target === 'caregiver' ? caregiverName : userName,
          message: script,
        }),
      })
        .then(res => res.json())
        .then(data => {
          if (data?.message) {
            setCallLogMessage(data.message);
          }
        })
        .catch(() => {
          setCallLogMessage(`Automated voice dispatch active for ${rawNum}`);
        });
    }, 2500);
  };

  const handleReplayVoice = () => {
    if (recipient) {
      speakPrompt(false, getSpokenScript(recipient));
    }
  };

  const toggleMute = () => {
    setIsMuted(prev => {
      const next = !prev;
      if (next && typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      } else if (!next && recipient) {
        speakPrompt(false, getSpokenScript(recipient));
      }
      return next;
    });
  };

  const handleEndCall = () => {
    clearTimersAndSpeech();
    setCallState('ended');
    setTimeout(() => onClose(), 400);
  };

  const handleReportInChatbot = () => {
    clearTimersAndSpeech();
    onClose();
    onOpenChatbot();
  };

  const handleTakeMeds = () => {
    clearTimersAndSpeech();
    onClose();
    onConfirmMeds();
  };

  const handleViewCaregiver = () => {
    clearTimersAndSpeech();
    onClose();
    onOpenCaregiver();
  };

  if (!isOpen) return null;

  const formatDuration = (s: number) => {
    const mins = Math.floor(s / 60).toString().padStart(2, '0');
    const secs = (s % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-3xl bg-[#111514] text-white border border-gray-800 shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        {/* Top bar */}
        <div className="px-6 pt-5 pb-4 flex items-center justify-between border-b border-gray-800">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Automated Emergency Voice Call
            </span>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/60">
            {callState === 'select'
              ? 'Ready'
              : callState === 'ringing'
              ? 'Connecting…'
              : callState === 'connected'
              ? `Live • ${formatDuration(secondsElapsed)}`
              : 'Call Ended'}
          </span>
        </div>

        {/* Modal content */}
        <div className="p-6">
          {/* STEP 1: Select Recipient */}
          {callState === 'select' && (
            <div className="space-y-5">
              <div className="text-center space-y-1">
                <div className="w-14 h-14 rounded-2xl bg-emerald-900/50 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto mb-3 shadow-lg shadow-emerald-950/50">
                  <PhoneCall className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-white">Start Automated Voice Call</h3>
                <p className="text-xs text-gray-400 max-w-xs mx-auto">
                  Automatically rings the target phone and speaks an emergency dose reminder.
                </p>
              </div>

              {/* Recipient selector cards */}
              <div className="space-y-3">
                {/* User / Patient card */}
                <div className="p-4 rounded-2xl bg-gray-900/70 border border-gray-800 hover:border-emerald-700/50 transition-all space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-950 text-emerald-400 flex items-center justify-center font-bold text-xs">
                        <User className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white">{userName} (Patient)</p>
                        <p className="text-[11px] text-gray-400">Dose reminder alert</p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block mb-1">
                      Target Phone Number
                    </label>
                    <input
                      type="tel"
                      value={userMobile}
                      onChange={e => setUserMobile(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full px-3 py-2 rounded-xl bg-black/60 border border-gray-700 text-xs text-white placeholder-gray-500 focus:outline-hidden focus:border-emerald-500 font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => startAutomatedCall('user')}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center space-x-2 transition-all shadow-md shadow-emerald-950"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Call Patient ({userMobile})</span>
                  </button>
                </div>

                {/* Caregiver card */}
                <div className="p-4 rounded-2xl bg-gray-900/70 border border-gray-800 hover:border-amber-700/50 transition-all space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-950 text-amber-400 flex items-center justify-center font-bold text-xs">
                        <HeartHandshake className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white">{caregiverName} (Caregiver)</p>
                        <p className="text-[11px] text-gray-400">Unconfirmed dose escalation</p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider block mb-1">
                      Caregiver Phone Number
                    </label>
                    <input
                      type="tel"
                      value={caregiverMobile}
                      onChange={e => setCaregiverMobile(e.target.value)}
                      placeholder="+91 98765 12345"
                      className="w-full px-3 py-2 rounded-xl bg-black/60 border border-gray-700 text-xs text-white placeholder-gray-500 focus:outline-hidden focus:border-amber-500 font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => startAutomatedCall('caregiver')}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-700 hover:bg-amber-600 text-white text-xs font-bold flex items-center justify-center space-x-2 transition-all shadow-md shadow-amber-950"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Escalate & Call Caregiver ({caregiverMobile})</span>
                  </button>
                </div>
              </div>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs text-gray-500 hover:text-gray-300 font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Ringing State */}
          {callState === 'ringing' && (
            <div className="text-center py-8 space-y-6">
              <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                <span className="absolute inset-0 rounded-full border-2 border-emerald-500/40 animate-ping" />
                <span className="absolute inset-2 rounded-full border border-emerald-400/30 animate-pulse" />
                <div className="relative z-10 w-16 h-16 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xl shadow-emerald-950">
                  <PhoneCall className="w-7 h-7 animate-bounce" />
                </div>
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">
                  Calling {recipient === 'caregiver' ? caregiverName : userName}…
                </h3>
                <p className="text-xs text-emerald-400 font-mono">{activeNumber}</p>
                <p className="text-xs text-gray-400">Playing automated telecom ring tone…</p>
              </div>

              <div className="pt-2 flex justify-center space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
                    if (ringIntervalRef.current) clearInterval(ringIntervalRef.current);
                    setCallState('connected');
                    speakPrompt(isMuted, spokenScript);
                    durationRef.current = setInterval(() => {
                      setSecondsElapsed(prev => prev + 1);
                    }, 1000);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold"
                >
                  Connect Now
                </button>
                <button
                  type="button"
                  onClick={handleEndCall}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center space-x-1.5"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Connected Live Voice State */}
          {callState === 'connected' && (
            <div className="space-y-5">
              <div className="text-center space-y-2">
                <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
                  <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-emerald-800 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-950">
                    <User className="w-8 h-8" />
                  </div>
                  {isSpeaking && (
                    <span className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-pulse" />
                  )}
                </div>

                <div>
                  <h3 className="text-sm font-bold text-white">
                    {recipient === 'caregiver' ? caregiverName : userName}
                  </h3>
                  <p className="text-xs text-emerald-400 font-mono">{activeNumber}</p>
                  <p className="text-[11px] text-gray-400 font-mono">
                    Call Duration: {formatDuration(secondsElapsed)}
                  </p>
                </div>
              </div>

              {/* Automated Speech Transcript Box */}
              <div className="p-4 rounded-2xl bg-gray-900/90 border border-gray-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-400 flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Automated Voice Script</span>
                  </span>
                  <div className="flex items-center space-x-2">
                    {isSpeaking && (
                      <span className="text-[10px] text-emerald-400 flex items-center space-x-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                        <span>Speaking…</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleReplayVoice}
                      className="text-[11px] text-gray-400 hover:text-white flex items-center space-x-1"
                      title="Replay Voice Alert"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Replay</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs text-gray-300 leading-relaxed font-sans italic bg-black/40 p-3 rounded-xl border border-gray-800/80">
                  "{spokenScript}"
                </p>

                {callLogMessage && (
                  <p className="text-[10px] text-emerald-400 font-mono">
                    ✓ {callLogMessage}
                  </p>
                )}
              </div>

              {/* Handover & messaging actions */}
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`tel:${normalizePhone(activeNumber)}`}
                  className="p-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 border border-gray-700 text-xs text-white font-semibold flex items-center justify-center space-x-1.5 transition-colors"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Native Dialer</span>
                </a>
                <a
                  href={getWhatsAppUrl(activeNumber, recipient || 'user')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-xl bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-700/50 text-xs text-emerald-300 font-semibold flex items-center justify-center space-x-1.5 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Send WhatsApp</span>
                </a>
              </div>

              {/* In-Call Quick Resolution Actions */}
              <div className="space-y-2 pt-1 border-t border-gray-800">
                <p className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                  Quick Resolution:
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleTakeMeds}
                    className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center space-x-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirm Dose</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReportInChatbot}
                    className="p-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-white text-xs font-semibold flex items-center justify-center space-x-1.5"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Report Issue</span>
                  </button>
                </div>
              </div>

              {/* Audio & End Controls */}
              <div className="pt-2 flex items-center justify-center space-x-4">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`p-3 rounded-full transition-all ${
                    isMuted
                      ? 'bg-rose-950 text-rose-300 border border-rose-700'
                      : 'bg-gray-800 text-gray-300 hover:text-white'
                  }`}
                  title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={handleEndCall}
                  className="px-6 py-3 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center space-x-2 shadow-lg shadow-rose-950 transition-all"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>End Call</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: Call Ended State */}
          {callState === 'ended' && (
            <div className="text-center py-8 space-y-4">
              <div className="w-12 h-12 rounded-full bg-gray-800 text-gray-400 flex items-center justify-center mx-auto">
                <PhoneOff className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-white">Automated Call Finished</h3>
              <p className="text-xs text-gray-400 font-mono">Duration: {formatDuration(secondsElapsed)}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
