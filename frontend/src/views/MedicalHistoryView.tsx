import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  ShieldCheck,
  HeartPulse,
  Pill,
  AlertTriangle,
  Users,
  FileText,
  Activity,
  Droplets,
  Gauge,
  Footprints,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Upload,
  Edit3,
  Save,
  X,
  Scissors,
  Lock,
} from 'lucide-react';
import {
  ActivityRecord,
  AllergyRecord,
  BloodPressureRecord,
  FamilyHistoryRecord,
  GlucoseRecord,
  HeartRateRecord,
  MedicalConditionRecord,
  Medication,
  MedicationHistoryRecord,
  RecordSource,
  SurgeryRecord,
  UploadedReportRecord,
  UserProfile,
  VerificationStatus,
} from '../types';

interface MedicalHistoryViewProps {
  user: UserProfile | null;
  medications: Medication[];
  conditions: MedicalConditionRecord[];
  surgeries: SurgeryRecord[];
  medicationHistory: MedicationHistoryRecord[];
  allergies: AllergyRecord[];
  familyHistory: FamilyHistoryRecord[];
  reports: UploadedReportRecord[];
  bloodPressure: BloodPressureRecord[];
  glucoseReadings: GlucoseRecord[];
  heartRateReadings: HeartRateRecord[];
  activityRecords: ActivityRecord[];
  onToggleAiConsent: (granted: boolean) => Promise<void>;
  onSaveCondition: (rec: MedicalConditionRecord) => Promise<void>;
  onDeleteCondition: (id: string) => Promise<void>;
  onSaveSurgery: (rec: SurgeryRecord) => Promise<void>;
  onDeleteSurgery: (id: string) => Promise<void>;
  onSaveMedHistory: (rec: MedicationHistoryRecord) => Promise<void>;
  onDeleteMedHistory: (id: string) => Promise<void>;
  onSaveAllergy: (rec: AllergyRecord) => Promise<void>;
  onDeleteAllergy: (id: string) => Promise<void>;
  onSaveFamilyHistory: (rec: FamilyHistoryRecord) => Promise<void>;
  onDeleteFamilyHistory: (id: string) => Promise<void>;
  onSaveReport: (rec: UploadedReportRecord) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
  onSaveBloodPressure: (rec: BloodPressureRecord) => Promise<void>;
  onDeleteBloodPressure: (id: string) => Promise<void>;
  onSaveGlucose: (rec: GlucoseRecord) => Promise<void>;
  onDeleteGlucose: (id: string) => Promise<void>;
  onSaveHeartRate: (rec: HeartRateRecord) => Promise<void>;
  onDeleteHeartRate: (id: string) => Promise<void>;
  onSaveActivity: (rec: ActivityRecord) => Promise<void>;
  onDeleteActivity: (id: string) => Promise<void>;
  onNavigateToMeds: () => void;
}

const SOURCE_LABELS: Record<RecordSource, string> = {
  patient_reported: 'Patient Reported',
  clinician_verified: 'Clinician Document',
  lab_report: 'Lab Report',
  wearable_sync: 'Wearable Sync',
  prescription: 'Prescription',
};

