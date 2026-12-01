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
  aiHistoryConsent?: boolean;
  aiHistoryConsentUpdatedAt?: string;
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
  shareAiConversations?: boolean;
  grantedAt: string;
  expiresAt?: string;
  revokedAt?: string;
}

export interface ConsultationBooking {
  id: string;
  clinicianId: string;
  clinicianName: string;
  specialty: string;
  date: string;
  time: string;
  status: 'pending' | 'confirmed' | 'completed' | 'rejected' | 'cancelled';
  sharedConsentId: string;
  notes?: string;
  doctorNotes?: string;
  followUpNotes?: string;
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
  associatedSymptoms?: string[];
  notes?: string;
  reportedVia: 'chatbot' | 'quick_log' | 'voice_call' | 'ai_symptom_assistant';
  loggedAt: string;
  discussedWithDoctor?: boolean;
  aiGenerated?: boolean;
  sourceCitations?: string[];
  consentGivenToSave?: boolean;
}

export interface AiConversationEntry {
  id: string;
  userId: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: string;
  isAiGenerated: boolean;
  loggedSymptom?: string;
  citations?: Array<{
    title: string;
    publisher?: string;
    section?: string;
    url?: string;
  }>;
  clinicalWarnings?: string[];
  isEmergency?: boolean;
  sharedWithDoctor: boolean;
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

/* ================================================================== */
/* Personal Medical History (Strictly User-Isolated Local Vault)      */
/* ================================================================== */

export type RecordSource =
  | 'patient_reported'
  | 'clinician_verified'
  | 'lab_report'
  | 'wearable_sync'
  | 'prescription';

export type VerificationStatus = 'verified' | 'unverified' | 'needs_review';

export interface MedicalRecordMeta {
  id: string;
  userId: string;
  source: RecordSource;
  recordedDate: string;
  verificationStatus: VerificationStatus;
  updatedAt: string;
}

export interface MedicalConditionRecord extends MedicalRecordMeta {
  name: string;
  status: 'active' | 'previous';
  diagnosedDate?: string;
  notes?: string;
}

export interface SurgeryRecord extends MedicalRecordMeta {
  procedure: string;
  facility?: string;
  date: string;
  notes?: string;
}

export interface MedicationHistoryRecord extends MedicalRecordMeta {
  name: string;
  dosageStrength?: string;
  status: 'current' | 'previous';
  instructions?: string;
  notes?: string;
}

export interface AllergyRecord extends MedicalRecordMeta {
  allergen: string;
  reaction: string;
  severity: 'mild' | 'moderate' | 'severe';
}

export interface FamilyHistoryRecord extends MedicalRecordMeta {
  relation: string;
  condition: string;
  ageAtOnset?: string;
  notes?: string;
}

export interface UploadedReportRecord extends MedicalRecordMeta {
  title: string;
  reportType: string;
  reportDate: string;
  summaryText: string;
  extractedText?: string;
  fileName?: string;
  fileDataUrl?: string;
  fileMimeType?: string;
}

export interface BloodPressureRecord extends MedicalRecordMeta {
  systolic: number;
  diastolic: number;
  pulse?: number;
  measuredAt: string;
  notes?: string;
}

export interface GlucoseRecord extends MedicalRecordMeta {
  valueMgDl: number;
  context: 'fasting' | 'post_meal' | 'random';
  measuredAt: string;
  notes?: string;
}

export interface HeartRateRecord extends MedicalRecordMeta {
  bpm: number;
  context: 'resting' | 'active';
  measuredAt: string;
  notes?: string;
}

export interface ActivityRecord extends MedicalRecordMeta {
  steps: number;
  durationMinutes?: number;
  activityType?: string;
  notes?: string;
}

/* ================================================================== */
/* Doctor Portal & Role-Based Authorization Types                     */
/* ================================================================== */

export type AppPortalRole = 'patient' | 'doctor';

export interface VerifiedDoctorProfile {
  id: string;
  email: string;
  name: string;
  specialty: string;
  hospitalAffiliation: string;
  licenseNumber: string;
  verificationStatus: 'verified' | 'pending' | 'suspended';
  role?: 'doctor';
  avatarUrl?: string;
}

export interface DoctorConsentScope {
  shareMedications: boolean;
  shareMedicalHistory: boolean;
  shareReports: boolean;
  shareVitals: boolean;
  shareSymptoms: boolean;
  shareRecentLogs: boolean;
  shareHealthInsights: boolean;
  shareAiConversations?: boolean;
}

export interface DoctorDashboardData {
  totalAuthorizedPatients: number;
  pendingConsultations: number;
  recentUpdatesCount: number;
  reportsAwaitingReview: number;
  recentPatientUpdates: Array<{
    patientId: string;
    patientName: string;
    profilePhoto?: string;
    age?: number;
    accessMode: string;
    updatedAt: string;
    symptomCount: number;
    reportCount: number;
    conditionsSummary?: Array<{ name: string; status: string }>;
    latestConsultationStatus?: string | null;
  }>;
  recentConsultationActivity: Array<{
    id: string;
    date: string;
    time: string;
    status: string;
    patientId: string | null;
    patientLabel: string;
    notes?: string | null;
    bookedAt: string;
    updatedAt?: string | null;
  }>;
  generatedAt: string;
}

export interface AuthorizedPatientSummary {
  patientId: string;
  patientName: string;
  age?: number;
  profilePhoto?: string;
  accessMode: string;
  consentScope: DoctorConsentScope;
  consultationId?: string | null;
  expiresAt?: string | null;
  updatedAt: string;
  conditionsSummary?: Array<{ name: string; status: string }>;
  latestConsultation?: {
    id: string;
    date: string;
    time: string;
    status: string;
  } | null;
  activeConditionsCount: number;
  medicationsCount: number;
  allergiesCount: number;
  reportsCount: number;
  recentSymptomsCount: number;
  aiConversationsCount?: number;
}

export interface DoctorClinicalNote {
  id: string;
  patientId: string;
  doctorId: string;
  doctorName: string;
  consultationId?: string | null;
  noteType: string;
  title: string;
  content: string;
  confirmedDiagnosis?: string | null;
  treatmentPlan?: string | null;
  followUpInstructions?: string | null;
  reportAttachment?: {
    title: string;
    summary: string;
    uploadedBy: string;
    uploadedAt: string;
  } | null;
  authorType: 'clinician';
  createdAt: string;
  updatedAt: string;
}

export interface AiSnapshotSourceRef {
  label: string;
  category: string;
  targetTab: 'overview' | 'meds' | 'reports' | 'symptoms_ai' | 'consultations' | 'notes';
  source: string;
  date?: string;
  verificationStatus: string;
}

export interface DoctorAiSummaryRecord {
  id: string;
  patientId: string;
  doctorId: string;
  aiGenerated: boolean;
  modelUsed: string;
  contextHash?: string;
  focusQuery?: string;
  fromCache?: boolean;
  sourceRefs?: AiSnapshotSourceRef[];
  summary: {
    aiGeneratedLabel: string;
    patientReported: string[];
    clinicianVerified: string[];
    aiObservations: string;
    sections?: {
      relevantMedicalHistory: string;
      currentMedications: string;
      allergiesAndReactions: string;
      recentHealthInformation: string;
      relevantRecentEvents: string;
      informationRequiringClarification: string;
    };
    adherenceSummary?: string | null;
    clinicalWarnings: string[];
    emergencyFlag: boolean;
    contradictions: string[];
    missingInformation: string[];
    medicalReferences: Array<{
      title: string;
      publisher: string;
      url?: string;
      section?: string;
      page?: number;
    }>;
  };
  doctorCorrection?: string | null;
  correctedByDoctorId?: string | null;
  correctedAt?: string | null;
  createdAt: string;
}

export interface SnapshotReviewStatus {
  reviewed: boolean;
  reviewedByDoctorId?: string | null;
  reviewedByDoctorName?: string | null;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  staleSinceReview: boolean;
}

export interface HealthMeasurementCardData {
  key: string;
  label: string;
  value: string;
  unit: string;
  context?: string | null;
  measuredAt?: string | null;
  source: string;
  verificationStatus: string;
  targetTab: 'overview' | 'meds' | 'reports' | 'symptoms_ai' | 'consultations' | 'notes';
}

export interface ClinicalActivityEventData {
  id: string;
  eventType: string;
  title: string;
  timestamp: string;
  details: string;
  source: string;
  verificationStatus: string;
  targetTab: 'overview' | 'meds' | 'reports' | 'symptoms_ai' | 'consultations' | 'notes';
}

export interface DataQualityNoticeData {
  id: string;
  category: string;
  severity: 'attention' | 'info';
  title: string;
  description: string;
  targetTab: 'overview' | 'meds' | 'reports' | 'symptoms_ai' | 'consultations' | 'notes';
}

export interface ClinicalSnapshotPayload {
  contextHash: string;
  header: {
    patientId: string;
    patientName: string;
    age?: number;
    profilePhoto?: string;
    accessMode: string;
    consentScope: DoctorConsentScope;
    consentMeta?: {
      consentId: string;
      consultationId?: string | null;
      grantedAt: string;
      expiresAt?: string | null;
    } | null;
    consultation?: (ConsultationBooking & { doctorNotes?: string | null; followUpNotes?: string | null }) | null;
    updatedAt: string;
    patientNfcUid?: string | null;
  };
  safetyInformation: {
    allergies: {
      status: 'withheld' | 'not_recorded' | 'nkda_documented' | 'unverified_nkda' | 'recorded' | 'recorded_unverified';
      label: string;
      items: AllergyRecord[];
      unverifiedCount: number;
    };
    conditions: {
      authorized: boolean;
      items: MedicalConditionRecord[];
      activeCount: number;
    };
    medications: {
      authorized: boolean;
      items: Medication[];
      adherencePct?: number | null;
      adherenceAuthorized: boolean;
    };
    reviewStatus: SnapshotReviewStatus;
  };
  healthMeasurements: {
    authorized: boolean;
    cards: HealthMeasurementCardData[];
    unavailableMetrics: string[];
  };
  recentActivity: ClinicalActivityEventData[];
  fullTimeline: ClinicalActivityEventData[];
  dataQualityNotices: DataQualityNoticeData[];
  aiSnapshot: DoctorAiSummaryRecord | null;
  aiCacheStale: boolean;
}

export interface AuthorizedPatientDetail {
  patientId: string;
  patientName: string;
  patientNfcUid?: string | null;
  accessMode: string;
  consentScope: DoctorConsentScope;
  consentMeta?: {
    consentId: string;
    consultationId?: string | null;
    grantedAt: string;
    expiresAt?: string | null;
  } | null;
  updatedAt: string;
  basicInfo: {
    id: string;
    fullName: string;
    age?: number;
    emergencyContact?: string;
    profilePhoto?: string;
    demoProfileType?: 'green' | 'red';
  };
  conditions: MedicalConditionRecord[];
  surgeries: SurgeryRecord[];
  allergies: AllergyRecord[];
  familyHistory: FamilyHistoryRecord[];
  currentMedications: Medication[];
  medicationHistory: MedicationHistoryRecord[];
  doseEvents: DoseEvent[];
  reports: UploadedReportRecord[];
  bloodPressureReadings: BloodPressureRecord[];
  glucoseReadings: GlucoseRecord[];
  heartRateReadings: HeartRateRecord[];
  activityRecords: ActivityRecord[];
  dailyIssues: DailyIssueLog[];
  aiConversations?: AiConversationEntry[];
  consultations: Array<ConsultationBooking & { patientId: string; patientName: string; updatedAt?: string }>;
  clinicalNotes: DoctorClinicalNote[];
  latestAiSummary: DoctorAiSummaryRecord | null;
}

export interface DoctorConsultationItem {
  id: string;
  clinicianId: string;
  clinicianName: string;
  specialty: string;
  date: string;
  time: string;
  status: string;
  sharedConsentId?: string | null;
  notes?: string | null;
  bookedAt: string;
  patientId?: string | null;
  patientName: string;
  authorized: boolean;
  doctorNotes?: string | null;
  followUpNotes?: string | null;
  updatedAt?: string | null;
}

export interface DoctorAuditLogItem {
  id: string;
  doctorId: string;
  doctorName: string;
  patientId?: string | null;
  action: string;
  accessMode: string;
  details?: string | null;
  timestamp: string;
}
