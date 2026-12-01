import {
  AuthorizedPatientDetail,
  AuthorizedPatientSummary,
  ClinicalSnapshotPayload,
  DoctorAiSummaryRecord,
  DoctorAuditLogItem,
  DoctorClinicalNote,
  DoctorConsultationItem,
  DoctorDashboardData,
  VerifiedDoctorProfile,
} from '../types';

const STORAGE_DOCTOR_TOKEN = 'hv_doctor_session_token';
const STORAGE_DOCTOR_PROFILE = 'hv_doctor_profile';

export function getStoredDoctorToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_DOCTOR_TOKEN);
  } catch {
    return null;
  }
}

export function getStoredDoctorProfile(): VerifiedDoctorProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_DOCTOR_PROFILE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function storeDoctorSession(token: string, doctor: VerifiedDoctorProfile): void {
  try {
    localStorage.setItem(STORAGE_DOCTOR_TOKEN, token);
    localStorage.setItem(STORAGE_DOCTOR_PROFILE, JSON.stringify(doctor));
  } catch {
    // Ignore storage error
  }
}

export function clearDoctorSession(): void {
  try {
    localStorage.removeItem(STORAGE_DOCTOR_TOKEN);
    localStorage.removeItem(STORAGE_DOCTOR_PROFILE);
  } catch {
    // Ignore storage error
  }
}

async function doctorFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredDoctorToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      clearDoctorSession();
    }
    throw new Error(data.detail || `Request failed (HTTP ${res.status})`);
  }
  return data as T;
}

export async function fetchDoctorDirectory(): Promise<VerifiedDoctorProfile[]> {
  const res = await fetch('/api/doctor/directory');
  if (!res.ok) return [];
  const data = await res.json();
  return data.doctors || [];
}

