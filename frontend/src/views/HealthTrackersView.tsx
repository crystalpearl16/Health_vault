import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Heart,
  Moon,
  Footprints,
  Zap,
  Watch,
  RefreshCw,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  FileUp,
  Droplets,
  Flame,
  TrendingUp,
  TrendingDown,
  Info,
  Wifi,
  WifiOff,
  Battery,
  BatteryMedium,
  BatteryLow,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
} from 'recharts';
import {
  HealthTrackerConnection,
  BiometricTelemetry,
  TrackerRecommendation,
  Medication
} from '../types';

interface HealthTrackersViewProps {
  medications: Medication[];
  userName?: string;
  persistedTrackers?: HealthTrackerConnection[] | null;
  persistedBiometrics?: BiometricTelemetry | null;
  onUpdateTrackers?: (trackers: HealthTrackerConnection[]) => Promise<void>;
  onUpdateBiometrics?: (biometrics: BiometricTelemetry) => Promise<void>;
}

/* ------------------------------------------------------------------ */
/* Static Data                                                          */
/* ------------------------------------------------------------------ */

const DEFAULT_TRACKERS: HealthTrackerConnection[] = [
  {
    id: 'apple_health',
    name: 'Apple Health',
    subtitle: 'HealthKit · iPhone & Apple Watch',
    connected: true,
    lastSyncedAt: '3 min ago',
    badgeBg: 'bg-black text-white',
    badgeText: 'HealthKit',
    metricsProvided: ['Heart Rate', 'Sleep Stages', 'Steps', 'Wrist Temp', 'ECG'],
    batteryLevel: 84,
  },
  {
    id: 'google_health_connect',
    name: 'Google Health Connect',
    subtitle: 'Android & Wear OS Ecosystem',
    connected: true,
    lastSyncedAt: '12 min ago',
    badgeBg: 'bg-blue-600 text-white',
    badgeText: 'Health Connect',
    metricsProvided: ['Resting HR', 'Daily Steps', 'Sleep Duration', 'Blood Glucose'],
    batteryLevel: 92,
  },
  {
    id: 'oura',
    name: 'Oura Ring Gen 3',
    subtitle: 'Smart Ring · Sleep & Recovery',
    connected: true,
    lastSyncedAt: '25 min ago',
    badgeBg: 'bg-gray-800 text-white',
    badgeText: 'Oura Cloud',
    metricsProvided: ['Readiness', 'Deep Sleep', 'Night HR', 'Temp Deviation'],
    batteryLevel: 68,
  },
  {
    id: 'fitbit',
    name: 'Fitbit',
    subtitle: 'Google Fitbit Charge & Sense',
    connected: false,
    badgeBg: 'bg-teal-700 text-white',
    badgeText: 'Fitbit OS',
    metricsProvided: ['Cardio Fitness', 'Sleep Score', 'Active Zone Mins'],
  },
  {
    id: 'whoop',
    name: 'Whoop 4.0',
    subtitle: 'Continuous Strain & Recovery Strap',
    connected: false,
    badgeBg: 'bg-stone-900 text-white',
    badgeText: 'Whoop Strap',
    metricsProvided: ['Day Strain', 'Recovery %', 'Resting HRV', 'Skin Temp'],
  },
  {
    id: 'garmin',
    name: 'Garmin Health',
    subtitle: 'Garmin Connect Ecosystem',
    connected: false,
    badgeBg: 'bg-sky-800 text-white',
    badgeText: 'Garmin Connect',
    metricsProvided: ['Body Battery', 'Stress Score', 'Respiration', 'VO2 Max'],
  },
];

const DEFAULT_BIOMETRICS: BiometricTelemetry = {
  restingHeartRate: 64,
  heartRateVariability: 58,
  bloodOxygen: 98,
  sleepTotalMinutes: 468,
  sleepDeepMinutes: 104,
  sleepRemMinutes: 112,
  sleepScore: 88,
  dailySteps: 8420,
  activeCalories: 465,
  bloodGlucoseMgDl: 96,
  dayStrain: 12.4,
  recoveryPercentage: 82,
  lastUpdated: 'Just now',
};

