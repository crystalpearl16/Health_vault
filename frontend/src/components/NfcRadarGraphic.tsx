import React, { useState } from 'react';
import { Radio, Wifi, CheckCircle2 } from 'lucide-react';
import { playNfcTapChime } from '../utils/sound';

interface NfcRadarGraphicProps {
  isScanning: boolean;
  statusText?: string;
  onTap?: () => void;
  isConfirmed?: boolean;
}

export const NfcRadarGraphic: React.FC<NfcRadarGraphicProps> = ({
  isScanning,
  statusText = 'Ready for Contactless Tap',
  onTap,
  isConfirmed = false,
}) => {
  const [animatingTap, setAnimatingTap] = useState(false);

  const handleTriggerTap = () => {
    setAnimatingTap(true);
    playNfcTapChime();
    setTimeout(() => {
      onTap?.();
      setTimeout(() => setAnimatingTap(false), 600);
    }, 350);
  };

  return (
    <div
      onClick={handleTriggerTap}
      className="relative py-8 flex flex-col items-center justify-center cursor-pointer select-none group transition-all"
    >
      {/* Concentric Radar Waves */}
      <div className="relative w-44 h-44 flex items-center justify-center">
        {/* Contact Pulse Waves when Tapped */}
        {animatingTap && (
          <>
            <div className="absolute inset-0 rounded-full border-2 border-emerald-400 bg-emerald-300/30 animate-ping pointer-events-none" />
            <div className="absolute w-36 h-36 rounded-full border border-emerald-500/50 bg-emerald-400/20 animate-ping pointer-events-none" style={{ animationDelay: '150ms' }} />
          </>
        )}

        {/* Outer Ring 3 */}
        <div
          className={`absolute inset-0 rounded-full border border-emerald-400/20 transition-all duration-500 ${
            isScanning
              ? 'animate-radar-ping'
              : animatingTap
              ? 'scale-125 border-emerald-500/60'
              : 'group-hover:scale-110'
          }`}
          style={{ animationDelay: '0.6s' }}
        />

        {/* Outer Ring 2 */}
        <div
          className={`absolute w-32 h-32 rounded-full border border-emerald-500/30 bg-emerald-50/20 transition-all duration-500 ${
            isScanning
              ? 'animate-radar-ping'
              : animatingTap
              ? 'scale-115 border-emerald-400/70'
              : 'group-hover:scale-105'
          }`}
          style={{ animationDelay: '0.3s' }}
        />

        {/* Center Target Disc */}
        <div
          className={`relative z-10 w-22 h-22 rounded-3xl bg-gradient-to-tr from-emerald-800 to-emerald-600 text-white flex flex-col items-center justify-center shadow-lg shadow-emerald-900/20 transition-all duration-300 ${
            animatingTap
              ? 'scale-110 ring-4 ring-emerald-300 shadow-emerald-500/50'
              : 'group-hover:scale-105'
          }`}
        >
          {isConfirmed ? (
            <CheckCircle2 className="w-10 h-10 text-white animate-scale-pop" />
          ) : (
            <>
              <Radio
                className={`w-9 h-9 text-emerald-100 transition-transform ${
                  isScanning || animatingTap ? 'animate-pulse scale-110' : ''
                }`}
              />
              <span className="text-[10px] font-bold tracking-widest text-emerald-200 uppercase mt-1">
                NFC
              </span>
            </>
          )}
        </div>

        {/* Ambient breathing aura */}
        <div
          className={`absolute w-28 h-28 rounded-full bg-emerald-400/20 blur-md pointer-events-none ${
            animatingTap ? 'bg-emerald-400/60 scale-150 transition-all' : 'animate-pulse-glow'
          }`}
        />

        {/* Animated Contactless Card Graphic Swooping In On Tap */}
        <div
          className={`absolute z-20 pointer-events-none transition-all duration-500 ease-out ${
            animatingTap
              ? 'opacity-100 translate-x-2 -translate-y-2 rotate-[-12deg] scale-105'
              : 'opacity-0 translate-x-12 translate-y-12 rotate-[25deg] scale-75'
          }`}
        >
          <div className="w-32 h-20 rounded-xl bg-gradient-to-br from-charcoal-900 via-charcoal-800 to-charcoal-950 text-white p-2.5 shadow-2xl border border-charcoal-700/80 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="w-4 h-3 rounded bg-amber-400/90 border border-amber-300/80" />
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            </div>
            <div className="flex items-end justify-between text-[8px] text-charcoal-300 font-mono">
              <span>HealthVault</span>
              <span className="text-[7px] text-emerald-400 font-bold">NFC PASS</span>
            </div>
          </div>
        </div>
      </div>

      {/* Subtext */}
      <div className="mt-4 text-center">
        <p className="text-xs font-bold text-charcoal-800 flex items-center justify-center space-x-1.5">
          <Wifi className={`w-3.5 h-3.5 text-emerald-700 ${animatingTap ? 'animate-bounce' : ''}`} />
          <span>{animatingTap ? 'NFC Card Detected!' : statusText}</span>
        </p>
        <p className="text-[10px] text-charcoal-500 mt-0.5">
          Hold device near NFC tag or click here to simulate physical card tap
        </p>
      </div>
    </div>
  );
};
