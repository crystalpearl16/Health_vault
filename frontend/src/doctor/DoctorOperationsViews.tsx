import React, { useState } from 'react';
import {
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  Radio,
  ShieldAlert,
  ShieldCheck,
  FileText,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import {
  AuthorizedPatientDetail,
  DoctorAuditLogItem,
  DoctorConsultationItem,
} from '../types';
import { isWebNfcSupported } from '../utils/nfc';
import { scanDoctorPatientNfc, updateDoctorConsultation } from '../utils/doctorApi';

/* ================================================================== */
/* 1. CONSULTATION MANAGEMENT VIEW                                    */
/* ================================================================== */

interface DoctorConsultationsViewProps {
  consultations: DoctorConsultationItem[];
  onRefresh: () => Promise<void>;
  onOpenPatient: (patientId: string) => void;
}

export const DoctorConsultationsView: React.FC<DoctorConsultationsViewProps> = ({
  consultations,
  onRefresh,
  onOpenPatient,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [docNotes, setDocNotes] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleStatusUpdate = async (id: string, status: string) => {
    setBusyId(id);
    try {
      await updateDoctorConsultation(id, {
        status,
        doctorNotes: editingId === id && docNotes.trim() ? docNotes.trim() : undefined,
        followUpNotes: editingId === id && followUp.trim() ? followUp.trim() : undefined,
      });
      setEditingId(null);
      setDocNotes('');
      setFollowUp('');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
          Consultation Management
        </h1>
        <p className="text-xs text-charcoal-500">
          Review requests, accept or reject bookings, inspect authorized patient records, and record follow-up instructions.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-charcoal-100 shadow-xs overflow-hidden">
        {consultations.length === 0 ? (
          <div className="p-10 text-center text-xs text-charcoal-500">
            No consultation bookings assigned to you yet.
          </div>
        ) : (
          <div className="divide-y divide-charcoal-100">
            {consultations.map((c) => (
              <div key={c.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="text-sm font-bold text-charcoal-900">{c.patientName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          c.status === 'confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : c.status === 'completed'
                            ? 'bg-sky-100 text-sky-800'
                            : c.status === 'rejected' || c.status === 'cancelled'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="flex items-center space-x-3 text-xs text-charcoal-500 mt-1">
                      <span className="inline-flex items-center space-x-1">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{c.date}</span>
                      </span>
                      <span className="inline-flex items-center space-x-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{c.time}</span>
                      </span>
                    </div>
                    {c.notes && (
                      <p className="text-xs text-charcoal-700 mt-2 bg-charcoal-50 p-2.5 rounded-xl border border-charcoal-100">
                        <strong>Patient Reason:</strong> {c.notes}
                      </p>
                    )}
                    {(c.doctorNotes || c.followUpNotes) && (
                      <div className="text-xs text-emerald-950 mt-2 bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200 space-y-1">
                        {c.doctorNotes && <p><strong>Clinician Notes:</strong> {c.doctorNotes}</p>}
                        {c.followUpNotes && <p><strong>Follow-Up:</strong> {c.followUpNotes}</p>}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {c.authorized && c.patientId && (
                      <button
                        type="button"
                        onClick={() => onOpenPatient(c.patientId!)}
                        className="px-3 py-1.5 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-xs font-semibold inline-flex items-center space-x-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>View Patient</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleStatusUpdate(c.id, 'confirmed')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center space-x-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleStatusUpdate(c.id, 'completed')}
                      className="px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold"
                    >
                      Complete
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleStatusUpdate(c.id, 'rejected')}
                      className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center space-x-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(editingId === c.id ? null : c.id);
                        setDocNotes(c.doctorNotes || '');
                        setFollowUp(c.followUpNotes || '');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-charcoal-200 text-charcoal-700 hover:bg-charcoal-50 text-xs font-semibold"
                    >
                      Add Notes / Follow-up
                    </button>
                  </div>
                </div>

                {editingId === c.id && (
                  <div className="p-4 rounded-xl bg-charcoal-50 border border-charcoal-200 space-y-2.5">
                    <textarea
                      rows={2}
                      value={docNotes}
                      onChange={(e) => setDocNotes(e.target.value)}
                      placeholder="Consultation observations & summary..."
                      className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                    />
                    <input
                      type="text"
                      value={followUp}
                      onChange={(e) => setFollowUp(e.target.value)}
                      placeholder="Follow-up requirements (e.g. Repeat HbA1c in 3 months)"
                      className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs"
                    />
                    <div className="flex justify-end space-x-2">
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(c.id, c.status)}
                        className="px-4 py-1.5 rounded-xl bg-emerald-800 text-white text-xs font-bold"
                      >
                        Save Notes
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ================================================================== */
/* 2. DOCTOR NFC CARD READER & EMERGENCY BREAK-GLASS                  */
/* ================================================================== */

interface DoctorNfcViewProps {
  onPatientLoaded: (patient: AuthorizedPatientDetail) => void;
}

export const DoctorNfcView: React.FC<DoctorNfcViewProps> = ({ onPatientLoaded }) => {
  const [nfcUid, setNfcUid] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [requiresEmergency, setRequiresEmergency] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const hasWebNfc = isWebNfcSupported();

  const handleLookup = async (override = false, tagOverride?: string) => {
    const tag = (tagOverride ?? nfcUid).trim();
    if (!tag) return;
    setStatusMsg(null);
    try {
      const res = await scanDoctorPatientNfc({
        nfcTagId: tag,
        emergencyOverride: override,
        emergencyReason: override ? emergencyReason : undefined,
      });
      setRequiresEmergency(false);
      setEmergencyReason('');
      onPatientLoaded(res.patient);
    } catch (err: any) {
      const msg = err.message || 'NFC access denied.';
      setStatusMsg(msg);
      if (msg.toLowerCase().includes('break-glass') || msg.toLowerCase().includes('not authorized')) {
        setRequiresEmergency(true);
      }
    }
  };

  const handleHardwareScan = async () => {
    if (!hasWebNfc) return;
    setIsScanning(true);
    setStatusMsg('Hold patient HealthVault NFC card near reader...');
    try {
      const ndef = new (window as any).NDEFReader();
      await ndef.scan();
      ndef.onreading = async (evt: any) => {
        setIsScanning(false);
        const serial = evt.serialNumber || '';
        let payloadUid = serial;
        if (evt.message?.records?.length) {
          const dec = new TextDecoder();
          for (const rec of evt.message.records) {
            try {
              const txt = dec.decode(rec.data);
              if (txt) {
                payloadUid = txt.replace('urn:healthvault:tag:', '').trim();
                break;
              }
            } catch {
              // ignore
            }
          }
        }
        if (payloadUid) {
          setNfcUid(payloadUid);
          await handleLookup(false, payloadUid);
        }
      };
    } catch (err: any) {
      setIsScanning(false);
      setStatusMsg(err.message || 'Web NFC unavailable');
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-2xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
          Authorized Doctor NFC Card Reader
        </h1>
        <p className="text-xs text-charcoal-500">
          Scan a patient&apos;s HealthVault NFC card. Requires verified clinician session; unauthorized cards trigger audited emergency break-glass verification.
        </p>
      </div>

      <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start space-x-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <p>
          <strong>Zero-Trust NFC Access:</strong> The NFC reader alone never grants clinician identity. Your verified Bearer token is checked against the patient&apos;s authorization rules and every scan is logged.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-charcoal-100 p-6 shadow-xs space-y-4">
        {hasWebNfc && (
          <button
            type="button"
            onClick={handleHardwareScan}
            disabled={isScanning}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center justify-center space-x-2"
          >
            <Radio className="w-4 h-4" />
            <span>{isScanning ? 'Listening for Patient NFC Card...' : 'Scan Physical Patient NFC Card'}</span>
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLookup(false);
          }}
          className="space-y-3"
        >
          <label className="block text-xs font-semibold text-charcoal-700">
            Patient Emergency NFC Card UID
          </label>
          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={nfcUid}
              onChange={(e) => setNfcUid(e.target.value)}
              placeholder="e.g. HV-CARD-NYA-01 or card hardware UID"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-charcoal-200 text-xs font-mono"
              required
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-xs font-bold"
            >
              Verify &amp; Open
            </button>
          </div>
        </form>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <span>{statusMsg}</span>
          </div>
        )}

        {requiresEmergency && (
          <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-3">
            <div className="flex items-center space-x-2 text-amber-950 font-bold text-xs">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              <span>Restricted Emergency Break-Glass Access (Audited, 2-Hour Window)</span>
            </div>
            <p className="text-[11px] text-amber-900 leading-relaxed">
              This patient has not granted standing consent to your account. Emergency override grants restricted access ONLY to critical safety info (allergies, active conditions, current medications, emergency contact) and records your reason in the patient&apos;s audit trail.
            </p>
            <textarea
              rows={2}
              value={emergencyReason}
              onChange={(e) => setEmergencyReason(e.target.value)}
              placeholder="Mandatory clinical justification (minimum 10 characters)..."
              className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs"
            />
            <button
              type="button"
              onClick={() => handleLookup(true)}
              className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold"
            >
              Execute Audited Emergency Access
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ================================================================== */
/* 3. DOCTOR AUDIT LOG VIEW                                           */
/* ================================================================== */

export const DoctorAuditView: React.FC<{ logs: DoctorAuditLogItem[] }> = ({ logs }) => {
  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
          Clinician Access &amp; Security Audit Log
        </h1>
        <p className="text-xs text-charcoal-500">
          Immutable log of authentication events, patient record views, AI summary generations, clinical notes, and NFC access.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-charcoal-100 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-charcoal-50 border-b border-charcoal-100 text-[11px] uppercase text-charcoal-500">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4">Patient ID</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-charcoal-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-charcoal-400">
                    No audit entries yet.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-charcoal-50/50">
                    <td className="py-2.5 px-4 whitespace-nowrap text-charcoal-500">
                      {new Date(l.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-charcoal-900">
                      <span className="inline-flex items-center space-x-1">
                        <FileText className="w-3 h-3 text-emerald-700" />
                        <span>{l.action}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          l.accessMode.includes('denied')
                            ? 'bg-rose-100 text-rose-800'
                            : l.accessMode.includes('emergency')
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {l.accessMode}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-charcoal-600">
                      {l.patientId || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-charcoal-600">{l.details || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
