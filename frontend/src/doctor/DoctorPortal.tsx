import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarClock,
  Radio,
  ShieldCheck,
  LogOut,
  ArrowLeftRight,
  Stethoscope,
  RefreshCw,
} from 'lucide-react';
import {
  AuthorizedPatientDetail,
  AuthorizedPatientSummary,
  DoctorAuditLogItem,
  DoctorConsultationItem,
  DoctorDashboardData,
  VerifiedDoctorProfile,
} from '../types';
import {
  fetchAuthorizedPatientDetail,
  fetchAuthorizedPatients,
  fetchDoctorAuditLogs,
  fetchDoctorConsultations,
  fetchDoctorDashboard,
  logoutDoctor,
  verifyDoctorSession,
} from '../utils/doctorApi';
import { DoctorLoginView } from './DoctorLoginView';
import { DoctorDashboardView } from './DoctorDashboardView';
import { DoctorPatientWorkspace } from './DoctorPatientWorkspace';
import {
  DoctorAuditView,
  DoctorConsultationsView,
  DoctorNfcView,
} from './DoctorOperationsViews';

interface DoctorPortalProps {
  onSwitchToPatient: () => void;
}

type DoctorTabKey = 'dashboard' | 'patients' | 'consultations' | 'nfc' | 'audit';

export const DoctorPortal: React.FC<DoctorPortalProps> = ({ onSwitchToPatient }) => {
  const [doctor, setDoctor] = useState<VerifiedDoctorProfile | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<DoctorTabKey>('dashboard');

  const [dashboard, setDashboard] = useState<DoctorDashboardData | null>(null);
  const [patients, setPatients] = useState<AuthorizedPatientSummary[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<AuthorizedPatientDetail | null>(null);
  const [consultations, setConsultations] = useState<DoctorConsultationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<DoctorAuditLogItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [dash, pts, consults, logs] = await Promise.all([
        fetchDoctorDashboard(),
        fetchAuthorizedPatients(),
        fetchDoctorConsultations(),
        fetchDoctorAuditLogs(),
      ]);
      setDashboard(dash);
      setPatients(pts);
      setConsultations(consults);
      setAuditLogs(logs);
    } catch {
      // If session expired, verifyDoctorSession handles clearing
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    verifyDoctorSession().then((doc) => {
      setDoctor(doc);
      setCheckingAuth(false);
      if (doc) {
        loadWorkspaceData();
      }
    });
  }, [loadWorkspaceData]);

  const handleLoginSuccess = async (loggedDoctor: VerifiedDoctorProfile) => {
    setDoctor(loggedDoctor);
    await loadWorkspaceData();
  };

  const handleLogout = async () => {
    await logoutDoctor();
    setDoctor(null);
    setSelectedPatient(null);
    setDashboard(null);
  };

  const handleOpenPatient = async (patientId: string) => {
    const detail = await fetchAuthorizedPatientDetail(patientId);
    setSelectedPatient(detail);
    setActiveTab('patients');
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center text-xs">
        Verifying clinician session...
      </div>
    );
  }

  if (!doctor) {
    return (
      <DoctorLoginView
        onLoginSuccess={handleLoginSuccess}
        onSwitchToPatient={onSwitchToPatient}
      />
    );
  }

  const navItems: { key: DoctorTabKey; label: string; icon: React.FC<{ className?: string }> }[] = [
    { key: 'dashboard', label: 'Clinical Dashboard', icon: LayoutDashboard },
    { key: 'patients', label: 'Authorized Patients', icon: Users },
    { key: 'consultations', label: 'Consultations', icon: CalendarClock },
    { key: 'nfc', label: 'NFC Card Reader', icon: Radio },
    { key: 'audit', label: 'Audit Logs', icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row antialiased">
      {/* Clinical Sidebar */}
      <aside className="w-full lg:w-64 bg-slate-950 text-slate-100 flex flex-col shrink-0 border-r border-slate-800">
        <div className="h-20 px-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-700 flex items-center justify-center text-white">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-sm tracking-tight block">HealthVault MD</span>
              <span className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wider">
                Doctor Portal
              </span>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 flex lg:flex-col overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  if (item.key !== 'patients') setSelectedPatient(null);
                }}
                className={`flex items-center space-x-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
            <p className="font-bold text-white truncate">{doctor.name}</p>
            <p className="text-[10px] text-emerald-400 truncate">{doctor.specialty}</p>
            <p className="text-[10px] text-slate-400 font-mono mt-1">{doctor.licenseNumber}</p>
          </div>
          <button
            type="button"
            onClick={onSwitchToPatient}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center space-x-1.5"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Switch to Patient Portal</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 px-3 rounded-xl border border-rose-800/70 text-rose-300 hover:bg-rose-950/60 text-xs font-semibold flex items-center justify-center space-x-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Clinical Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-charcoal-100 px-6 flex items-center justify-between">
          <div className="flex items-center space-x-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 font-bold">
              Verified Clinician Session
            </span>
            <span className="hidden sm:inline text-charcoal-500">{doctor.hospitalAffiliation}</span>
          </div>
          <button
            type="button"
            onClick={loadWorkspaceData}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-charcoal-200 hover:bg-charcoal-50 text-xs font-semibold text-charcoal-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin text-emerald-700' : ''}`} />
            <span>Refresh Clinical Data</span>
          </button>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DoctorDashboardView
              dashboard={dashboard}
              isLoading={loadingData}
              onSelectPatient={handleOpenPatient}
              onNavigateTab={(t) => setActiveTab(t)}
            />
          )}

          {activeTab === 'patients' && (
            <DoctorPatientWorkspace
              doctor={doctor}
              patients={patients}
              selectedPatient={selectedPatient}
              onSelectPatientId={handleOpenPatient}
              onClearSelected={() => setSelectedPatient(null)}
              onReloadPatient={async () => {
                if (selectedPatient) {
                  await handleOpenPatient(selectedPatient.patientId);
                }
                await loadWorkspaceData();
              }}
            />
          )}

          {activeTab === 'consultations' && (
            <DoctorConsultationsView
              consultations={consultations}
              onRefresh={loadWorkspaceData}
              onOpenPatient={handleOpenPatient}
            />
          )}

          {activeTab === 'nfc' && (
            <DoctorNfcView
              onPatientLoaded={(patient) => {
                setSelectedPatient(patient);
                setActiveTab('patients');
                loadWorkspaceData();
              }}
            />
          )}

          {activeTab === 'audit' && <DoctorAuditView logs={auditLogs} />}
        </main>
      </div>
    </div>
  );
};
