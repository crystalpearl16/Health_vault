import { db } from '../db';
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
  HealthTrackerConnection,
  BiometricTelemetry,
  PersistedChatMessage,
  UserPreferences,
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

export interface SyncSnapshot {
  userProfile: UserProfile[];
  medications: Medication[];
  doseEvents: DoseEvent[];
  caregiver: CaregiverConfig[];
  escalationEvents: EscalationEvent[];
  consultations: ConsultationBooking[];
  recordSharingConsents: RecordSharingConsent[];
  stockAdjustments: StockAdjustment[];
  dailyIssues: DailyIssueLog[];
  healthTrackers?: HealthTrackerConnection[] | null;
  biometrics?: BiometricTelemetry | null;
  chatHistory?: PersistedChatMessage[];
  preferences?: UserPreferences;
  medicalConditions?: MedicalConditionRecord[];
  surgeries?: SurgeryRecord[];
  medicationHistory?: MedicationHistoryRecord[];
  allergies?: AllergyRecord[];
  familyHistory?: FamilyHistoryRecord[];
  uploadedReports?: UploadedReportRecord[];
  bloodPressureReadings?: BloodPressureRecord[];
  glucoseReadings?: GlucoseRecord[];
  heartRateReadings?: HeartRateRecord[];
  activityRecords?: ActivityRecord[];
  aiConversations?: AiConversationEntry[];
}

export interface SyncEventMetadata {
  eventId: string;
  type: 'nfc_tap' | 'nfc_link' | 'dose_undo' | 'state_sync' | 'nfc_scan_detected';
  deviceId?: string;
  deviceLabel?: string;
  doseEventId?: string;
  medicationId?: string;
  medicationName?: string;
  dosageStrength?: string;
  remainingStock?: number;
  tagId?: string;
  method?: 'nfc' | 'manual' | 'simulated';
  timestamp: string;
  syncedAt?: string;
}

export interface SyncRoomResponse {
  exists: boolean;
  changed: boolean;
  roomCode: string;
  version: number;
  snapshot?: SyncSnapshot;
  lastEvent?: SyncEventMetadata | null;
  updatedAt?: string;
  updatedBy?: string;
}

export type SyncConnectionState = 'connected' | 'reconnecting' | 'offline';

const STORAGE_DEVICE_ID = 'hv_sync_device_id';
const STORAGE_ROOM_CODE = 'hv_sync_room_code';
const STORAGE_SYNC_VERSION = 'hv_sync_version';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(): string {
  let part = '';
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  for (let i = 0; i < 4; i++) {
    part += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `HV-${part}`;
}

export function normalizeRoomCode(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
}

export function getDeviceId(): string {
  if (typeof sessionStorage === 'undefined') {
    if (typeof localStorage === 'undefined') return 'dev-ephemeral';
    let id = localStorage.getItem(STORAGE_DEVICE_ID);
    if (!id) {
      id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(STORAGE_DEVICE_ID, id);
    }
    return id;
  }
  let id = sessionStorage.getItem(STORAGE_DEVICE_ID);
  if (!id) {
    const rand =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    id = `dev-${rand}`;
    sessionStorage.setItem(STORAGE_DEVICE_ID, id);
  }
  return id;
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android Phone';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Linux/i.test(ua)) return 'Linux Desktop';
  return 'Web Browser';
}

export function getStoredRoomCode(): string {
  if (typeof localStorage === 'undefined') return generateRoomCode();
  let code = localStorage.getItem(STORAGE_ROOM_CODE);
  if (!code || code.length < 3) {
    code = generateRoomCode();
    localStorage.setItem(STORAGE_ROOM_CODE, code);
    localStorage.setItem(STORAGE_SYNC_VERSION, '0');
  }
  return code;
}

export function setStoredRoomCode(rawCode: string, preserveVersionIfSame = false): string {
  const normalized = normalizeRoomCode(rawCode);
  if (typeof localStorage !== 'undefined' && normalized.length >= 3) {
    const previous = localStorage.getItem(STORAGE_ROOM_CODE);
    localStorage.setItem(STORAGE_ROOM_CODE, normalized);
    if (!preserveVersionIfSame || previous !== normalized) {
      localStorage.setItem(STORAGE_SYNC_VERSION, '0');
    }
  }
  return normalized;
}

export function clearSyncStorage(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(STORAGE_ROOM_CODE);
    localStorage.removeItem(STORAGE_SYNC_VERSION);
  }
}

