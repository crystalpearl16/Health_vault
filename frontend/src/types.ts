export type RoutinePeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export type ScheduleType = 'daily' | 'twice_daily' | 'thrice_daily' | 'as_needed' | 'custom';

export type StockStatus = 'healthy' | 'refill_soon' | 'low' | 'depleted';

export type DoseStatus = 'confirmed' | 'unconfirmed' | 'cancelled';

export interface UserProfile {
  id: string;
  fullName: string;
  age: number;
  dateOfBirth?: string;
  bloodGroup?: string;
  allergies?: string;
  medicalConditions?: string;
  emergencyContact: string;
  doctorName?: string;
  hospitalName?: string;
  doctorPhone?: string;
  createdAt: string;
  updatedAt?: string;
  onboarded: boolean;
  demoProfileType?: 'green' | 'red';
}

export interface MedicalDocumentMeta {
  id: string;
  title: string;
  category: string;
  doctorName?: string;
  hospitalName?: string;
  reportDate?: string;
  notes?: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
}

export interface PersistedChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  timestamp: string;
  loggedSymptom?: string;
  isAiGenerated?: boolean;
  citations?: any[];
  followUpQuestions?: string[];
  isEmergency?: boolean;
  emergencyDetails?: any;
  error?: string | null;
  savedToDoctorNotes?: boolean;
}

export interface UserPreferences {
  autoConfirmNfc?: boolean;
}

export interface Medication {
  id: string;
  name: string;
  dosageStrength: string;
  dosageInstructions: string;
  scheduleType: ScheduleType;
  timeSlots: string[]; // e.g., ["09:00", "20:00"]
  currentStock: number;
  expectedDailyConsumption: number;
  notes?: string;
  nfcTagId?: string; // non-sensitive UUID
  isPRN?: boolean; // as-needed
  createdAt: string;
  updatedAt: string;
}

export interface DoseEvent {
  id: string;
  medicationId: string;
  medicationName: string;
  scheduledTime: string; // ISO string or "YYYY-MM-DDTHH:mm"
  loggedAt: string; // ISO string
  doseStatus: DoseStatus;
  method: 'nfc' | 'manual' | 'simulated';
  notes?: string;
  isCorrected?: boolean;
}

export interface CaregiverConfig {
  id: string;
  name: string;
  phone: string;
  escalationEnabled: boolean;
  quietStart: string; // "22:00"
  quietEnd: string;   // "07:00"
  consentGrantedAt?: string;
  consentRevokedAt?: string;
  autoCallEnabled: boolean;         // auto-dial emergency contact after escalation
  autoCallDelayMinutes: number;     // minutes after escalation before auto-call fires
}

export interface EscalationEvent {
  id: string;
  medicationId: string;
  medicationName: string;
  scheduledTime: string;
  triggeredAt: string;
  gracePeriodMinutes: number;
  status: 'pending' | 'cancelled' | 'escalated' | 'simulated_sms_sent' | 'quiet_hours_blocked';
  reason: string;
  deliveryLog?: string;
}

export interface Clinician {
  id: string;
  name: string;
  specialty: string;
  avatarUrl: string;
  experienceYears: number;
  consultationFee?: string;
  modes: ('video' | 'audio')[];
  availableSlots: string[]; // ["10:00 AM", "02:30 PM", "04:00 PM"]
  hospitalAffiliation: string;
}

export interface RecordSharingConsent {
  id: string;
  consultationId?: string;
  recipientType: 'clinician' | 'caregiver' | 'external';
  recipientName: string;
  shareMedications: boolean;
  shareRecentLogs: boolean;
  shareHealthInsights: boolean;
  grantedAt: string;
  revokedAt?: string;
}

export interface ConsultationBooking {
  id: string;
  clinicianId: string;
  clinicianName: string;
  specialty: string;
  date: string;
  time: string;
  status: 'confirmed' | 'completed' | 'cancelled';
  sharedConsentId: string;
  notes?: string;
  bookedAt: string;
}

export interface StockAdjustment {
  id: string;
  medicationId: string;
  medicationName: string;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: 'dose_logged' | 'manual_refill' | 'correction' | 'manual_edit';
  timestamp: string;
}

export interface ExplainableInsight {
  id: string;
  title: string;
  observation: string;
  explanation: string;
  category: 'routine' | 'stock' | 'adherence';
  severity: 'info' | 'warning' | 'success' | 'critical';
  evidenceData: Record<string, any>;
  generatedAt: string;
}

export interface DailyIssueLog {
  id: string;
  symptom: string;
  severity: 'mild' | 'moderate' | 'severe';
  notes?: string;
  reportedVia: 'chatbot' | 'quick_log' | 'voice_call' | 'ai_symptom_assistant';
  loggedAt: string;
  discussedWithDoctor?: boolean;
  aiGenerated?: boolean;
  sourceCitations?: string[];
  consentGivenToSave?: boolean;
}

export type TrackerBrand =
  | 'apple_health'
  | 'google_health_connect'
  | 'fitbit'
  | 'whoop'
  | 'oura'
  | 'garmin';

export interface HealthTrackerConnection {
  id: TrackerBrand;
  name: string;
  subtitle: string;
  connected: boolean;
  lastSyncedAt?: string;
  badgeBg: string;
  badgeText: string;
  metricsProvided: string[];
  batteryLevel?: number;
}

export interface BiometricTelemetry {
  restingHeartRate: number; // bpm
  heartRateVariability: number; // ms (HRV)
  bloodOxygen: number; // % (SpO2)
  sleepTotalMinutes: number; // e.g. 468 min (7h 48m)
  sleepDeepMinutes: number; // e.g. 102 min
  sleepRemMinutes: number; // e.g. 114 min
  sleepScore: number; // 0-100
  dailySteps: number;
  activeCalories: number;
  bloodGlucoseMgDl?: number; // CGM
  dayStrain?: number; // 0-21 (Whoop)
  recoveryPercentage?: number; // 0-100
  lastUpdated: string;
}

export interface TrackerRecommendation {
  id: string;
  title: string;
  category: 'sleep_synergy' | 'glucose_management' | 'strain_hydration' | 'circadian_alignment';
  observation: string;
  actionableRecommendation: string;
  correlatedTracker: string;
  correlatedMedication: string;
  impactLevel: 'High Impact' | 'Medium Impact' | 'Optimal Rhythm';
  severity: 'optimal' | 'insight' | 'warning';
}
