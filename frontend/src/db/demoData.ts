import { db } from './index';
import {
  Medication,
  UserProfile,
  CaregiverConfig,
  DoseEvent,
  ConsultationBooking,
  RecordSharingConsent,
  DailyIssueLog,
  EscalationEvent,
  BiometricTelemetry,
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
  AiConversationEntry,
} from '../types';

export type DemoProfileType = 'green' | 'red';

/* ================================================================== */
/* DEMO SET 1: GREEN PROFILE — Ananya Sharma (Takes meds on time)     */
/* ================================================================== */

export const SAMPLE_USER: UserProfile = {
  id: 'user-ananya-01',
  fullName: 'Ananya Sharma',
  age: 32,
  emergencyContact: 'Rohan Sharma (+1 555-234-5678)',
  profilePhoto: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
  createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
  onboarded: true,
  demoProfileType: 'green',
  aiHistoryConsent: true,
  aiHistoryConsentUpdatedAt: new Date(Date.now() - 7 * 86400000).toISOString(),
};

export const SAMPLE_CAREGIVER: CaregiverConfig = {
  id: 'caregiver-rohan-01',
  name: 'Rohan Sharma',
  phone: '+1 (555) 234-5678',
  escalationEnabled: true,
  quietStart: '22:00',
  quietEnd: '07:00',
  autoCallEnabled: true,
  autoCallDelayMinutes: 5,
  consentGrantedAt: new Date(Date.now() - 14 * 86400000).toISOString(),
};

