import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  User,
  ShieldCheck,
  AlertTriangle,
  Pill,
  HeartPulse,
  FileText,
  Sparkles,
  Stethoscope,
  ArrowLeft,
  ExternalLink,
  Edit3,
  Save,
  BookOpen,
  Activity,
  Footprints,
  Plus,
  Clock,
  Calendar,
  MessageSquare,
  Eye,
  X,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  AuthorizedPatientDetail,
  AuthorizedPatientSummary,
  ClinicalSnapshotPayload,
  DoctorAiSummaryRecord,
  UploadedReportRecord,
  VerifiedDoctorProfile,
} from '../types';
import {
  addDoctorClinicalNote,
  correctDoctorAiSummary,
  fetchClinicalSnapshot,
  generateDoctorAiSummary,
} from '../utils/doctorApi';
import { ClinicalSnapshotView } from './ClinicalSnapshotView';

interface DoctorPatientWorkspaceProps {
  doctor: VerifiedDoctorProfile;
  patients: AuthorizedPatientSummary[];
  selectedPatient: AuthorizedPatientDetail | null;
  onSelectPatientId: (patientId: string) => Promise<void>;
  onClearSelected: () => void;
  onReloadPatient: () => Promise<void>;
}

type WorkspaceTabKey =
  | 'snapshot'
  | 'overview'
  | 'meds'
  | 'reports'
  | 'symptoms_ai'
  | 'consultations'
  | 'ai_review'
  | 'notes';

const MetaPills: React.FC<{ source?: string; date?: string; verification?: string }> = ({
  source,
  date,
  verification,
}) => (
  <div className="flex flex-wrap gap-1.5 mt-1 text-[10px]">
    {source && (
      <span className="px-1.5 py-0.5 rounded bg-charcoal-100 text-charcoal-700 font-medium">
        {source}
      </span>
    )}
    {date && (
      <span className="px-1.5 py-0.5 rounded bg-charcoal-50 border border-charcoal-200 text-charcoal-600 inline-flex items-center space-x-1">
        <Clock className="w-2.5 h-2.5" />
        <span>{String(date).split('T')[0]}</span>
      </span>
    )}
    {verification && (
      <span
        className={`px-1.5 py-0.5 rounded font-bold ${
          verification === 'verified'
            ? 'bg-emerald-100 text-emerald-800'
            : verification === 'needs_review'
            ? 'bg-amber-100 text-amber-800'
            : 'bg-charcoal-100 text-charcoal-700'
        }`}
      >
        {verification}
      </span>
    )}
  </div>
);