export async function clearLocalVaultData(): Promise<void> {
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
      db.chatHistory,
      db.appKv,
    ],
    async () => {
      await Promise.all([
        db.userProfile.clear(),
        db.medications.clear(),
        db.doseEvents.clear(),
        db.caregiver.clear(),
        db.escalationEvents.clear(),
        db.consultations.clear(),
        db.recordSharingConsents.clear(),
        db.stockAdjustments.clear(),
        db.dailyIssues.clear(),
        db.chatHistory.clear(),
        db.appKv.clear(),
      ]);
    }
  );
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('hv_connected_trackers');
    localStorage.removeItem('hv_biometrics');
    localStorage.removeItem('hv_auto_confirm_nfc');
  }
}

export function getStoredSyncVersion(): number {
  if (typeof localStorage === 'undefined') return 0;
  const raw = Number(localStorage.getItem(STORAGE_SYNC_VERSION) || '0');
  return Number.isFinite(raw) ? raw : 0;
}

export function setStoredSyncVersion(version: number): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_SYNC_VERSION, String(version));
  }
}

export function hasMeaningfulLocalData(snapshot: SyncSnapshot): boolean {
  return (
    snapshot.userProfile.length > 0 ||
    snapshot.medications.length > 0 ||
    snapshot.doseEvents.length > 0
  );
}

export async function exportDbSnapshot(): Promise<SyncSnapshot> {
  const [
    userProfile,
    medications,
    doseEvents,
    caregiver,
    escalationEvents,
    consultations,
    recordSharingConsents,
    stockAdjustments,
    dailyIssues,
    chatHistory,
    kvRows,
    medicalConditions,
    surgeries,
    medicationHistory,
    allergies,
    familyHistory,
    uploadedReports,
    bloodPressureReadings,
    glucoseReadings,
    heartRateReadings,
    activityRecords,
    aiConversations,
  ] = await Promise.all([
    db.userProfile.toArray(),
    db.medications.toArray(),
    db.doseEvents.toArray(),
    db.caregiver.toArray(),
    db.escalationEvents.toArray(),
    db.consultations.toArray(),
    db.recordSharingConsents.toArray(),
    db.stockAdjustments.toArray(),
    db.dailyIssues.toArray(),
    db.chatHistory.toArray(),
    db.appKv.toArray(),
    db.medicalConditions.toArray(),
    db.surgeries.toArray(),
    db.medicationHistory.toArray(),
    db.allergies.toArray(),
    db.familyHistory.toArray(),
    db.uploadedReports.toArray(),
    db.bloodPressureReadings.toArray(),
    db.glucoseReadings.toArray(),
    db.heartRateReadings.toArray(),
    db.activityRecords.toArray(),
    db.aiConversations.toArray(),
  ]);

  const kvMap = new Map(kvRows.map((r) => [r.key, r.value]));

  return {
    userProfile,
    medications,
    doseEvents,
    caregiver,
    escalationEvents,
    consultations,
    recordSharingConsents,
    stockAdjustments,
    dailyIssues,
    healthTrackers: kvMap.get('healthTrackers') ?? null,
    biometrics: kvMap.get('biometrics') ?? null,
    chatHistory,
    preferences: kvMap.get('preferences') ?? {},
    medicalConditions,
    surgeries,
    medicationHistory,
    allergies,
    familyHistory,
    uploadedReports,
    bloodPressureReadings,
    glucoseReadings,
    heartRateReadings,
    activityRecords,
    aiConversations,
  };
}