export const SAMPLE_MEDICATIONS: Medication[] = [
  {
    id: 'med-vit-d',
    name: 'Vitamin D3',
    dosageStrength: '2000 IU',
    dosageInstructions: 'Take 1 capsule in the morning with water after breakfast',
    scheduleType: 'daily',
    timeSlots: ['09:00'],
    currentStock: 24,
    expectedDailyConsumption: 1,
    notes: 'Prescribed for seasonal vitamin deficiency. Keep in cool dry place.',
    nfcTagId: '7f9c2d18-3e4a-4b91-9c60-a1b2c3d4e5f1',
    isPRN: false,
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'med-b',
    name: 'Medicine B (Metformin)',
    dosageStrength: '500 mg',
    dosageInstructions: 'Take 1 tablet at 2:00 PM with lunch meal',
    scheduleType: 'daily',
    timeSlots: ['14:00'],
    currentStock: 26,
    expectedDailyConsumption: 2,
    notes: 'Blood sugar regulation. Swallow whole, do not crush.',
    nfcTagId: '8a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d',
    isPRN: false,
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'med-c',
    name: 'Medicine C (Magnesium)',
    dosageStrength: '200 mg',
    dosageInstructions: 'Take 1 tablet at 8:00 PM with dinner or before bed',
    scheduleType: 'daily',
    timeSlots: ['20:00'],
    currentStock: 28,
    expectedDailyConsumption: 1,
    notes: 'Supports sleep routine and muscle relaxation.',
    nfcTagId: '9b2c3d4e-5f6a-7b8c-9d0e-1f2a3b4c5d6e',
    isPRN: false,
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'med-prn-headache',
    name: 'Paracetamol (PRN)',
    dosageStrength: '500 mg',
    dosageInstructions: 'Take 1-2 tablets as needed for acute tension headaches',
    scheduleType: 'as_needed',
    timeSlots: [],
    currentStock: 16,
    expectedDailyConsumption: 0,
    notes: 'As-needed medication. Max 4g (8 tablets) in 24 hours.',
    nfcTagId: 'a3b4c5d6-e7f8-9a0b-1c2d-3e4f5a6b7c8d',
    isPRN: true,
    createdAt: new Date(Date.now() - 20 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

// Green profile: consistently takes all scheduled doses on time (within 2-12 mins)
export function generatePastDoseEvents(): DoseEvent[] {
  const events: DoseEvent[] = [];
  const now = new Date();

  for (let i = 6; i >= 1; i--) {
    const dayDate = new Date(now.getTime() - i * 86400000);
    const dateStr = dayDate.toISOString().split('T')[0];

    // Morning Vitamin D (09:00) - On time
    events.push({
      id: `dose-green-vitd-${i}`,
      medicationId: 'med-vit-d',
      medicationName: 'Vitamin D3',
      scheduledTime: `${dateStr}T09:00:00`,
      loggedAt: `${dateStr}T09:0${(i % 5) + 2}:00`,
      doseStatus: 'confirmed',
      method: i % 2 === 0 ? 'nfc' : 'manual',
      notes: 'Morning dose confirmed on time with breakfast.',
    });

    // Afternoon Metformin (14:00) - On time
    events.push({
      id: `dose-green-medb-${i}`,
      medicationId: 'med-b',
      medicationName: 'Medicine B (Metformin)',
      scheduledTime: `${dateStr}T14:00:00`,
      loggedAt: `${dateStr}T14:0${(i % 6) + 3}:00`,
      doseStatus: 'confirmed',
      method: 'nfc',
      notes: 'Afternoon dose confirmed on schedule via NFC.',
    });

    // Evening Magnesium (20:00) - On time
    events.push({
      id: `dose-green-medc-${i}`,
      medicationId: 'med-c',
      medicationName: 'Medicine C (Magnesium)',
      scheduledTime: `${dateStr}T20:00:00`,
      loggedAt: `${dateStr}T20:0${(i % 7) + 1}:00`,
      doseStatus: 'confirmed',
      method: i % 2 === 1 ? 'nfc' : 'manual',
      notes: 'Evening dose confirmed on time before bed.',
    });
  }

  return events;
}

export const SAMPLE_CONSULTATIONS: ConsultationBooking[] = [
  {
    id: 'consult-01',
    clinicianId: 'doc-01',
    clinicianName: 'Dr. Sarah Mitchell, MD',
    specialty: 'Internal Medicine & Preventative Health',
    date: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0],
    time: '10:00 AM',
    status: 'confirmed',
    sharedConsentId: 'consent-share-01',
    notes: 'Routine wellness check-in — 100% adherence maintained.',
    bookedAt: new Date(Date.now() - 86400000).toISOString(),
  },
];

export const SAMPLE_CONSENT: RecordSharingConsent = {
  id: 'consent-share-01',
  consultationId: 'consult-01',
  recipientType: 'clinician',
  recipientName: 'Dr. Sarah Mitchell, MD',
  shareMedications: true,
  shareRecentLogs: true,
  shareHealthInsights: true,
  grantedAt: new Date(Date.now() - 86400000).toISOString(),
};

export const SAMPLE_DAILY_ISSUES: DailyIssueLog[] = [
  {
    id: 'issue-demo-1',
    symptom: 'Mild Morning Stiffness',
    severity: 'mild',
    notes: 'Resolved after morning walk and Vitamin D3.',
    reportedVia: 'chatbot',
    loggedAt: new Date(Date.now() - 86400000).toISOString(),
    discussedWithDoctor: true,
  },
];

const GREEN_BIOMETRICS: BiometricTelemetry = {
  restingHeartRate: 62,
  heartRateVariability: 64,
  bloodOxygen: 99,
  sleepTotalMinutes: 478,
  sleepDeepMinutes: 112,
  sleepRemMinutes: 118,
  sleepScore: 91,
  dailySteps: 9420,
  activeCalories: 510,
  bloodGlucoseMgDl: 94,
  dayStrain: 12.6,
  recoveryPercentage: 88,
  lastUpdated: 'Synced · Green Profile',
};

/* ================================================================== */
/* DEMO SET 2: RED PROFILE — Vikram Mehta (Regularly misses meds)     */
/* ================================================================== */

export const RED_SAMPLE_USER: UserProfile = {
  id: 'user-vikram-02',
  fullName: 'Vikram Mehta',
  age: 46,
  emergencyContact: 'Priya Mehta (+1 555-891-4420)',
  profilePhoto: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
  createdAt: new Date(Date.now() - 45 * 86400000).toISOString(),
  onboarded: true,
  demoProfileType: 'red',
  aiHistoryConsent: true,
  aiHistoryConsentUpdatedAt: new Date(Date.now() - 7 * 86400000).toISOString(),
};

export const RED_SAMPLE_CAREGIVER: CaregiverConfig = {
  id: 'caregiver-priya-02',
  name: 'Priya Mehta',
  phone: '+1 (555) 891-4420',
  escalationEnabled: true,
  quietStart: '23:00',
  quietEnd: '06:30',
  autoCallEnabled: true,
  autoCallDelayMinutes: 5,
  consentGrantedAt: new Date(Date.now() - 20 * 86400000).toISOString(),
};

export const RED_SAMPLE_MEDICATIONS: Medication[] = [
  {
    id: 'red-med-metformin',
    name: 'Metformin XR',
    dosageStrength: '500 mg',
    dosageInstructions: 'Take 1 tablet in the morning and 1 with dinner',
    scheduleType: 'twice_daily',
    timeSlots: ['09:00', '20:00'],
    currentStock: 3,
    expectedDailyConsumption: 2,
    notes: 'Critical glycemic control. Low stock — refill urgently needed.',
    nfcTagId: 'r1a2b3c4-1111-4444-8888-aabbccddeeff',
    isPRN: false,
    createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'red-med-amlodipine',
    name: 'Amlodipine',
    dosageStrength: '5 mg',
    dosageInstructions: 'Take 1 tablet daily at 2:00 PM for blood pressure',
    scheduleType: 'daily',
    timeSlots: ['14:00'],
    currentStock: 0,
    expectedDailyConsumption: 1,
    notes: 'Stock depleted! Contact pharmacy immediately.',
    nfcTagId: 'r2b3c4d5-2222-4444-8888-112233445566',
    isPRN: false,
    createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'red-med-atorvastatin',
    name: 'Atorvastatin',
    dosageStrength: '20 mg',
    dosageInstructions: 'Take 1 tablet at 9:00 PM before sleep',
    scheduleType: 'daily',
    timeSlots: ['21:00'],
    currentStock: 2,
    expectedDailyConsumption: 1,
    notes: 'Cholesterol management. Only 2 days remaining.',
    nfcTagId: 'r3c4d5e6-3333-4444-8888-778899001122',
    isPRN: false,
    createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

// Red profile: regularly misses doses (~33% adherence, many unconfirmed + delayed)
export function generateRedPastDoseEvents(): DoseEvent[] {
  const events: DoseEvent[] = [];
  const now = new Date();

  for (let i = 6; i >= 1; i--) {
    const dayDate = new Date(now.getTime() - i * 86400000);
    const dateStr = dayDate.toISOString().split('T')[0];

    // Morning Metformin (09:00) - Missed 4 of 6 days, delayed on the other 2
    if (i === 5 || i === 2) {
      events.push({
        id: `dose-red-met-am-${i}`,
        medicationId: 'red-med-metformin',
        medicationName: 'Metformin XR',
        scheduledTime: `${dateStr}T09:00:00`,
        loggedAt: `${dateStr}T10:35:00`,
        doseStatus: 'confirmed',
        method: 'manual',
        notes: 'Confirmed 95 minutes late after reminder.',
      });
    } else {
      events.push({
        id: `dose-red-met-am-${i}`,
        medicationId: 'red-med-metformin',
        medicationName: 'Metformin XR',
        scheduledTime: `${dateStr}T09:00:00`,
        loggedAt: `${dateStr}T09:00:00`,
        doseStatus: 'unconfirmed',
        method: 'manual',
        notes: 'Unconfirmed morning dose — missed scheduled window.',
      });
    }

    // Afternoon Amlodipine (14:00) - Missed 4 of 6 days
    if (i === 4 || i === 1) {
      events.push({
        id: `dose-red-aml-${i}`,
        medicationId: 'red-med-amlodipine',
        medicationName: 'Amlodipine',
        scheduledTime: `${dateStr}T14:00:00`,
        loggedAt: `${dateStr}T15:20:00`,
        doseStatus: 'confirmed',
        method: 'manual',
        notes: 'Afternoon blood pressure dose logged 80 min late.',
      });
    } else {
      events.push({
        id: `dose-red-aml-${i}`,
        medicationId: 'red-med-amlodipine',
        medicationName: 'Amlodipine',
        scheduledTime: `${dateStr}T14:00:00`,
        loggedAt: `${dateStr}T14:00:00`,
        doseStatus: 'unconfirmed',
        method: 'manual',
        notes: 'Unconfirmed afternoon dose.',
      });
    }

    // Evening Metformin & Atorvastatin (20:00 / 21:00) - Missed 5 of 6 days
    if (i === 6) {
      events.push({
        id: `dose-red-met-pm-${i}`,
        medicationId: 'red-med-metformin',
        medicationName: 'Metformin XR',
        scheduledTime: `${dateStr}T20:00:00`,
        loggedAt: `${dateStr}T21:45:00`,
        doseStatus: 'confirmed',
        method: 'manual',
        notes: 'Evening dose delayed by 1h 45m.',
      });
    } else {
      events.push({
        id: `dose-red-met-pm-${i}`,
        medicationId: 'red-med-metformin',
        medicationName: 'Metformin XR',
        scheduledTime: `${dateStr}T20:00:00`,
        loggedAt: `${dateStr}T20:00:00`,
        doseStatus: 'unconfirmed',
        method: 'manual',
        notes: 'Unconfirmed evening dose — caregiver escalation triggered.',
      });
    }

    if (i === 3) {
      events.push({
        id: `dose-red-ator-${i}`,
        medicationId: 'red-med-atorvastatin',
        medicationName: 'Atorvastatin',
        scheduledTime: `${dateStr}T21:00:00`,
        loggedAt: `${dateStr}T22:15:00`,
        doseStatus: 'confirmed',
        method: 'manual',
        notes: 'Logged 75 min past bedtime target.',
      });
    } else {
      events.push({
        id: `dose-red-ator-${i}`,
        medicationId: 'red-med-atorvastatin',
        medicationName: 'Atorvastatin',
        scheduledTime: `${dateStr}T21:00:00`,
        loggedAt: `${dateStr}T21:00:00`,
        doseStatus: 'unconfirmed',
        method: 'manual',
        notes: 'Unconfirmed bedtime dose.',
      });
    }
  }

  return events;
}

export const RED_ESCALATION_EVENTS: EscalationEvent[] = [
  {
    id: 'esc-red-1',
    medicationId: 'red-med-metformin',
    medicationName: 'Metformin XR (Evening 20:00)',
    scheduledTime: new Date(Date.now() - 86400000).toISOString(),
    triggeredAt: new Date(Date.now() - 84600000).toISOString(),
    gracePeriodMinutes: 30,
    status: 'escalated',
    reason: 'Dose remained unconfirmed after 30-minute grace period. Caregiver Priya Mehta alerted.',
    deliveryLog: 'Automated voice/alert logged for Priya Mehta (+1 555-891-4420)',
  },
  {
    id: 'esc-red-2',
    medicationId: 'red-med-amlodipine',
    medicationName: 'Amlodipine (Afternoon 14:00)',
    scheduledTime: new Date(Date.now() - 2 * 86400000).toISOString(),
    triggeredAt: new Date(Date.now() - 2 * 86400000 + 1800000).toISOString(),
    gracePeriodMinutes: 30,
    status: 'escalated',
    reason: 'Consecutive unconfirmed blood pressure slot. Caregiver escalation dispatched.',
    deliveryLog: 'Automated escalation recorded for Priya Mehta',
  },
];

export const RED_CONSULTATIONS: ConsultationBooking[] = [
  {
    id: 'consult-red-01',
    clinicianId: 'doc-01',
    clinicianName: 'Dr. Sarah Mitchell, MD',
    specialty: 'Internal Medicine & Preventative Health',
    date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    time: '02:30 PM',
    status: 'confirmed',
    sharedConsentId: 'consent-share-red-01',
    notes: 'Urgent adherence review — multiple missed Metformin & Amlodipine doses + depleted stock.',
    bookedAt: new Date(Date.now() - 43200000).toISOString(),
  },
];

export const RED_CONSENT: RecordSharingConsent = {
  id: 'consent-share-red-01',
  consultationId: 'consult-red-01',
  recipientType: 'clinician',
  recipientName: 'Dr. Sarah Mitchell, MD',
  shareMedications: true,
  shareRecentLogs: true,
  shareHealthInsights: true,
  grantedAt: new Date(Date.now() - 43200000).toISOString(),
};

export const RED_DAILY_ISSUES: DailyIssueLog[] = [
  {
    id: 'issue-red-1',
    symptom: 'Morning Dizziness & Lightheadedness',
    severity: 'moderate',
    notes: 'Occurred after missing yesterday afternoon Amlodipine and evening Metformin.',
    reportedVia: 'chatbot',
    loggedAt: new Date(Date.now() - 18 * 3600000).toISOString(),
    discussedWithDoctor: false,
  },
  {
    id: 'issue-red-2',
    symptom: 'Post-Meal Fatigue & Glucose Spike',
    severity: 'moderate',
    notes: 'Felt sluggish after lunch; CGM peaked at 158 mg/dL.',
    reportedVia: 'quick_log',
    loggedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    discussedWithDoctor: false,
  },
  {
    id: 'issue-red-3',
    symptom: 'Skipped Evening Regimen (Sleep Disruption)',
    severity: 'severe',
    notes: 'Fell asleep before 8 PM reminder; woke up at 2 AM.',
    reportedVia: 'chatbot',
    loggedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    discussedWithDoctor: false,
  },
];

const RED_BIOMETRICS: BiometricTelemetry = {
  restingHeartRate: 78,
  heartRateVariability: 34,
  bloodOxygen: 96,
  sleepTotalMinutes: 318,
  sleepDeepMinutes: 48,
  sleepRemMinutes: 64,
  sleepScore: 54,
  dailySteps: 3410,
  activeCalories: 195,
  bloodGlucoseMgDl: 142,
  dayStrain: 16.4,
  recoveryPercentage: 41,
  lastUpdated: 'Synced · Red Profile',
};

/* ================================================================== */
/* Existing Two-Patient Canonical Bundles & Multi-Patient Caching     */
/* ================================================================== */

export interface ExistingPatientBundle {
  user: UserProfile;
  caregiver: CaregiverConfig;
  medications: Medication[];
  doseEvents: DoseEvent[];
  escalationEvents: EscalationEvent[];
  consultations: ConsultationBooking[];
  recordSharingConsents: RecordSharingConsent[];
  dailyIssues: DailyIssueLog[];
  conditions: MedicalConditionRecord[];
  surgeries: SurgeryRecord[];
  medicationHistory: MedicationHistoryRecord[];
  allergies: AllergyRecord[];
  familyHistory: FamilyHistoryRecord[];
  reports: UploadedReportRecord[];
  bloodPressureReadings: BloodPressureRecord[];
  glucoseReadings: GlucoseRecord[];
  heartRateReadings: HeartRateRecord[];
  activityRecords: ActivityRecord[];
  aiConversations: AiConversationEntry[];
}

const PATIENT_CACHE_PREFIX = 'hv_patient_bundle_cache_';

export function getBaseDemoBundle(profileType: DemoProfileType): ExistingPatientBundle {
  const isRed = profileType === 'red';
  const nowIso = new Date().toISOString();
  const todayDate = nowIso.split('T')[0];

  if (isRed) {
    return {
      user: RED_SAMPLE_USER,
      caregiver: RED_SAMPLE_CAREGIVER,
      medications: RED_SAMPLE_MEDICATIONS,
      doseEvents: generateRedPastDoseEvents(),
      escalationEvents: RED_ESCALATION_EVENTS,
      consultations: RED_CONSULTATIONS,
      recordSharingConsents: [RED_CONSENT],
      dailyIssues: RED_DAILY_ISSUES,
      conditions: [
        {
          id: 'cond-red-1',
          userId: 'user-vikram-02',
          name: 'Type 2 Diabetes Mellitus',
          status: 'active',
          diagnosedDate: '2021-05-10',
          notes: 'Managed with Metformin XR; watch for post-meal glucose spikes.',
          source: 'clinician_verified',
          recordedDate: '2021-05-10',
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
        {
          id: 'cond-red-2',
          userId: 'user-vikram-02',
          name: 'Hypertension (High Blood Pressure)',
          status: 'active',
          diagnosedDate: '2020-02-14',
          notes: 'Prescribed Amlodipine 5mg daily.',
          source: 'clinician_verified',
          recordedDate: '2020-02-14',
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
        {
          id: 'cond-red-3',
          userId: 'user-vikram-02',
          name: 'Coronary Artery Disease (Mild)',
          status: 'previous',
          diagnosedDate: '2022-08-19',
          notes: 'Evaluated after exertional chest discomfort; follow-up cardiology yearly.',
          source: 'clinician_verified',
          recordedDate: '2022-08-19',
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      surgeries: [
        {
          id: 'surg-red-1',
          userId: 'user-vikram-02',
          procedure: 'Coronary Angiography & Stent Placement (LAD)',
          facility: 'Metro Heart & Vascular Center',
          date: '2022-09-02',
          notes: 'Prior cardiac hospitalization; aspirin/statin advised.',
          source: 'clinician_verified',
          recordedDate: '2022-09-02',
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      medicationHistory: [],
      allergies: [
        {
          id: 'allergy-red-1',
          userId: 'user-vikram-02',
          allergen: 'Sulfonamides (Sulfa drugs)',
          reaction: 'Widespread skin rash and itching',
          severity: 'moderate',
          source: 'clinician_verified',
          recordedDate: '2019-11-05',
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      familyHistory: [
        {
          id: 'fam-red-1',
          userId: 'user-vikram-02',
          relation: 'Father',
          condition: 'Coronary Artery Disease & Type 2 Diabetes',
          ageAtOnset: '54',
          notes: 'Early cardiac event history.',
          source: 'patient_reported',
          recordedDate: '2020-02-14',
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      reports: [
        {
          id: 'rep-red-1',
          userId: 'user-vikram-02',
          title: 'HbA1c & Lipid Panel Lab Report',
          reportType: 'Lab Report',
          reportDate: todayDate,
          summaryText: 'HbA1c 8.1% (above target <7.0%), fasting glucose 186 mg/dL, LDL 118 mg/dL.',
          extractedText: 'HbA1c: 8.1%. Fasting Blood Glucose: 186 mg/dL. Total Cholesterol: 205 mg/dL. LDL: 118 mg/dL.',
          source: 'lab_report',
          recordedDate: todayDate,
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      bloodPressureReadings: [
        {
          id: 'bp-red-1',
          userId: 'user-vikram-02',
          systolic: 152,
          diastolic: 94,
          pulse: 82,
          measuredAt: nowIso,
          notes: 'Morning check before Amlodipine (stock depleted).',
          source: 'patient_reported',
          recordedDate: todayDate,
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      glucoseReadings: [
        {
          id: 'glu-red-1',
          userId: 'user-vikram-02',
          valueMgDl: 218,
          context: 'post_meal',
          measuredAt: nowIso,
          notes: '2 hours post-lunch reading.',
          source: 'wearable_sync',
          recordedDate: todayDate,
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      heartRateReadings: [
        {
          id: 'hr-red-1',
          userId: 'user-vikram-02',
          bpm: 84,
          context: 'resting',
          measuredAt: nowIso,
          source: 'wearable_sync',
          recordedDate: todayDate,
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      activityRecords: [
        {
          id: 'act-red-1',
          userId: 'user-vikram-02',
          steps: 3410,
          durationMinutes: 22,
          activityType: 'Light Walking',
          recordedDate: todayDate,
          source: 'wearable_sync',
          verificationStatus: 'verified',
          updatedAt: nowIso,
        },
      ],
      aiConversations: [],
    };
  }

  return {
    user: SAMPLE_USER,
    caregiver: SAMPLE_CAREGIVER,
    medications: SAMPLE_MEDICATIONS,
    doseEvents: generatePastDoseEvents(),
    escalationEvents: [],
    consultations: SAMPLE_CONSULTATIONS,
    recordSharingConsents: [SAMPLE_CONSENT],
    dailyIssues: SAMPLE_DAILY_ISSUES,
    conditions: [
      {
        id: 'cond-green-1',
        userId: 'user-ananya-01',
        name: 'Seasonal Vitamin D Deficiency',
        status: 'active',
        diagnosedDate: '2024-01-12',
        notes: 'Taking Vitamin D3 2000 IU daily.',
        source: 'clinician_verified',
        recordedDate: '2024-01-12',
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
      {
        id: 'cond-green-2',
        userId: 'user-ananya-01',
        name: 'Episodic Tension Headache & Mild Migraine',
        status: 'previous',
        diagnosedDate: '2023-06-18',
        notes: 'Triggered by dehydration and extended screen hours.',
        source: 'clinician_verified',
        recordedDate: '2023-06-18',
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    surgeries: [
      {
        id: 'surg-green-1',
        userId: 'user-ananya-01',
        procedure: 'Appendectomy (Laparoscopic)',
        facility: 'St. Jude Medical Institute',
        date: '2018-04-10',
        notes: 'Uncomplicated recovery.',
        source: 'clinician_verified',
        recordedDate: '2018-04-10',
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    medicationHistory: [
      {
        id: 'mhist-green-1',
        userId: 'user-ananya-01',
        name: 'Sumatriptan',
        dosageStrength: '50 mg',
        status: 'previous',
        instructions: 'Previously used PRN for acute migraine episodes in 2023.',
        source: 'prescription',
        recordedDate: '2023-07-01',
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    allergies: [
      {
        id: 'allergy-green-1',
        userId: 'user-ananya-01',
        allergen: 'Penicillin',
        reaction: 'Skin hives and mild itching',
        severity: 'moderate',
        source: 'clinician_verified',
        recordedDate: '2019-03-22',
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    familyHistory: [
      {
        id: 'fam-green-1',
        userId: 'user-ananya-01',
        relation: 'Mother',
        condition: 'Migraine Headaches',
        ageAtOnset: '28',
        notes: 'Responsive to hydration and sleep regularity.',
        source: 'patient_reported',
        recordedDate: '2023-06-18',
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    reports: [
      {
        id: 'rep-green-1',
        userId: 'user-ananya-01',
        title: 'Annual Wellness Blood Panel',
        reportType: 'Lab Report',
        reportDate: todayDate,
        summaryText: 'CBC normal, Fasting glucose 91 mg/dL, Vitamin D 31 ng/mL (improving on supplementation).',
        extractedText: 'Hemoglobin: 13.1 g/dL. Fasting Glucose: 91 mg/dL. 25-OH Vitamin D: 31 ng/mL.',
        source: 'lab_report',
        recordedDate: todayDate,
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    bloodPressureReadings: [
      {
        id: 'bp-green-1',
        userId: 'user-ananya-01',
        systolic: 116,
        diastolic: 74,
        pulse: 64,
        measuredAt: nowIso,
        source: 'patient_reported',
        recordedDate: todayDate,
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    glucoseReadings: [
      {
        id: 'glu-green-1',
        userId: 'user-ananya-01',
        valueMgDl: 92,
        context: 'fasting',
        measuredAt: nowIso,
        source: 'wearable_sync',
        recordedDate: todayDate,
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    heartRateReadings: [
      {
        id: 'hr-green-1',
        userId: 'user-ananya-01',
        bpm: 64,
        context: 'resting',
        measuredAt: nowIso,
        source: 'wearable_sync',
        recordedDate: todayDate,
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    activityRecords: [
      {
        id: 'act-green-1',
        userId: 'user-ananya-01',
        steps: 8420,
        durationMinutes: 52,
        activityType: 'Brisk Walking',
        recordedDate: todayDate,
        source: 'wearable_sync',
        verificationStatus: 'verified',
        updatedAt: nowIso,
      },
    ],
    aiConversations: [],
  };
}

export async function readActiveDexieBundle(): Promise<ExistingPatientBundle | null> {
  const users = await db.userProfile.toArray();
  const activeUser = users[0];
  if (!activeUser) return null;
  const uid = activeUser.id;
  const [
    medications,
    doseEvents,
    caregivers,
    escalationEvents,
    consultations,
    recordSharingConsents,
    dailyIssues,
    conditions,
    surgeries,
    medicationHistory,
    allergies,
    familyHistory,
    reports,
    bloodPressureReadings,
    glucoseReadings,
    heartRateReadings,
    activityRecords,
    aiConversations,
  ] = await Promise.all([
    db.medications.toArray(),
    db.doseEvents.toArray(),
    db.caregiver.toArray(),
    db.escalationEvents.toArray(),
    db.consultations.toArray(),
    db.recordSharingConsents.toArray(),
    db.dailyIssues.toArray(),
    db.medicalConditions.where('userId').equals(uid).toArray(),
    db.surgeries.where('userId').equals(uid).toArray(),
    db.medicationHistory.where('userId').equals(uid).toArray(),
    db.allergies.where('userId').equals(uid).toArray(),
    db.familyHistory.where('userId').equals(uid).toArray(),
    db.uploadedReports.where('userId').equals(uid).toArray(),
    db.bloodPressureReadings.where('userId').equals(uid).toArray(),
    db.glucoseReadings.where('userId').equals(uid).toArray(),
    db.heartRateReadings.where('userId').equals(uid).toArray(),
    db.activityRecords.where('userId').equals(uid).toArray(),
    db.aiConversations.where('userId').equals(uid).toArray(),
  ]);

  return {
    user: activeUser,
    caregiver: caregivers[0] || (activeUser.demoProfileType === 'red' ? RED_SAMPLE_CAREGIVER : SAMPLE_CAREGIVER),
    medications,
    doseEvents,
    escalationEvents,
    consultations,
    recordSharingConsents,
    dailyIssues,
    conditions,
    surgeries,
    medicationHistory,
    allergies,
    familyHistory,
    reports,
    bloodPressureReadings,
    glucoseReadings,
    heartRateReadings,
    activityRecords,
    aiConversations,
  };
}

export function saveCachedPatientBundle(bundle: ExistingPatientBundle): void {
  try {
    localStorage.setItem(`${PATIENT_CACHE_PREFIX}${bundle.user.id}`, JSON.stringify(bundle));
  } catch {
    // Ignore quota errors (e.g., very large reports stay in Dexie)
  }
}

function loadCachedPatientBundle(patientId: string): ExistingPatientBundle | null {
  try {
    const raw = localStorage.getItem(`${PATIENT_CACHE_PREFIX}${patientId}`);
    return raw ? (JSON.parse(raw) as ExistingPatientBundle) : null;
  } catch {
    return null;
  }
}

export async function getExistingPatientBundle(profileType: DemoProfileType): Promise<ExistingPatientBundle> {
  const targetId = profileType === 'red' ? RED_SAMPLE_USER.id : SAMPLE_USER.id;
  const live = await readActiveDexieBundle();
  if (live && live.user.id === targetId) {
    return live;
  }
  const cached = loadCachedPatientBundle(targetId);
  if (cached) {
    return cached;
  }
  return getBaseDemoBundle(profileType);
}

export async function seedDemoData(force = false, profileType: DemoProfileType = 'green') {
  const existingUsers = await db.userProfile.toArray();
  if (existingUsers.length > 0 && !force) {
    return;
  }

  // Preserve any edits on the outgoing patient profile before switching
  const currentLive = await readActiveDexieBundle();
  if (currentLive) {
    saveCachedPatientBundle(currentLive);
  }

  const isRed = profileType === 'red';
  const targetId = isRed ? RED_SAMPLE_USER.id : SAMPLE_USER.id;
  const cachedTarget = loadCachedPatientBundle(targetId);
  const bundle = cachedTarget || getBaseDemoBundle(profileType);

  await db.transaction(
    'rw',
    [
      db.userProfile,
      db.medications,
      db.doseEvents,
      db.caregiver,
      db.escalationEvents,
      db.consultations,
      db.recordSharingConsents,
      db.stockAdjustments,
      db.dailyIssues,
      db.medicalConditions,
      db.surgeries,
      db.medicationHistory,
      db.allergies,
      db.familyHistory,
      db.uploadedReports,
      db.bloodPressureReadings,
      db.glucoseReadings,
      db.heartRateReadings,
      db.activityRecords,
      db.aiConversations,
    ],
    async () => {
      await db.userProfile.clear();
      await db.medications.clear();
      await db.doseEvents.clear();
      await db.caregiver.clear();
      await db.escalationEvents.clear();
      await db.consultations.clear();
      await db.recordSharingConsents.clear();
      await db.stockAdjustments.clear();
      await db.dailyIssues.clear();

      await db.userProfile.put(bundle.user);
      await db.caregiver.put(bundle.caregiver);
      if (bundle.medications.length) await db.medications.bulkPut(bundle.medications);
      if (bundle.doseEvents.length) await db.doseEvents.bulkPut(bundle.doseEvents);
      if (bundle.escalationEvents.length) await db.escalationEvents.bulkPut(bundle.escalationEvents);
      if (bundle.consultations.length) await db.consultations.bulkPut(bundle.consultations);
      if (bundle.recordSharingConsents.length) await db.recordSharingConsents.bulkPut(bundle.recordSharingConsents);
      if (bundle.dailyIssues.length) await db.dailyIssues.bulkPut(bundle.dailyIssues);

      // Partitioned by userId — replace only this patient's records cleanly
      await db.medicalConditions.where('userId').equals(targetId).delete();
      await db.surgeries.where('userId').equals(targetId).delete();
      await db.medicationHistory.where('userId').equals(targetId).delete();
      await db.allergies.where('userId').equals(targetId).delete();
      await db.familyHistory.where('userId').equals(targetId).delete();
      await db.uploadedReports.where('userId').equals(targetId).delete();
      await db.bloodPressureReadings.where('userId').equals(targetId).delete();
      await db.glucoseReadings.where('userId').equals(targetId).delete();
      await db.heartRateReadings.where('userId').equals(targetId).delete();
      await db.activityRecords.where('userId').equals(targetId).delete();
      await db.aiConversations.where('userId').equals(targetId).delete();

      if (bundle.conditions.length) await db.medicalConditions.bulkPut(bundle.conditions);
      if (bundle.surgeries.length) await db.surgeries.bulkPut(bundle.surgeries);
      if (bundle.medicationHistory.length) await db.medicationHistory.bulkPut(bundle.medicationHistory);
      if (bundle.allergies.length) await db.allergies.bulkPut(bundle.allergies);
      if (bundle.familyHistory.length) await db.familyHistory.bulkPut(bundle.familyHistory);
      if (bundle.reports.length) await db.uploadedReports.bulkPut(bundle.reports);
      if (bundle.bloodPressureReadings.length) await db.bloodPressureReadings.bulkPut(bundle.bloodPressureReadings);
      if (bundle.glucoseReadings.length) await db.glucoseReadings.bulkPut(bundle.glucoseReadings);
      if (bundle.heartRateReadings.length) await db.heartRateReadings.bulkPut(bundle.heartRateReadings);
      if (bundle.activityRecords.length) await db.activityRecords.bulkPut(bundle.activityRecords);
      if (bundle.aiConversations.length) await db.aiConversations.bulkPut(bundle.aiConversations);
    }
  );

  try {
    localStorage.setItem('hv_biometrics', JSON.stringify(isRed ? RED_BIOMETRICS : GREEN_BIOMETRICS));
  } catch {}
}

export async function resetDatabase() {
  try {
    localStorage.removeItem(`${PATIENT_CACHE_PREFIX}${SAMPLE_USER.id}`);
    localStorage.removeItem(`${PATIENT_CACHE_PREFIX}${RED_SAMPLE_USER.id}`);
  } catch {}
  await db.transaction(
    'rw',
    [
      db.userProfile,
      db.medications,
      db.doseEvents,
      db.caregiver,
      db.escalationEvents,
      db.consultations,
      db.recordSharingConsents,
      db.stockAdjustments,
      db.dailyIssues,
      db.medicalConditions,
      db.surgeries,
      db.medicationHistory,
      db.allergies,
      db.familyHistory,
      db.uploadedReports,
      db.bloodPressureReadings,
      db.glucoseReadings,
      db.heartRateReadings,
      db.activityRecords,
      db.aiConversations,
    ],
    async () => {
      await db.userProfile.clear();
      await db.medications.clear();
      await db.doseEvents.clear();
      await db.caregiver.clear();
      await db.escalationEvents.clear();
      await db.consultations.clear();
      await db.recordSharingConsents.clear();
      await db.stockAdjustments.clear();
      await db.dailyIssues.clear();
      await db.medicalConditions.clear();
      await db.surgeries.clear();
      await db.medicationHistory.clear();
      await db.allergies.clear();
      await db.familyHistory.clear();
      await db.uploadedReports.clear();
      await db.bloodPressureReadings.clear();
      await db.glucoseReadings.clear();
      await db.heartRateReadings.clear();
      await db.activityRecords.clear();
      await db.aiConversations.clear();
    }
  );
}
