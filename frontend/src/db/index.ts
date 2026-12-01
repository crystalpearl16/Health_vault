import Dexie, { Table } from 'dexie';
import {
  UserProfile,
  Medication,
  DoseEvent,
  CaregiverConfig,
  EscalationEvent,
  ConsultationBooking,
  RecordSharingConsent,
  StockAdjustment,
  DailyIssueLog,
  PersistedChatMessage,
  MedicalConditionRecord,
  SurgeryRecord,
  MedicationHistoryRecord,
  AllergyRecord,
  FamilyHistoryRecord,
  UploadedReportRecord,
  BloodPressureRecord,
  GlucoseRecord,
  HeartRateRecord,
  ActivityRecord,
  AiConversationEntry
} from '../types';

export interface AppKvRecord {
  key: string;
  value: any;
}

export class HealthVaultDB extends Dexie {
  userProfile!: Table<UserProfile, string>;
  medications!: Table<Medication, string>;
  doseEvents!: Table<DoseEvent, string>;
  caregiver!: Table<CaregiverConfig, string>;
  escalationEvents!: Table<EscalationEvent, string>;
  consultations!: Table<ConsultationBooking, string>;
  recordSharingConsents!: Table<RecordSharingConsent, string>;
  stockAdjustments!: Table<StockAdjustment, string>;
  dailyIssues!: Table<DailyIssueLog, string>;
  chatHistory!: Table<PersistedChatMessage, string>;
  appKv!: Table<AppKvRecord, string>;

  // Personal Medical History & Vitals (strictly partitioned by userId)
  medicalConditions!: Table<MedicalConditionRecord, string>;
  surgeries!: Table<SurgeryRecord, string>;
  medicationHistory!: Table<MedicationHistoryRecord, string>;
  allergies!: Table<AllergyRecord, string>;
  familyHistory!: Table<FamilyHistoryRecord, string>;
  uploadedReports!: Table<UploadedReportRecord, string>;
  bloodPressureReadings!: Table<BloodPressureRecord, string>;
  glucoseReadings!: Table<GlucoseRecord, string>;
  heartRateReadings!: Table<HeartRateRecord, string>;
  activityRecords!: Table<ActivityRecord, string>;
  aiConversations!: Table<AiConversationEntry, string>;

  constructor() {
    super('HealthVaultDB');
    this.version(1).stores({
      userProfile: 'id',
      medications: 'id, name, nfcTagId, scheduleType',
      doseEvents: 'id, medicationId, scheduledTime, loggedAt, doseStatus',
      caregiver: 'id',
      escalationEvents: 'id, medicationId, status, scheduledTime',
      consultations: 'id, clinicianId, date, status',
      recordSharingConsents: 'id, recipientName, grantedAt',
      stockAdjustments: 'id, medicationId, timestamp'
    });
    this.version(2).stores({
      dailyIssues: 'id, symptom, severity, loggedAt'
    });
    this.version(3).stores({
      medicalConditions: 'id, userId, status, recordedDate',
      surgeries: 'id, userId, date, recordedDate',
      medicationHistory: 'id, userId, status, recordedDate',
      allergies: 'id, userId, allergen, severity',
      familyHistory: 'id, userId, relation, recordedDate',
      uploadedReports: 'id, userId, reportDate, recordedDate',
      bloodPressureReadings: 'id, userId, measuredAt',
      glucoseReadings: 'id, userId, measuredAt',
      heartRateReadings: 'id, userId, measuredAt',
      activityRecords: 'id, userId, recordedDate',
    });
    this.version(4).stores({
      aiConversations: 'id, userId, timestamp, sharedWithDoctor',
    });
    this.version(5).stores({
      chatHistory: 'id',
      appKv: 'key',
    });
  }
}

export const db = new HealthVaultDB();