export async function importDbSnapshot(snapshot: Partial<SyncSnapshot>): Promise<void> {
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
      db.chatHistory,
      db.appKv,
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
      if (Array.isArray(snapshot.userProfile)) {
        await db.userProfile.clear();
        if (snapshot.userProfile.length) await db.userProfile.bulkPut(snapshot.userProfile);
      }
      if (Array.isArray(snapshot.medications)) {
        await db.medications.clear();
        if (snapshot.medications.length) await db.medications.bulkPut(snapshot.medications);
      }
      if (Array.isArray(snapshot.doseEvents)) {
        await db.doseEvents.clear();
        if (snapshot.doseEvents.length) await db.doseEvents.bulkPut(snapshot.doseEvents);
      }
      if (Array.isArray(snapshot.caregiver)) {
        await db.caregiver.clear();
        if (snapshot.caregiver.length) await db.caregiver.bulkPut(snapshot.caregiver);
      }
      if (Array.isArray(snapshot.escalationEvents)) {
        await db.escalationEvents.clear();
        if (snapshot.escalationEvents.length) {
          await db.escalationEvents.bulkPut(snapshot.escalationEvents);
        }
      }
      if (Array.isArray(snapshot.consultations)) {
        await db.consultations.clear();
        if (snapshot.consultations.length) await db.consultations.bulkPut(snapshot.consultations);
      }
      if (Array.isArray(snapshot.recordSharingConsents)) {
        await db.recordSharingConsents.clear();
        if (snapshot.recordSharingConsents.length) {
          await db.recordSharingConsents.bulkPut(snapshot.recordSharingConsents);
        }
      }
      if (Array.isArray(snapshot.stockAdjustments)) {
        await db.stockAdjustments.clear();
        if (snapshot.stockAdjustments.length) {
          await db.stockAdjustments.bulkPut(snapshot.stockAdjustments);
        }
      }
      if (Array.isArray(snapshot.dailyIssues)) {
        await db.dailyIssues.clear();
        if (snapshot.dailyIssues.length) await db.dailyIssues.bulkPut(snapshot.dailyIssues);
      }
      if (Array.isArray(snapshot.chatHistory)) {
        await db.chatHistory.clear();
        if (snapshot.chatHistory.length) await db.chatHistory.bulkPut(snapshot.chatHistory);
      }
      if (snapshot.healthTrackers !== undefined) {
        await db.appKv.put({ key: 'healthTrackers', value: snapshot.healthTrackers });
      }
      if (snapshot.biometrics !== undefined) {
        await db.appKv.put({ key: 'biometrics', value: snapshot.biometrics });
      }
      if (snapshot.preferences !== undefined) {
        await db.appKv.put({ key: 'preferences', value: snapshot.preferences });
      }
      if (Array.isArray(snapshot.medicalConditions)) {
        await db.medicalConditions.clear();
        if (snapshot.medicalConditions.length) await db.medicalConditions.bulkPut(snapshot.medicalConditions);
      }
      if (Array.isArray(snapshot.surgeries)) {
        await db.surgeries.clear();
        if (snapshot.surgeries.length) await db.surgeries.bulkPut(snapshot.surgeries);
      }
      if (Array.isArray(snapshot.medicationHistory)) {
        await db.medicationHistory.clear();
        if (snapshot.medicationHistory.length) await db.medicationHistory.bulkPut(snapshot.medicationHistory);
      }
      if (Array.isArray(snapshot.allergies)) {
        await db.allergies.clear();
        if (snapshot.allergies.length) await db.allergies.bulkPut(snapshot.allergies);
      }
      if (Array.isArray(snapshot.familyHistory)) {
        await db.familyHistory.clear();
        if (snapshot.familyHistory.length) await db.familyHistory.bulkPut(snapshot.familyHistory);
      }
      if (Array.isArray(snapshot.uploadedReports)) {
        await db.uploadedReports.clear();
        if (snapshot.uploadedReports.length) await db.uploadedReports.bulkPut(snapshot.uploadedReports);
      }
      if (Array.isArray(snapshot.bloodPressureReadings)) {
        await db.bloodPressureReadings.clear();
        if (snapshot.bloodPressureReadings.length) await db.bloodPressureReadings.bulkPut(snapshot.bloodPressureReadings);
      }
      if (Array.isArray(snapshot.glucoseReadings)) {
        await db.glucoseReadings.clear();
        if (snapshot.glucoseReadings.length) await db.glucoseReadings.bulkPut(snapshot.glucoseReadings);
      }
      if (Array.isArray(snapshot.heartRateReadings)) {
        await db.heartRateReadings.clear();
        if (snapshot.heartRateReadings.length) await db.heartRateReadings.bulkPut(snapshot.heartRateReadings);
      }
      if (Array.isArray(snapshot.activityRecords)) {
        await db.activityRecords.clear();
        if (snapshot.activityRecords.length) await db.activityRecords.bulkPut(snapshot.activityRecords);
      }
      if (Array.isArray(snapshot.aiConversations)) {
        await db.aiConversations.clear();
        if (snapshot.aiConversations.length) await db.aiConversations.bulkPut(snapshot.aiConversations);
      }
    }
  );
}

export async function fetchSyncInfo(): Promise<{ localIp: string | null; lanIps: string[] }> {
  try {
    const res = await fetch('/api/sync/info');
    if (!res.ok) return { localIp: null, lanIps: [] };
    return await res.json();
  } catch {
    return { localIp: null, lanIps: [] };
  }
}

