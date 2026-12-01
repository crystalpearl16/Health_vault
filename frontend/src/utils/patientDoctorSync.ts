import {
  AiConversationEntry,
  DoctorConsentScope,
} from '../types';
import {
  DemoProfileType,
  ExistingPatientBundle,
  getExistingPatientBundle,
} from '../db/demoData';
import {
  grantDoctorSharingConsent,
  syncPatientVaultForSharing,
} from './doctorApi';
import { getAuthHeaders } from './vaultApi';

export async function syncBundleToPatientVault(bundle: ExistingPatientBundle): Promise<{
  success: boolean;
  patientNfcUid: string;
}> {
  const uid = bundle.user.id;
  // Privacy safeguard: only transmit AI chat messages that the patient explicitly marked sharedWithDoctor
  const sharedChats: AiConversationEntry[] = (bundle.aiConversations || []).filter(
    (m) => m.userId === uid && m.sharedWithDoctor === true
  );

  return syncPatientVaultForSharing({
    patientId: uid,
    patientName: bundle.user.fullName,
    profile: bundle.user,
    records: {
      conditions: bundle.conditions.filter((r) => r.userId === uid),
      surgeries: bundle.surgeries.filter((r) => r.userId === uid),
      medications: bundle.medications,
      medicationHistory: bundle.medicationHistory.filter((r) => r.userId === uid),
      doseEvents: bundle.doseEvents,
      allergies: bundle.allergies.filter((r) => r.userId === uid),
      familyHistory: bundle.familyHistory.filter((r) => r.userId === uid),
      reports: bundle.reports.filter((r) => r.userId === uid),
      bloodPressureReadings: bundle.bloodPressureReadings.filter((r) => r.userId === uid),
      glucoseReadings: bundle.glucoseReadings.filter((r) => r.userId === uid),
      heartRateReadings: bundle.heartRateReadings.filter((r) => r.userId === uid),
      activityRecords: bundle.activityRecords.filter((r) => r.userId === uid),
      dailyIssues: bundle.dailyIssues,
      aiConversations: sharedChats,
    },
  });
}

export interface DemoAuthorizationOptions {
  doctorId: string;
  doctorName: string;
  scope: DoctorConsentScope;
  expiresInDays?: number;
}

/**
 * Executes the authentic patient-side authorization flow for an existing HealthVault
 * patient profile (Green = Ananya Sharma user-ananya-01, Red = Vikram Mehta user-vikram-02):
 *   1. Reads their actual Patient Portal records (live Dexie / cached edits / base profile).
 *   2. Books/links their consultation in FastAPI SQLite (`consultations`).
 *   3. Syncs their canonical vault (`patient_records_vault`).
 *   4. Grants consultation-linked, scoped, expiring consent (`patient_consents`).
 */
export async function authorizeExistingPatientForDoctor(
  profileType: DemoProfileType,
  options: DemoAuthorizationOptions
): Promise<{
  patientId: string;
  patientName: string;
  consultationId: string;
  consentId: string;
  expiresAt?: string;
}> {
  const bundle = await getExistingPatientBundle(profileType);
  const existingConsult = bundle.consultations.find((c) => c.clinicianId === options.doctorId) ||
    bundle.consultations[0];

  const consultationId = existingConsult?.id || `consult-${profileType}-${options.doctorId}`;
  const bookingPayload = existingConsult
    ? {
        ...existingConsult,
        clinicianId: options.doctorId,
        clinicianName: options.doctorName,
        patientId: bundle.user.id,
        patientName: bundle.user.fullName,
      }
    : {
        id: consultationId,
        clinicianId: options.doctorId,
        clinicianName: options.doctorName,
        specialty: 'Internal Medicine & Preventative Care',
        date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
        time: '10:00 AM',
        status: 'confirmed',
        notes: 'Existing Patient Portal consultation review',
        bookedAt: new Date().toISOString(),
        patientId: bundle.user.id,
        patientName: bundle.user.fullName,
      };

  const bookRes = await fetch('/api/consultations/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(bookingPayload),
  });
  if (!bookRes.ok) {
    throw new Error(`Failed to link consultation for ${bundle.user.fullName}`);
  }

  await syncBundleToPatientVault(bundle);

  const consentId = `consent-${bundle.user.id}-${options.doctorId}`;
  const consentRes = await grantDoctorSharingConsent({
    id: consentId,
    patientId: bundle.user.id,
    patientName: bundle.user.fullName,
    doctorId: options.doctorId,
    doctorName: options.doctorName,
    consultationId,
    shareMedications: options.scope.shareMedications,
    shareMedicalHistory: options.scope.shareMedicalHistory,
    shareReports: options.scope.shareReports,
    shareVitals: options.scope.shareVitals,
    shareSymptoms: options.scope.shareSymptoms,
    shareRecentLogs: options.scope.shareRecentLogs,
    shareHealthInsights: options.scope.shareHealthInsights,
    shareAiConversations: Boolean(options.scope.shareAiConversations),
    expiresInDays: options.expiresInDays ?? 30,
  });

  return {
    patientId: bundle.user.id,
    patientName: bundle.user.fullName,
    consultationId,
    consentId: consentRes.consentId,
    expiresAt: consentRes.expiresAt,
  };
}