export async function loginDoctor(
  email: string,
  password: string
): Promise<{ token: string; doctor: VerifiedDoctorProfile; expiresAt: string }> {
  const res = await doctorFetch<{
    success: boolean;
    token: string;
    doctor: VerifiedDoctorProfile;
    expiresAt: string;
  }>('/api/doctor/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  storeDoctorSession(res.token, res.doctor);
  return res;
}

export async function verifyDoctorSession(): Promise<VerifiedDoctorProfile | null> {
  const token = getStoredDoctorToken();
  if (!token) return null;
  try {
    const res = await doctorFetch<{ authenticated: boolean; doctor: VerifiedDoctorProfile }>(
      '/api/doctor/auth/me'
    );
    if (res.authenticated && res.doctor) {
      storeDoctorSession(token, res.doctor);
      return res.doctor;
    }
    clearDoctorSession();
    return null;
  } catch {
    clearDoctorSession();
    return null;
  }
}

export async function logoutDoctor(): Promise<void> {
  try {
    await doctorFetch('/api/doctor/auth/logout', { method: 'POST' });
  } catch {
    // Ignore logout errors
  } finally {
    clearDoctorSession();
  }
}

export async function fetchDoctorDashboard(): Promise<DoctorDashboardData> {
  return doctorFetch<DoctorDashboardData>('/api/doctor/dashboard');
}

export async function fetchAuthorizedPatients(): Promise<AuthorizedPatientSummary[]> {
  const res = await doctorFetch<{ patients: AuthorizedPatientSummary[] }>('/api/doctor/patients');
  return res.patients || [];
}

export async function fetchAuthorizedPatientDetail(patientId: string): Promise<AuthorizedPatientDetail> {
  return doctorFetch<AuthorizedPatientDetail>(`/api/doctor/patients/${encodeURIComponent(patientId)}`);
}

export async function fetchClinicalSnapshot(patientId: string): Promise<ClinicalSnapshotPayload> {
  return doctorFetch<ClinicalSnapshotPayload>(`/api/doctor/patients/${encodeURIComponent(patientId)}/snapshot`);
}

export async function markClinicalSnapshotReviewed(
  patientId: string,
  reviewNotes?: string
): Promise<{ success: boolean; review: { id: string; doctorName: string; reviewedAt: string; reviewedSnapshotHash: string } }> {
  return doctorFetch(`/api/doctor/patients/${encodeURIComponent(patientId)}/review`, {
    method: 'POST',
    body: JSON.stringify({ reviewNotes }),
  });
}

export async function generateDoctorAiSummary(
  patientId: string,
  focusQuery = '',
  forceRefresh = false
): Promise<{ success: boolean; fromCache?: boolean; summary?: DoctorAiSummaryRecord; error?: string; citations?: any[] }> {
  return doctorFetch(`/api/doctor/patients/${encodeURIComponent(patientId)}/ai-summary`, {
    method: 'POST',
    body: JSON.stringify({ focusQuery, forceRefresh }),
  });
}

export async function correctDoctorAiSummary(
  summaryId: string,
  doctorCorrection: string
): Promise<{ success: boolean; correctedAt: string }> {
  return doctorFetch(`/api/doctor/ai-summaries/${encodeURIComponent(summaryId)}`, {
    method: 'PUT',
    body: JSON.stringify({ doctorCorrection }),
  });
}

export async function addDoctorClinicalNote(
  patientId: string,
  note: {
    consultationId?: string;
    noteType: string;
    title: string;
    content: string;
    confirmedDiagnosis?: string;
    treatmentPlan?: string;
    followUpInstructions?: string;
    reportTitle?: string;
    reportSummary?: string;
  }
): Promise<{ success: boolean; note: DoctorClinicalNote }> {
  return doctorFetch(`/api/doctor/patients/${encodeURIComponent(patientId)}/notes`, {
    method: 'POST',
    body: JSON.stringify(note),
  });
}

export async function fetchDoctorConsultations(): Promise<DoctorConsultationItem[]> {
  const res = await doctorFetch<{ consultations: DoctorConsultationItem[] }>('/api/doctor/consultations');
  return res.consultations || [];
}

export async function updateDoctorConsultation(
  consultationId: string,
  payload: { status: string; doctorNotes?: string; followUpNotes?: string }
): Promise<{ success: boolean; status: string }> {
  return doctorFetch(`/api/doctor/consultations/${encodeURIComponent(consultationId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function scanDoctorPatientNfc(payload: {
  nfcTagId: string;
  emergencyOverride?: boolean;
  emergencyReason?: string;
}): Promise<{
  success: boolean;
  accessMode: string;
  emergencyExpiresAt?: string;
  patient: AuthorizedPatientDetail;
}> {
  return doctorFetch('/api/doctor/nfc/access', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchDoctorAuditLogs(): Promise<DoctorAuditLogItem[]> {
  const res = await doctorFetch<{ logs: DoctorAuditLogItem[] }>('/api/doctor/audit-logs');
  return res.logs || [];
}

/* ================================================================== */
/* Patient-Side Record Sharing & NFC Card Sync Helpers                */
/* ================================================================== */

export async function syncPatientVaultForSharing(payload: {
  patientId: string;
  patientName: string;
  patientNfcUid?: string;
  profile: Record<string, any>;
  records: Record<string, any>;
}): Promise<{ success: boolean; patientNfcUid: string }> {
  const res = await fetch('/api/patient/vault/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to sync patient vault');
  return res.json();
}

export async function grantDoctorSharingConsent(payload: {
  id?: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName?: string;
  consultationId?: string;
  shareMedications: boolean;
  shareMedicalHistory: boolean;
  shareReports: boolean;
  shareVitals: boolean;
  shareSymptoms: boolean;
  shareRecentLogs: boolean;
  shareHealthInsights: boolean;
  shareAiConversations?: boolean;
  expiresInDays?: number;
  expiresAt?: string;
}): Promise<{ success: boolean; consentId: string; expiresAt?: string }> {
  const res = await fetch('/api/patient/consents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to grant consent');
  return res.json();
}

export async function revokeDoctorSharingConsent(
  consentId: string,
  patientId?: string
): Promise<void> {
  const qs = patientId ? `?patientId=${encodeURIComponent(patientId)}` : '';
  await fetch(`/api/patient/consents/${encodeURIComponent(consentId)}/revoke${qs}`, {
    method: 'POST',
  });
}

export async function linkPatientEmergencyNfcCard(
  patientId: string,
  patientName: string,
  patientNfcUid: string
): Promise<{ success: boolean; patientNfcUid: string }> {
  const res = await fetch('/api/patient/nfc-card', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ patientId, patientName, patientNfcUid }),
  });
  if (!res.ok) throw new Error('Failed to link patient NFC card');
  return res.json();
}

export async function fetchPatientDoctorActivity(patientId: string): Promise<{
  patientNfcUid: string | null;
  consents: any[];
  clinicalNotes: any[];
  consultations: any[];
  auditLogs: any[];
} | null> {
  try {
    const res = await fetch(`/api/patient/overview/${encodeURIComponent(patientId)}`);
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}