function _authHeaders(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  const token = localStorage.getItem('hv_auth_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function pullSyncRoom(
  roomCode: string,
  sinceVersion?: number
): Promise<SyncRoomResponse | null> {
  try {
    const code = normalizeRoomCode(roomCode);
    const qs = sinceVersion !== undefined ? `?sinceVersion=${sinceVersion}` : '';
    const res = await fetch(`/api/sync/room/${encodeURIComponent(code)}${qs}`, {
      headers: _authHeaders(),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function pushSyncRoom(
  roomCode: string,
  event?: Omit<SyncEventMetadata, 'eventId' | 'timestamp'> & {
    eventId?: string;
    timestamp?: string;
  }
): Promise<{ success: boolean; version?: number; updatedAt?: string }> {
  try {
    const code = normalizeRoomCode(roomCode);
    const snapshot = await exportDbSnapshot();
    const deviceId = getDeviceId();
    const deviceLabel = getDeviceLabel();

    const eventPayload: SyncEventMetadata = {
      eventId: event?.eventId || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: event?.type || 'state_sync',
      deviceId,
      deviceLabel,
      timestamp: event?.timestamp || new Date().toISOString(),
      ...event,
    };

    const res = await fetch(`/api/sync/room/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ..._authHeaders(),
      },
      body: JSON.stringify({
        deviceId,
        deviceLabel,
        snapshot,
        event: eventPayload,
      }),
    });

    if (!res.ok) return { success: false };
    const data = await res.json();
    if (typeof data.version === 'number') {
      setStoredSyncVersion(data.version);
    }
    return {
      success: !!data.success,
      version: data.version,
      updatedAt: data.updatedAt,
    };
  } catch {
    return { success: false };
  }
}

export interface SyncSubscriptionHandlers {
  onUpdate: (data: SyncRoomResponse) => void;
  onStatusChange?: (status: SyncConnectionState) => void;
}

export function subscribeSyncRoom(
  roomCode: string,
  handlers: SyncSubscriptionHandlers
): () => void {
  const code = normalizeRoomCode(roomCode);
  const localDeviceId = getDeviceId();
  let closed = false;
  let sseHealthy = false;
  let isServerless = false;
  let eventSource: EventSource | null = null;
  let lastSeenVersion = getStoredSyncVersion();
  const seenEventIds = new Set<string>();

  const deliverIfNew = (data: SyncRoomResponse | null) => {
    if (!data || !data.exists || !data.changed || !data.snapshot) return;
    if (data.version <= lastSeenVersion) return;

    lastSeenVersion = data.version;
    setStoredSyncVersion(data.version);

    // Skip echoing our own device's mutations back into local state
    if (data.updatedBy && data.updatedBy === localDeviceId) {
      return;
    }

    const evtId = data.lastEvent?.eventId;
    if (evtId) {
      if (seenEventIds.has(evtId)) return;
      seenEventIds.add(evtId);
      if (seenEventIds.size > 50) {
        const first = seenEventIds.values().next().value;
        if (first) seenEventIds.delete(first);
      }
    }

    handlers.onUpdate(data);
  };

  const connectSse = () => {
    if (closed || typeof EventSource === 'undefined') return;
    try {
      const token =
        typeof localStorage !== 'undefined' ? localStorage.getItem('hv_auth_token') : null;
      const tokenQs = token ? `?token=${encodeURIComponent(token)}` : '';
      eventSource = new EventSource(
        `/api/sync/room/${encodeURIComponent(code)}/stream${tokenQs}`
      );

      eventSource.addEventListener('connected', (evt: Event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse((evt as MessageEvent).data);
          isServerless = Boolean(parsed?.serverless);
        } catch {
          // Ignore parse error
        }
        sseHealthy = !isServerless;
        handlers.onStatusChange?.('connected');
        // On serverless deployments (e.g. Vercel), rely on 2s incremental polling instead of reopening 20s SSE Lambdas
        if (isServerless && eventSource) {
          eventSource.close();
          eventSource = null;
        }
      });

      eventSource.addEventListener('sync_update', (evt: Event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse((evt as MessageEvent).data);
          deliverIfNew({
            exists: true,
            changed: true,
            roomCode: parsed.roomCode || code,
            version: parsed.version,
            snapshot: parsed.snapshot,
            lastEvent: parsed.lastEvent,
            updatedAt: parsed.updatedAt,
            updatedBy: parsed.updatedBy,
          });
        } catch {
          // Ignore malformed event
        }
      });

      eventSource.onerror = () => {
        sseHealthy = false;
        if (!closed) {
          handlers.onStatusChange?.('reconnecting');
        }
      };
    } catch {
      sseHealthy = false;
      handlers.onStatusChange?.('reconnecting');
    }
  };

  connectSse();

  // Safety-net incremental poller (works even if SSE is buffered on serverless/proxies)
  let tick = 0;
  const pollTimer = window.setInterval(async () => {
    if (closed) return;
    tick += 1;
    // If SSE is open and healthy, poll every 6s as a backup; otherwise poll every 2s
    if (sseHealthy && tick % 3 !== 0) return;

    const data = await pullSyncRoom(code, lastSeenVersion);
    if (data) {
      if (!sseHealthy) {
        handlers.onStatusChange?.('connected');
      }
      deliverIfNew(data);
    } else if (!sseHealthy) {
      handlers.onStatusChange?.('offline');
    }
  }, 2000);

  return () => {
    closed = true;
    window.clearInterval(pollTimer);
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}
