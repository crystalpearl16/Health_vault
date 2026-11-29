import React from 'react';
import { AlertOctagon, PhoneCall, ShieldAlert, ExternalLink } from 'lucide-react';

interface EmergencyBannerProps {
  category?: string;
  explanation?: string;
  primaryAction?: string;
  onDismiss?: () => void;
}

export const EmergencyBanner: React.FC<EmergencyBannerProps> = ({
  category,
  explanation,
  primaryAction,
  onDismiss,
}) => {
  return (
    <div className="bg-rose-600 text-white p-4 rounded-2xl shadow-lg border-2 border-rose-400 animate-pulse-slow">
      <div className="flex items-start space-x-3">
        <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
          <AlertOctagon className="w-6 h-6 text-white" />
        </div>
        <div className="flex-1 space-y-1.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black tracking-wide uppercase flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 text-amber-300" />
              <span>CRITICAL MEDICAL ALERT: {category || 'EMERGENCY DETECTED'}</span>
            </h3>
            {onDismiss && (
              <button
                onClick={onDismiss}
                className="text-xs text-rose-200 hover:text-white underline cursor-pointer"
              >
                Acknowledge
              </button>
            )}
          </div>

          <p className="text-xs text-rose-100 leading-relaxed font-medium">
            {explanation ||
              'Your symptoms suggest a potentially life-threatening condition requiring immediate medical evaluation.'}
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-2">
            <a
              href="tel:112"
              className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-xl bg-white text-rose-700 hover:bg-rose-50 text-xs font-black shadow-sm transition-transform active:scale-95"
            >
              <PhoneCall className="w-4 h-4 text-rose-600 animate-bounce" />
              <span>CALL 112 (National Emergency India)</span>
            </a>
            <a
              href="tel:108"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-rose-700/80 hover:bg-rose-800 text-white text-xs font-bold border border-rose-400"
            >
              <span>Ambulance: 108 / 102</span>
            </a>
            <span className="text-[11px] text-rose-200">
              {primaryAction || 'Proceed immediately to the nearest Emergency Department.'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
