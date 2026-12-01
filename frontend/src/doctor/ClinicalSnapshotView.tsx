import React, { useState } from 'react';
import {
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  HeartPulse,
  Pill,
  CheckCircle2,
  Clock,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Info,
  Activity,
  History,
  FileWarning,
  ArrowUpRight,
  BookOpen,
  ExternalLink,
  X,
  Lock,
} from 'lucide-react';
import {
  ClinicalSnapshotPayload,
  DoctorAiSummaryRecord,
  VerifiedDoctorProfile,
} from '../types';
import {
  generateDoctorAiSummary,
  markClinicalSnapshotReviewed,
} from '../utils/doctorApi';

export type SnapshotTargetTab =
  | 'overview'
  | 'meds'
  | 'reports'
  | 'symptoms_ai'
  | 'consultations'
  | 'notes';

interface ClinicalSnapshotViewProps {
  doctor: VerifiedDoctorProfile;
  snapshot: ClinicalSnapshotPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => Promise<void>;
  onNavigateTab: (tab: SnapshotTargetTab) => void;
  onSnapshotUpdated: () => Promise<void>;
}

const SourceMetaLine: React.FC<{
  source?: string;
  date?: string | null;
  verification?: string;
}> = ({ source, date, verification }) => (
  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
    {source && (
      <span className="px-1.5 py-0.5 rounded bg-charcoal-100 text-charcoal-700 font-medium">
        {source}
      </span>
    )}
    {date && (
      <span className="px-1.5 py-0.5 rounded bg-white border border-charcoal-200 text-charcoal-600 inline-flex items-center space-x-1">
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
            : 'bg-charcoal-200 text-charcoal-700'
        }`}
      >
        {verification}
      </span>
    )}
  </div>
);

export const ClinicalSnapshotView: React.FC<ClinicalSnapshotViewProps> = ({
  doctor,
  snapshot,
  loading,
  error,
  onRetry,
  onNavigateTab,
  onSnapshotUpdated,
}) => {
  const [aiSummaryOverride, setAiSummaryOverride] = useState<DoctorAiSummaryRecord | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [showGenDetails, setShowGenDetails] = useState(false);
  const [showSourceRefs, setShowSourceRefs] = useState(false);
  const [copiedAi, setCopiedAi] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [fullTimelineOpen, setFullTimelineOpen] = useState(false);

  if (loading && !snapshot) {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading clinical snapshot">
        <div className="h-24 rounded-2xl bg-charcoal-100" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-36 rounded-2xl bg-charcoal-100" />
          <div className="h-36 rounded-2xl bg-charcoal-100" />
          <div className="h-36 rounded-2xl bg-charcoal-100" />
          <div className="h-36 rounded-2xl bg-charcoal-100" />
        </div>
        <div className="h-56 rounded-2xl bg-charcoal-100" />
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-3">
        <div className="flex items-center space-x-2 font-bold">
          <AlertTriangle className="w-4 h-4 text-rose-700" />
          <span>Unable to load Clinical Snapshot</span>
        </div>
        <p>{error || 'Patient snapshot unavailable or permission expired.'}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold"
        >
          Retry Loading Snapshot
        </button>
      </div>
    );
  }

  const {
    header,
    safetyInformation,
    healthMeasurements,
    recentActivity,
    fullTimeline,
    dataQualityNotices,
    aiCacheStale,
  } = snapshot;

  const activeAi =
    aiSummaryOverride && aiSummaryOverride.patientId === header.patientId
      ? aiSummaryOverride
      : snapshot.aiSnapshot;

  const handleGenerateAi = async (forceRefresh: boolean) => {
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await generateDoctorAiSummary(header.patientId, '', forceRefresh);
      if (!res.success || !res.summary) {
        setAiError(
          res.error ||
            'Local AI service (Ollama) is unavailable. Original patient records remain fully accessible below.'
        );
      } else {
        setAiSummaryOverride(res.summary);
        await onSnapshotUpdated();
      }
    } catch (err: any) {
      setAiError(
        err.message ||
          'Failed to generate AI Clinical Snapshot. Original patient records remain accessible.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleCopySummary = () => {
    if (!activeAi) return;
    const s = activeAi.summary.sections;
    const text = s
      ? [
          `${activeAi.summary.aiGeneratedLabel}`,
          `Patient: ${header.patientName} (${header.patientId}) | Model: ${activeAi.modelUsed} | Generated: ${new Date(activeAi.createdAt).toLocaleString()}`,
          '',
          `1. Relevant Medical History:\n${s.relevantMedicalHistory}`,
          `2. Current Medications:\n${s.currentMedications}`,
          `3. Allergies and Adverse Reactions:\n${s.allergiesAndReactions}`,
          `4. Recent Health Information:\n${s.recentHealthInformation}`,
          `5. Relevant Recent Events:\n${s.relevantRecentEvents}`,
          `6. Information Requiring Clarification:\n${s.informationRequiringClarification}`,
        ].join('\n\n')
      : `${activeAi.summary.aiGeneratedLabel}\n\n${activeAi.summary.aiObservations}`;
    navigator.clipboard?.writeText(text);
    setCopiedAi(true);
    setTimeout(() => setCopiedAi(false), 2000);
  };

  const handleMarkReviewed = async () => {
    setReviewBusy(true);
    try {
      await markClinicalSnapshotReviewed(
        header.patientId,
        `Safety & clinical snapshot reviewed by ${doctor.name}`
      );
      await onSnapshotUpdated();
    } finally {
      setReviewBusy(false);
    }
  };

  const allergyState = safetyInformation.allergies;
  const allergyBoxTone =
    allergyState.status === 'recorded' || allergyState.status === 'recorded_unverified'
      ? 'bg-rose-50/80 border-rose-300'
      : allergyState.status === 'not_recorded' || allergyState.status === 'unverified_nkda'
      ? 'bg-amber-50 border-amber-300'
      : allergyState.status === 'withheld'
      ? 'bg-charcoal-50 border-charcoal-200'
      : 'bg-emerald-50/70 border-emerald-200';

  const rev = safetyInformation.reviewStatus;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* ============================================================ */}
      {/* 1. SNAPSHOT ORIENTATION BANNER / PATIENT HEADER META         */}
      {/* ============================================================ */}
      <div className="bg-white rounded-2xl border border-charcoal-100 p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-800 text-white text-[10px] font-bold uppercase tracking-wider">
              30-Second Clinical Snapshot
            </span>
            <span className="text-xs font-bold text-charcoal-900">
              {header.patientName}
            </span>
            <code className="text-[11px] font-mono bg-charcoal-100 px-1.5 py-0.5 rounded text-charcoal-700">
              {header.patientId}
            </code>
            {header.age !== undefined && header.age !== null && (
              <span className="text-xs text-charcoal-600">· Age {header.age}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-charcoal-600">
            <span>
              <strong>Consultation Status:</strong>{' '}
              {header.consultation
                ? `${header.consultation.status.toUpperCase()} (${header.consultation.date} · ${header.consultation.time})`
                : 'No consultation attached'}
            </span>
            <span>
              <strong>Record Access:</strong> {header.accessMode}
              {header.consentMeta?.expiresAt
                ? ` · Expires ${new Date(header.consentMeta.expiresAt).toLocaleDateString()}`
                : ''}
            </span>
            <span>
              <strong>Last Updated:</strong>{' '}
              {header.updatedAt ? new Date(header.updatedAt).toLocaleString() : 'Unknown'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border border-charcoal-200 hover:bg-charcoal-50 text-xs font-semibold text-charcoal-700 self-start md:self-center shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-700' : ''}`} />
          <span>Refresh Snapshot</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* 2. PROMINENT SAFETY INFORMATION SECTION                      */}
      {/* ============================================================ */}
      <section aria-labelledby="snapshot-safety-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="snapshot-safety-heading"
            className="text-xs font-bold uppercase tracking-wider text-charcoal-900 flex items-center space-x-2"
          >
            <ShieldAlert className="w-4 h-4 text-rose-700" />
            <span>Safety-Critical Information</span>
          </h2>
          <span className="text-[11px] text-charcoal-500">
            Click any card to inspect the underlying source record
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 2A: Allergies */}
          <div className={`rounded-2xl border p-4 shadow-xs flex flex-col justify-between space-y-3 ${allergyBoxTone}`}>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-charcoal-900 flex items-center space-x-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-700" />
                  <span>Allergies</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/90 border border-charcoal-200 text-[9px] font-bold uppercase text-charcoal-800">
                  {allergyState.status.replace('_', ' ')}
                </span>
              </div>

              {allergyState.status === 'withheld' ? (
                <p className="text-[11px] text-charcoal-600 flex items-center space-x-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Withheld by patient consent scope.</span>
                </p>
              ) : allergyState.status === 'not_recorded' ? (
                <p className="text-[11px] text-amber-950 font-semibold leading-relaxed">
                  Not recorded in Patient Vault. Do not assume absence of allergies — verify directly with patient.
                </p>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {allergyState.items.map((a) => (
                    <div key={a.id} className="p-2 rounded-xl bg-white/90 border border-rose-200/80 text-xs">
                      <div className="font-bold text-rose-950 flex items-center justify-between gap-1">
                        <span>{a.allergen}</span>
                        {a.severity && (
                          <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                            {a.severity}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-charcoal-700">
                        Reaction: {a.reaction || 'Not specified'}
                      </p>
                      <SourceMetaLine
                        source={a.source}
                        date={a.recordedDate}
                        verification={a.verificationStatus}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('overview')}
              className="text-[11px] font-bold text-emerald-900 hover:underline inline-flex items-center space-x-1 self-start"
            >
              <span>Inspect Allergy Records</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {/* Card 2B: Relevant Conditions */}
          <div className="bg-white rounded-2xl border border-charcoal-100 p-4 shadow-xs flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-charcoal-900 flex items-center space-x-1.5">
                  <HeartPulse className="w-4 h-4 text-emerald-700" />
                  <span>Relevant Conditions</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                  {safetyInformation.conditions.authorized
                    ? `${safetyInformation.conditions.activeCount} Active`
                    : 'Withheld'}
                </span>
              </div>

              {!safetyInformation.conditions.authorized ? (
                <p className="text-[11px] text-charcoal-500">Medical history not shared by patient.</p>
              ) : safetyInformation.conditions.items.length === 0 ? (
                <p className="text-[11px] text-charcoal-500">No conditions documented.</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {safetyInformation.conditions.items.map((c) => (
                    <div key={c.id} className="p-2 rounded-xl bg-charcoal-50 border border-charcoal-100 text-xs">
                      <div className="font-bold text-charcoal-900 flex items-center justify-between gap-1">
                        <span className="truncate">{c.name}</span>
                        <span
                          className={`text-[9px] uppercase px-1.5 py-0.5 rounded shrink-0 ${
                            c.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-charcoal-200 text-charcoal-700'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      <SourceMetaLine
                        source={c.source}
                        date={c.recordedDate || c.updatedAt}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('overview')}
              className="text-[11px] font-bold text-emerald-800 hover:underline inline-flex items-center space-x-1 self-start"
            >
              <span>Inspect Conditions &amp; History</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {/* Card 2C: Current Medications */}
          <div className="bg-white rounded-2xl border border-charcoal-100 p-4 shadow-xs flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-charcoal-900 flex items-center space-x-1.5">
                  <Pill className="w-4 h-4 text-emerald-700" />
                  <span>Current Medications</span>
                </span>
                {safetyInformation.medications.adherenceAuthorized &&
                  safetyInformation.medications.adherencePct !== null &&
                  safetyInformation.medications.adherencePct !== undefined && (
                    <span className="px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-800 text-[10px] font-bold">
                      {safetyInformation.medications.adherencePct}% Logs
                    </span>
                  )}
              </div>

              {!safetyInformation.medications.authorized ? (
                <p className="text-[11px] text-charcoal-500">Medication list not shared by patient.</p>
              ) : safetyInformation.medications.items.length === 0 ? (
                <p className="text-[11px] text-charcoal-500">No active medications recorded.</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {safetyInformation.medications.items.map((m) => (
                    <div key={m.id} className="p-2 rounded-xl bg-emerald-50/50 border border-emerald-200/80 text-xs">
                      <div className="font-bold text-charcoal-900 flex items-center justify-between gap-1">
                        <span>{m.name} ({m.dosageStrength})</span>
                        <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 shrink-0">
                          Current
                        </span>
                      </div>
                      <p className="text-[10px] text-charcoal-600">
                        {m.scheduleType.replace('_', ' ')}
                        {m.timeSlots?.length ? ` · ${m.timeSlots.join(', ')}` : ''}
                      </p>
                      <SourceMetaLine source="prescription" date={m.updatedAt || m.createdAt} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('meds')}
              className="text-[11px] font-bold text-emerald-800 hover:underline inline-flex items-center space-x-1 self-start"
            >
              <span>Inspect Regimen &amp; Adherence</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {/* Card 2D: Clinician Review Status */}
          <div className="bg-white rounded-2xl border border-charcoal-100 p-4 shadow-xs flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-charcoal-900 flex items-center space-x-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>Clinician Review Status</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                    rev.reviewed && !rev.staleSinceReview
                      ? 'bg-emerald-100 text-emerald-800'
                      : rev.staleSinceReview
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-charcoal-100 text-charcoal-700'
                  }`}
                >
                  {rev.reviewed
                    ? rev.staleSinceReview
                      ? 'Updated Since Review'
                      : 'Reviewed'
                    : 'Pending Review'}
                </span>
              </div>

              {rev.reviewed ? (
                <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200 text-[11px] space-y-1">
                  <p className="font-bold text-emerald-950 flex items-center space-x-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Reviewed by {rev.reviewedByDoctorName}</span>
                  </p>
                  {rev.reviewedAt && (
                    <p className="text-charcoal-600">
                      Timestamp: {new Date(rev.reviewedAt).toLocaleString()}
                    </p>
                  )}
                  {rev.staleSinceReview && (
                    <p className="text-amber-900 font-semibold">
                      Patient records changed after this review — re-confirm safety info.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-charcoal-600 leading-relaxed">
                  Safety information and authorized snapshot have not been marked reviewed by a clinician yet.
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={reviewBusy}
              onClick={handleMarkReviewed}
              className="w-full py-2 px-3 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-[11px] font-bold disabled:opacity-60"
            >
              {reviewBusy
                ? 'Recording Review...'
                : rev.reviewed && !rev.staleSinceReview
                ? 'Re-Confirm Safety Review'
                : 'Mark Safety Info Reviewed'}
            </button>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 3. AI CLINICAL SNAPSHOT CARD                                 */}
      {/* ============================================================ */}
      <section aria-labelledby="ai-snapshot-heading" className="bg-white rounded-2xl border-2 border-emerald-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-charcoal-100 pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="ai-snapshot-heading"
                className="text-sm font-bold text-charcoal-900 flex items-center space-x-1.5"
              >
                <Sparkles className="w-4 h-4 text-emerald-700" />
                <span>AI Clinical Snapshot (Local Ollama + Medical RAG)</span>
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-bold uppercase">
                AI-Generated · Not a Diagnosis or Doctor Note
              </span>
            </div>
            <p className="text-[11px] text-charcoal-500 mt-0.5">
              Synthesizes strictly authorized patient records locally without external cloud APIs. Cached per record &amp; consent state.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!activeAi ? (
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => handleGenerateAi(false)}
                className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center space-x-1.5 disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiBusy ? 'Generating...' : 'Generate Summary'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => handleGenerateAi(true)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold inline-flex items-center space-x-1 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${aiBusy ? 'animate-spin' : ''}`} />
                  <span>{aiBusy ? 'Refreshing...' : 'Refresh Summary'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSourceRefs(!showSourceRefs)}
                  className="px-3 py-1.5 rounded-xl border border-charcoal-200 hover:bg-charcoal-50 text-charcoal-700 text-[11px] font-semibold"
                >
                  {showSourceRefs ? 'Hide Source Records' : 'View Source Records'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGenDetails(!showGenDetails)}
                  className="px-3 py-1.5 rounded-xl border border-charcoal-200 hover:bg-charcoal-50 text-charcoal-700 text-[11px] font-semibold"
                >
                  {showGenDetails ? 'Hide Details' : 'Generation Details'}
                </button>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="px-3 py-1.5 rounded-xl border border-charcoal-200 hover:bg-charcoal-50 text-charcoal-700 text-[11px] font-semibold inline-flex items-center space-x-1"
                >
                  {copiedAi ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedAi ? 'Copied' : 'Copy Summary'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {aiCacheStale && activeAi && !aiSummaryOverride && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Patient records or sharing scope changed since this AI Clinical Snapshot was generated. Click <strong>Refresh Summary</strong> for an updated brief.
            </span>
          </div>
        )}

        {aiError && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
            <p className="font-bold">AI Summary Unavailable (Graceful Fallback Active)</p>
            <p className="text-[11px]">{aiError}</p>
            <p className="text-[11px] text-charcoal-600">
              All safety cards, measurements, activity events, and original documents remain accessible without blocking.
            </p>
          </div>
        )}

        {aiBusy && !activeAi && (
          <div className="space-y-2 animate-pulse py-3">
            <div className="h-4 bg-charcoal-100 rounded w-1/3" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="h-20 bg-charcoal-100 rounded-xl" />
              <div className="h-20 bg-charcoal-100 rounded-xl" />
            </div>
          </div>
        )}

        {!activeAi && !aiBusy && !aiError && (
          <div className="p-5 rounded-xl bg-charcoal-50 border border-charcoal-100 text-xs text-charcoal-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              No AI Clinical Snapshot cached for the current record state yet. Click <strong>Generate Summary</strong> to create a concise structured brief via local Ollama + RAG.
            </span>
          </div>
        )}

        {activeAi && (
          <div className="space-y-4">
            {showGenDetails && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2">
                <div><strong>Model:</strong> {activeAi.modelUsed}</div>
                <div><strong>Generated:</strong> {new Date(activeAi.createdAt).toLocaleString()}</div>
                <div><strong>Source Refs:</strong> {activeAi.sourceRefs?.length || 0} records</div>
                <div><strong>Context Hash:</strong> <code className="font-mono">{activeAi.contextHash?.slice(0, 12) || 'N/A'}</code></div>
              </div>
            )}

            {showSourceRefs && (
              <div className="p-3.5 rounded-xl bg-emerald-50/40 border border-emerald-200 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-900">
                  Authorized Source Records Referenced:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(activeAi.sourceRefs || []).length === 0 ? (
                    <span className="text-[11px] text-charcoal-500">No source links attached.</span>
                  ) : (
                    (activeAi.sourceRefs || []).map((ref, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onNavigateTab(ref.targetTab)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-950 inline-flex items-center space-x-1"
                      >
                        <span>{ref.label}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeAi.summary.sections ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {[
                  { title: '1. Relevant Medical History', body: activeAi.summary.sections.relevantMedicalHistory, tab: 'overview' as const },
                  { title: '2. Current Medications', body: activeAi.summary.sections.currentMedications, tab: 'meds' as const },
                  { title: '3. Allergies & Adverse Reactions', body: activeAi.summary.sections.allergiesAndReactions, tab: 'overview' as const },
                  { title: '4. Recent Health Information', body: activeAi.summary.sections.recentHealthInformation, tab: 'reports' as const },
                  { title: '5. Relevant Recent Events', body: activeAi.summary.sections.relevantRecentEvents, tab: 'consultations' as const },
                  { title: '6. Information Requiring Clarification', body: activeAi.summary.sections.informationRequiringClarification, tab: 'notes' as const },
                ].map((sec) => (
                  <div key={sec.title} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-2">
                    <div>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-900 mb-1">
                        {sec.title}
                      </h3>
                      <p className="text-xs text-charcoal-800 whitespace-pre-line leading-relaxed">
                        {sec.body}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab(sec.tab)}
                      className="text-[10px] font-bold text-emerald-800 hover:underline inline-flex items-center space-x-1 self-start"
                    >
                      <span>Open Source Records</span>
                      <ArrowUpRight className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs whitespace-pre-line text-charcoal-800">
                {activeAi.summary.aiObservations}
              </div>
            )}

            {activeAi.summary.medicalReferences?.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-bold text-charcoal-600 inline-flex items-center space-x-1">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-700" />
                  <span>RAG References:</span>
                </span>
                {activeAi.summary.medicalReferences.map((r, i) => (
                  <span key={i} className="px-2 py-0.5 rounded bg-charcoal-50 border border-charcoal-200 inline-flex items-center space-x-1">
                    <span>[{i + 1}] {r.title}</span>
                    {r.url && (
                      <a href={r.url} target="_blank" rel="noreferrer" className="text-emerald-800">
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ============================================================ */}
      {/* 4. CURRENT HEALTH STATUS MEASUREMENT CARDS                   */}
      {/* ============================================================ */}
      <section aria-labelledby="health-status-heading" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2
            id="health-status-heading"
            className="text-xs font-bold uppercase tracking-wider text-charcoal-900 flex items-center space-x-2"
          >
            <Activity className="w-4 h-4 text-emerald-700" />
            <span>Current Health Status (Latest Recorded Measurements)</span>
          </h2>
          {healthMeasurements.unavailableMetrics.length > 0 && (
            <span className="text-[11px] text-charcoal-500">
              Unavailable: {healthMeasurements.unavailableMetrics.join(', ')}
            </span>
          )}
        </div>

        {!healthMeasurements.authorized ? (
          <div className="p-4 rounded-2xl bg-white border border-charcoal-100 text-xs text-charcoal-500 flex items-center space-x-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Health measurements are withheld under current patient consent permissions.</span>
          </div>
        ) : healthMeasurements.cards.length === 0 ? (
          <div className="p-4 rounded-2xl bg-white border border-charcoal-100 text-xs text-charcoal-500">
            No physiological or activity measurements are currently recorded for this patient.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {healthMeasurements.cards.map((m) => (
              <div
                key={m.key}
                className="bg-white rounded-2xl border border-charcoal-100 p-4 shadow-xs flex flex-col justify-between space-y-2.5"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-charcoal-500">
                    {m.label}
                  </span>
                  <div className="mt-1 flex items-baseline space-x-1.5">
                    <span className="text-2xl font-extrabold text-charcoal-900">{m.value}</span>
                    <span className="text-xs font-semibold text-charcoal-600">{m.unit}</span>
                  </div>
                  {m.context && (
                    <p className="text-[11px] text-charcoal-600 capitalize">{m.context}</p>
                  )}
                  <p className="text-[10px] text-charcoal-500 mt-1">
                    {m.measuredAt ? new Date(m.measuredAt).toLocaleString() : 'Date not recorded'}
                  </p>
                  <SourceMetaLine source={m.source} verification={m.verificationStatus} />
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateTab(m.targetTab)}
                  className="text-[11px] font-bold text-emerald-800 hover:underline inline-flex items-center space-x-1 self-start"
                >
                  <span>Measurement History</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ============================================================ */}
      {/* 5. RECENT CLINICAL ACTIVITY + 6. MISSING & OUTDATED INFO     */}
      {/* ============================================================ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Clinical Activity (5-8 newest events) */}
        <section
          aria-labelledby="recent-activity-heading"
          className="lg:col-span-7 bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between border-b border-charcoal-100 pb-2.5">
            <h2
              id="recent-activity-heading"
              className="text-xs font-bold uppercase tracking-wider text-charcoal-900 flex items-center space-x-2"
            >
              <History className="w-4 h-4 text-emerald-700" />
              <span>Recent Clinical Activity (Latest {recentActivity.length})</span>
            </h2>
            {fullTimeline.length > 0 && (
              <button
                type="button"
                onClick={() => setFullTimelineOpen(true)}
                className="text-[11px] font-bold text-emerald-800 hover:underline"
              >
                View Full Timeline ({fullTimeline.length}) &rarr;
              </button>
            )}
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-xs text-charcoal-400 py-6 text-center">
              No authorized clinical activity events available.
            </p>
          ) : (
            <div className="divide-y divide-charcoal-100">
              {recentActivity.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-charcoal-900">{ev.title}</p>
                    <p className="text-[11px] text-charcoal-600 line-clamp-2">{ev.details}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-charcoal-500">
                      <span>{ev.timestamp ? new Date(ev.timestamp).toLocaleString() : 'Unknown time'}</span>
                      <span>· Source: {ev.source}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab(ev.targetTab)}
                    className="px-2.5 py-1 rounded-lg border border-charcoal-200 hover:bg-emerald-50 text-[10px] font-bold text-emerald-900 shrink-0"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Missing, Conflicting & Outdated Information (Data Quality) */}
        <section
          aria-labelledby="data-quality-heading"
          className="lg:col-span-5 bg-white rounded-2xl border border-charcoal-100 p-5 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between border-b border-charcoal-100 pb-2.5">
            <h2
              id="data-quality-heading"
              className="text-xs font-bold uppercase tracking-wider text-charcoal-900 flex items-center space-x-2"
            >
              <FileWarning className="w-4 h-4 text-amber-700" />
              <span>Information Requiring Review ({dataQualityNotices.length})</span>
            </h2>
            <span className="text-[10px] text-charcoal-500">Record-Quality Notices</span>
          </div>

          {dataQualityNotices.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>All authorized record categories have verified metadata and source attribution.</span>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {dataQualityNotices.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                    n.severity === 'attention'
                      ? 'bg-amber-50/80 border-amber-200'
                      : 'bg-charcoal-50 border-charcoal-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-charcoal-900 flex items-center space-x-1.5">
                      <Info className={`w-3.5 h-3.5 shrink-0 ${n.severity === 'attention' ? 'text-amber-700' : 'text-charcoal-600'}`} />
                      <span>{n.title}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateTab(n.targetTab)}
                      className="text-[10px] font-bold text-emerald-800 hover:underline shrink-0"
                    >
                      Review &rarr;
                    </button>
                  </div>
                  <p className="text-[11px] text-charcoal-700 leading-normal">{n.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* FULL CHRONOLOGICAL TIMELINE MODAL */}
      {fullTimelineOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/70 backdrop-blur-xs">
          <div className="bg-white w-full max-w-2xl rounded-3xl border border-charcoal-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-charcoal-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-charcoal-900">
                  Full Authorized Patient Timeline ({fullTimeline.length} Events)
                </h3>
                <p className="text-[11px] text-charcoal-500">
                  {header.patientName} ({header.patientId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFullTimelineOpen(false)}
                className="p-1.5 rounded-lg text-charcoal-500 hover:bg-charcoal-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto divide-y divide-charcoal-100">
              {fullTimeline.map((ev) => (
                <div key={ev.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-charcoal-900">{ev.title}</p>
                    <p className="text-[11px] text-charcoal-600">{ev.details}</p>
                    <p className="text-[10px] text-charcoal-500">
                      {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : 'Unknown time'} · Source: {ev.source} · {ev.verificationStatus}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFullTimelineOpen(false);
                      onNavigateTab(ev.targetTab);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-800 text-white text-[10px] font-bold shrink-0"
                  >
                    Open Record
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