const VERIFICATION_STYLES: Record<VerificationStatus, { label: string; cls: string }> = {
  verified: { label: 'Verified', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  unverified: { label: 'Unverified', cls: 'bg-charcoal-100 text-charcoal-700 border-charcoal-200' },
  needs_review: { label: 'Needs Review', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
};

const NEXT_STATUS: Record<VerificationStatus, VerificationStatus> = {
  unverified: 'verified',
  verified: 'needs_review',
  needs_review: 'verified',
};

const SOURCE_OPTIONS: RecordSource[] = [
  'patient_reported',
  'clinician_verified',
  'lab_report',
  'wearable_sync',
  'prescription',
];

const VERIFICATION_OPTIONS: VerificationStatus[] = ['verified', 'unverified', 'needs_review'];

export const MedicalHistoryView: React.FC<MedicalHistoryViewProps> = ({
  user,
  medications,
  conditions,
  surgeries,
  medicationHistory,
  allergies,
  familyHistory,
  reports,
  bloodPressure,
  glucoseReadings,
  heartRateReadings,
  activityRecords,
  onToggleAiConsent,
  onSaveCondition,
  onDeleteCondition,
  onSaveSurgery,
  onDeleteSurgery,
  onSaveMedHistory,
  onDeleteMedHistory,
  onSaveAllergy,
  onDeleteAllergy,
  onSaveFamilyHistory,
  onDeleteFamilyHistory,
  onSaveReport,
  onDeleteReport,
  onSaveBloodPressure,
  onDeleteBloodPressure,
  onSaveGlucose,
  onDeleteGlucose,
  onSaveHeartRate,
  onDeleteHeartRate,
  onSaveActivity,
  onDeleteActivity,
  onNavigateToMeds,
}) => {
  const [sectionTab, setSectionTab] = useState<'conditions' | 'meds_allergies' | 'family_reports' | 'vitals'>('conditions');
  const activeUserId = user?.id || 'local-user';
  const todayStr = new Date().toISOString().split('T')[0];

  // Condition form state (supports add & edit)
  const [editingCondId, setEditingCondId] = useState<string | null>(null);
  const [condName, setCondName] = useState('');
  const [condStatus, setCondStatus] = useState<'active' | 'previous'>('active');
  const [condDate, setCondDate] = useState(todayStr);
  const [condNotes, setCondNotes] = useState('');
  const [condSource, setCondSource] = useState<RecordSource>('patient_reported');
  const [condVer, setCondVer] = useState<VerificationStatus>('verified');

  // Surgery form state
  const [surgProc, setSurgProc] = useState('');
  const [surgFacility, setSurgFacility] = useState('');
  const [surgDate, setSurgDate] = useState(todayStr);
  const [surgNotes, setSurgNotes] = useState('');
  const [surgSource, setSurgSource] = useState<RecordSource>('clinician_verified');
  const [surgVer, setSurgVer] = useState<VerificationStatus>('verified');

  // Previous/Other Medication form state
  const [medHistName, setMedHistName] = useState('');
  const [medHistDose, setMedHistDose] = useState('');
  const [medHistStatus, setMedHistStatus] = useState<'current' | 'previous'>('previous');
  const [medHistDate, setMedHistDate] = useState(todayStr);
  const [medHistNotes, setMedHistNotes] = useState('');
  const [medHistSource, setMedHistSource] = useState<RecordSource>('prescription');
  const [medHistVer, setMedHistVer] = useState<VerificationStatus>('verified');

  // Allergy form state
  const [allergyName, setAllergyName] = useState('');
  const [allergyReaction, setAllergyReaction] = useState('');
  const [allergySeverity, setAllergySeverity] = useState<'mild' | 'moderate' | 'severe'>('moderate');
  const [allergyDate, setAllergyDate] = useState(todayStr);
  const [allergySource, setAllergySource] = useState<RecordSource>('patient_reported');
  const [allergyVer, setAllergyVer] = useState<VerificationStatus>('verified');

  // Family history form state
  const [famRelation, setFamRelation] = useState('Mother');
  const [famCondition, setFamCondition] = useState('');
  const [famAge, setFamAge] = useState('');
  const [famNotes, setFamNotes] = useState('');
  const [famSource, setFamSource] = useState<RecordSource>('patient_reported');
  const [famVer, setFamVer] = useState<VerificationStatus>('verified');

  // Uploaded report form state
  const [repTitle, setRepTitle] = useState('');
  const [repType, setRepType] = useState('Lab Report');
  const [repDate, setRepDate] = useState(todayStr);
  const [repSummary, setRepSummary] = useState('');
  const [repExtracted, setRepExtracted] = useState('');
  const [repFileName, setRepFileName] = useState('');
  const [repFileDataUrl, setRepFileDataUrl] = useState('');
  const [repFileMimeType, setRepFileMimeType] = useState('');
  const [repUploadNotice, setRepUploadNotice] = useState<string | null>(null);
  const [repSource, setRepSource] = useState<RecordSource>('lab_report');
  const [repVer, setRepVer] = useState<VerificationStatus>('verified');

  // Vitals forms state
  const [bpSys, setBpSys] = useState('120');
  const [bpDia, setBpDia] = useState('80');
  const [bpPulse, setBpPulse] = useState('70');
  const [bpDate, setBpDate] = useState(todayStr);
  const [bpSource, setBpSource] = useState<RecordSource>('patient_reported');
  const [bpVer, setBpVer] = useState<VerificationStatus>('verified');

  const [gluVal, setGluVal] = useState('105');
  const [gluCtx, setGluCtx] = useState<'fasting' | 'post_meal' | 'random'>('fasting');
  const [gluDate, setGluDate] = useState(todayStr);
  const [gluSource, setGluSource] = useState<RecordSource>('patient_reported');
  const [gluVer, setGluVer] = useState<VerificationStatus>('verified');

  const [hrBpm, setHrBpm] = useState('72');
  const [hrCtx, setHrCtx] = useState<'resting' | 'active'>('resting');
  const [hrDate, setHrDate] = useState(todayStr);
  const [hrSource, setHrSource] = useState<RecordSource>('wearable_sync');
  const [hrVer, setHrVer] = useState<VerificationStatus>('verified');

  const [actSteps, setActSteps] = useState('6500');
  const [actMins, setActMins] = useState('35');
  const [actType, setActType] = useState('Walking');
  const [actDate, setActDate] = useState(todayStr);
  const [actSource, setActSource] = useState<RecordSource>('wearable_sync');
  const [actVer, setActVer] = useState<VerificationStatus>('verified');

  // Local contradiction check banner
  const detectedConflicts = useMemo(() => {
    const conflicts: string[] = [];
    const byName = new Map<string, Set<string>>();
    conditions.forEach((c) => {
      const k = c.name.trim().toLowerCase();
      if (!byName.has(k)) byName.set(k, new Set());
      byName.get(k)!.add(c.status);
    });
    byName.forEach((statuses, name) => {
      if (statuses.has('active') && statuses.has('previous')) {
        conflicts.push(`Condition "${name}" has both active and previous entries — please verify or remove outdated entry.`);
      }
    });
    bloodPressure.forEach((b) => {
      if (b.systolic <= b.diastolic) {
        conflicts.push(`Blood pressure ${b.systolic}/${b.diastolic} mmHg has systolic <= diastolic — please correct.`);
      }
    });
    return conflicts;
  }, [conditions, bloodPressure]);

  const handleSubmitCondition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condName.trim()) return;
    await onSaveCondition({
      id: editingCondId || `cond-${Date.now()}`,
      userId: activeUserId,
      name: condName.trim(),
      status: condStatus,
      diagnosedDate: condDate,
      notes: condNotes.trim() || undefined,
      source: condSource,
      recordedDate: condDate,
      verificationStatus: condVer,
      updatedAt: new Date().toISOString(),
    });
    setEditingCondId(null);
    setCondName('');
    setCondNotes('');
  };

  const handleEditCondition = (c: MedicalConditionRecord) => {
    setEditingCondId(c.id);
    setCondName(c.name);
    setCondStatus(c.status);
    setCondDate(c.diagnosedDate || c.recordedDate || todayStr);
    setCondNotes(c.notes || '');
    setCondSource(c.source);
    setCondVer(c.verificationStatus);
  };

  const handleSubmitSurgery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!surgProc.trim()) return;
    await onSaveSurgery({
      id: `surg-${Date.now()}`,
      userId: activeUserId,
      procedure: surgProc.trim(),
      facility: surgFacility.trim() || undefined,
      date: surgDate,
      notes: surgNotes.trim() || undefined,
      source: surgSource,
      recordedDate: surgDate,
      verificationStatus: surgVer,
      updatedAt: new Date().toISOString(),
    });
    setSurgProc('');
    setSurgFacility('');
    setSurgNotes('');
  };

  const handleSubmitMedHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medHistName.trim()) return;
    await onSaveMedHistory({
      id: `mhist-${Date.now()}`,
      userId: activeUserId,
      name: medHistName.trim(),
      dosageStrength: medHistDose.trim() || undefined,
      status: medHistStatus,
      instructions: medHistNotes.trim() || undefined,
      source: medHistSource,
      recordedDate: medHistDate,
      verificationStatus: medHistVer,
      updatedAt: new Date().toISOString(),
    });
    setMedHistName('');
    setMedHistDose('');
    setMedHistNotes('');
  };

  const handleSubmitAllergy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allergyName.trim()) return;
    await onSaveAllergy({
      id: `allergy-${Date.now()}`,
      userId: activeUserId,
      allergen: allergyName.trim(),
      reaction: allergyReaction.trim() || 'Not specified',
      severity: allergySeverity,
      source: allergySource,
      recordedDate: allergyDate,
      verificationStatus: allergyVer,
      updatedAt: new Date().toISOString(),
    });
    setAllergyName('');
    setAllergyReaction('');
  };

  const handleSubmitFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!famCondition.trim()) return;
    await onSaveFamilyHistory({
      id: `fam-${Date.now()}`,
      userId: activeUserId,
      relation: famRelation.trim() || 'Family Member',
      condition: famCondition.trim(),
      ageAtOnset: famAge.trim() || undefined,
      notes: famNotes.trim() || undefined,
      source: famSource,
      recordedDate: todayStr,
      verificationStatus: famVer,
      updatedAt: new Date().toISOString(),
    });
    setFamCondition('');
    setFamAge('');
    setFamNotes('');
  };

  const handleReportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRepFileName(file.name);
    setRepFileMimeType(file.type || '');
    if (!repTitle) setRepTitle(file.name.replace(/\.[^.]+$/, ''));

    // Read original binary file as Data URL (up to 2.5 MB) for authentic PDF/image preview
    if (file.size <= 2.5 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setRepFileDataUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setRepFileDataUrl('');
    }

    if (file.name.toLowerCase().endsWith('.pdf')) {
      setRepUploadNotice('Extracting PDF text locally (original preview attached)...');
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/history/extract-report', { method: 'POST', body: fd });
        const data = await res.json();
        if (res.ok && data.extractedText) {
          setRepExtracted(data.extractedText);
          if (!repSummary) setRepSummary(data.extractedText.slice(0, 220));
          setRepUploadNotice(`Extracted ${data.charCount} characters + attached original PDF preview.`);
        } else {
          setRepUploadNotice(data.detail || 'Could not extract PDF text; original PDF attached if under 2.5 MB.');
        }
      } catch {
        setRepUploadNotice('Original PDF attached locally; enter summary below.');
      }
    } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name)) {
      if (!repSummary) setRepSummary(`Uploaded medical report image (${file.name}).`);
      setRepUploadNotice(`Attached original medical report image (${file.name}) locally.`);
    } else {
      const text = await file.text();
      setRepExtracted(text.slice(0, 8000));
      if (!repSummary) setRepSummary(text.slice(0, 220));
      setRepUploadNotice(`Loaded ${file.name} locally.`);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repTitle.trim() || (!repSummary.trim() && !repExtracted.trim())) return;
    await onSaveReport({
      id: `rep-${Date.now()}`,
      userId: activeUserId,
      title: repTitle.trim(),
      reportType: repType,
      reportDate: repDate,
      summaryText: repSummary.trim() || repExtracted.slice(0, 220),
      extractedText: repExtracted.trim() || repSummary.trim(),
      fileName: repFileName || undefined,
      fileDataUrl: repFileDataUrl || undefined,
      fileMimeType: repFileMimeType || undefined,
      source: repSource,
      recordedDate: repDate,
      verificationStatus: repVer,
      updatedAt: new Date().toISOString(),
    });
    setRepTitle('');
    setRepSummary('');
    setRepExtracted('');
    setRepFileName('');
    setRepFileDataUrl('');
    setRepFileMimeType('');
    setRepUploadNotice(null);
  };

  const handleSubmitBp = async (e: React.FormEvent) => {
    e.preventDefault();
    const sys = Number(bpSys);
    const dia = Number(bpDia);
    if (!sys || !dia) return;
    await onSaveBloodPressure({
      id: `bp-${Date.now()}`,
      userId: activeUserId,
      systolic: sys,
      diastolic: dia,
      pulse: Number(bpPulse) || undefined,
      measuredAt: `${bpDate}T${new Date().toTimeString().slice(0, 5)}:00`,
      source: bpSource,
      recordedDate: bpDate,
      verificationStatus: bpVer,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSubmitGlucose = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(gluVal);
    if (!val) return;
    await onSaveGlucose({
      id: `glu-${Date.now()}`,
      userId: activeUserId,
      valueMgDl: val,
      context: gluCtx,
      measuredAt: `${gluDate}T${new Date().toTimeString().slice(0, 5)}:00`,
      source: gluSource,
      recordedDate: gluDate,
      verificationStatus: gluVer,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSubmitHr = async (e: React.FormEvent) => {
    e.preventDefault();
    const bpm = Number(hrBpm);
    if (!bpm) return;
    await onSaveHeartRate({
      id: `hr-${Date.now()}`,
      userId: activeUserId,
      bpm,
      context: hrCtx,
      measuredAt: `${hrDate}T${new Date().toTimeString().slice(0, 5)}:00`,
      source: hrSource,
      recordedDate: hrDate,
      verificationStatus: hrVer,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSubmitActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const steps = Number(actSteps);
    if (!Number.isFinite(steps)) return;
    await onSaveActivity({
      id: `act-${Date.now()}`,
      userId: activeUserId,
      steps,
      durationMinutes: Number(actMins) || undefined,
      activityType: actType.trim() || 'Walking',
      source: actSource,
      recordedDate: actDate,
      verificationStatus: actVer,
      updatedAt: new Date().toISOString(),
    });
  };

  const renderMetaBadges = (
    source: RecordSource,
    recordedDate: string,
    status: VerificationStatus,
    onCycleVerify: () => void
  ) => {
    const vStyle = VERIFICATION_STYLES[status] || VERIFICATION_STYLES.unverified;
    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px]">
        <span className="px-2 py-0.5 rounded-md bg-charcoal-100 text-charcoal-700 font-medium">
          {SOURCE_LABELS[source] || source}
        </span>
        <span className="px-2 py-0.5 rounded-md bg-charcoal-50 border border-charcoal-200 text-charcoal-600 inline-flex items-center space-x-1">
          <Clock className="w-2.5 h-2.5" />
          <span>{recordedDate?.split('T')[0] || 'Unknown'}</span>
        </span>
        <button
          type="button"
          onClick={onCycleVerify}
          title="Click to cycle verification status"
          className={`px-2 py-0.5 rounded-md border font-semibold inline-flex items-center space-x-1 transition-opacity hover:opacity-80 ${vStyle.cls}`}
        >
          <CheckCircle2 className="w-2.5 h-2.5" />
          <span>{vStyle.label}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
              My Medical History
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
              User: {user?.fullName || 'Local User'}
            </span>
          </div>
          <p className="text-xs text-charcoal-500">
            Store, verify, and manage your personal conditions, allergies, reports, and vital readings strictly on-device.
          </p>
        </div>

        <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          <Lock className="w-3.5 h-3.5 text-emerald-700" />
          <span>Strict Per-User Isolation ({activeUserId})</span>
        </div>
      </div>

      {/* Explicit AI Consent Card */}
      <div className="p-4 rounded-2xl bg-surface border border-emerald-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start space-x-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-charcoal-900">
              Consent for Personalized Symptom Chatbot Retrieval (Local Ollama Only)
            </p>
            <p className="text-[11px] text-charcoal-600 leading-relaxed">
              When enabled, HealthVault retrieves only relevant items from <strong>{user?.fullName || 'your'}</strong> records and passes them with ICMR/WHO/MedlinePlus references to your local Ollama model. No PHI is sent to external cloud LLM APIs.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center space-x-2.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={Boolean(user?.aiHistoryConsent)}
            onChange={(e) => onToggleAiConsent(e.target.checked)}
            className="h-4 w-4 accent-emerald-700 rounded"
          />
          <span className="text-xs font-bold text-emerald-950">
            {user?.aiHistoryConsent ? 'AI History Enabled' : 'Enable AI History'}
          </span>
        </label>
      </div>

      {/* Contradiction Alert if detected */}
      {detectedConflicts.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
          <div className="font-bold flex items-center space-x-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
            <span>Possible Contradictory Records Detected</span>
          </div>
          {detectedConflicts.map((c, idx) => (
            <p key={idx} className="text-[11px] pl-5">• {c}</p>
          ))}
        </div>
      )}

      {/* Section Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-surface p-1.5 rounded-2xl border border-charcoal-100 shadow-xs">
        {[
          { key: 'conditions' as const, label: 'Conditions & Surgeries', count: conditions.length + surgeries.length },
          { key: 'meds_allergies' as const, label: 'Meds & Allergies', count: medications.length + medicationHistory.length + allergies.length },
          { key: 'family_reports' as const, label: 'Family & Reports', count: familyHistory.length + reports.length },
          { key: 'vitals' as const, label: 'Vitals & Activity', count: bloodPressure.length + glucoseReadings.length + heartRateReadings.length + activityRecords.length },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSectionTab(t.key)}
            className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center space-x-1.5 ${
              sectionTab === t.key
                ? 'bg-emerald-800 text-white shadow-xs'
                : 'text-charcoal-600 hover:text-charcoal-900 hover:bg-charcoal-50'
            }`}
          >
            <span className="truncate">{t.label}</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${sectionTab === t.key ? 'bg-emerald-700 text-emerald-100' : 'bg-charcoal-100 text-charcoal-600'}`}>
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* TAB 1: CONDITIONS & SURGERIES */}
      {sectionTab === 'conditions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Medical Conditions (Active & Previous) */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
              <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
                <HeartPulse className="w-4 h-4 text-emerald-700" />
                <span>Medical Conditions (Active &amp; Previous)</span>
              </h2>
            </div>

            <form onSubmit={handleSubmitCondition} className="space-y-2.5 p-3.5 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={condName}
                  onChange={(e) => setCondName(e.target.value)}
                  placeholder="Condition (e.g. Asthma, Type 2 Diabetes)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                  required
                />
                <select
                  value={condStatus}
                  onChange={(e) => setCondStatus(e.target.value as 'active' | 'previous')}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  <option value="active">Active Condition</option>
                  <option value="previous">Previous / Past</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  value={condDate}
                  onChange={(e) => setCondDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
                <select
                  value={condSource}
                  onChange={(e) => setCondSource(e.target.value as RecordSource)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <select
                  value={condVer}
                  onChange={(e) => setCondVer(e.target.value as VerificationStatus)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {VERIFICATION_OPTIONS.map((v) => (
                    <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={condNotes}
                onChange={(e) => setCondNotes(e.target.value)}
                placeholder="Clinical notes / triggers (optional)"
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
              />
              <div className="flex items-center justify-end space-x-2">
                {editingCondId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCondId(null);
                      setCondName('');
                      setCondNotes('');
                    }}
                    className="px-3 py-1.5 rounded-xl border border-charcoal-200 text-xs font-semibold text-charcoal-700 inline-flex items-center space-x-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center space-x-1.5"
                >
                  {editingCondId ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{editingCondId ? 'Update Condition' : 'Add Condition'}</span>
                </button>
              </div>
            </form>

            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {conditions.length === 0 ? (
                <p className="text-xs text-charcoal-400 text-center py-6">No medical conditions recorded for this profile.</p>
              ) : (
                conditions.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-charcoal-900">{c.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            c.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-charcoal-100 text-charcoal-600'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      {c.notes && <p className="text-[11px] text-charcoal-600 mt-0.5">{c.notes}</p>}
                      {renderMetaBadges(c.source, c.recordedDate, c.verificationStatus, () =>
                        onSaveCondition({
                          ...c,
                          verificationStatus: NEXT_STATUS[c.verificationStatus],
                          updatedAt: new Date().toISOString(),
                        })
                      )}
                    </div>
                    <div className="flex items-center space-x-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditCondition(c)}
                        className="p-1.5 rounded-lg text-charcoal-500 hover:text-emerald-800 hover:bg-emerald-50"
                        title="Edit condition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCondition(c.id)}
                        className="p-1.5 rounded-lg text-charcoal-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Delete condition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Surgeries & Hospitalizations */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
              <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
                <Scissors className="w-4 h-4 text-emerald-700" />
                <span>Previous Surgeries &amp; Hospitalizations</span>
              </h2>
            </div>

            <form onSubmit={handleSubmitSurgery} className="space-y-2.5 p-3.5 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <input
                type="text"
                value={surgProc}
                onChange={(e) => setSurgProc(e.target.value)}
                placeholder="Procedure or Hospitalization (e.g. Coronary Stent, Appendectomy)"
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                required
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={surgFacility}
                  onChange={(e) => setSurgFacility(e.target.value)}
                  placeholder="Hospital / Facility (optional)"
                  className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
                <input
                  type="date"
                  value={surgDate}
                  onChange={(e) => setSurgDate(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={surgSource}
                  onChange={(e) => setSurgSource(e.target.value as RecordSource)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <select
                  value={surgVer}
                  onChange={(e) => setSurgVer(e.target.value as VerificationStatus)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {VERIFICATION_OPTIONS.map((v) => (
                    <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={surgNotes}
                onChange={(e) => setSurgNotes(e.target.value)}
                placeholder="Outcome / notes (optional)"
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center space-x-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Surgery / Stay</span>
                </button>
              </div>
            </form>

            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {surgeries.length === 0 ? (
                <p className="text-xs text-charcoal-400 text-center py-6">No surgeries or hospitalizations recorded.</p>
              ) : (
                surgeries.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-charcoal-900">{s.procedure}</p>
                      {s.facility && <p className="text-[11px] text-charcoal-600">{s.facility}</p>}
                      {s.notes && <p className="text-[11px] text-charcoal-500 mt-0.5">{s.notes}</p>}
                      {renderMetaBadges(s.source, s.date || s.recordedDate, s.verificationStatus, () =>
                        onSaveSurgery({
                          ...s,
                          verificationStatus: NEXT_STATUS[s.verificationStatus],
                          updatedAt: new Date().toISOString(),
                        })
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSurgery(s.id)}
                      className="p-1.5 rounded-lg text-charcoal-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MEDS & ALLERGIES */}
      {sectionTab === 'meds_allergies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Current & Previous Medications */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
              <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
                <Pill className="w-4 h-4 text-emerald-700" />
                <span>Current &amp; Previous Medications</span>
              </h2>
              <button
                type="button"
                onClick={onNavigateToMeds}
                className="text-[11px] font-semibold text-emerald-800 hover:underline"
              >
                Manage Active Schedule →
              </button>
            </div>

            {medications.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Active Regimen (From Medications Vault)
                </p>
                {medications.map((m) => (
                  <div key={m.id} className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs flex items-center justify-between">
                    <div>
                      <span className="font-bold text-charcoal-900">{m.name}</span>{' '}
                      <span className="text-charcoal-600">({m.dosageStrength})</span>
                      <p className="text-[10px] text-charcoal-600">{m.dosageInstructions}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                      Current
                    </span>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmitMedHistory} className="space-y-2.5 p-3.5 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <p className="text-[11px] font-bold text-charcoal-700">Add Previous or Additional Medication</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={medHistName}
                  onChange={(e) => setMedHistName(e.target.value)}
                  placeholder="Medication name"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                  required
                />
                <input
                  type="text"
                  value={medHistDose}
                  onChange={(e) => setMedHistDose(e.target.value)}
                  placeholder="Strength (e.g. 50 mg)"
                  className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={medHistStatus}
                  onChange={(e) => setMedHistStatus(e.target.value as 'current' | 'previous')}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  <option value="previous">Previous Medication</option>
                  <option value="current">Current (External)</option>
                </select>
                <input
                  type="date"
                  value={medHistDate}
                  onChange={(e) => setMedHistDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
                <select
                  value={medHistVer}
                  onChange={(e) => setMedHistVer(e.target.value as VerificationStatus)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {VERIFICATION_OPTIONS.map((v) => (
                    <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={medHistSource}
                  onChange={(e) => setMedHistSource(e.target.value as RecordSource)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={medHistNotes}
                  onChange={(e) => setMedHistNotes(e.target.value)}
                  placeholder="Reason / side effects (optional)"
                  className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center space-x-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Medication Record</span>
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {medicationHistory.map((m) => (
                <div key={m.id} className="p-3 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-bold text-charcoal-900">
                        {m.name} {m.dosageStrength ? `(${m.dosageStrength})` : ''}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 text-[9px] font-bold uppercase">
                        {m.status}
                      </span>
                    </div>
                    {m.instructions && <p className="text-[11px] text-charcoal-600 mt-0.5">{m.instructions}</p>}
                    {renderMetaBadges(m.source, m.recordedDate, m.verificationStatus, () =>
                      onSaveMedHistory({
                        ...m,
                        verificationStatus: NEXT_STATUS[m.verificationStatus],
                        updatedAt: new Date().toISOString(),
                      })
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMedHistory(m.id)}
                    className="p-1.5 rounded-lg text-charcoal-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Allergies */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
              <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Medication &amp; Environmental Allergies</span>
              </h2>
            </div>

            <form onSubmit={handleSubmitAllergy} className="space-y-2.5 p-3.5 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={allergyName}
                  onChange={(e) => setAllergyName(e.target.value)}
                  placeholder="Allergen (e.g. Penicillin, Sulfa, Peanuts)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                  required
                />
                <select
                  value={allergySeverity}
                  onChange={(e) => setAllergySeverity(e.target.value as 'mild' | 'moderate' | 'severe')}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  <option value="mild">Mild</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe / Anaphylaxis</option>
                </select>
              </div>
              <input
                type="text"
                value={allergyReaction}
                onChange={(e) => setAllergyReaction(e.target.value)}
                placeholder="Reaction (e.g. Hives, Rash, Swelling)"
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                required
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  value={allergyDate}
                  onChange={(e) => setAllergyDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
                <select
                  value={allergySource}
                  onChange={(e) => setAllergySource(e.target.value as RecordSource)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <select
                  value={allergyVer}
                  onChange={(e) => setAllergyVer(e.target.value as VerificationStatus)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {VERIFICATION_OPTIONS.map((v) => (
                    <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold inline-flex items-center space-x-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Allergy</span>
                </button>
              </div>
            </form>

            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {allergies.length === 0 ? (
                <p className="text-xs text-charcoal-400 text-center py-6">No allergies documented yet.</p>
              ) : (
                allergies.map((a) => (
                  <div key={a.id} className="p-3 rounded-xl bg-rose-50/50 border border-rose-200/80 flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-rose-950">{a.allergen}</span>
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[9px] font-bold uppercase">
                          {a.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-rose-900 mt-0.5">Reaction: {a.reaction}</p>
                      {renderMetaBadges(a.source, a.recordedDate, a.verificationStatus, () =>
                        onSaveAllergy({
                          ...a,
                          verificationStatus: NEXT_STATUS[a.verificationStatus],
                          updatedAt: new Date().toISOString(),
                        })
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteAllergy(a.id)}
                      className="p-1.5 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FAMILY HISTORY & UPLOADED MEDICAL REPORTS */}
      {sectionTab === 'family_reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Family History */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
              <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
                <Users className="w-4 h-4 text-emerald-700" />
                <span>Family Medical History</span>
              </h2>
            </div>

            <form onSubmit={handleSubmitFamily} className="space-y-2.5 p-3.5 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={famRelation}
                  onChange={(e) => setFamRelation(e.target.value)}
                  placeholder="Relation (e.g. Father)"
                  className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                  required
                />
                <input
                  type="text"
                  value={famCondition}
                  onChange={(e) => setFamCondition(e.target.value)}
                  placeholder="Condition (e.g. Heart Disease)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={famAge}
                  onChange={(e) => setFamAge(e.target.value)}
                  placeholder="Age at onset (optional)"
                  className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
                <select
                  value={famSource}
                  onChange={(e) => setFamSource(e.target.value as RecordSource)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <select
                  value={famVer}
                  onChange={(e) => setFamVer(e.target.value as VerificationStatus)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {VERIFICATION_OPTIONS.map((v) => (
                    <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={famNotes}
                onChange={(e) => setFamNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center space-x-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Family History</span>
                </button>
              </div>
            </form>

            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {familyHistory.length === 0 ? (
                <p className="text-xs text-charcoal-400 text-center py-6">No family history entries yet.</p>
              ) : (
                familyHistory.map((f) => (
                  <div key={f.id} className="p-3 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-charcoal-900">
                        {f.relation}: {f.condition}
                        {f.ageAtOnset ? ` (onset age ${f.ageAtOnset})` : ''}
                      </p>
                      {f.notes && <p className="text-[11px] text-charcoal-600 mt-0.5">{f.notes}</p>}
                      {renderMetaBadges(f.source, f.recordedDate, f.verificationStatus, () =>
                        onSaveFamilyHistory({
                          ...f,
                          verificationStatus: NEXT_STATUS[f.verificationStatus],
                          updatedAt: new Date().toISOString(),
                        })
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteFamilyHistory(f.id)}
                      className="p-1.5 rounded-lg text-charcoal-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Uploaded Medical Reports */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
              <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2">
                <FileText className="w-4 h-4 text-emerald-700" />
                <span>Uploaded Medical Reports</span>
              </h2>
            </div>

            <form onSubmit={handleSubmitReport} className="space-y-2.5 p-3.5 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <label className="flex items-center justify-center space-x-2 p-3 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50 cursor-pointer text-xs font-semibold text-emerald-900">
                <Upload className="w-4 h-4 text-emerald-700" />
                <span>{repFileName ? `Selected: ${repFileName}` : 'Upload Report (.pdf, .png, .jpg, .txt, .csv)'}</span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.json"
                  onChange={handleReportFileSelect}
                  className="hidden"
                />
              </label>
              {repUploadNotice && (
                <p className="text-[11px] text-emerald-800 bg-white p-2 rounded-lg border border-emerald-200">
                  {repUploadNotice}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={repTitle}
                  onChange={(e) => setRepTitle(e.target.value)}
                  placeholder="Report title (e.g. ECG / Blood Panel)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                  required
                />
                <input
                  type="text"
                  value={repType}
                  onChange={(e) => setRepType(e.target.value)}
                  placeholder="Type (Lab / Imaging)"
                  className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  value={repDate}
                  onChange={(e) => setRepDate(e.target.value)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                />
                <select
                  value={repSource}
                  onChange={(e) => setRepSource(e.target.value as RecordSource)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {SOURCE_OPTIONS.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </select>
                <select
                  value={repVer}
                  onChange={(e) => setRepVer(e.target.value as VerificationStatus)}
                  className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                >
                  {VERIFICATION_OPTIONS.map((v) => (
                    <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                value={repSummary}
                onChange={(e) => setRepSummary(e.target.value)}
                placeholder="Key findings / summary stored in local vault..."
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center space-x-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Report Locally</span>
                </button>
              </div>
            </form>

            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {reports.length === 0 ? (
                <p className="text-xs text-charcoal-400 text-center py-6">No medical reports uploaded yet.</p>
              ) : (
                reports.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-charcoal-900">{r.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[9px] font-bold">
                          {r.reportType}
                        </span>
                      </div>
                      <p className="text-[11px] text-charcoal-600 mt-0.5 line-clamp-3">{r.summaryText}</p>
                      {renderMetaBadges(r.source, r.reportDate || r.recordedDate, r.verificationStatus, () =>
                        onSaveReport({
                          ...r,
                          verificationStatus: NEXT_STATUS[r.verificationStatus],
                          updatedAt: new Date().toISOString(),
                        })
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteReport(r.id)}
                      className="p-1.5 rounded-lg text-charcoal-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: VITALS & ACTIVITY */}
      {sectionTab === 'vitals' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Blood Pressure */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2 border-b border-charcoal-100 pb-3">
              <Gauge className="w-4 h-4 text-emerald-700" />
              <span>Blood Pressure Readings (mmHg)</span>
            </h2>
            <form onSubmit={handleSubmitBp} className="space-y-2 p-3 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <div className="grid grid-cols-3 gap-2">
                <input type="number" value={bpSys} onChange={(e) => setBpSys(e.target.value)} placeholder="Systolic" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" required />
                <input type="number" value={bpDia} onChange={(e) => setBpDia(e.target.value)} placeholder="Diastolic" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" required />
                <input type="number" value={bpPulse} onChange={(e) => setBpPulse(e.target.value)} placeholder="Pulse (opt)" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="date" value={bpDate} onChange={(e) => setBpDate(e.target.value)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" />
                <select value={bpSource} onChange={(e) => setBpSource(e.target.value as RecordSource)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {SOURCE_OPTIONS.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
                </select>
                <select value={bpVer} onChange={(e) => setBpVer(e.target.value as VerificationStatus)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {VERIFICATION_OPTIONS.map((v) => <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>)}
                </select>
              </div>
              <button type="submit" className="w-full py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900">
                Log Blood Pressure
              </button>
            </form>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {bloodPressure.map((b) => (
                <div key={b.id} className="p-2.5 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between">
                  <div>
                    <span className="text-xs font-bold text-charcoal-900">
                      {b.systolic}/{b.diastolic} mmHg {b.pulse ? `· Pulse ${b.pulse} bpm` : ''}
                    </span>
                    {renderMetaBadges(b.source, b.measuredAt || b.recordedDate, b.verificationStatus, () =>
                      onSaveBloodPressure({ ...b, verificationStatus: NEXT_STATUS[b.verificationStatus], updatedAt: new Date().toISOString() })
                    )}
                  </div>
                  <button type="button" onClick={() => onDeleteBloodPressure(b.id)} className="p-1 text-charcoal-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Glucose Readings */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2 border-b border-charcoal-100 pb-3">
              <Droplets className="w-4 h-4 text-emerald-700" />
              <span>Glucose Readings (mg/dL)</span>
            </h2>
            <form onSubmit={handleSubmitGlucose} className="space-y-2 p-3 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <div className="grid grid-cols-2 gap-2">
                <input type="number" value={gluVal} onChange={(e) => setGluVal(e.target.value)} placeholder="mg/dL" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" required />
                <select value={gluCtx} onChange={(e) => setGluCtx(e.target.value as 'fasting' | 'post_meal' | 'random')} className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  <option value="fasting">Fasting</option>
                  <option value="post_meal">Post-Meal</option>
                  <option value="random">Random</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="date" value={gluDate} onChange={(e) => setGluDate(e.target.value)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" />
                <select value={gluSource} onChange={(e) => setGluSource(e.target.value as RecordSource)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {SOURCE_OPTIONS.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
                </select>
                <select value={gluVer} onChange={(e) => setGluVer(e.target.value as VerificationStatus)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {VERIFICATION_OPTIONS.map((v) => <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>)}
                </select>
              </div>
              <button type="submit" className="w-full py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900">
                Log Glucose Reading
              </button>
            </form>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {glucoseReadings.map((g) => (
                <div key={g.id} className="p-2.5 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between">
                  <div>
                    <span className="text-xs font-bold text-charcoal-900">
                      {g.valueMgDl} mg/dL ({g.context.replace('_', '-')})
                    </span>
                    {renderMetaBadges(g.source, g.measuredAt || g.recordedDate, g.verificationStatus, () =>
                      onSaveGlucose({ ...g, verificationStatus: NEXT_STATUS[g.verificationStatus], updatedAt: new Date().toISOString() })
                    )}
                  </div>
                  <button type="button" onClick={() => onDeleteGlucose(g.id)} className="p-1 text-charcoal-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Heart Rate Readings */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2 border-b border-charcoal-100 pb-3">
              <Activity className="w-4 h-4 text-emerald-700" />
              <span>Heart Rate Readings (bpm)</span>
            </h2>
            <form onSubmit={handleSubmitHr} className="space-y-2 p-3 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <div className="grid grid-cols-2 gap-2">
                <input type="number" value={hrBpm} onChange={(e) => setHrBpm(e.target.value)} placeholder="BPM" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" required />
                <select value={hrCtx} onChange={(e) => setHrCtx(e.target.value as 'resting' | 'active')} className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  <option value="resting">Resting</option>
                  <option value="active">Active</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="date" value={hrDate} onChange={(e) => setHrDate(e.target.value)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" />
                <select value={hrSource} onChange={(e) => setHrSource(e.target.value as RecordSource)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {SOURCE_OPTIONS.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
                </select>
                <select value={hrVer} onChange={(e) => setHrVer(e.target.value as VerificationStatus)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {VERIFICATION_OPTIONS.map((v) => <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>)}
                </select>
              </div>
              <button type="submit" className="w-full py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900">
                Log Heart Rate
              </button>
            </form>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {heartRateReadings.map((h) => (
                <div key={h.id} className="p-2.5 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between">
                  <div>
                    <span className="text-xs font-bold text-charcoal-900">{h.bpm} bpm ({h.context})</span>
                    {renderMetaBadges(h.source, h.measuredAt || h.recordedDate, h.verificationStatus, () =>
                      onSaveHeartRate({ ...h, verificationStatus: NEXT_STATUS[h.verificationStatus], updatedAt: new Date().toISOString() })
                    )}
                  </div>
                  <button type="button" onClick={() => onDeleteHeartRate(h.id)} className="p-1 text-charcoal-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Walking & Activity Records */}
          <div className="bg-surface rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-charcoal-900 flex items-center space-x-2 border-b border-charcoal-100 pb-3">
              <Footprints className="w-4 h-4 text-emerald-700" />
              <span>Walking &amp; Activity Records</span>
            </h2>
            <form onSubmit={handleSubmitActivity} className="space-y-2 p-3 rounded-xl bg-charcoal-50/70 border border-charcoal-100">
              <div className="grid grid-cols-3 gap-2">
                <input type="number" value={actSteps} onChange={(e) => setActSteps(e.target.value)} placeholder="Steps" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" required />
                <input type="number" value={actMins} onChange={(e) => setActMins(e.target.value)} placeholder="Minutes" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" />
                <input type="text" value={actType} onChange={(e) => setActType(e.target.value)} placeholder="Activity" className="px-2.5 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="date" value={actDate} onChange={(e) => setActDate(e.target.value)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs" />
                <select value={actSource} onChange={(e) => setActSource(e.target.value as RecordSource)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {SOURCE_OPTIONS.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
                </select>
                <select value={actVer} onChange={(e) => setActVer(e.target.value as VerificationStatus)} className="px-2 py-2 rounded-xl border border-charcoal-200 bg-white text-xs">
                  {VERIFICATION_OPTIONS.map((v) => <option key={v} value={v}>{VERIFICATION_STYLES[v].label}</option>)}
                </select>
              </div>
              <button type="submit" className="w-full py-2 rounded-xl bg-emerald-800 text-white text-xs font-bold hover:bg-emerald-900">
                Log Activity Record
              </button>
            </form>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {activityRecords.map((a) => (
                <div key={a.id} className="p-2.5 rounded-xl bg-white border border-charcoal-100 flex items-start justify-between">
                  <div>
                    <span className="text-xs font-bold text-charcoal-900">
                      {a.steps.toLocaleString()} steps {a.durationMinutes ? `· ${a.durationMinutes} min` : ''} ({a.activityType || 'Walking'})
                    </span>
                    {renderMetaBadges(a.source, a.recordedDate, a.verificationStatus, () =>
                      onSaveActivity({ ...a, verificationStatus: NEXT_STATUS[a.verificationStatus], updatedAt: new Date().toISOString() })
                    )}
                  </div>
                  <button type="button" onClick={() => onDeleteActivity(a.id)} className="p-1 text-charcoal-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
