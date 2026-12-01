import React, { useEffect, useState } from 'react';
import {
  Radio,
  CheckCircle2,
  X,
  RotateCcw,
  Pill,
  Sparkles,
  ShieldCheck,
  TrendingDown
} from 'lucide-react';

export interface NfcNotificationPayload {
  doseEventId: string;
  medicationName: string;
  dosageStrength?: string;
  remainingStock?: number;
  timestamp: string;
  method: 'nfc' | 'manual' | 'simulated';
  syncedFrom?: string;
}

interface NfcTapNotificationProps {
  notification: NfcNotificationPayload | null;
  onDismiss: () => void;
  onUndo?: (doseEventId: string) => Promise<void>;
}

export const NfcTapNotification: React.FC<NfcTapNotificationProps> = ({
  notification,
  onDismiss,
  onUndo
}) => {
  const [isClosing, setIsClosing] = useState(false);
  const [undoStatus, setUndoStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    if (!notification) {
      setProgress(100);
      setIsClosing(false);
      setUndoStatus(null);
      return;
    }

    setProgress(100);
    setIsClosing(false);
    setUndoStatus(null);

    // Auto-dismiss countdown timer (5 seconds)
    const startTime = Date.now();
    const duration = 5000;

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, 100 - (elapsed / duration) * 100);
      setProgress(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        handleClose();
      }
    }, 50);

    return () => clearInterval(interval);
  }, [notification]);

  if (!notification) return null;

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      onDismiss();
    }, 280);
  };

  const handleUndo = async () => {
    if (onUndo && notification.doseEventId) {
      try {
        await onUndo(notification.doseEventId);
        setUndoStatus('Dose reverted & inventory restored!');
        setTimeout(() => {
          handleClose();
        }, 1200);
      } catch {
        setUndoStatus('Failed to revert dose.');
      }
    }
  };

  return (
    <aside
      aria-label="NFC Dose Confirmation"
      className={`fixed top-4 left-1/2 -translate-x-1/2 z-[9999] w-[92vw] max-w-md transition-all duration-300 ease-out pointer-events-auto select-none ${
        isClosing
          ? 'opacity-0 -translate-y-6 scale-95 pointer-events-none'
          : 'opacity-100 translate-y-0 scale-100 animate-fade-up'
      }`}
    >
      <div className="relative rounded-2xl bg-white/95 backdrop-blur-xl border border-emerald-400/40 shadow-2xl shadow-emerald-950/20 p-4 overflow-hidden">
        {/* Animated ambient electromagnetic aura */}
        <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-emerald-400/20 blur-2xl pointer-events-none animate-pulse-glow" />
        <div className="absolute -bottom-8 -left-8 w-24 h-24 rounded-full bg-emerald-500/15 blur-xl pointer-events-none" />

        {/* Top Header Row with Pulsing NFC Badge */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-900 text-[11px] font-bold shadow-xs">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
            </span>
            <Radio className="w-3.5 h-3.5 text-emerald-700 animate-pulse" />
            <span>NFC Tap Verified</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-200/70 text-emerald-900 font-mono font-medium">
              {notification.syncedFrom ? `Synced from ${notification.syncedFrom}` : 'Hardware Linked'}
            </span>
          </div>

          <div className="flex items-center space-x-1">
            <span className="text-[10px] text-charcoal-400 font-medium">
              {notification.timestamp}
            </span>
            <button
              onClick={handleClose}
              className="p-1 rounded-lg text-charcoal-400 hover:text-charcoal-700 hover:bg-charcoal-100/70 transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Main Body: Animated Checkmark + Medication Details */}
        <div className="flex items-start space-x-3.5">
          {/* Animated Glowing Ring & Checkmark */}
          <div className="relative shrink-0 mt-0.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-700 to-emerald-500 text-white flex items-center justify-center shadow-md shadow-emerald-700/25 animate-scale-pop">
              <CheckCircle2 className="w-6 h-6 text-white stroke-[2.4]" />
            </div>
            {/* Outer animated ripple wave */}
            <span className="absolute inset-0 rounded-2xl border-2 border-emerald-400/50 animate-ping pointer-events-none" style={{ animationDuration: '2s' }} />
          </div>

          {/* Details */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center space-x-1.5">
              <h4 className="text-sm font-bold text-charcoal-900 truncate tracking-tight">
                {notification.medicationName}
              </h4>
              {notification.dosageStrength && (
                <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-charcoal-100 text-charcoal-700 text-[10px] font-semibold">
                  {notification.dosageStrength}
                </span>
              )}
            </div>

            <p className="text-xs font-medium text-emerald-800 mt-0.5 flex items-center space-x-1">
              <span>Dose logged successfully via contactless tap.</span>
            </p>

            {/* Inventory decrement badge */}
            <div className="mt-1.5 flex items-center flex-wrap gap-2 text-[11px] text-charcoal-600">
              {notification.remainingStock !== undefined && (
                <span className="inline-flex items-center space-x-1 bg-charcoal-50 px-2 py-0.5 rounded-md border border-charcoal-100 font-medium">
                  <TrendingDown className="w-3 h-3 text-emerald-600" />
                  <span>Stock: {notification.remainingStock} units left</span>
                </span>
              )}
              <span className="inline-flex items-center space-x-1 text-charcoal-500 text-[10px]">
                <ShieldCheck className="w-3 h-3 text-emerald-700" />
                <span>Encrypted local vault</span>
              </span>
            </div>
          </div>
        </div>

        {/* Undo Action Row */}
        {undoStatus ? (
          <div className="mt-2.5 p-2 rounded-xl bg-amber-50 text-amber-900 text-xs font-semibold text-center animate-fade-up">
            {undoStatus}
          </div>
        ) : onUndo ? (
          <div className="mt-3 pt-2.5 border-t border-charcoal-100/80 flex items-center justify-between text-xs">
            <span className="text-[11px] text-charcoal-500">Tapped by accident?</span>
            <button
              onClick={handleUndo}
              className="inline-flex items-center space-x-1 font-semibold text-rose-700 hover:text-rose-900 hover:underline transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Undo dose log</span>
            </button>
          </div>
        ) : null}

        {/* Animated Progress Countdown Bar */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-charcoal-100 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-emerald-700 transition-all duration-75 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </aside>
  );
};