// 7-day sparkline data for each metric
const HR_TREND = [
  { v: 67 }, { v: 65 }, { v: 66 }, { v: 63 }, { v: 64 }, { v: 62 }, { v: 64 },
];
const HRV_TREND = [
  { v: 52 }, { v: 55 }, { v: 54 }, { v: 58 }, { v: 56 }, { v: 60 }, { v: 58 },
];
const SLEEP_TREND = [
  { v: 420 }, { v: 450 }, { v: 435 }, { v: 480 }, { v: 460 }, { v: 455 }, { v: 468 },
];
const STEPS_TREND = [
  { v: 7200 }, { v: 9100 }, { v: 6800 }, { v: 10200 }, { v: 8800 }, { v: 7600 }, { v: 8420 },
];
const SPO2_TREND = [
  { v: 97 }, { v: 98 }, { v: 98 }, { v: 99 }, { v: 97 }, { v: 98 }, { v: 98 },
];
const GLUCOSE_TREND = [
  { v: 102 }, { v: 98 }, { v: 95 }, { v: 99 }, { v: 94 }, { v: 97 }, { v: 96 },
];

// Weekly sleep stage breakdown
const SLEEP_STAGES_WEEK = [
  { day: 'Mon', deep: 80, rem: 95, light: 185 },
  { day: 'Tue', deep: 92, rem: 108, light: 190 },
  { day: 'Wed', deep: 76, rem: 88, light: 196 },
  { day: 'Thu', deep: 110, rem: 115, light: 205 },
  { day: 'Fri', deep: 98, rem: 102, light: 210 },
  { day: 'Sat', deep: 115, rem: 118, light: 222 },
  { day: 'Sun', deep: 104, rem: 112, light: 252 },
];

const DEFAULT_RECOMMENDATIONS: TrackerRecommendation[] = [
  {
    id: 'rec-sleep-magnesium',
    title: 'Medication Timing & Deep Sleep Synergy',
    category: 'sleep_synergy',
    observation: 'When Magnesium was confirmed 8:30–9:15 PM, Oura Ring and Apple Health recorded 1h 44m of Deep Sleep (22%) and 5 bpm lower resting sleep HR, compared to 1h 04m (14%) on unconfirmed nights.',
    actionableRecommendation: 'Maintain your 9:00 PM evening dose window 30–45 minutes before bedtime. This synchronizes peak bioavailability with slow-wave neurological recovery.',
    correlatedTracker: 'Oura Ring + Apple Health',
    correlatedMedication: 'Magnesium',
    impactLevel: 'High Impact',
    severity: 'optimal',
  },
  {
    id: 'rec-glucose-steps',
    title: 'Post-Meal Walking & Glucose Dampening',
    category: 'glucose_management',
    observation: 'On afternoons where Apple Health recorded >3,500 steps within 90 min after lunch, CGM readings peaked at only 108 mg/dL — vs. 142 mg/dL on sedentary afternoons.',
    actionableRecommendation: 'Continue pairing your 2:00 PM Metformin dose with a light 15-minute walk. Muscular contractions stimulate non-insulin GLUT4 glucose uptake.',
    correlatedTracker: 'Google Health Connect + CGM',
    correlatedMedication: 'Metformin',
    impactLevel: 'High Impact',
    severity: 'optimal',
  },
  {
    id: 'rec-strain-hydration',
    title: 'High Day Strain & Electrolyte Notice',
    category: 'strain_hydration',
    observation: 'Wearable day strain reached 14.6 with 8,420 steps and 465 kcal burned. Elevated metabolic exertion accelerates mineral excretion through perspiration.',
    actionableRecommendation: 'Drink at least 400ml of water with your evening supplements to prevent muscle cramping and maintain electrolyte equilibrium.',
    correlatedTracker: 'Apple Health + Whoop Engine',
    correlatedMedication: 'Evening Supplement Routine',
    impactLevel: 'Medium Impact',
    severity: 'insight',
  },
  {
    id: 'rec-circadian-morning',
    title: 'Circadian Readiness & Morning Regimen',
    category: 'circadian_alignment',
    observation: 'Your highest readiness scores (88%+) correlate with mornings where Vitamin D was confirmed before 9:30 AM — coinciding with the natural cortisol peak.',
    actionableRecommendation: 'Continue taking Vitamin D with breakfast to anchor your circadian rhythm and prevent late-day wakefulness.',
    correlatedTracker: 'Apple Health + Oura Cloud',
    correlatedMedication: 'Vitamin D3 (Morning)',
    impactLevel: 'Optimal Rhythm',
    severity: 'optimal',
  },
];

/* ------------------------------------------------------------------ */
/* Sub-components                                                       */
/* ------------------------------------------------------------------ */

