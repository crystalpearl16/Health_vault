import React from 'react';
import { Activity, ShieldCheck } from 'lucide-react';

interface VitalityGraphicProps {
  consistency: number;
}

export const VitalityGraphic: React.FC<VitalityGraphicProps> = ({ consistency }) => {
  const isOptimal = consistency >= 80;
  const isModerate = consistency >= 60 && consistency < 80;

  const strokeColor = isOptimal ? '#34D399' : isModerate ? '#FBBF24' : '#FB7185';
  const glowColor = isOptimal
    ? 'rgba(52, 211, 153, 0.85)'
    : isModerate
    ? 'rgba(251, 191, 36, 0.85)'
    : 'rgba(251, 113, 133, 0.85)';
  const dotClass = isOptimal ? 'bg-emerald-400' : isModerate ? 'bg-amber-400' : 'bg-rose-400';
  const ringClass = isOptimal ? 'bg-emerald-400/30' : isModerate ? 'bg-amber-400/30' : 'bg-rose-400/35';
  const badgeClass = isOptimal
    ? 'bg-emerald-800/80 text-emerald-200 border-emerald-600/50'
    : isModerate
    ? 'bg-amber-900/70 text-amber-200 border-amber-500/50'
    : 'bg-rose-900/80 text-rose-200 border-rose-500/60';

  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(100, Math.max(0, consistency)) / 100);

  return (
    <div className="relative w-full overflow-hidden rounded-2xl bg-emerald-950/50 border border-emerald-700/50 p-4 backdrop-blur-xs flex flex-col justify-between">
      {/* Rotating subtle orbital background ring */}
      <div className="absolute -right-10 -bottom-10 w-36 h-36 rounded-full border border-dashed border-emerald-500/20 animate-orbit-slow pointer-events-none" />
      <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full border border-emerald-400/15 animate-orbit-reverse pointer-events-none" />

      {/* Top micro status bar */}
      <div className="flex items-center justify-between text-xs z-10">
        <div className="flex items-center space-x-2">
          <div className="relative flex items-center justify-center">
            <span className={`w-2.5 h-2.5 rounded-full ${dotClass} animate-pulse-glow`} />
            <span className={`absolute w-5 h-5 rounded-full ${ringClass} animate-radar-ping`} />
          </div>
          <span className="text-[11px] font-bold text-emerald-100 uppercase tracking-wider flex items-center space-x-1">
            <Activity className="w-3.5 h-3.5 text-emerald-300 inline animate-heartbeat" />
            <span>Health Routine Vitality</span>
          </span>
        </div>

        <div className="flex items-center space-x-2">
          {/* Mini circular progress ring */}
          <svg width="42" height="42" viewBox="0 0 44 44" className="shrink-0">
            <circle cx="22" cy="22" r={radius} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="4" />
            <circle
              cx="22"
              cy="22"
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 22 22)"
              style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
            <text
              x="22"
              y="25"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontWeight="800"
              fontFamily="monospace"
            >
              {consistency}%
            </text>
          </svg>
        </div>
      </div>

      {/* Animated ECG SVG Graphic with sweeping scanner beam */}
      <div className="relative h-16 w-full my-1 flex items-center overflow-hidden rounded-lg">
        {/* Sweeping scanner beam */}
        <div
          className="absolute inset-y-0 w-24 pointer-events-none animate-ecg-sweep"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${glowColor.replace('0.85', '0.18')} 50%, transparent 100%)`,
          }}
        />

        <svg
          viewBox="0 0 600 80"
          className="w-full h-full fill-none relative z-10"
          preserveAspectRatio="none"
        >
          {/* Faint static background grid lines */}
          <line x1="0" y1="20" x2="600" y2="20" stroke="rgba(16, 185, 129, 0.08)" strokeDasharray="3 5" strokeWidth="1" />
          <line x1="0" y1="40" x2="600" y2="40" stroke="rgba(16, 185, 129, 0.16)" strokeDasharray="4 4" strokeWidth="1" />
          <line x1="0" y1="60" x2="600" y2="60" stroke="rgba(16, 185, 129, 0.08)" strokeDasharray="3 5" strokeWidth="1" />

          {/* Glowing ECG Heartbeat Path */}
          <path
            d="M0,40 L100,40 L120,40 L135,28 L145,55 L160,8 L175,70 L190,40 L220,40 L300,40 L320,40 L335,28 L345,55 L360,8 L375,70 L390,40 L420,40 L500,40 L520,40 L535,28 L545,55 L560,8 L575,70 L590,40 L600,40"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-ecg-draw"
            strokeDasharray="1000"
            style={{
              filter: `drop-shadow(0px 0px 5px ${glowColor})`,
              animationDuration: isOptimal ? '4s' : isModerate ? '3s' : '2.2s',
            }}
          />
        </svg>

        {/* Ambient subtle glow blob */}
        <div
          className="absolute right-1/4 top-1/2 -translate-y-1/2 w-28 h-10 rounded-full blur-xl pointer-events-none animate-breathe"
          style={{ backgroundColor: glowColor.replace('0.85', '0.22') }}
        />
      </div>

      {/* Bottom telemetry indicators */}
      <div className="flex items-center justify-between text-[10px] text-emerald-200/80 z-10 pt-1.5 border-t border-emerald-800/40">
        <span className="flex items-center space-x-1">
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          <span>Local Vault Synced</span>
        </span>
        <span className={`font-mono px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass}`}>
          Rhythm: {isOptimal ? 'Optimal' : isModerate ? 'Moderate' : 'Irregular'}
        </span>
      </div>
    </div>
  );
};
