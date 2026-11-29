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
/* Seeding & Reset Functions                                          */
/* ================================================================== */

export async function seedDemoData(force = false, profileType: DemoProfileType = 'green') {
  const existingUsers = await db.userProfile.toArray();
  if (existingUsers.length > 0 && !force) {
    return;
  }

  const isRed = profileType === 'red';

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

      if (isRed) {
        await db.userProfile.put(RED_SAMPLE_USER);
        await db.caregiver.put(RED_SAMPLE_CAREGIVER);
        await db.medications.bulkPut(RED_SAMPLE_MEDICATIONS);
        await db.doseEvents.bulkPut(generateRedPastDoseEvents());
        await db.escalationEvents.bulkPut(RED_ESCALATION_EVENTS);
        await db.consultations.bulkPut(RED_CONSULTATIONS);
        await db.recordSharingConsents.put(RED_CONSENT);
        await db.dailyIssues.bulkPut(RED_DAILY_ISSUES);
      } else {
        await db.userProfile.put(SAMPLE_USER);
        await db.caregiver.put(SAMPLE_CAREGIVER);
        await db.medications.bulkPut(SAMPLE_MEDICATIONS);
        await db.doseEvents.bulkPut(generatePastDoseEvents());
        await db.consultations.bulkPut(SAMPLE_CONSULTATIONS);
        await db.recordSharingConsents.put(SAMPLE_CONSENT);
        await db.dailyIssues.bulkPut(SAMPLE_DAILY_ISSUES);
      }
    }
  );

  try {
    localStorage.setItem('hv_biometrics', JSON.stringify(isRed ? RED_BIOMETRICS : GREEN_BIOMETRICS));
  } catch {}
}

export async function resetDatabase() {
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
    }
  );
}
