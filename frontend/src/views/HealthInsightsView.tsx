import React from 'react';
import {
  LineChart as LineChartIcon,
  Sparkles,
  Info,
  Clock,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  TrendingUp,
  Sun,
  Sunset,
  Moon,
  ShieldCheck,
  RotateCcw
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  AreaChart,
  Area
} from 'recharts';
import { Medication, DoseEvent } from '../types';
import { computeAdherenceAndInsights } from '../utils/insightsEngine';

interface HealthInsightsViewProps {
  medications: Medication[];
  doseEvents: DoseEvent[];
  onSeedDemoData: () => Promise<void>;
}

export const HealthInsightsView: React.FC<HealthInsightsViewProps> = ({
  medications,
  doseEvents,
  onSeedDemoData,
}) => {
  const adherence = computeAdherenceAndInsights(doseEvents, medications);

  const routineComparisonData = [
    {
      period: 'Morning',
      timeSlot: '05:00 - 11:59',
      consistency: adherence.morning.consistencyPercentage,
      confirmed: adherence.morning.confirmed,
      total: adherence.morning.totalScheduled,
    },
    {
      period: 'Afternoon',
      timeSlot: '12:00 - 16:59',
      consistency: adherence.afternoon.consistencyPercentage,
      confirmed: adherence.afternoon.confirmed,
      total: adherence.afternoon.totalScheduled,
    },
    {
      period: 'Evening',
      timeSlot: '17:00 - 23:59',
      consistency: adherence.evening.consistencyPercentage,
      confirmed: adherence.evening.confirmed,
      total: adherence.evening.totalScheduled,
    },
  ];

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Header & Mandatory Disclaimer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-xs font-bold mb-2 tracking-wide">
            <LineChartIcon className="w-3.5 h-3.5" />
            <span>Module 4 · Routine Intelligence</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
            Personal Health Routine Intelligence
          </h1>
          <p className="text-xs text-charcoal-500 mt-1">
            Explainable behavioural observations generated deterministically from your local medication logs.
          </p>
        </div>

        {/* Clinical Disclaimer Pill */}
        <div className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-2xl bg-amber-50/90 border border-amber-200/80 text-amber-900 text-xs font-semibold shadow-xs shrink-0">
          <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
          <span>Personal routine insights — not a medical diagnosis.</span>
        </div>
      </div>

      {/* Deterministic Profile Review Banner (Green vs Red) */}
      {adherence.totalScheduled > 0 && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            adherence.overallConsistencyPercentage >= 80
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
              : adherence.overallConsistencyPercentage >= 60
              ? 'bg-amber-50/80 border-amber-200 text-amber-950'
              : 'bg-rose-50/90 border-rose-300 text-rose-950'
          }`}
        >
          <div className="flex items-start space-x-3">
            {adherence.overallConsistencyPercentage >= 80 ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${
                adherence.overallConsistencyPercentage >= 60 ? 'text-amber-700' : 'text-rose-600'
              }`} />
            )}
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  {adherence.overallConsistencyPercentage >= 80
                    ? 'Green Routine Review · On-Time Adherence'
                    : adherence.overallConsistencyPercentage >= 60
                    ? 'Amber Routine Review · Moderate Delays'
                    : 'Red Routine Review · Frequent Missed Doses'}
                </span>
              </div>
              <p className="text-xs mt-0.5 opacity-90">
                {adherence.overallConsistencyPercentage >= 80
                  ? `${adherence.totalConfirmed} of ${adherence.totalScheduled} scheduled doses confirmed on schedule. Routine consistency is optimal.`
                  : adherence.overallConsistencyPercentage >= 60
                  ? `${adherence.totalDelayed} delayed confirmations and ${adherence.totalUnconfirmed} unconfirmed slots recorded this week.`
                  : `${adherence.totalUnconfirmed} unconfirmed (missed) doses and ${adherence.totalDelayed} delayed logs detected. Caregiver escalation and teleconsultation review recommended.`}
              </p>
            </div>
          </div>
          <span className={`text-xs font-black px-3 py-1.5 rounded-xl shrink-0 self-start sm:self-center ${
            adherence.overallConsistencyPercentage >= 80
              ? 'bg-emerald-700 text-white'
              : adherence.overallConsistencyPercentage >= 60
              ? 'bg-amber-600 text-white'
              : 'bg-rose-600 text-white'
          }`}>
            {adherence.overallConsistencyPercentage}% Adherence
          </span>
        </div>
      )}

      {/* Top 4 Dashboard Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Weekly Consistency',
            value: `${adherence.overallConsistencyPercentage}%`,
            sub: 'Confirmed on-time slots',
            color: 'text-emerald-800',
            border: 'border-emerald-200',
            bg: 'bg-emerald-50/60',
            delay: '0.05s'
          },
          {
            label: 'Confirmed Logs',
            value: adherence.totalConfirmed,
            sub: `of ${adherence.totalScheduled} total scheduled`,
            color: 'text-charcoal-900',
            border: 'border-charcoal-100',
            bg: 'bg-surface',
            delay: '0.10s'
          },
          {
            label: 'Unconfirmed Events',
            value: adherence.totalUnconfirmed,
            sub: 'Pending or unrecorded slots',
            color: 'text-rose-800',
            border: 'border-rose-100',
            bg: 'bg-rose-50/40',
            delay: '0.15s'
          },
          {
            label: 'Delayed Confirmations',
            value: adherence.totalDelayed,
            sub: '> 45 min past scheduled time',
            color: 'text-amber-700',
            border: 'border-amber-100',
            bg: 'bg-amber-50/40',
            delay: '0.20s'
          },
        ].map(card => (
          <div
            key={card.label}
            className={`p-5 rounded-2xl border shadow-xs card-hover animate-fade-up ${card.bg} ${card.border}`}
            style={{ animationDelay: card.delay, animationFillMode: 'both' }}
          >
            <span className="text-[11px] font-semibold text-charcoal-500 uppercase tracking-wider block">
              {card.label}
            </span>
            <div className={`text-3xl font-extrabold mt-1 stat-number ${card.color}`}>
              {card.value}
            </div>
            <p className="text-[11px] text-charcoal-500 mt-0.5">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Routine Period Consistency Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Morning */}
        <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-3 card-hover animate-fade-up" style={{ animationDelay: '0.05s', animationFillMode: 'both' }}>
          <div className="flex items-center justify-between text-charcoal-700">
            <span className="text-xs font-bold uppercase tracking-wider flex items-center space-x-1.5">
              <Sun className="w-4 h-4 text-amber-500" />
              <span>Morning Routine</span>
            </span>
            <span className="text-[10px] text-charcoal-500 font-mono">05:00–11:59</span>
          </div>
          <div className="text-2xl font-black text-charcoal-900 stat-number">{adherence.morning.consistencyPercentage}%</div>
          <div className="w-full bg-charcoal-100 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-600 h-full rounded-full transition-all duration-700"
              style={{ width: `${adherence.morning.consistencyPercentage}%` }}
            />
          </div>
          <p className="text-[11px] text-charcoal-500">
            {adherence.morning.confirmed} of {adherence.morning.totalScheduled} slots confirmed
          </p>
        </div>

        {/* Afternoon */}
        <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-3 card-hover animate-fade-up" style={{ animationDelay: '0.10s', animationFillMode: 'both' }}>
          <div className="flex items-center justify-between text-charcoal-700">
            <span className="text-xs font-bold uppercase tracking-wider flex items-center space-x-1.5">
              <Sunset className="w-4 h-4 text-amber-600" />
              <span>Afternoon Routine</span>
            </span>
            <span className="text-[10px] text-charcoal-500 font-mono">12:00–16:59</span>
          </div>
          <div className="text-2xl font-black text-charcoal-900 stat-number">{adherence.afternoon.consistencyPercentage}%</div>
          <div className="w-full bg-charcoal-100 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-600 h-full rounded-full transition-all duration-700"
              style={{ width: `${adherence.afternoon.consistencyPercentage}%` }}
            />
          </div>
          <p className="text-[11px] text-charcoal-500">
            {adherence.afternoon.confirmed} of {adherence.afternoon.totalScheduled} slots confirmed
          </p>
        </div>

        {/* Evening */}
        <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-3 card-hover animate-fade-up" style={{ animationDelay: '0.15s', animationFillMode: 'both' }}>
          <div className="flex items-center justify-between text-charcoal-700">
            <span className="text-xs font-bold uppercase tracking-wider flex items-center space-x-1.5">
              <Moon className="w-4 h-4 text-emerald-800" />
              <span>Evening Routine</span>
            </span>
            <span className="text-[10px] text-charcoal-500 font-mono">17:00–23:59</span>
          </div>
          <div className="text-2xl font-black text-charcoal-900 stat-number">{adherence.evening.consistencyPercentage}%</div>
          <div className="w-full bg-charcoal-100 h-2.5 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ${
                adherence.evening.consistencyPercentage < 60 ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
              style={{ width: `${adherence.evening.consistencyPercentage}%` }}
            />
          </div>
          <p className="text-[11px] text-charcoal-500">
            {adherence.evening.confirmed} of {adherence.evening.totalScheduled} slots confirmed · {adherence.evening.delayed} delayed
          </p>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: 7-Day Adherence Trend */}
        <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-charcoal-900">Weekly Confirmation Trend</h3>
              <p className="text-[11px] text-charcoal-500">Scheduled events vs. confirmed logs over the last 7 days</p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={adherence.weeklyTrend}>
                <defs>
                  <linearGradient id="colorConfirmed" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6C757D' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6C757D' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#FFFFFF', borderRadius: 12, border: '1px solid #E5E7EB', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="scheduled" stroke="#CBD5E1" fill="#F1F5F9" name="Scheduled Slots" />
                <Area type="monotone" dataKey="confirmed" stroke="#059669" strokeWidth={2} fillOpacity={1} fill="url(#colorConfirmed)" name="Confirmed Logs" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Routine Period Comparison */}
        <div className="p-5 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-charcoal-900">Routine Period Comparison</h3>
              <p className="text-[11px] text-charcoal-500">Adherence percentage across morning, afternoon, and evening</p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
              <LineChartIcon className="w-4 h-4" />
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={routineComparisonData} barSize={36}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#6C757D' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6C757D' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  formatter={(val: any) => [`${val}%`, 'Consistency']}
                  contentStyle={{ backgroundColor: '#FFFFFF', borderRadius: 12, border: '1px solid #E5E7EB', fontSize: 12 }}
                />
                <Bar dataKey="consistency" fill="#047857" radius={[8, 8, 0, 0]} name="Adherence %" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Explainable Insights Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-charcoal-900 flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              <span>Explainable Routine Insights</span>
            </h2>
            <p className="text-xs text-charcoal-500">
              Deterministic observations derived directly from your Dexie.js medication logs.
            </p>
          </div>
        </div>

        {adherence.insights.length === 0 ? (
          <div className="p-10 text-center bg-surface rounded-2xl border border-charcoal-100 space-y-3">
            <HelpCircle className="w-8 h-8 text-charcoal-300 mx-auto" />
            <h3 className="text-sm font-bold text-charcoal-800">Insufficient Data for Pattern Analysis</h3>
            <p className="text-xs text-charcoal-500 max-w-sm mx-auto">
              HealthVault requires at least several days of recorded medication events to generate explainable observations without guessing.
            </p>
            <button
              onClick={onSeedDemoData}
              className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold shadow-xs hover:bg-emerald-900"
            >
              Populate Demo Adherence History
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {adherence.insights.map((insight) => {
              const isCritical = insight.severity === 'critical';
              const isWarning = insight.severity === 'warning';
              const isSuccess = insight.severity === 'success';

              return (
                <div
                  key={insight.id}
                  className={`p-5 rounded-2xl border transition-all ${
                    isCritical
                      ? 'bg-rose-50/70 border-rose-300 shadow-xs'
                      : isWarning
                      ? 'bg-amber-50/50 border-amber-200'
                      : isSuccess
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-surface border-charcoal-100 shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <span className={`text-xs font-bold ${isCritical ? 'text-rose-950' : 'text-charcoal-900'}`}>
                      {insight.title}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      isCritical
                        ? 'bg-rose-100 text-rose-800'
                        : isWarning
                        ? 'bg-amber-100 text-amber-800'
                        : isSuccess
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-charcoal-100 text-charcoal-700'
                    }`}>
                      {isCritical ? 'critical' : insight.category}
                    </span>
                  </div>

                  <p className="text-xs text-charcoal-800 leading-relaxed font-medium">
                    {insight.observation}
                  </p>

                  <div className="mt-3 pt-3 border-t border-charcoal-100/80 text-[11px] text-charcoal-600 flex items-start space-x-2">
                    <Info className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isCritical ? 'text-rose-600' : 'text-emerald-700'}`} />
                    <div>
                      <strong className="text-charcoal-800">Recorded Evidence:</strong> {insight.explanation}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
