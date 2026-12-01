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
  PersistedChatMessage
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
      chatHistory: 'id',
      appKv: 'key'
    });
  }
}

export const db = new HealthVaultDB();