const MiniSparkline: React.FC<{ data: { v: number }[]; color: string; fill: string }> = ({ data, color, fill }) => (
  <ResponsiveContainer width="100%" height={40}>
    <AreaChart data={data} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
      <defs>
        <linearGradient id={`spark-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="5%" stopColor={fill} stopOpacity={0.4} />
          <stop offset="95%" stopColor={fill} stopOpacity={0.0} />
        </linearGradient>
      </defs>
      <Area
        type="monotone"
        dataKey="v"
        stroke={color}
        strokeWidth={1.5}
        fill={`url(#spark-${color.replace('#', '')})`}
        dot={false}
        isAnimationActive={true}
        animationDuration={800}
      />
    </AreaChart>
  </ResponsiveContainer>
);

interface BiometricCardProps {
  label: string;
  value: string | number;
  unit?: string;
  subtext: string;
  icon: React.ReactNode;
  trend: 'up' | 'down' | 'stable';
  trendGood: boolean;
  sparkData: { v: number }[];
  sparkColor: string;
  sparkFill: string;
  animDelay?: string;
}

const BiometricCard: React.FC<BiometricCardProps> = ({
  label, value, unit, subtext, icon, trend, trendGood,
  sparkData, sparkColor, sparkFill, animDelay = '0s'
}) => {
  const trendIcon = trend === 'up'
    ? <TrendingUp className="w-3 h-3" />
    : trend === 'down'
    ? <TrendingDown className="w-3 h-3" />
    : null;

  const trendColor = trendGood ? 'text-emerald-700' : 'text-amber-700';

  return (
    <div
      className="p-4 rounded-2xl bg-surface border border-charcoal-100 card-hover animate-fade-up overflow-hidden relative"
      style={{ animationDelay: animDelay, animationFillMode: 'both' }}
    >
      <div className="flex items-center justify-between text-charcoal-500 mb-2">
        <span className="text-[10px] font-bold uppercase tracking-widest">{label}</span>
        {icon}
      </div>
      <div className="text-2xl font-black text-charcoal-900 stat-number leading-tight">
        {value}
        {unit && <span className="text-xs font-normal text-charcoal-400 ml-1">{unit}</span>}
      </div>
      <div className={`flex items-center space-x-1 text-[11px] font-semibold mt-0.5 ${trendColor}`}>
        {trendIcon}
        <span>{subtext}</span>
      </div>
      <div className="mt-2 -mx-1">
        <MiniSparkline data={sparkData} color={sparkColor} fill={sparkFill} />
      </div>
    </div>
  );
};

function BatteryIcon({ level }: { level: number }) {
  if (level > 60) return <Battery className="w-3.5 h-3.5 text-emerald-600" />;
  if (level > 25) return <BatteryMedium className="w-3.5 h-3.5 text-amber-600" />;
  return <BatteryLow className="w-3.5 h-3.5 text-rose-600" />;
}

/* ------------------------------------------------------------------ */
/* Main View                                                            */
/* ------------------------------------------------------------------ */

export const HealthTrackersView: React.FC<HealthTrackersViewProps> = ({
  medications,
  userName = 'you',
  persistedTrackers,
  persistedBiometrics,
  onUpdateTrackers,
  onUpdateBiometrics,
}) => {
  const [trackers, setTrackers] = useState<HealthTrackerConnection[]>(
    persistedTrackers && persistedTrackers.length > 0 ? persistedTrackers : DEFAULT_TRACKERS
  );

  const [biometrics, setBiometrics] = useState<BiometricTelemetry>(
    persistedBiometrics || DEFAULT_BIOMETRICS
  );

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);

  useEffect(() => {
    if (persistedTrackers && persistedTrackers.length > 0) {
      setTrackers(persistedTrackers);
    }
  }, [persistedTrackers]);

  useEffect(() => {
    if (persistedBiometrics) {
      setBiometrics(persistedBiometrics);
    }
  }, [persistedBiometrics]);

  const connectedCount = trackers.filter(t => t.connected).length;

  const handleToggleConnect = useCallback((id: string) => {
    const tracker = trackers.find(t => t.id === id);
    if (tracker && !tracker.connected) {
      setConnectingId(id);
      setTimeout(() => {
        setConnectingId(null);
        const nextTrackers = trackers.map(t =>
          t.id === id ? { ...t, connected: true, lastSyncedAt: 'Just now' } : t
        );
        setTrackers(nextTrackers);
        onUpdateTrackers?.(nextTrackers);
        setSyncNotice(`${tracker.name} connected. Biometric data authorized and synced.`);
        setTimeout(() => setSyncNotice(null), 3500);
      }, 1200);
    } else {
      const nextTrackers = trackers.map(t =>
        t.id === id ? { ...t, connected: false, lastSyncedAt: undefined } : t
      );
      setTrackers(nextTrackers);
      onUpdateTrackers?.(nextTrackers);
    }
  }, [trackers, onUpdateTrackers]);

  const handleSyncAll = () => {
    setIsSyncing(true);
    setSyncNotice(null);
    setTimeout(() => {
      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const nextTrackers = trackers.map(t =>
        t.connected ? { ...t, lastSyncedAt: `${nowTime}` } : t
      );
      const nextBiometrics: BiometricTelemetry = {
        ...biometrics,
        restingHeartRate: 62 + Math.floor(Math.random() * 4),
        dailySteps: biometrics.dailySteps + Math.floor(Math.random() * 180),
        activeCalories: biometrics.activeCalories + Math.floor(Math.random() * 18),
        heartRateVariability: 54 + Math.floor(Math.random() * 8),
        lastUpdated: `Synced at ${nowTime}`,
      };
      setTrackers(nextTrackers);
      setBiometrics(nextBiometrics);
      onUpdateTrackers?.(nextTrackers);
      onUpdateBiometrics?.(nextBiometrics);
      setIsSyncing(false);
      setSyncNotice(`${connectedCount} connected trackers refreshed · Biometrics updated at ${nowTime}`);
      setTimeout(() => setSyncNotice(null), 4000);
    }, 1600);
  };

  const handleImportSampleData = () => {
    const imported: BiometricTelemetry = {
      restingHeartRate: 63,
      heartRateVariability: 62,
      bloodOxygen: 99,
      sleepTotalMinutes: 485,
      sleepDeepMinutes: 112,
      sleepRemMinutes: 120,
      sleepScore: 91,
      dailySteps: 9850,
      activeCalories: 520,
      bloodGlucoseMgDl: 94,
      dayStrain: 13.8,
      recoveryPercentage: 86,
      lastUpdated: 'Imported from Apple HealthKit Export',
    };
    setBiometrics(imported);
    onUpdateBiometrics?.(imported);
    setImportModalOpen(false);
    setSyncNotice('Apple HealthKit & Google Health Connect sample biometrics imported.');
    setTimeout(() => setSyncNotice(null), 4500);
  };

  const formatSleep = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  };

  const lightSleepMins = biometrics.sleepTotalMinutes - biometrics.sleepDeepMinutes - biometrics.sleepRemMinutes;
  const deepPct = Math.round((biometrics.sleepDeepMinutes / biometrics.sleepTotalMinutes) * 100);
  const remPct = Math.round((biometrics.sleepRemMinutes / biometrics.sleepTotalMinutes) * 100);
  const lightPct = 100 - deepPct - remPct;

  return (
    <div className="space-y-8 animate-fade-up">

      {/* ── Page Header ─────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-xs font-bold mb-2 tracking-wide">
            <Watch className="w-3.5 h-3.5 text-emerald-700" />
            <span>Wearables & Healthcare Trackers</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
            Connected Health Trackers
          </h1>
          <p className="text-xs text-charcoal-500 mt-1 max-w-2xl leading-relaxed">
            Sync biometrics from Apple Health, Google Health Connect, Fitbit, Whoop, Oura, and Garmin to cross-reference with your medication routine and generate personalized care recommendations.
          </p>
        </div>

        <div className="flex items-center space-x-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-700 text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-xs"
          >
            <FileUp className="w-4 h-4 text-emerald-700" />
            <span className="hidden sm:inline">Import HealthKit / Fit</span>
          </button>

          <button
            type="button"
            onClick={handleSyncAll}
            disabled={isSyncing}
            className="px-4 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 transition-all shadow-xs disabled:opacity-70"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing…' : 'Sync Wearables'}</span>
          </button>
        </div>
      </div>

      {/* ── Sync Notice ─────────────────────────────────────────── */}
      {syncNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center space-x-2 animate-fade-up">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{syncNotice}</span>
        </div>
      )}

      {/* ── Live Telemetry Status Banner ─────────────────────────── */}
      <div className="p-4 rounded-2xl bg-emerald-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden relative">
        {/* Animated background ring */}
        <div className="absolute -right-8 -top-8 w-40 h-40 rounded-full border-2 border-emerald-700/30 pointer-events-none" />
        <div className="absolute -right-4 -top-4 w-24 h-24 rounded-full border border-emerald-600/20 pointer-events-none" />

        <div className="flex items-center space-x-3.5 relative z-10">
          <div className="w-11 h-11 rounded-2xl bg-emerald-700/50 border border-emerald-500/40 flex items-center justify-center shrink-0">
            {/* Waveform bars */}
            <div className="flex items-end space-x-0.5 h-5">
              {[7, 10, 16, 10, 7].map((h, i) => (
                <div
                  key={i}
                  className="wave-bar bg-emerald-300"
                  style={{ height: `${h}px`, animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-center space-x-2.5">
              <h2 className="text-sm font-bold text-white">Biometric Telemetry Stream</h2>
              <span className="live-dot text-[10px] font-bold text-emerald-300">
                {connectedCount} Platforms Live
              </span>
            </div>
            <p className="text-xs text-emerald-200/80 mt-0.5">
              Encrypted on-device · No telemetry sold or shared without explicit consent
            </p>
          </div>
        </div>

        <div className="text-right shrink-0 relative z-10">
          <span className="text-[11px] text-emerald-400 font-mono block">{biometrics.lastUpdated}</span>
          <span className="text-xs text-white font-semibold flex items-center justify-end space-x-1 mt-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Local-First Vault Sync Active</span>
          </span>
        </div>
      </div>

      {/* ── Biometric Vitality Cards (6 cards with sparklines) ───── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <BiometricCard
          label="Resting HR"
          value={biometrics.restingHeartRate}
          unit="bpm"
          subtext="Optimal baseline"
          icon={<Heart className="w-3.5 h-3.5 text-rose-500 animate-heartbeat" />}
          trend="down"
          trendGood={true}
          sparkData={HR_TREND}
          sparkColor="#EF4444"
          sparkFill="#EF4444"
          animDelay="0.05s"
        />
        <BiometricCard
          label="HRV Recovery"
          value={biometrics.heartRateVariability}
          unit="ms"
          subtext="High recovery"
          icon={<Activity className="w-3.5 h-3.5 text-emerald-600" />}
          trend="up"
          trendGood={true}
          sparkData={HRV_TREND}
          sparkColor="#059669"
          sparkFill="#059669"
          animDelay="0.10s"
        />
        <BiometricCard
          label="Sleep"
          value={formatSleep(biometrics.sleepTotalMinutes)}
          subtext={`Score: ${biometrics.sleepScore}/100`}
          icon={<Moon className="w-3.5 h-3.5 text-indigo-500" />}
          trend="stable"
          trendGood={true}
          sparkData={SLEEP_TREND}
          sparkColor="#6366F1"
          sparkFill="#6366F1"
          animDelay="0.15s"
        />
        <BiometricCard
          label="Daily Steps"
          value={biometrics.dailySteps.toLocaleString()}
          subtext={`${biometrics.activeCalories} kcal burned`}
          icon={<Footprints className="w-3.5 h-3.5 text-amber-600" />}
          trend="up"
          trendGood={true}
          sparkData={STEPS_TREND}
          sparkColor="#D97706"
          sparkFill="#D97706"
          animDelay="0.20s"
        />
        <BiometricCard
          label="SpO2 Oxygen"
          value={biometrics.bloodOxygen}
          unit="%"
          subtext="Normal saturation"
          icon={<Droplets className="w-3.5 h-3.5 text-sky-500" />}
          trend="stable"
          trendGood={true}
          sparkData={SPO2_TREND}
          sparkColor="#0EA5E9"
          sparkFill="#0EA5E9"
          animDelay="0.25s"
        />
        <BiometricCard
          label="CGM Glucose"
          value={biometrics.bloodGlucoseMgDl ?? 96}
          unit="mg/dL"
          subtext="In-range 98%"
          icon={<Zap className="w-3.5 h-3.5 text-emerald-600" />}
          trend="down"
          trendGood={true}
          sparkData={GLUCOSE_TREND}
          sparkColor="#047857"
          sparkFill="#047857"
          animDelay="0.30s"
        />
      </div>

      {/* ── Recovery Scores Row ──────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Whoop-style Recovery Ring */}
        <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs flex items-center space-x-6 card-hover">
          <div className="relative shrink-0">
            <svg width="88" height="88" viewBox="0 0 88 88">
              <circle cx="44" cy="44" r="36" fill="none" stroke="#E9ECEF" strokeWidth="8" />
              <circle
                cx="44" cy="44" r="36"
                fill="none"
                stroke="#059669"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 36}`}
                strokeDashoffset={`${2 * Math.PI * 36 * (1 - (biometrics.recoveryPercentage ?? 82) / 100)}`}
                transform="rotate(-90 44 44)"
                style={{ transition: 'stroke-dashoffset 1s cubic-bezier(0.16,1,0.3,1)' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-black text-charcoal-900 stat-number">{biometrics.recoveryPercentage ?? 82}%</span>
              <span className="text-[9px] text-charcoal-500 font-bold uppercase tracking-wider">Recovery</span>
            </div>
          </div>
          <div className="flex-1 space-y-2">
            <h3 className="text-sm font-bold text-charcoal-900">Daily Recovery Score</h3>
            <p className="text-xs text-charcoal-500 leading-relaxed">
              Composite from HRV, resting HR, respiratory rate & sleep quality · Synced from Oura + Apple Health
            </p>
            <div className="flex items-center space-x-1.5">
              <div className="flex-1 bg-charcoal-100 h-2 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-700"
                  style={{ width: `${biometrics.recoveryPercentage ?? 82}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-emerald-700">
                {(biometrics.recoveryPercentage ?? 82) >= 80 ? 'Peak' : (biometrics.recoveryPercentage ?? 82) >= 60 ? 'Good' : 'Low'}
              </span>
            </div>
          </div>
        </div>

        {/* Day Strain Gauge */}
        <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs flex items-center space-x-6 card-hover">
          <div className="relative shrink-0">
            <svg width="88" height="88" viewBox="0 0 88 88">
              <circle cx="44" cy="44" r="36" fill="none" stroke="#E9ECEF" strokeWidth="8" />
              <circle
                cx="44" cy="44" r="36"
                fill="none"
                stroke="#D97706"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 36}`}
                strokeDashoffset={`${2 * Math.PI * 36 * (1 - (biometrics.dayStrain ?? 12.4) / 21)}`}
                transform="rotate(-90 44 44)"
                style={{ transition: 'stroke-dashoffset 1s cubic-bezier(0.16,1,0.3,1)' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-black text-charcoal-900 stat-number">{(biometrics.dayStrain ?? 12.4).toFixed(1)}</span>
              <span className="text-[9px] text-charcoal-500 font-bold uppercase tracking-wider">/ 21 Strain</span>
            </div>
          </div>
          <div className="flex-1 space-y-2">
            <h3 className="text-sm font-bold text-charcoal-900">Day Strain Index</h3>
            <p className="text-xs text-charcoal-500 leading-relaxed">
              Cardiovascular exertion load from Apple Health, Whoop, and Fitbit active minutes data
            </p>
            <div className="flex items-center space-x-1.5">
              <div className="flex-1 bg-charcoal-100 h-2 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-700"
                  style={{ width: `${((biometrics.dayStrain ?? 12.4) / 21) * 100}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-amber-700">
                {(biometrics.dayStrain ?? 12.4) < 10 ? 'Light' : (biometrics.dayStrain ?? 12.4) < 15 ? 'Moderate' : 'High'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Sleep Architecture Chart ─────────────────────────────── */}
      <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Moon className="w-4 h-4 text-emerald-800" />
            <div>
              <h3 className="text-xs font-bold text-charcoal-900 uppercase tracking-wider">
                7-Day Sleep Architecture
              </h3>
              <p className="text-[11px] text-charcoal-500">Synced from Oura Ring + Apple Health</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-900 inline-block" />
              <span className="text-charcoal-600">Deep · {formatSleep(biometrics.sleepDeepMinutes)} ({deepPct}%)</span>
            </span>
            <span className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" />
              <span className="text-charcoal-600">REM · {formatSleep(biometrics.sleepRemMinutes)} ({remPct}%)</span>
            </span>
            <span className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-200 inline-block" />
              <span className="text-charcoal-600">Light · {formatSleep(lightSleepMins)} ({lightPct}%)</span>
            </span>
          </div>
        </div>

        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={SLEEP_STAGES_WEEK} barSize={28} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
              <defs>
                <linearGradient id="deepGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#312E81" stopOpacity={1} />
                  <stop offset="100%" stopColor="#4338CA" stopOpacity={0.8} />
                </linearGradient>
                <linearGradient id="remGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366F1" stopOpacity={1} />
                  <stop offset="100%" stopColor="#818CF8" stopOpacity={0.8} />
                </linearGradient>
                <linearGradient id="lightGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#C7D2FE" stopOpacity={1} />
                  <stop offset="100%" stopColor="#E0E7FF" stopOpacity={0.6} />
                </linearGradient>
              </defs>
              <Tooltip
                formatter={(val: number, name: string) => [
                  `${Math.floor(val / 60)}h ${val % 60}m`,
                  name === 'deep' ? 'Deep Sleep' : name === 'rem' ? 'REM Sleep' : 'Light Sleep'
                ]}
                contentStyle={{ borderRadius: 10, border: '1px solid #E9ECEF', fontSize: 12 }}
                cursor={{ fill: 'rgba(6,95,70,0.04)' }}
              />
              <Bar dataKey="light" stackId="sleep" fill="url(#lightGrad)" radius={[0,0,0,0]} />
              <Bar dataKey="rem" stackId="sleep" fill="url(#remGrad)" />
              <Bar dataKey="deep" stackId="sleep" fill="url(#deepGrad)" radius={[6,6,0,0]} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6C757D' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#6C757D' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `${Math.floor(v/60)}h`} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/60 text-[11px] text-emerald-900 flex items-start space-x-2">
          <Sparkles className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
          <span>
            <strong>Medication correlation:</strong> On nights where Magnesium (9:00 PM dose) was confirmed, Deep Sleep averaged <strong>+38 min more</strong> than unconfirmed nights. See recommendations below.
          </span>
        </div>
      </div>

      {/* ── Cross-Referenced Recommendations ─────────────────────── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-charcoal-900 flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              <span>Wearable & Medication Cross-Intelligence</span>
            </h2>
            <p className="text-xs text-charcoal-500 mt-0.5">
              Actionable insights synthesized by correlating tracker biometrics with your medication logs.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 shrink-0">
            {DEFAULT_RECOMMENDATIONS.length} Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {DEFAULT_RECOMMENDATIONS.map((rec, idx) => (
            <div
              key={rec.id}
              className="p-5 rounded-2xl bg-surface border border-charcoal-100 card-hover flex flex-col justify-between space-y-4 animate-fade-up"
              style={{ animationDelay: `${idx * 0.08}s`, animationFillMode: 'both' }}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-charcoal-900 leading-snug">
                    {rec.title}
                  </h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 whitespace-nowrap ${
                    rec.severity === 'optimal'
                      ? 'bg-emerald-100 text-emerald-800'
                      : rec.severity === 'warning'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-charcoal-100 text-charcoal-700'
                  }`}>
                    {rec.impactLevel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-charcoal-500">
                  <span className="flex items-center space-x-1 font-medium bg-charcoal-50 px-2 py-0.5 rounded-lg border border-charcoal-100">
                    <Watch className="w-3 h-3 text-emerald-700" />
                    <span>{rec.correlatedTracker}</span>
                  </span>
                  <span className="flex items-center space-x-1 font-medium bg-charcoal-50 px-2 py-0.5 rounded-lg border border-charcoal-100">
                    <Activity className="w-3 h-3 text-emerald-700" />
                    <span>{rec.correlatedMedication}</span>
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-background border border-charcoal-100">
                  <p className="text-xs text-charcoal-700 leading-relaxed">
                    <strong className="text-charcoal-900">Observation: </strong>
                    {rec.observation}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/60 text-xs text-emerald-950 flex items-start space-x-2">
                <ArrowUpRight className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold block text-emerald-900 mb-0.5">Recommendation:</strong>
                  <span className="text-[11px] leading-relaxed text-emerald-800">
                    {rec.actionableRecommendation}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Tracker Platform Cards ───────────────────────────────── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-charcoal-900">
              Healthcare Tracker Platforms
            </h2>
            <p className="text-xs text-charcoal-500 mt-0.5">
              Authorize secure local health metrics sync via OAuth 2.0 & HealthKit native sandboxes.
            </p>
          </div>
          <span className="text-xs text-charcoal-500 font-medium hidden sm:block">
            {connectedCount} / {trackers.length} connected
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trackers.map((tracker, idx) => (
            <div
              key={tracker.id}
              className={`p-5 rounded-2xl border flex flex-col justify-between space-y-4 animate-fade-up transition-all duration-200 ${
                tracker.connected
                  ? 'bg-surface border-emerald-200 shadow-xs'
                  : 'bg-surface/70 border-charcoal-200 opacity-80 hover:opacity-100'
              }`}
              style={{ animationDelay: `${idx * 0.06}s`, animationFillMode: 'both' }}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${tracker.badgeBg}`}>
                        {tracker.badgeText}
                      </span>
                      {tracker.connected && tracker.batteryLevel && (
                        <span className="flex items-center space-x-1 text-[10px] text-charcoal-500 font-mono">
                          <BatteryIcon level={tracker.batteryLevel} />
                          <span>{tracker.batteryLevel}%</span>
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-charcoal-900">{tracker.name}</h3>
                    <p className="text-xs text-charcoal-500">{tracker.subtitle}</p>
                  </div>

                  <div className="flex flex-col items-end space-y-1">
                    {tracker.connected
                      ? <Wifi className="w-4 h-4 text-emerald-600" />
                      : <WifiOff className="w-4 h-4 text-charcoal-300" />
                    }
                    <span className={`w-2.5 h-2.5 rounded-full ${
                      tracker.connected ? 'bg-emerald-500 animate-blink' : 'bg-charcoal-300'
                    }`} />
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-charcoal-400 tracking-wider block mb-1.5">
                    Sync Scopes:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {tracker.metricsProvided.map(m => (
                      <span
                        key={m}
                        className="px-2 py-0.5 rounded-md bg-charcoal-50 border border-charcoal-100 text-[10px] font-medium text-charcoal-600"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>

                {tracker.connected && tracker.lastSyncedAt && (
                  <p className="text-[10px] text-charcoal-400 font-mono">
                    Last synced: <span className="text-emerald-800 font-semibold">{tracker.lastSyncedAt}</span>
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-charcoal-100 flex items-center justify-between">
                <span className={`text-[11px] font-semibold ${
                  tracker.connected ? 'text-emerald-700' : 'text-charcoal-400'
                }`}>
                  {tracker.connected ? '● Authorized & Active' : '○ Disconnected'}
                </span>

                <button
                  type="button"
                  onClick={() => handleToggleConnect(tracker.id)}
                  disabled={connectingId === tracker.id}
                  className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    connectingId === tracker.id
                      ? 'bg-charcoal-100 text-charcoal-500 cursor-wait'
                      : tracker.connected
                      ? 'bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-700'
                      : 'bg-emerald-800 hover:bg-emerald-700 text-white shadow-xs'
                  }`}
                >
                  {connectingId === tracker.id
                    ? 'Connecting…'
                    : tracker.connected
                    ? 'Disconnect'
                    : 'Connect'
                  }
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Privacy Disclaimer ────────────────────────────────────── */}
      <div className="p-4 rounded-2xl bg-charcoal-50/80 border border-charcoal-100 flex items-start space-x-3 text-xs text-charcoal-600">
        <Info className="w-4 h-4 text-charcoal-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-charcoal-800">Privacy note:</strong> All biometric data is stored locally on this device using IndexedDB and Web Crypto AES-GCM encryption. No data is transmitted to external servers without your explicit consent. Health Tracker connections shown here are <strong>simulated integrations</strong> for hackathon demonstration. In production, real OAuth 2.0 flows and HealthKit / Health Connect SDK integrations would be used.
        </p>
      </div>

      {/* ── Import Modal ─────────────────────────────────────────── */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-up">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-charcoal-100 space-y-4 animate-scale-pop">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
              <div className="flex items-center space-x-2">
                <FileUp className="w-5 h-5 text-emerald-800" />
                <h3 className="text-sm font-bold text-charcoal-900">
                  Import Wearable Biometrics Bundle
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="text-charcoal-400 hover:text-charcoal-700 text-xs font-bold w-7 h-7 rounded-lg hover:bg-charcoal-50 flex items-center justify-center transition-all"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-charcoal-600 leading-relaxed">
              For demo testing and clinical evaluations, import a sample Apple HealthKit export payload or Google Health Connect bundle.
            </p>

            <div className="p-3.5 rounded-2xl bg-charcoal-50 border border-charcoal-200 text-[11px] font-mono text-charcoal-700 space-y-1.5">
              <p>• Resting Heart Rate: <span className="text-emerald-800 font-semibold">63 bpm</span></p>
              <p>• HRV (Heart Rate Variability): <span className="text-emerald-800 font-semibold">62 ms</span></p>
              <p>• Deep Sleep Architecture: <span className="text-emerald-800 font-semibold">112 min (23%)</span></p>
              <p>• Daily Step Count: <span className="text-emerald-800 font-semibold">9,850 steps</span></p>
              <p>• CGM Glucose Mean: <span className="text-emerald-800 font-semibold">94 mg/dL</span></p>
              <p>• Recovery Score: <span className="text-emerald-800 font-semibold">86%</span></p>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-1">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-charcoal-200 text-xs text-charcoal-600 font-semibold hover:bg-charcoal-50 transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleImportSampleData}
                className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all"
              >
                Import Sample Readings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