export const DoctorPatientWorkspace: React.FC<DoctorPatientWorkspaceProps> = ({
  doctor,
  patients,
  selectedPatient,
  onSelectPatientId,
  onClearSelected,
  onReloadPatient,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTabKey>('snapshot');
  const [snapshot, setSnapshot] = useState<ClinicalSnapshotPayload | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [inspectingReport, setInspectingReport] = useState<UploadedReportRecord | null>(null);

  // AI Clinical Summary state
  const [aiFocusQuery, setAiFocusQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [activeSummary, setActiveSummary] = useState<DoctorAiSummaryRecord | null>(null);
  const [editingAiText, setEditingAiText] = useState('');
  const [isEditingAi, setIsEditingAi] = useState(false);

  // Clinical Note & Diagnosis Form state
  const [noteConsultId, setNoteConsultId] = useState('');
  const [noteType, setNoteType] = useState('consultation_note');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [confirmedDiag, setConfirmedDiag] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [followUpInst, setFollowUpInst] = useState('');
  const [extraRepTitle, setExtraRepTitle] = useState('');
  const [extraRepSummary, setExtraRepSummary] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);

  const loadSnapshotForPatient = async (patientId: string) => {
    setSnapshotLoading(true);
    setSnapshotError(null);
    try {
      const data = await fetchClinicalSnapshot(patientId);
      setSnapshot(data);
    } catch (err: any) {
      setSnapshotError(err.message || 'Failed to load clinical snapshot.');
    } finally {
      setSnapshotLoading(false);
    }
  };

  useEffect(() => {
    setWorkspaceTab('snapshot');
    setInspectingReport(null);
    setNoteSavedMsg(null);
    setSnapshot(null);
    if (selectedPatient?.patientId) {
      loadSnapshotForPatient(selectedPatient.patientId);
    }
    if (selectedPatient?.consultations?.length) {
      setNoteConsultId(selectedPatient.consultations[0].id);
    } else {
      setNoteConsultId('');
    }
  }, [selectedPatient?.patientId]);

  const filteredPatients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.patientName.toLowerCase().includes(q) ||
        p.patientId.toLowerCase().includes(q) ||
        (p.conditionsSummary || []).some((c) => c.name.toLowerCase().includes(q))
    );
  }, [patients, searchTerm]);

  const currentSummary =
    activeSummary?.patientId === selectedPatient?.patientId
      ? activeSummary
      : selectedPatient?.latestAiSummary || null;

  const vitalsChartData = useMemo(() => {
    if (!selectedPatient) return [];
    const points: Array<{ date: string; sbp?: number; dbp?: number; glucose?: number; hr?: number }> = [];
    const getOrAdd = (dt: string) => {
      let row = points.find((p) => p.date === dt);
      if (!row) {
        row = { date: dt };
        points.push(row);
      }
      return row;
    };
    selectedPatient.bloodPressureReadings.forEach((bp) => {
      const row = getOrAdd((bp.measuredAt || bp.recordedDate || '').split('T')[0]);
      row.sbp = bp.systolic;
      row.dbp = bp.diastolic;
    });
    selectedPatient.glucoseReadings.forEach((g) => {
      const row = getOrAdd((g.measuredAt || g.recordedDate || '').split('T')[0]);
      row.glucose = g.valueMgDl;
    });
    selectedPatient.heartRateReadings.forEach((h) => {
      const row = getOrAdd((h.measuredAt || h.recordedDate || '').split('T')[0]);
      row.hr = h.bpm;
    });
    return points.sort((a, b) => a.date.localeCompare(b.date));
  }, [selectedPatient]);

  const adherenceMetrics = useMemo(() => {
    if (!selectedPatient || !selectedPatient.doseEvents.length) return null;
    const total = selectedPatient.doseEvents.length;
    const confirmed = selectedPatient.doseEvents.filter((d) => d.doseStatus === 'confirmed').length;
    const unconfirmed = total - confirmed;
    const nfcCount = selectedPatient.doseEvents.filter(
      (d) => d.doseStatus === 'confirmed' && d.method === 'nfc'
    ).length;
    return {
      total,
      confirmed,
      unconfirmed,
      nfcCount,
      rate: Math.round((confirmed / total) * 100),
    };
  }, [selectedPatient]);

  const handleGenerateAiSummary = async () => {
    if (!selectedPatient) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await generateDoctorAiSummary(selectedPatient.patientId, aiFocusQuery);
      if (!res.success || !res.summary) {
        setAiError(res.error || 'Unable to generate AI summary. Verify local Ollama is running.');
      } else {
        setActiveSummary(res.summary);
        setIsEditingAi(false);
      }
    } catch (err: any) {
      setAiError(err.message || 'Failed to generate AI clinical summary.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAiCorrection = async () => {
    if (!currentSummary || !editingAiText.trim()) return;
    await correctDoctorAiSummary(currentSummary.id, editingAiText.trim());
    setIsEditingAi(false);
    await onReloadPatient();
    if (selectedPatient?.patientId) {
      await loadSnapshotForPatient(selectedPatient.patientId);
    }
    setActiveSummary(null);
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient || !noteTitle.trim() || !noteContent.trim()) return;
    setNoteSaving(true);
    setNoteSavedMsg(null);
    try {
      await addDoctorClinicalNote(selectedPatient.patientId, {
        consultationId: noteConsultId || undefined,
        noteType,
        title: noteTitle,
        content: noteContent,
        confirmedDiagnosis: confirmedDiag || undefined,
        treatmentPlan: treatmentPlan || undefined,
        followUpInstructions: followUpInst || undefined,
        reportTitle: extraRepTitle || undefined,
        reportSummary: extraRepSummary || undefined,
      });
      setNoteTitle('');
      setNoteContent('');
      setConfirmedDiag('');
      setTreatmentPlan('');
      setFollowUpInst('');
      setExtraRepTitle('');
      setExtraRepSummary('');
      setNoteSavedMsg(`Signed & recorded by ${doctor.name}`);
      await onReloadPatient();
      await loadSnapshotForPatient(selectedPatient.patientId);
    } finally {
      setNoteSaving(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* DIRECTORY VIEW (NO PATIENT SELECTED)                             */
  /* ---------------------------------------------------------------- */
  if (!selectedPatient) {
    return (
      <div className="space-y-6 animate-fade-up">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
              Authorized Patient Directory
            </h1>
            <p className="text-xs text-charcoal-500">
              Only patients with consultation-linked active consent or emergency NFC access for {doctor.name} appear here.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-charcoal-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, ID, or condition..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-charcoal-100 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-charcoal-50 border-b border-charcoal-100 text-[11px] uppercase text-charcoal-500">
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Relevant Conditions</th>
                  <th className="py-3 px-4">Consultation &amp; Expiry</th>
                  <th className="py-3 px-4">Shared Scope</th>
                  <th className="py-3 px-4">Last Update</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal-100">
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-6 text-center text-charcoal-500 space-y-2">
                      <p className="font-semibold text-charcoal-700">No authorized patients found.</p>
                      <p className="text-[11px]">
                        Authorize your existing Patient Portal accounts in <strong>Patient Portal &rarr; Data Ownership &rarr; Consent Management</strong> (or Teleconsultation Booking), or verify an emergency NFC card.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((p) => (
                    <tr key={p.patientId} className="hover:bg-emerald-50/30">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center space-x-3">
                          {p.profilePhoto ? (
                            <img
                              src={p.profilePhoto}
                              alt={p.patientName}
                              className="w-9 h-9 rounded-xl object-cover border border-charcoal-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-charcoal-900">{p.patientName}</div>
                            <div className="text-[10px] font-mono text-charcoal-500">
                              {p.patientId} {p.age ? `· Age ${p.age}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-[230px]">
                        {!p.consentScope.shareMedicalHistory ? (
                          <span className="text-[10px] text-charcoal-400 italic">History not shared</span>
                        ) : p.conditionsSummary && p.conditionsSummary.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {p.conditionsSummary.map((c, idx) => (
                              <span
                                key={idx}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  c.status === 'active'
                                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                                    : 'bg-charcoal-100 text-charcoal-600'
                                }`}
                              >
                                {c.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[10px] text-charcoal-400">None recorded</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                              p.accessMode.includes('emergency')
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {p.accessMode}
                          </span>
                          {p.latestConsultation && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[9px] font-bold uppercase">
                              {p.latestConsultation.status}
                            </span>
                          )}
                        </div>
                        {p.latestConsultation && (
                          <div className="text-[10px] text-charcoal-600">
                            {p.latestConsultation.date} · {p.latestConsultation.time}
                          </div>
                        )}
                        {p.expiresAt && (
                          <div className="text-[9px] text-charcoal-400">
                            Expires {new Date(p.expiresAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1 text-[10px]">
                          {p.consentScope.shareMedications && <span className="px-1.5 py-0.5 rounded bg-charcoal-100">Meds ({p.medicationsCount})</span>}
                          {p.consentScope.shareMedicalHistory && <span className="px-1.5 py-0.5 rounded bg-charcoal-100">History</span>}
                          {p.consentScope.shareReports && <span className="px-1.5 py-0.5 rounded bg-charcoal-100">Reports ({p.reportsCount})</span>}
                          {p.consentScope.shareVitals && <span className="px-1.5 py-0.5 rounded bg-charcoal-100">Vitals</span>}
                          {p.consentScope.shareSymptoms && <span className="px-1.5 py-0.5 rounded bg-charcoal-100">Symptoms ({p.recentSymptomsCount})</span>}
                          {p.consentScope.shareRecentLogs && <span className="px-1.5 py-0.5 rounded bg-charcoal-100">Adherence</span>}
                          {p.consentScope.shareAiConversations && <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">AI Chats</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[11px] text-charcoal-600 whitespace-nowrap">
                        {p.updatedAt ? new Date(p.updatedAt).toLocaleString() : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectPatientId(p.patientId)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
                        >
                          Open Chart
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /* DETAILED CLINICAL RECORD VIEW                                    */
  /* ---------------------------------------------------------------- */
  const scope = selectedPatient.consentScope;

  const isPdfReport = (r: UploadedReportRecord) =>
    Boolean(
      r.fileMimeType?.includes('pdf') ||
        r.fileDataUrl?.startsWith('data:application/pdf') ||
        r.fileName?.toLowerCase().endsWith('.pdf')
    );

  const isImageReport = (r: UploadedReportRecord) =>
    Boolean(
      r.fileMimeType?.startsWith('image/') ||
        r.fileDataUrl?.startsWith('data:image/') ||
        /\.(png|jpe?g|webp|gif)$/i.test(r.fileName || '')
    );

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Back + Patient Header */}
      <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClearSelected}
            className="inline-flex items-center space-x-1.5 text-xs font-semibold text-emerald-800 hover:underline self-start"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Authorized Directory</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span
              className={`px-2.5 py-1 rounded-full font-bold uppercase ${
                selectedPatient.accessMode.includes('emergency')
                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                  : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
              }`}
            >
              Access Mode: {selectedPatient.accessMode}
            </span>
            {selectedPatient.consentMeta?.consultationId && (
              <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-900 font-semibold">
                Linked Consultation: {selectedPatient.consentMeta.consultationId}
              </span>
            )}
            {selectedPatient.consentMeta?.expiresAt && (
              <span className="px-2.5 py-1 rounded-full bg-charcoal-50 border border-charcoal-200 text-charcoal-700 font-semibold">
                Consent Expires: {new Date(selectedPatient.consentMeta.expiresAt).toLocaleDateString()}
              </span>
            )}
            {selectedPatient.patientNfcUid && (
              <span className="px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-800 font-mono">
                NFC Card: {selectedPatient.patientNfcUid}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-charcoal-100">
          <div className="flex items-center space-x-3.5">
            {selectedPatient.basicInfo.profilePhoto ? (
              <img
                src={selectedPatient.basicInfo.profilePhoto}
                alt={selectedPatient.patientName}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-emerald-200 shadow-xs shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold shrink-0">
                <User className="w-6 h-6" />
              </div>
            )}
            <div>
              <h1 className="text-lg font-bold text-charcoal-900">{selectedPatient.patientName}</h1>
              <p className="text-xs text-charcoal-500">
                ID: <code className="font-mono">{selectedPatient.patientId}</code> · Age:{' '}
                {selectedPatient.basicInfo.age || 'Not recorded'} · Emergency Contact:{' '}
                {selectedPatient.basicInfo.emergencyContact || 'Not recorded'}
              </p>
              <p className="text-[10px] text-charcoal-400 mt-0.5">
                Last Synced Update: {new Date(selectedPatient.updatedAt).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[10px]">
            {Object.entries(scope).map(([k, v]) => (
              <span
                key={k}
                className={`px-2 py-0.5 rounded-md border font-semibold ${
                  v
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-charcoal-50 border-charcoal-200 text-charcoal-400 line-through'
                }`}
              >
                {k.replace('share', '')}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Workspace Sub-tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5 bg-white p-1.5 rounded-2xl border border-charcoal-100 shadow-xs">
        {[
          { key: 'snapshot' as const, label: 'Clinical Snapshot' },
          { key: 'overview' as const, label: 'Overview & Vitals' },
          { key: 'meds' as const, label: `Meds & Adherence (${selectedPatient.currentMedications.length})` },
          { key: 'reports' as const, label: `Reports (${selectedPatient.reports.length})` },
          { key: 'symptoms_ai' as const, label: `Symptoms & AI (${selectedPatient.dailyIssues.length})` },
          { key: 'consultations' as const, label: `Consultations (${selectedPatient.consultations.length})` },
          { key: 'ai_review' as const, label: 'AI Summary' },
          { key: 'notes' as const, label: `Clinical Notes (${selectedPatient.clinicalNotes.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setWorkspaceTab(t.key)}
            className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all truncate ${
              workspaceTab === t.key
                ? 'bg-emerald-800 text-white shadow-xs'
                : 'text-charcoal-600 hover:bg-charcoal-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 0 (DEFAULT): CLINICAL SNAPSHOT */}
      {workspaceTab === 'snapshot' && (
        <ClinicalSnapshotView
          doctor={doctor}
          snapshot={snapshot}
          loading={snapshotLoading}
          error={snapshotError}
          onRetry={() => loadSnapshotForPatient(selectedPatient.patientId)}
          onNavigateTab={(tab) => setWorkspaceTab(tab)}
          onSnapshotUpdated={() => loadSnapshotForPatient(selectedPatient.patientId)}
        />
      )}

      {/* TAB 1: OVERVIEW, ALLERGIES, SURGERIES & HEALTH MEASUREMENTS */}
      {workspaceTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Existing Conditions, Surgeries & Hospitalizations */}
            <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-charcoal-900 flex items-center space-x-1.5 border-b border-charcoal-100 pb-2">
                <HeartPulse className="w-4 h-4 text-emerald-700" />
                <span>Conditions &amp; Surgeries</span>
              </h2>
              {!scope.shareMedicalHistory ? (
                <p className="text-xs text-charcoal-400">Medical history not shared by patient consent.</p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto text-xs">
                  {selectedPatient.conditions.map((c) => (
                    <div key={c.id} className="p-2.5 rounded-xl bg-charcoal-50 border border-charcoal-100">
                      <div className="font-bold text-charcoal-900 flex items-center justify-between gap-2">
                        <span>{c.name}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded uppercase font-bold ${
                            c.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-charcoal-200 text-charcoal-700'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      {c.diagnosedDate && (
                        <p className="text-[10px] text-charcoal-500 mt-0.5">Diagnosed: {c.diagnosedDate}</p>
                      )}
                      {c.notes && <p className="text-[11px] text-charcoal-600 mt-0.5">{c.notes}</p>}
                      <MetaPills source={c.source} date={c.recordedDate} verification={c.verificationStatus} />
                    </div>
                  ))}
                  {selectedPatient.surgeries.map((s) => (
                    <div key={s.id} className="p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-200/70">
                      <div className="font-bold text-charcoal-900">Surgery / Hospitalization: {s.procedure}</div>
                      {s.facility && <p className="text-[11px] text-charcoal-700">Facility: {s.facility}</p>}
                      {s.notes && <p className="text-[11px] text-charcoal-600 mt-0.5">{s.notes}</p>}
                      <MetaPills source={s.source} date={s.date || s.recordedDate} verification={s.verificationStatus} />
                    </div>
                  ))}
                  {selectedPatient.conditions.length === 0 && selectedPatient.surgeries.length === 0 && (
                    <p className="text-xs text-charcoal-400">No conditions, surgeries, or hospitalizations recorded.</p>
                  )}
                </div>
              )}
            </div>

            {/* Allergies (Clinical Safety Box) */}
            <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-charcoal-900 flex items-center space-x-1.5 border-b border-charcoal-100 pb-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Recorded Allergies</span>
              </h2>
              {!scope.shareMedicalHistory ? (
                <p className="text-xs text-charcoal-400">Allergy &amp; medical history not shared by patient consent.</p>
              ) : selectedPatient.allergies.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                  <p className="font-bold flex items-center space-x-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>No Allergy Information Recorded</span>
                  </p>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    No drug or environmental allergies are currently recorded in the patient&apos;s vault. Do not assume absence of allergies — confirm directly before prescribing.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto text-xs">
                  {selectedPatient.allergies.map((a) => (
                    <div key={a.id} className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                      <div className="font-bold text-rose-950 flex items-center justify-between">
                        <span>{a.allergen}</span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-200 text-rose-900 text-[9px] uppercase font-bold">
                          {a.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-rose-900 mt-0.5">
                        Reaction: {a.reaction || 'Not specified'}
                      </p>
                      <MetaPills source={a.source} date={a.recordedDate} verification={a.verificationStatus} />
                    </div>
                  ))}
                </div>
              )}

              {/* Family History inside middle card bottom */}
              <div className="pt-3 border-t border-charcoal-100 space-y-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-charcoal-700">
                  Family Medical History
                </h3>
                {!scope.shareMedicalHistory ? (
                  <p className="text-[11px] text-charcoal-400">Not shared.</p>
                ) : selectedPatient.familyHistory.length === 0 ? (
                  <p className="text-[11px] text-charcoal-400">No family medical history recorded.</p>
                ) : (
                  selectedPatient.familyHistory.map((f) => (
                    <div key={f.id} className="p-2.5 rounded-xl bg-charcoal-50 border border-charcoal-100 text-xs">
                      <div className="font-bold text-charcoal-900">
                        {f.relation}: {f.condition}
                        {f.ageAtOnset ? ` (Onset age: ${f.ageAtOnset})` : ''}
                      </div>
                      {f.notes && <p className="text-[11px] text-charcoal-600 mt-0.5">{f.notes}</p>}
                      <MetaPills source={f.source} date={f.recordedDate} verification={f.verificationStatus} />
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Active Meds & Symptoms Snapshot */}
            <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-charcoal-900 flex items-center space-x-1.5 border-b border-charcoal-100 pb-2">
                <Stethoscope className="w-4 h-4 text-emerald-700" />
                <span>Consultation &amp; Clinical Snapshot</span>
              </h2>
              <div className="space-y-2.5 text-xs">
                {selectedPatient.consultations.slice(0, 2).map((c) => (
                  <div key={c.id} className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sky-950">{c.date} · {c.time}</span>
                      <span className="px-1.5 py-0.5 rounded bg-sky-200 text-sky-900 text-[9px] font-bold uppercase">
                        {c.status}
                      </span>
                    </div>
                    {c.notes && <p className="text-[11px] text-charcoal-700">{c.notes}</p>}
                  </div>
                ))}

                {adherenceMetrics && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                    <span className="font-semibold text-emerald-950">Medication Adherence (Recent)</span>
                    <span className="font-extrabold text-emerald-800">
                      {adherenceMetrics.rate}% ({adherenceMetrics.confirmed}/{adherenceMetrics.total})
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase text-charcoal-500">
                    Recent Reported Symptoms
                  </p>
                  {!scope.shareSymptoms ? (
                    <p className="text-[11px] text-charcoal-400">Symptoms not shared by consent.</p>
                  ) : selectedPatient.dailyIssues.length === 0 ? (
                    <p className="text-[11px] text-charcoal-400">No recorded symptom logs.</p>
                  ) : (
                    selectedPatient.dailyIssues.slice(0, 3).map((d) => (
                      <div key={d.id} className="p-2 rounded-xl bg-amber-50/60 border border-amber-200/80">
                        <div className="font-bold text-charcoal-900">
                          {d.symptom} <span className="text-[9px] uppercase text-amber-800">({d.severity})</span>
                        </div>
                        <p className="text-[10px] text-charcoal-500">
                          {new Date(d.loggedAt).toLocaleString()}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Vitals Charts & Chronological Measurements */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-charcoal-900">
                  Blood Pressure, Glucose &amp; Heart Rate Measurements
                </h2>
                <span className="text-[10px] text-charcoal-500">Actual patient-vault readings only</span>
              </div>
              {!scope.shareVitals ? (
                <p className="text-xs text-charcoal-400 py-8 text-center">Vitals not shared by patient consent.</p>
              ) : vitalsChartData.length === 0 ? (
                <p className="text-xs text-charcoal-400 py-8 text-center">No BP, glucose, or HR readings recorded.</p>
              ) : (
                <>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={vitalsChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="sbp" name="Systolic BP" stroke="#065F46" strokeWidth={2} dot={{ r: 5 }} />
                        <Line type="monotone" dataKey="dbp" name="Diastolic BP" stroke="#10B981" strokeWidth={2} dot={{ r: 5 }} />
                        <Line type="monotone" dataKey="glucose" name="Glucose (mg/dL)" stroke="#D97706" strokeWidth={2} dot={{ r: 5 }} />
                        <Line type="monotone" dataKey="hr" name="Heart Rate (bpm)" stroke="#E11D48" strokeWidth={2} dot={{ r: 5 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {selectedPatient.bloodPressureReadings.map((b) => (
                      <div key={b.id} className="p-2.5 rounded-xl bg-charcoal-50 border border-charcoal-100">
                        <span className="font-bold">
                          BP: {b.systolic}/{b.diastolic} mmHg{b.pulse ? ` · Pulse ${b.pulse} bpm` : ''}
                        </span>
                        {b.notes && <p className="text-[11px] text-charcoal-600">{b.notes}</p>}
                        <MetaPills source={b.source} date={b.measuredAt || b.recordedDate} verification={b.verificationStatus} />
                      </div>
                    ))}
                    {selectedPatient.glucoseReadings.map((g) => (
                      <div key={g.id} className="p-2.5 rounded-xl bg-charcoal-50 border border-charcoal-100">
                        <span className="font-bold">Glucose: {g.valueMgDl} mg/dL ({g.context})</span>
                        {g.notes && <p className="text-[11px] text-charcoal-600">{g.notes}</p>}
                        <MetaPills source={g.source} date={g.measuredAt || g.recordedDate} verification={g.verificationStatus} />
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-charcoal-900">
                Heart Rate &amp; Walking / Activity Records
              </h2>
              {!scope.shareVitals ? (
                <p className="text-xs text-charcoal-400">Not shared by patient consent.</p>
              ) : (
                <div className="space-y-3 text-xs">
                  {selectedPatient.heartRateReadings.map((h) => (
                    <div key={h.id} className="p-3 rounded-xl bg-charcoal-50 border border-charcoal-100">
                      <div className="font-bold flex items-center space-x-1.5">
                        <Activity className="w-3.5 h-3.5 text-rose-600" />
                        <span>{h.bpm} bpm ({h.context})</span>
                      </div>
                      <MetaPills source={h.source} date={h.measuredAt || h.recordedDate} verification={h.verificationStatus} />
                    </div>
                  ))}
                  {selectedPatient.activityRecords.map((a) => (
                    <div key={a.id} className="p-3 rounded-xl bg-charcoal-50 border border-charcoal-100">
                      <div className="font-bold flex items-center space-x-1.5">
                        <Footprints className="w-3.5 h-3.5 text-emerald-700" />
                        <span>
                          {a.steps.toLocaleString()} steps
                          {a.durationMinutes ? ` (${a.durationMinutes} min)` : ''}
                          {a.activityType ? ` · ${a.activityType}` : ''}
                        </span>
                      </div>
                      <MetaPills source={a.source} date={a.recordedDate} verification={a.verificationStatus} />
                    </div>
                  ))}
                  {selectedPatient.heartRateReadings.length === 0 && selectedPatient.activityRecords.length === 0 && (
                    <p className="text-xs text-charcoal-400">No heart rate or walking records recorded.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MEDICATIONS & ADHERENCE */}
      {workspaceTab === 'meds' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2 border-b border-charcoal-100 pb-2.5">
              <Pill className="w-4 h-4 text-emerald-700" />
              <span>Medications (Current &amp; Historical)</span>
            </h2>
            {!scope.shareMedications ? (
              <p className="text-xs text-charcoal-400 py-6">Medications not shared by patient consent.</p>
            ) : (
              <div className="space-y-3 text-xs">
                {selectedPatient.currentMedications.length === 0 ? (
                  <p className="text-xs text-charcoal-400">No active medications recorded.</p>
                ) : (
                  selectedPatient.currentMedications.map((m) => (
                    <div key={m.id} className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-charcoal-900">
                          {m.name} — {m.dosageStrength}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase">
                            Current
                          </span>
                          {!m.isPRN && m.currentStock <= 3 && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[9px] font-bold uppercase">
                              {m.currentStock === 0 ? 'Depleted (0 left)' : `Low Stock (${m.currentStock})`}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-charcoal-700">
                        <strong>Frequency:</strong> {m.scheduleType.replace('_', ' ')}
                        {m.timeSlots?.length ? ` (${m.timeSlots.join(', ')})` : ''}
                      </p>
                      <p className="text-[11px] text-charcoal-600">{m.dosageInstructions}</p>
                      {m.notes && <p className="text-[11px] text-charcoal-500 italic">{m.notes}</p>}
                      <div className="text-[10px] text-charcoal-500 pt-1">
                        Started: {m.createdAt ? new Date(m.createdAt).toLocaleDateString() : 'Unknown'} · Stock: {m.currentStock} units
                      </div>
                    </div>
                  ))
                )}

                {selectedPatient.medicationHistory.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-charcoal-600">
                      Previous / External Medications
                    </h3>
                    {selectedPatient.medicationHistory.map((m) => (
                      <div key={m.id} className="p-3 rounded-xl bg-charcoal-50 border border-charcoal-100 space-y-1">
                        <div className="font-bold text-charcoal-900">
                          {m.name} {m.dosageStrength ? `(${m.dosageStrength})` : ''}{' '}
                          <span className="text-[10px] uppercase text-charcoal-600">[{m.status}]</span>
                        </div>
                        {m.instructions && <p className="text-[11px] text-charcoal-600">{m.instructions}</p>}
                        <MetaPills source={m.source} date={m.recordedDate} verification={m.verificationStatus} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center justify-between border-b border-charcoal-100 pb-2.5">
              <span>Medication Adherence &amp; Dose Logs</span>
              {adherenceMetrics && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    adherenceMetrics.rate >= 80
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {adherenceMetrics.rate}% Adherence
                </span>
              )}
            </h2>
            {!scope.shareRecentLogs ? (
              <p className="text-xs text-charcoal-400 py-6">Recent dose logs were not shared by patient consent.</p>
            ) : selectedPatient.doseEvents.length === 0 ? (
              <p className="text-xs text-charcoal-400 py-6">No dose adherence logs recorded.</p>
            ) : (
              <div className="space-y-3">
                {adherenceMetrics && (
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="block text-[10px] text-emerald-800 font-semibold">Confirmed</span>
                      <span className="text-base font-extrabold text-emerald-900">{adherenceMetrics.confirmed}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                      <span className="block text-[10px] text-rose-800 font-semibold">Missed / Unconfirmed</span>
                      <span className="text-base font-extrabold text-rose-900">{adherenceMetrics.unconfirmed}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
                      <span className="block text-[10px] text-sky-800 font-semibold">NFC Verified</span>
                      <span className="text-base font-extrabold text-sky-900">{adherenceMetrics.nfcCount}</span>
                    </div>
                  </div>
                )}

                <div className="max-h-80 overflow-y-auto divide-y divide-charcoal-100 border border-charcoal-100 rounded-xl">
                  {selectedPatient.doseEvents.map((d) => (
                    <div key={d.id} className="p-3 text-xs flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-charcoal-900">{d.medicationName}</p>
                        <p className="text-[10px] text-charcoal-500">
                          Scheduled: {new Date(d.scheduledTime).toLocaleString()} · Method: {d.method.toUpperCase()}
                        </p>
                        {d.notes && <p className="text-[10px] text-charcoal-600">{d.notes}</p>}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase shrink-0 ${
                          d.doseStatus === 'confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {d.doseStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REPORTS WITH ORIGINAL DOCUMENT INSPECTION */}
      {workspaceTab === 'reports' && (
        <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-charcoal-100 pb-3">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
              <FileText className="w-4 h-4 text-emerald-700" />
              <span>Authorized Patient &amp; Clinician Medical Reports</span>
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-bold">
              Extracted / AI Report Summaries Are Informational — Not Verified Diagnoses
            </span>
          </div>
          {!scope.shareReports ? (
            <p className="text-xs text-charcoal-400 py-6">Patient has not granted report viewing permission.</p>
          ) : selectedPatient.reports.length === 0 ? (
            <p className="text-xs text-charcoal-400 py-6">No uploaded patient medical reports.</p>
          ) : (
            <div className="space-y-3">
              {selectedPatient.reports.map((r) => (
                <div key={r.id} className="p-4 rounded-xl border border-charcoal-200 bg-charcoal-50/50 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-charcoal-900">{r.title}</span>
                      <div className="text-[10px] text-charcoal-500 mt-0.5">
                        Report Date: {r.reportDate || 'Unknown'} · Uploaded: {r.recordedDate || 'Unknown'}
                        {r.fileName ? ` · File: ${r.fileName}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {r.reportType}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectingReport(r)}
                        className="px-3 py-1 rounded-lg bg-charcoal-900 hover:bg-charcoal-800 text-white text-[11px] font-bold inline-flex items-center space-x-1"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Inspect Original Report</span>
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-charcoal-700">{r.summaryText}</p>
                  {r.extractedText && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase text-amber-800">
                        Extracted Report Information (Unverified Until Clinician Review):
                      </span>
                      <pre className="p-3 rounded-lg bg-white border border-charcoal-200 text-[11px] font-mono text-charcoal-700 whitespace-pre-wrap max-h-40 overflow-y-auto">
                        {r.extractedText}
                      </pre>
                    </div>
                  )}
                  <MetaPills source={r.source} date={r.reportDate || r.recordedDate} verification={r.verificationStatus} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SYMPTOM JOURNAL & SHARED AI CONVERSATIONS */}
      {workspaceTab === 'symptoms_ai' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-charcoal-900 border-b border-charcoal-100 pb-2.5">
              Patient Symptom Journal ({selectedPatient.dailyIssues.length})
            </h2>
            {!scope.shareSymptoms ? (
              <p className="text-xs text-charcoal-400 py-6">Symptom journal not shared by patient consent.</p>
            ) : selectedPatient.dailyIssues.length === 0 ? (
              <p className="text-xs text-charcoal-400 py-6">No symptom entries recorded.</p>
            ) : (
              <div className="space-y-2.5 max-h-[500px] overflow-y-auto text-xs">
                {selectedPatient.dailyIssues.map((d) => (
                  <div key={d.id} className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/80 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-charcoal-900">{d.symptom}</span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            d.severity === 'severe'
                              ? 'bg-rose-100 text-rose-800'
                              : d.severity === 'moderate'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {d.severity}
                        </span>
                        {d.discussedWithDoctor && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                            Discussed
                          </span>
                        )}
                      </div>
                    </div>
                    {d.associatedSymptoms && d.associatedSymptoms.length > 0 && (
                      <p className="text-[11px] text-charcoal-700">
                        <strong>Associated:</strong> {d.associatedSymptoms.join(', ')}
                      </p>
                    )}
                    {d.notes && <p className="text-[11px] text-charcoal-700">{d.notes}</p>}
                    <p className="text-[10px] text-charcoal-500">
                      Recorded: {new Date(d.loggedAt).toLocaleString()} · Channel: {d.reportedVia}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center justify-between border-b border-charcoal-100 pb-2.5">
              <span className="flex items-center space-x-2">
                <MessageSquare className="w-4 h-4 text-sky-700" />
                <span>Shared AI Chatbot Conversation History</span>
              </span>
              <span className="text-[10px] font-bold text-sky-900 bg-sky-50 px-2 py-0.5 rounded-full">
                Explicitly Shared Only
              </span>
            </h2>
            {!scope.shareAiConversations ? (
              <div className="p-4 rounded-xl bg-charcoal-50 border border-charcoal-200 text-xs text-charcoal-600 flex items-start space-x-2">
                <Lock className="w-4 h-4 text-charcoal-500 shrink-0 mt-0.5" />
                <span>
                  Patient has not authorized sharing AI chatbot conversations under this consent.
                </span>
              </div>
            ) : !(selectedPatient.aiConversations && selectedPatient.aiConversations.length) ? (
              <p className="text-xs text-charcoal-400 py-6">
                No AI chatbot conversation entries have been marked for sharing by the patient.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[500px] overflow-y-auto text-xs">
                {selectedPatient.aiConversations.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-3 rounded-xl border space-y-1 ${
                      msg.sender === 'user'
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold uppercase ${
                          msg.sender === 'user'
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {msg.sender === 'user' ? 'Patient-Reported Input' : 'AI-Generated Response (Non-Diagnostic)'}
                      </span>
                      <span className="text-charcoal-500">{new Date(msg.timestamp).toLocaleString()}</span>
                    </div>
                    <p className="text-xs text-charcoal-800 whitespace-pre-line">{msg.text}</p>
                    {msg.citations && msg.citations.length > 0 && (
                      <p className="text-[10px] text-charcoal-500">
                        Citations: {msg.citations.map((c) => c.title).join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: CONSULTATION HISTORY */}
      {workspaceTab === 'consultations' && (
        <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2 border-b border-charcoal-100 pb-2.5">
            <Calendar className="w-4 h-4 text-emerald-700" />
            <span>Patient Consultation History ({selectedPatient.consultations.length})</span>
          </h2>
          {selectedPatient.consultations.length === 0 ? (
            <p className="text-xs text-charcoal-400 py-6">No consultation records found for this patient.</p>
          ) : (
            <div className="space-y-3">
              {selectedPatient.consultations.map((c) => (
                <div key={c.id} className="p-4 rounded-xl border border-charcoal-200 bg-charcoal-50/40 space-y-2 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-charcoal-900">{c.clinicianName}</span>
                      <span className="text-charcoal-500 ml-2">({c.specialty})</span>
                      <p className="text-[11px] text-charcoal-600 mt-0.5">
                        {c.date} at {c.time} · ID: <code className="font-mono">{c.id}</code>
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase self-start ${
                        c.status === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : c.status === 'completed'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  {c.notes && (
                    <p className="p-2.5 rounded-lg bg-white border border-charcoal-200 text-charcoal-700">
                      <strong>Patient Reason:</strong> {c.notes}
                    </p>
                  )}
                  {(c.doctorNotes || c.followUpNotes) && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
                      {c.doctorNotes && <p><strong>Previous Doctor Notes:</strong> {c.doctorNotes}</p>}
                      {c.followUpNotes && <p><strong>Follow-Up Instructions:</strong> {c.followUpNotes}</p>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: AI-ASSISTED CLINICAL REVIEW */}
      {workspaceTab === 'ai_review' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-emerald-700" />
                  <span>AI-Assisted Clinical Summary (Ollama + Medical RAG)</span>
                </h2>
                <p className="text-[11px] text-charcoal-500">
                  Separates Patient-Reported, Clinician-Verified, AI-Generated Observations, and ICMR/WHO/MedlinePlus Citations.
                </p>
              </div>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleGenerateAiSummary}
                className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold shrink-0 disabled:opacity-60"
              >
                {aiLoading ? 'Generating Clinical Brief...' : 'Generate AI Clinical Summary'}
              </button>
            </div>
            <input
              type="text"
              value={aiFocusQuery}
              onChange={(e) => setAiFocusQuery(e.target.value)}
              placeholder="Optional clinical focus (e.g. headache with elevated BP, diabetes glucose trends)..."
              className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs"
            />
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="text-charcoal-500 font-semibold">Inspect Underlying Records:</span>
              <button type="button" onClick={() => setWorkspaceTab('overview')} className="text-emerald-800 font-semibold hover:underline">
                Conditions &amp; Vitals
              </button>
              <button type="button" onClick={() => setWorkspaceTab('meds')} className="text-emerald-800 font-semibold hover:underline">
                Meds &amp; Adherence
              </button>
              <button type="button" onClick={() => setWorkspaceTab('reports')} className="text-emerald-800 font-semibold hover:underline">
                Original Reports
              </button>
              <button type="button" onClick={() => setWorkspaceTab('symptoms_ai')} className="text-emerald-800 font-semibold hover:underline">
                Symptom Journal
              </button>
            </div>
            {aiError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {aiError}
              </div>
            )}
          </div>

          {currentSummary && (
            <div className="bg-white rounded-2xl border-2 border-emerald-200 p-5 shadow-xs space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 font-bold flex items-center justify-between">
                <span>{currentSummary.summary.aiGeneratedLabel}</span>
                <span className="font-mono text-[10px]">Model: {currentSummary.modelUsed}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200/80 space-y-1.5">
                  <h3 className="font-bold text-amber-950 uppercase text-[10px] tracking-wider">
                    1. Patient-Reported Information
                  </h3>
                  {currentSummary.summary.patientReported.length === 0 ? (
                    <p className="text-charcoal-400 text-[11px]">None recorded.</p>
                  ) : (
                    currentSummary.summary.patientReported.map((item, i) => (
                      <p key={i} className="text-[11px] text-charcoal-800">• {item}</p>
                    ))
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1.5">
                  <h3 className="font-bold text-emerald-950 uppercase text-[10px] tracking-wider">
                    2. Clinician-Verified / Lab / Rx Information
                  </h3>
                  {currentSummary.summary.clinicianVerified.length === 0 ? (
                    <p className="text-charcoal-400 text-[11px]">None recorded.</p>
                  ) : (
                    currentSummary.summary.clinicianVerified.map((item, i) => (
                      <p key={i} className="text-[11px] text-charcoal-800">• {item}</p>
                    ))
                  )}
                </div>
              </div>

              {currentSummary.summary.missingInformation && currentSummary.summary.missingInformation.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200 text-[11px] text-rose-950 space-y-1">
                  <p className="font-bold uppercase text-[10px] text-rose-800">
                    Missing / Unverified Information Flagged:
                  </p>
                  {currentSummary.summary.missingInformation.map((m, i) => (
                    <p key={i}>• {m}</p>
                  ))}
                </div>
              )}

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900 uppercase text-[10px] tracking-wider">
                    3. AI-Generated Clinical Observations (Editable by Physician)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingAi(!isEditingAi);
                      setEditingAiText(
                        currentSummary.doctorCorrection || currentSummary.summary.aiObservations
                      );
                    }}
                    className="inline-flex items-center space-x-1 text-[11px] font-bold text-emerald-800 hover:underline"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{isEditingAi ? 'Cancel' : 'Edit / Correct Summary'}</span>
                  </button>
                </div>

                {isEditingAi ? (
                  <div className="space-y-2">
                    <textarea
                      rows={6}
                      value={editingAiText}
                      onChange={(e) => setEditingAiText(e.target.value)}
                      className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleSaveAiCorrection}
                      className="px-4 py-1.5 rounded-xl bg-emerald-800 text-white text-xs font-bold inline-flex items-center space-x-1"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Clinician Correction</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="whitespace-pre-line text-xs text-charcoal-800 leading-relaxed">
                      {currentSummary.summary.aiObservations}
                    </div>
                    {currentSummary.doctorCorrection && (
                      <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                        <p className="font-bold text-[10px] uppercase tracking-wider text-emerald-800 mb-1">
                          Clinician Correction ({currentSummary.correctedAt ? new Date(currentSummary.correctedAt).toLocaleString() : ''}):
                        </p>
                        <div className="whitespace-pre-line">{currentSummary.doctorCorrection}</div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {currentSummary.summary.medicalReferences.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="font-bold text-charcoal-700 uppercase text-[10px] tracking-wider flex items-center space-x-1">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
                    <span>4. Medical Reference Sources (ICMR / WHO / MedlinePlus)</span>
                  </h3>
                  {currentSummary.summary.medicalReferences.map((ref, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded-lg bg-charcoal-50 border border-charcoal-100 text-[11px] flex items-center justify-between"
                    >
                      <span>
                        [{idx + 1}] {ref.title} {ref.section ? `— ${ref.section}` : ''} ({ref.publisher})
                      </span>
                      {ref.url && (
                        <a
                          href={ref.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-800 font-semibold inline-flex items-center space-x-1 ml-2 shrink-0"
                        >
                          <span>Source</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: CLINICAL NOTES & CONFIRMED DIAGNOSIS */}
      {workspaceTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateNote}
            className="lg:col-span-6 bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3"
          >
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2 border-b border-charcoal-100 pb-2.5">
              <Plus className="w-4 h-4 text-emerald-700" />
              <span>Author Clinician Note &amp; Confirmed Assessment</span>
            </h2>
            <p className="text-[11px] text-charcoal-500">
              Authored directly by <strong>{doctor.name}</strong> ({doctor.licenseNumber}). AI never writes into this record.
            </p>

            <div>
              <label className="block text-[11px] font-semibold text-charcoal-700 mb-1">
                Link to Consultation (Optional)
              </label>
              <select
                value={noteConsultId}
                onChange={(e) => setNoteConsultId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs bg-white"
              >
                <option value="">General Patient Chart Entry (No Specific Consultation)</option>
                {selectedPatient.consultations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.date} {c.time} · {c.clinicianName} ({c.status})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={noteType}
                onChange={(e) => setNoteType(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-charcoal-200 text-xs"
              >
                <option value="consultation_note">Consultation Note</option>
                <option value="observation">Clinical Observation</option>
                <option value="confirmed_diagnosis">Confirmed Diagnosis</option>
                <option value="treatment_recommendation">Treatment Plan</option>
                <option value="follow_up">Follow-Up Instructions</option>
                <option value="clinician_report">Additional Report</option>
              </select>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note title (e.g. Cardiology Follow-up)"
                className="sm:col-span-2 px-3 py-2 rounded-xl border border-charcoal-200 text-xs"
                required
              />
            </div>

            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Clinical observations & consultation notes..."
              className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs"
              required
            />

            <input
              type="text"
              value={confirmedDiag}
              onChange={(e) => setConfirmedDiag(e.target.value)}
              placeholder="Clinician-confirmed diagnosis (optional)"
              className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs"
            />
            <input
              type="text"
              value={treatmentPlan}
              onChange={(e) => setTreatmentPlan(e.target.value)}
              placeholder="Treatment recommendations (optional)"
              className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs"
            />
            <input
              type="text"
              value={followUpInst}
              onChange={(e) => setFollowUpInst(e.target.value)}
              placeholder="Follow-up instructions (optional)"
              className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs"
            />

            <div className="p-3 rounded-xl bg-charcoal-50 border border-charcoal-200 space-y-2">
              <span className="text-[11px] font-bold text-charcoal-700 block">
                Attach Additional Clinical Report (Optional)
              </span>
              <input
                type="text"
                value={extraRepTitle}
                onChange={(e) => setExtraRepTitle(e.target.value)}
                placeholder="Report title (e.g. ECG Interpretation)"
                className="w-full px-3 py-1.5 rounded-lg border border-charcoal-200 bg-white text-xs"
              />
              <input
                type="text"
                value={extraRepSummary}
                onChange={(e) => setExtraRepSummary(e.target.value)}
                placeholder="Report findings summary..."
                className="w-full px-3 py-1.5 rounded-lg border border-charcoal-200 bg-white text-xs"
              />
            </div>

            {noteSavedMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold flex items-center space-x-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>{noteSavedMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={noteSaving}
              className="w-full py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
            >
              {noteSaving ? 'Saving Clinician Entry...' : 'Sign & Save Clinical Entry'}
            </button>
          </form>

          <div className="lg:col-span-6 bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-charcoal-900 border-b border-charcoal-100 pb-2.5">
              Clinician-Authored Record History ({selectedPatient.clinicalNotes.length})
            </h2>
            <div className="space-y-3 max-h-[540px] overflow-y-auto">
              {selectedPatient.clinicalNotes.length === 0 ? (
                <p className="text-xs text-charcoal-400 text-center py-8">
                  No clinician notes recorded for this patient yet.
                </p>
              ) : (
                selectedPatient.clinicalNotes.map((n) => (
                  <div key={n.id} className="p-3.5 rounded-xl border border-emerald-200/80 bg-emerald-50/30 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-charcoal-900">{n.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase">
                        {n.noteType.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-charcoal-700">{n.content}</p>
                    {n.confirmedDiagnosis && (
                      <p className="text-emerald-950 font-semibold">
                        Confirmed Diagnosis: {n.confirmedDiagnosis}
                      </p>
                    )}
                    {n.treatmentPlan && (
                      <p className="text-charcoal-700">
                        <strong>Treatment Plan:</strong> {n.treatmentPlan}
                      </p>
                    )}
                    {n.followUpInstructions && (
                      <p className="text-charcoal-700">
                        <strong>Follow-Up:</strong> {n.followUpInstructions}
                      </p>
                    )}
                    {n.reportAttachment && (
                      <div className="p-2 rounded-lg bg-white border border-charcoal-200 text-[11px]">
                        <strong>Attached Report:</strong> {n.reportAttachment.title} — {n.reportAttachment.summary}
                      </div>
                    )}
                    <div className="text-[10px] text-charcoal-500 pt-1 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Signed by {n.doctorName}
                        {n.consultationId ? ` · Consultation: ${n.consultationId}` : ''}
                      </span>
                      <span>{new Date(n.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ORIGINAL DOCUMENT / REPORT PREVIEW MODAL */}
      {inspectingReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/70 backdrop-blur-xs">
          <div className="bg-white w-full max-w-3xl rounded-3xl border border-charcoal-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-charcoal-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-charcoal-900">{inspectingReport.title}</h3>
                <p className="text-[11px] text-charcoal-500">
                  {inspectingReport.reportType} · Report Date: {inspectingReport.reportDate} · Source: {inspectingReport.source}
                  {inspectingReport.fileName ? ` · File: ${inspectingReport.fileName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingReport(null)}
                className="p-1.5 rounded-lg text-charcoal-500 hover:bg-charcoal-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {inspectingReport.fileDataUrl ? (
                isPdfReport(inspectingReport) ? (
                  <iframe
                    src={inspectingReport.fileDataUrl}
                    title={inspectingReport.title}
                    className="w-full h-[55vh] rounded-xl border border-charcoal-200"
                  />
                ) : isImageReport(inspectingReport) ? (
                  <img
                    src={inspectingReport.fileDataUrl}
                    alt={inspectingReport.title}
                    className="max-h-[55vh] mx-auto rounded-xl border border-charcoal-200 object-contain"
                  />
                ) : (
                  <a
                    href={inspectingReport.fileDataUrl}
                    download={inspectingReport.fileName || 'report'}
                    className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold"
                  >
                    <span>Download Attached File ({inspectingReport.fileName || 'document'})</span>
                  </a>
                )
              ) : (
                <div className="p-3.5 rounded-xl bg-charcoal-50 border border-charcoal-200 text-xs text-charcoal-700">
                  Original PDF/image binary file was not attached to this lab summary entry. Showing structured record extract below.
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase text-amber-800">
                  Report Summary &amp; Extracted Text (Informational — Not an Autonomous Diagnosis):
                </p>
                <p className="text-xs text-charcoal-800 bg-emerald-50/40 p-3 rounded-xl border border-emerald-200">
                  {inspectingReport.summaryText}
                </p>
                {inspectingReport.extractedText && (
                  <pre className="p-3 rounded-xl bg-charcoal-50 border border-charcoal-200 text-[11px] font-mono text-charcoal-700 whitespace-pre-wrap">
                    {inspectingReport.extractedText}
                  </pre>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
