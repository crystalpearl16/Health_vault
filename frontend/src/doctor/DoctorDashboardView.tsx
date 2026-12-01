import React from 'react';
import {
  Users,
  CalendarClock,
  Activity,
  FileWarning,
  ArrowRight,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { DoctorDashboardData } from '../types';

interface DoctorDashboardViewProps {
  dashboard: DoctorDashboardData | null;
  isLoading: boolean;
  onSelectPatient: (patientId: string) => void;
  onNavigateTab: (tab: 'patients' | 'consultations' | 'nfc' | 'audit') => void;
}

export const DoctorDashboardView: React.FC<DoctorDashboardViewProps> = ({
  dashboard,
  isLoading,
  onSelectPatient,
  onNavigateTab,
}) => {
  if (isLoading || !dashboard) {
    return (
      <div className="p-10 text-center text-xs text-charcoal-500">
        Loading authorized clinical dashboard...
      </div>
    );
  }

  const kpis = [
    {
      label: 'Authorized Patients',
      value: dashboard.totalAuthorizedPatients,
      sub: 'Active consent or emergency grant',
      icon: Users,
      tone: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      action: () => onNavigateTab('patients'),
    },
    {
      label: 'Pending Consultations',
      value: dashboard.pendingConsultations,
      sub: 'Awaiting review or session',
      icon: CalendarClock,
      tone: 'bg-sky-50 text-sky-800 border-sky-200',
      action: () => onNavigateTab('consultations'),
    },
    {
      label: 'Recent Patient Updates',
      value: dashboard.recentUpdatesCount,
      sub: 'Synced authorized vaults',
      icon: Activity,
      tone: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      action: () => onNavigateTab('patients'),
    },
    {
      label: 'Reports Awaiting Review',
      value: dashboard.reportsAwaitingReview,
      sub: 'Shared reports needing sign-off',
      icon: FileWarning,
      tone: 'bg-amber-50 text-amber-800 border-amber-200',
      action: () => onNavigateTab('patients'),
    },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
            Clinical Overview Dashboard
          </h1>
          <p className="text-xs text-charcoal-500">
            Authorized patient activity, pending consultations, and reports awaiting clinician verification.
          </p>
        </div>
        <div className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <span>Consent-Scoped View Only</span>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              type="button"
              onClick={k.action}
              className="p-5 rounded-2xl bg-white border border-charcoal-100 shadow-xs text-left hover:border-emerald-300 transition-all group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-charcoal-500">{k.label}</span>
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${k.tone}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-charcoal-900 mt-3">{k.value}</p>
              <p className="text-[11px] text-charcoal-500 mt-1 flex items-center justify-between">
                <span>{k.sub}</span>
                <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 text-emerald-700 transition-opacity" />
              </p>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Authorized Patient Updates */}
        <div className="bg-white rounded-2xl border border-charcoal-100 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-charcoal-100 bg-charcoal-50/60 flex items-center justify-between">
            <h2 className="text-xs font-bold text-charcoal-900 uppercase tracking-wider">
              Recent Authorized Patient Updates
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('patients')}
              className="text-[11px] font-semibold text-emerald-800 hover:underline"
            >
              Open Directory →
            </button>
          </div>
          <div className="divide-y divide-charcoal-100">
            {dashboard.recentPatientUpdates.length === 0 ? (
              <div className="p-8 text-center text-xs text-charcoal-500 space-y-2">
                <p className="font-semibold text-charcoal-700">
                  No authorized patients have shared records with your account yet.
                </p>
                <p className="text-[11px] text-charcoal-500">
                  Patient records remain strictly isolated until the patient grants consultation-linked consent in <strong>Patient Portal &rarr; Data Ownership &rarr; Consent Management</strong> (or via the Demo Authorization Flow), or an emergency NFC card scan is verified.
                </p>
              </div>
            ) : (
              dashboard.recentPatientUpdates.map((u) => (
                <div
                  key={u.patientId}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-emerald-50/40 transition-colors"
                >
                  <div className="flex items-start space-x-3 min-w-0">
                    {u.profilePhoto ? (
                      <img
                        src={u.profilePhoto}
                        alt={u.patientName}
                        className="w-10 h-10 rounded-xl object-cover border border-charcoal-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs shrink-0">
                        {u.patientName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-charcoal-900">{u.patientName}</span>
                        <span className="text-[10px] font-mono text-charcoal-500">({u.patientId})</span>
                        {u.age && <span className="text-[10px] text-charcoal-500">· Age {u.age}</span>}
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase">
                          {u.accessMode}
                        </span>
                        {u.latestConsultationStatus && (
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[9px] font-bold uppercase">
                            Consult: {u.latestConsultationStatus}
                          </span>
                        )}
                      </div>
                      {u.conditionsSummary && u.conditionsSummary.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {u.conditionsSummary.map((c, idx) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-charcoal-100 text-charcoal-700 text-[10px] font-medium"
                            >
                              {c.name}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="text-[10px] text-charcoal-500 mt-1">
                        {u.symptomCount} shared symptoms · {u.reportCount} shared reports · Updated{' '}
                        {new Date(u.updatedAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectPatient(u.patientId)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold shrink-0"
                  >
                    Open Chart
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Consultation Activity */}
        <div className="bg-white rounded-2xl border border-charcoal-100 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-charcoal-100 bg-charcoal-50/60 flex items-center justify-between">
            <h2 className="text-xs font-bold text-charcoal-900 uppercase tracking-wider">
              Recent Consultation Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('consultations')}
              className="text-[11px] font-semibold text-emerald-800 hover:underline"
            >
              Manage All →
            </button>
          </div>
          <div className="divide-y divide-charcoal-100">
            {dashboard.recentConsultationActivity.length === 0 ? (
              <div className="p-8 text-center text-xs text-charcoal-400">
                No consultations assigned to your clinician account yet.
              </div>
            ) : (
              dashboard.recentConsultationActivity.map((c) => (
                <div key={c.id} className="p-4 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-charcoal-900">{c.patientLabel}</p>
                    <p className="text-[11px] text-charcoal-500 flex items-center space-x-1 mt-0.5">
                      <Clock className="w-3 h-3" />
                      <span>{c.date} at {c.time}</span>
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-charcoal-100 text-charcoal-800 text-[10px] font-bold uppercase">
                    {c.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
