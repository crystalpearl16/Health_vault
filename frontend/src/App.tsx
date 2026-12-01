import React, { useState, useEffect, useRef } from 'react';
import { db } from './db';
import { seedDemoData, resetDatabase, DemoProfileType } from './db/demoData';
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
  MedicalDocumentMeta,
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
} from './types';
import { Sidebar, NavItemKey } from './components/Sidebar';
import { Header, AutoSaveStatus } from './components/Header';
import { OnboardingModal } from './components/OnboardingModal';
import { NfcModal } from './components/NfcModal';
import { AutoCallModal } from './components/AutoCallModal';
import { NfcTapNotification, NfcNotificationPayload } from './components/NfcTapNotification';
import { SyncDevicesModal } from './components/SyncDevicesModal';
import { DoctorPortal } from './doctor/DoctorPortal';
import { LoginPage } from './components/LoginPage';
import { playNfcTapChime } from './utils/sound';
import {
  fetchPatientDoctorActivity,
  grantDoctorSharingConsent,
  revokeDoctorSharingConsent,
  syncPatientVaultForSharing,
} from './utils/doctorApi';
import {
  ActiveDeviceSession,
  AuthResponse,
  AuthUser,
  clearStoredAuthSession,
  fetchCurrentSession,
  getStoredAuthToken,
  logoutCurrentDevice,
  sendAuthHeartbeat,
} from './utils/authApi';
import {
  fetchFullVaultFromServer,
  getAuthHeaders,
  listUserDocuments,
  saveFullVaultToServer,
} from './utils/vaultApi';
import {
  SyncConnectionState,
  SyncEventMetadata,
  clearLocalVaultData,
  clearSyncStorage,
  exportDbSnapshot,
  generateRoomCode,
  getStoredRoomCode,
  getStoredSyncVersion,
  hasMeaningfulLocalData,
  importDbSnapshot,
  normalizeRoomCode,
  pullSyncRoom,
  pushSyncRoom,
  setStoredRoomCode,
  setStoredSyncVersion,
  subscribeSyncRoom,
} from './utils/syncEngine';

// Views
import { OverviewView } from './views/OverviewView';
import { MedicationsView } from './views/MedicationsView';
import { ScheduleView } from './views/ScheduleView';
import { StockMonitorView } from './views/StockMonitorView';
import { HealthInsightsView } from './views/HealthInsightsView';
import { HealthTrackersView } from './views/HealthTrackersView';
import { MedicalHistoryView } from './views/MedicalHistoryView';
import { SymptomChatbotView } from './views/SymptomChatbotView';
import { CaregiverView } from './views/CaregiverView';
import { TeleconsultationView } from './views/TeleconsultationView';
import { DataOwnershipView } from './views/DataOwnershipView';
import { SettingsView } from './views/SettingsView';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavItemKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [nfcModalOpen, setNfcModalOpen] = useState(false);
  const [autoCallModalOpen, setAutoCallModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [addMedModalOpen, setAddMedModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [initialPairCode, setInitialPairCode] = useState<string | null>(null);
  const [activeDevices, setActiveDevices] = useState<ActiveDeviceSession[]>([]);
  const [nfcNotification, setNfcNotification] = useState<NfcNotificationPayload | null>(null);
  const [portalRole, setPortalRole] = useState<'patient' | 'doctor'>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('portal');
      if (p === 'doctor') return 'doctor';
      const saved = localStorage.getItem('hv_portal_role');
      if (saved === 'doctor') return 'doctor';
    }
    return 'patient';
  });

  const switchPortalRole = (role: 'patient' | 'doctor') => {
    setPortalRole(role);
    try {
      localStorage.setItem('hv_portal_role', role);
    } catch {
      // Ignore storage error
    }
  };

  // Cross-device sync state (Phone <-> Mac)
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncRoomCode, setSyncRoomCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const paramCode = new URLSearchParams(window.location.search).get('sync');
      if (paramCode && normalizeRoomCode(paramCode).length >= 3) {
        return setStoredRoomCode(paramCode);
      }
    }
    return getStoredRoomCode();
  });
  const [syncStatus, setSyncStatus] = useState<SyncConnectionState>('reconnecting');
  const [syncVersion, setSyncVersion] = useState<number>(() => getStoredSyncVersion());
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSyncNote, setLastSyncNote] = useState<string | null>(null);
  const syncRoomRef = useRef<string>(syncRoomCode);
  syncRoomRef.current = syncRoomCode;

  // Database states
  const [user, setUser] = useState<UserProfile | null>(null);
  const [medications, setMedications] = useState<Medication[]>([]);
  const [doseEvents, setDoseEvents] = useState<DoseEvent[]>([]);
  const [caregiver, setCaregiver] = useState<CaregiverConfig | null>(null);
  const [escalationEvents, setEscalationEvents] = useState<EscalationEvent[]>([]);
  const [consultations, setConsultations] = useState<ConsultationBooking[]>([]);
  const [sharingConsents, setSharingConsents] = useState<RecordSharingConsent[]>([]);
  const [dailyIssues, setDailyIssues] = useState<DailyIssueLog[]>([]);
  const [healthTrackers, setHealthTrackers] = useState<HealthTrackerConnection[] | null>(null);
  const [biometrics, setBiometrics] = useState<BiometricTelemetry | null>(null);
  const [chatHistory, setChatHistory] = useState<PersistedChatMessage[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>({});
  const [documents, setDocuments] = useState<MedicalDocumentMeta[]>([]);

  // Automatic save state & retry queue
  const [saveStatus, setSaveStatus] = useState<AutoSaveStatus>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const pendingSaveEventRef = useRef<any>(null);
  const retryTimerRef = useRef<number | null>(null);

  const refreshDocumentsList = async () => {
    const docs = await listUserDocuments();
    setDocuments(docs);
  };

  // Strictly user-isolated personal medical history states
  const [conditions, setConditions] = useState<MedicalConditionRecord[]>([]);
  const [surgeries, setSurgeries] = useState<SurgeryRecord[]>([]);
  const [medicationHistory, setMedicationHistory] = useState<MedicationHistoryRecord[]>([]);
  const [allergies, setAllergies] = useState<AllergyRecord[]>([]);
  const [familyHistory, setFamilyHistory] = useState<FamilyHistoryRecord[]>([]);
  const [uploadedReports, setUploadedReports] = useState<UploadedReportRecord[]>([]);
  const [bloodPressureReadings, setBloodPressureReadings] = useState<BloodPressureRecord[]>([]);
  const [glucoseReadings, setGlucoseReadings] = useState<GlucoseRecord[]>([]);
  const [heartRateReadings, setHeartRateReadings] = useState<HeartRateRecord[]>([]);
  const [activityRecords, setActivityRecords] = useState<ActivityRecord[]>([]);
  const [aiConversations, setAiConversations] = useState<AiConversationEntry[]>([]);

  // Load state from Dexie.js
  const refreshLocalState = async () => {
    try {
      const [
        users,
        meds,
        doses,
        caregivers,
        escalations,
        consults,
        consents,
        issues,
        chatRows,
        kvRows,
      ] = await Promise.all([
        db.userProfile.toArray(),
        db.medications.toArray(),
        db.doseEvents.toArray(),
        db.caregiver.toArray(),
        db.escalationEvents.toArray(),
        db.consultations.toArray(),
        db.recordSharingConsents.toArray(),
        db.dailyIssues.toArray(),
        db.chatHistory.toArray(),
        db.appKv.toArray(),
      ]);

      const activeUser = users.length > 0 ? users[0] : null;
      const activeUserId = activeUser?.id || 'local-user';

      const [
        allConds,
        allSurgs,
        allMedHist,
        allAllergies,
        allFamily,
        allReports,
        allBp,
        allGlucose,
        allHr,
        allActivity,
        allAiChats,
      ] = await Promise.all([
        db.medicalConditions.where('userId').equals(activeUserId).toArray(),
        db.surgeries.where('userId').equals(activeUserId).toArray(),
        db.medicationHistory.where('userId').equals(activeUserId).toArray(),
        db.allergies.where('userId').equals(activeUserId).toArray(),
        db.familyHistory.where('userId').equals(activeUserId).toArray(),
        db.uploadedReports.where('userId').equals(activeUserId).toArray(),
        db.bloodPressureReadings.where('userId').equals(activeUserId).toArray(),
        db.glucoseReadings.where('userId').equals(activeUserId).toArray(),
        db.heartRateReadings.where('userId').equals(activeUserId).toArray(),
        db.activityRecords.where('userId').equals(activeUserId).toArray(),
        db.aiConversations.where('userId').equals(activeUserId).toArray(),
      ]);

      if (activeUser) {
        setUser(activeUser);
        setIsOnboardingOpen(false);
      } else {
        setUser(null);
        setIsOnboardingOpen(true);
      }

      const kvMap = new Map(kvRows.map((r) => [r.key, r.value]));
      setMedications(meds);
      setDoseEvents(doses);
      setCaregiver(caregivers[0] || null);
      setEscalationEvents(escalations.sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt)));
      setConsultations(consults);
      setSharingConsents(consents);
      setDailyIssues(issues.sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)));
      setChatHistory(chatRows);
      setHealthTrackers(kvMap.get('healthTrackers') ?? null);
      setBiometrics(kvMap.get('biometrics') ?? null);
      setPreferences(kvMap.get('preferences') ?? {});

      setConditions(allConds.sort((a, b) => b.recordedDate.localeCompare(a.recordedDate)));
      setSurgeries(allSurgs.sort((a, b) => b.date.localeCompare(a.date)));
      setMedicationHistory(allMedHist.sort((a, b) => b.recordedDate.localeCompare(a.recordedDate)));
      setAllergies(allAllergies);
      setFamilyHistory(allFamily);
      setUploadedReports(allReports.sort((a, b) => b.reportDate.localeCompare(a.reportDate)));
      setBloodPressureReadings(allBp.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)));
      setGlucoseReadings(allGlucose.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)));
      setHeartRateReadings(allHr.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)));
      setActivityRecords(allActivity.sort((a, b) => b.recordedDate.localeCompare(a.recordedDate)));
      setAiConversations(allAiChats.sort((a, b) => a.timestamp.localeCompare(b.timestamp)));
    } catch (err) {
      console.error('Failed to load state from Dexie:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const pushCurrentState = async (
    event?: Omit<SyncEventMetadata, 'eventId' | 'timestamp'> & {
      eventId?: string;
      timestamp?: string;
    }
  ) => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    setSaveStatus('saving');
    setSaveError(null);

    const res = await saveFullVaultToServer(event);
    if (res.success && typeof res.version === 'number') {
      pendingSaveEventRef.current = null;
      setSaveStatus('saved');
      setSaveError(null);
      setSyncVersion(res.version);
      setLastSyncedAt(res.updatedAt || new Date().toISOString());
      setSyncStatus('connected');
    } else {
      // Retain pending save and schedule automatic retry
      pendingSaveEventRef.current = event || { type: 'state_sync' };
      setSaveStatus('error');
      setSaveError(res.error || 'Network error while saving');
      retryTimerRef.current = window.setTimeout(() => {
        if (pendingSaveEventRef.current && getStoredAuthToken()) {
          pushCurrentState(pendingSaveEventRef.current);
        }
      }, 4000);
    }

    // Keep backend sharing vault fresh ONLY when the active patient already has an active doctor consent
    try {
      const users = await db.userProfile.toArray();
      const activeUser = users[0];
      if (activeUser?.id) {
        const act = await fetchPatientDoctorActivity(activeUser.id);
        const hasActiveBackendConsent = Boolean(
          act?.consents?.some((c) => c.status === 'active')
        );
        if (hasActiveBackendConsent) {
          await syncCanonicalPatientSharingVault();
        }
      }
    } catch {
      // Offline / backend unavailable
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      if (pendingSaveEventRef.current && getStoredAuthToken()) {
        pushCurrentState(pendingSaveEventRef.current);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, []);

  const hydrateRoomForUser = async (
    account: AuthUser,
    options: { forceAccountRoomPull: boolean; urlSyncCode?: string | null }
  ) => {
    const targetCode =
      options.urlSyncCode && normalizeRoomCode(options.urlSyncCode).length >= 3
        ? setStoredRoomCode(options.urlSyncCode)
        : setStoredRoomCode(account.syncRoomCode, !options.forceAccountRoomPull);

    syncRoomRef.current = targetCode;
    setSyncRoomCode(targetCode);

    // 1. Primary source of truth: fetch permanent relational vault from backend DB
    const serverVault = await fetchFullVaultFromServer();
    if (serverVault) {
      setSyncStatus('connected');
      setDocuments(serverVault.documents || []);

      if (serverVault.exists) {
        const hasServerProfile =
          Array.isArray(serverVault.snapshot.userProfile) &&
          serverVault.snapshot.userProfile.length > 0;

        await importDbSnapshot({
          ...serverVault.snapshot,
          userProfile: hasServerProfile
            ? serverVault.snapshot.userProfile
            : [
                {
                  id: account.id,
                  fullName: account.fullName,
                  age: 30,
                  emergencyContact: '',
                  createdAt: account.createdAt || new Date().toISOString(),
                  onboarded: true,
                },
              ],
        });
        setStoredSyncVersion(serverVault.version);
        setSyncVersion(serverVault.version);
        setLastSyncedAt(serverVault.updatedAt || new Date().toISOString());
        setLastSyncNote(`Restored permanent HealthVault for ${account.email}`);
        setSaveStatus('saved');
      } else {
        // Check legacy sync room before creating initial profile
        const remote = await pullSyncRoom(targetCode);
        if (remote?.exists && remote.snapshot) {
          await importDbSnapshot(remote.snapshot);
          setStoredSyncVersion(remote.version);
          setSyncVersion(remote.version);
          setLastSyncedAt(remote.updatedAt || new Date().toISOString());
          await saveFullVaultToServer({ type: 'state_sync' });
          setSaveStatus('saved');
        } else if (options.forceAccountRoomPull) {
          // Brand-new account: clear previous local cache and initialize permanent profile
          await clearLocalVaultData();
          const initialProfile: UserProfile = {
            id: account.id,
            fullName: account.fullName,
            age: 30,
            emergencyContact: '',
            createdAt: new Date().toISOString(),
            onboarded: true,
          };
          await db.userProfile.put(initialProfile);
          await pushCurrentState({ type: 'state_sync' });
        } else {
          const localSnap = await exportDbSnapshot();
          if (hasMeaningfulLocalData(localSnap)) {
            await pushCurrentState({ type: 'state_sync' });
          }
        }
      }
    } else {
      setSyncStatus('offline');
    }

    await refreshLocalState();
  };

  const handleAuthSuccess = async (auth: AuthResponse) => {
    setIsLoading(true);
    setAuthUser(auth.user);
    setActiveDevices(auth.activeDevices || []);
    setAuthLoading(false);
    await hydrateRoomForUser(auth.user, { forceAccountRoomPull: true });
  };

  const handleLogout = async () => {
    // Flush any unsaved mutations to permanent DB before clearing local device cache
    if (pendingSaveEventRef.current) {
      await pushCurrentState(pendingSaveEventRef.current);
    }
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    pendingSaveEventRef.current = null;

    await logoutCurrentDevice();
    clearStoredAuthSession();
    clearSyncStorage();
    await clearLocalVaultData();
    setAuthUser(null);
    setInitialPairCode(null);
    setActiveDevices([]);
    setUser(null);
    setMedications([]);
    setDoseEvents([]);
    setCaregiver(null);
    setEscalationEvents([]);
    setConsultations([]);
    setSharingConsents([]);
    setDailyIssues([]);
    setHealthTrackers(null);
    setBiometrics(null);
    setChatHistory([]);
    setPreferences({});
    setDocuments([]);
    setSyncVersion(0);
    setLastSyncedAt(null);
    setLastSyncNote(null);
    setSaveStatus('saved');
    setSaveError(null);
    setIsOnboardingOpen(false);
  };

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const params = new URLSearchParams(window.location.search);
      const urlSyncCode = params.get('sync');
      const urlPairCode = params.get('pair');
      const urlNfcTap = params.get('nfcTap');

      if (urlPairCode && !cancelled) {
        setInitialPairCode(urlPairCode.trim());
      }

      if (urlSyncCode || urlPairCode || urlNfcTap) {
        params.delete('sync');
        params.delete('pair');
        params.delete('nfcTap');
        const nextQs = params.toString();
        const cleanUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }

      const token = getStoredAuthToken();
      if (!token) {
        if (!cancelled) {
          setAuthUser(null);
          setAuthLoading(false);
          setIsLoading(false);
        }
        return;
      }

      const session = await fetchCurrentSession();
      if (cancelled) return;

      if (!session) {
        setAuthUser(null);
        setAuthLoading(false);
        setIsLoading(false);
        return;
      }

      setAuthUser(session.user);
      setActiveDevices(session.activeDevices || []);
      setAuthLoading(false);

      await hydrateRoomForUser(session.user, {
        forceAccountRoomPull: false,
        urlSyncCode,
      });

      // Optional URL-based NFC tag tap (?nfcTap=<tagId>) for NDEF URL tags
      if (!cancelled && urlNfcTap) {
        const meds = await db.medications.toArray();
        const cleanTap = urlNfcTap.replace(/[:-]/g, '').toLowerCase();
        const matched = meds.find(m =>
          m.nfcTagId &&
          (m.nfcTagId.toLowerCase() === urlNfcTap.toLowerCase() ||
            m.nfcTagId.replace(/[:-]/g, '').toLowerCase() === cleanTap)
        );
        if (matched) {
          await handleConfirmDose(matched.id, 'nfc', new Date().toISOString());
        } else {
          setNfcModalOpen(true);
        }
      }
    };

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to live cross-device updates for the active sync room when authenticated
  useEffect(() => {
    if (!authUser || !syncRoomCode) return;

    const unsubscribe = subscribeSyncRoom(syncRoomCode, {
      onStatusChange: (status) => {
        setSyncStatus(status);
      },
      onUpdate: async (data) => {
        if (!data.snapshot) return;
        await importDbSnapshot(data.snapshot);
        await refreshLocalState();
        setSyncVersion(data.version);
        setLastSyncedAt(data.updatedAt || new Date().toISOString());
        setSyncStatus('connected');

        sendAuthHeartbeat().then((devices) => {
          if (devices) setActiveDevices(devices);
        });

        const evt = data.lastEvent;
        if (evt?.type === 'nfc_tap') {
          playNfcTapChime();
          const sourceDevice = evt.deviceLabel || 'Phone';
          setLastSyncNote(`NFC Tap synced from ${sourceDevice}: ${evt.medicationName || 'Medication'}`);
          setNfcNotification({
            doseEventId: evt.doseEventId || `dose-sync-${Date.now()}`,
            medicationName: evt.medicationName || 'Medication',
            dosageStrength: evt.dosageStrength,
            remainingStock: evt.remainingStock,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            method: 'nfc',
            syncedFrom: sourceDevice,
          });
        } else if (evt?.type === 'nfc_link') {
          setLastSyncNote(`NFC card linked on ${evt.deviceLabel || 'Phone'} for ${evt.medicationName || 'medication'}`);
        } else if (evt?.type === 'dose_undo') {
          setLastSyncNote(`Dose log undone on ${evt.deviceLabel || 'paired device'}`);
          setNfcNotification(prev => (prev && evt.doseEventId && prev.doseEventId === evt.doseEventId ? null : prev));
        } else {
          setLastSyncNote(`Account synced from ${evt?.deviceLabel || 'paired device'}`);
        }
      },
    });

    return () => {
      unsubscribe();
    };
  }, [authUser?.id, syncRoomCode]);

  // Periodic heartbeat so all devices see connected device count in real time
  useEffect(() => {
    if (!authUser) return;
    const timer = window.setInterval(async () => {
      const devices = await sendAuthHeartbeat();
      if (devices) setActiveDevices(devices);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [authUser?.id]);

  // Demo seed handler
  const handleLoadDemoData = async (profileType: DemoProfileType = 'green') => {
    await seedDemoData(true, profileType);
    await refreshLocalState();
    setIsOnboardingOpen(false);
    await pushCurrentState({ type: 'state_sync' });
  };

  // Reset database handler
  const handleResetData = async () => {
    await resetDatabase();
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Onboarding completion handler
  const handleCompleteOnboarding = async (newUser: UserProfile, newCaregiver: CaregiverConfig) => {
    await db.userProfile.put(newUser);
    await db.caregiver.put(newCaregiver);
    await refreshLocalState();
    setIsOnboardingOpen(false);
    await pushCurrentState({ type: 'state_sync' });
  };

  // Medication handlers
  const handleAddMedication = async (medData: Omit<Medication, 'id' | 'createdAt' | 'updatedAt'>) => {
    const newMed: Medication = {
      ...medData,
      id: `med-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await db.medications.put(newMed);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync', medicationId: newMed.id, medicationName: newMed.name });
  };

  const handleUpdateMedication = async (med: Medication) => {
    await db.medications.put({
      ...med,
      updatedAt: new Date().toISOString()
    });
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync', medicationId: med.id, medicationName: med.name });
  };

  const handleDeleteMedication = async (id: string) => {
    await db.medications.delete(id);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync', medicationId: id });
  };

  const handleLinkNfcTag = async (medicationId: string, nfcTagId: string) => {
    await db.medications.update(medicationId, {
      nfcTagId,
      updatedAt: new Date().toISOString()
    });
    const med = medications.find(m => m.id === medicationId) || (await db.medications.get(medicationId));
    await refreshLocalState();
    await pushCurrentState({
      type: 'nfc_link',
      medicationId,
      medicationName: med?.name,
      tagId: nfcTagId,
    });
  };

  // Dose Confirmation Handler (Decrements stock & logs event)
  const handleConfirmDose = async (medicationId: string, method: 'nfc' | 'manual', scheduledTime?: string): Promise<DoseEvent> => {
    const med = medications.find(m => m.id === medicationId) || (await db.medications.get(medicationId));
    const nowIso = new Date().toISOString();
    const sched = scheduledTime || nowIso;

    const newEvent: DoseEvent = {
      id: `dose-${Date.now()}`,
      medicationId,
      medicationName: med?.name || 'Medication',
      scheduledTime: sched,
      loggedAt: nowIso,
      doseStatus: 'confirmed',
      method,
      notes: `${method === 'nfc' ? 'NFC Hardware verification' : 'Manual verification'} confirmed by user.`,
    };

    // Save event
    await db.doseEvents.put(newEvent);

    // Decrement stock
    let finalStock = med?.currentStock ?? 0;
    if (med && med.currentStock > 0) {
      finalStock = med.currentStock - 1;
      await db.medications.update(med.id, {
        currentStock: finalStock,
        updatedAt: nowIso
      });

      // Audit adjustment
      const adj: StockAdjustment = {
        id: `adj-${Date.now()}`,
        medicationId: med.id,
        medicationName: med.name,
        delta: -1,
        previousStock: med.currentStock,
        newStock: finalStock,
        reason: 'dose_logged',
        timestamp: nowIso
      };
      await db.stockAdjustments.put(adj);
    }

    await refreshLocalState();

    // Trigger on-screen confirmation notification with motion for NFC
    if (method === 'nfc') {
      playNfcTapChime();
      setNfcNotification({
        doseEventId: newEvent.id,
        medicationName: med?.name || 'Medication',
        dosageStrength: med?.dosageStrength,
        remainingStock: finalStock,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        method: 'nfc',
      });
    }

    await pushCurrentState({
      type: method === 'nfc' ? 'nfc_tap' : 'state_sync',
      doseEventId: newEvent.id,
      medicationId,
      medicationName: med?.name || 'Medication',
      dosageStrength: med?.dosageStrength,
      remainingStock: finalStock,
      method,
    });

    return newEvent;
  };

  // Correct Accidental Log Handler
  const handleCorrectDose = async (doseEventId: string) => {
    const event = await db.doseEvents.get(doseEventId);
    if (!event) return;

    // Delete or cancel event
    await db.doseEvents.delete(doseEventId);

    // Restore stock
    const med = await db.medications.get(event.medicationId);
    if (med) {
      const restored = med.currentStock + 1;
      await db.medications.update(med.id, {
        currentStock: restored,
        updatedAt: new Date().toISOString()
      });

      const adj: StockAdjustment = {
        id: `adj-${Date.now()}`,
        medicationId: med.id,
        medicationName: med.name,
        delta: 1,
        previousStock: med.currentStock,
        newStock: restored,
        reason: 'correction',
        timestamp: new Date().toISOString()
      };
      await db.stockAdjustments.put(adj);
    }

    await refreshLocalState();
    await pushCurrentState({
      type: 'dose_undo',
      doseEventId,
      medicationId: event.medicationId,
      medicationName: event.medicationName,
    });
  };

  // Manual Stock Update Handler
  const handleUpdateStock = async (medicationId: string, newStock: number, reason: StockAdjustment['reason']) => {
    const med = medications.find(m => m.id === medicationId);
    if (!med) return;

    const delta = newStock - med.currentStock;
    await db.medications.update(medicationId, {
      currentStock: newStock,
      updatedAt: new Date().toISOString()
    });

    const adj: StockAdjustment = {
      id: `adj-${Date.now()}`,
      medicationId,
      medicationName: med.name,
      delta,
      previousStock: med.currentStock,
      newStock,
      reason,
      timestamp: new Date().toISOString()
    };
    await db.stockAdjustments.put(adj);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync', medicationId, medicationName: med.name });
  };

  // Caregiver update
  const handleUpdateCaregiver = async (cfg: CaregiverConfig) => {
    await db.caregiver.put(cfg);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Caregiver escalation event trigger
  const handleTriggerEscalationEvent = async (eventData: Omit<EscalationEvent, 'id' | 'triggeredAt'>) => {
    const newEvent: EscalationEvent = {
      ...eventData,
      id: `esc-${Date.now()}`,
      triggeredAt: new Date().toISOString(),
    };
    await db.escalationEvents.put(newEvent);

    // Optional backend sync
    try {
      await fetch('/api/caregiver/escalate-simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          medicationId: eventData.medicationId,
          medicationName: eventData.medicationName,
          scheduledTime: eventData.scheduledTime,
          caregiverName: caregiver?.name || 'Caregiver',
          caregiverPhone: caregiver?.phone || '',
          reason: eventData.reason,
          isQuietHours: eventData.status === 'quiet_hours_blocked',
          consentGranted: !!caregiver?.escalationEnabled,
        })
      });
    } catch (e) {
      // Offline safe fallback
    }

    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Cancel escalation event
  const handleCancelEscalationEvent = async (id: string) => {
    await db.escalationEvents.update(id, { status: 'cancelled' });
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Sync canonical patient records into backend sharing vault (only when patient grants/updates consent)
  const syncCanonicalPatientSharingVault = async () => {
    const snap = await exportDbSnapshot();
    const activeUser = snap.userProfile[0];
    if (!activeUser) return;
    const sharedAiChats = (snap.aiConversations || []).filter(
      (c) => c.userId === activeUser.id && c.sharedWithDoctor === true
    );
    await syncPatientVaultForSharing({
      patientId: activeUser.id,
      patientName: activeUser.fullName,
      profile: activeUser,
      records: {
        conditions: snap.medicalConditions || [],
        surgeries: snap.surgeries || [],
        medications: snap.medications || [],
        medicationHistory: snap.medicationHistory || [],
        doseEvents: snap.doseEvents || [],
        allergies: snap.allergies || [],
        familyHistory: snap.familyHistory || [],
        reports: snap.uploadedReports || [],
        bloodPressureReadings: snap.bloodPressureReadings || [],
        glucoseReadings: snap.glucoseReadings || [],
        heartRateReadings: snap.heartRateReadings || [],
        activityRecords: snap.activityRecords || [],
        dailyIssues: snap.dailyIssues || [],
        aiConversations: sharedAiChats,
      },
    });
  };

  // Teleconsultation booking
  const handleBookConsultation = async (
    bookingData: Omit<ConsultationBooking, 'id' | 'bookedAt'>,
    consentData: Omit<RecordSharingConsent, 'id' | 'grantedAt'>
  ) => {
    const bookingId = `consult-${Date.now()}`;
    const consentId = `consent-${Date.now()}`;
    const nowIso = new Date().toISOString();

    const booking: ConsultationBooking = {
      ...bookingData,
      id: bookingId,
      sharedConsentId: consentId,
      bookedAt: nowIso,
    };

    const consent: RecordSharingConsent = {
      ...consentData,
      id: consentId,
      consultationId: bookingId,
      grantedAt: nowIso,
    };

    await db.consultations.put(booking);
    await db.recordSharingConsents.put(consent);

    // Sync booking & explicit consent with FastAPI backend for Doctor Portal access
    try {
      await fetch('/api/consultations/book', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          ...booking,
          patientId: user?.id || 'local-user',
          patientName: user?.fullName || 'Patient',
        })
      });
      await syncCanonicalPatientSharingVault();
      await grantDoctorSharingConsent({
        id: consentId,
        patientId: user?.id || 'local-user',
        patientName: user?.fullName || 'Patient',
        doctorId: bookingData.clinicianId,
        doctorName: bookingData.clinicianName,
        consultationId: bookingId,
        shareMedications: consentData.shareMedications,
        shareMedicalHistory: true,
        shareReports: true,
        shareVitals: true,
        shareSymptoms: true,
        shareRecentLogs: consentData.shareRecentLogs,
        shareHealthInsights: consentData.shareHealthInsights,
        shareAiConversations: Boolean(consentData.shareAiConversations),
        expiresInDays: 30,
      });
    } catch (e) {
      // Offline safe fallback
    }

    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Explicit Doctor Access Grant (from Data Ownership Centre)
  const handleGrantDoctorConsent = async (payload: {
    doctorId: string;
    doctorName: string;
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
  }) => {
    const consentId = `consent-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const expIso = new Date(Date.now() + (payload.expiresInDays || 30) * 86400000).toISOString();
    await db.recordSharingConsents.put({
      id: consentId,
      consultationId: payload.consultationId,
      recipientType: 'clinician',
      recipientName: payload.doctorName,
      shareMedications: payload.shareMedications,
      shareRecentLogs: payload.shareRecentLogs,
      shareHealthInsights: payload.shareHealthInsights,
      shareAiConversations: Boolean(payload.shareAiConversations),
      grantedAt: nowIso,
      expiresAt: expIso,
    });
    await syncCanonicalPatientSharingVault();
    await grantDoctorSharingConsent({
      id: consentId,
      patientId: user?.id || 'local-user',
      patientName: user?.fullName || 'Patient',
      ...payload,
    });
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Revoke sharing consent
  const handleRevokeConsent = async (consentId: string) => {
    await db.recordSharingConsents.delete(consentId);
    try {
      await revokeDoctorSharingConsent(consentId, user?.id);
    } catch {
      // Offline safe fallback
    }
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Daily Issue Journal handlers
  const handleAddDailyIssue = async (issueData: Omit<DailyIssueLog, 'id' | 'loggedAt'>) => {
    const newIssue: DailyIssueLog = {
      ...issueData,
      id: `issue-${Date.now()}`,
      loggedAt: new Date().toISOString(),
    };
    await db.dailyIssues.put(newIssue);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  const handleToggleDailyIssue = async (id: string, discussed: boolean) => {
    await db.dailyIssues.update(id, { discussedWithDoctor: discussed });
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  const handleDeleteDailyIssue = async (id: string) => {
    await db.dailyIssues.delete(id);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  const handleSaveAiChatEntry = async (entry: AiConversationEntry) => {
    await db.aiConversations.put(entry);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  const handleToggleAiChatShare = async (entryId: string, shared: boolean) => {
    await db.aiConversations.update(entryId, { sharedWithDoctor: shared });
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Personal Medical History handlers
  const handleToggleAiHistoryConsent = async (granted: boolean) => {
    if (!user) return;
    await db.userProfile.put({
      ...user,
      aiHistoryConsent: granted,
      aiHistoryConsentUpdatedAt: new Date().toISOString(),
    });
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  const makeHistoryUpsert = <T extends { id: string }>(table: any) => async (rec: T) => {
    await table.put(rec);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  const makeHistoryDelete = (table: any) => async (id: string) => {
    await table.delete(id);
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Restore Decrypted Vault
  const handleRestoreVaultData = async (vault: any) => {
    if (!vault) return;
    await db.transaction('rw', [
      db.userProfile,
      db.medications,
      db.doseEvents,
      db.caregiver,
      db.escalationEvents,
      db.consultations,
      db.recordSharingConsents,
    ], async () => {
      if (vault.user) await db.userProfile.put(vault.user);
      if (vault.caregiver) await db.caregiver.put(vault.caregiver);
      if (vault.medications?.length) await db.medications.bulkPut(vault.medications);
      if (vault.doseEvents?.length) await db.doseEvents.bulkPut(vault.doseEvents);
      if (vault.consultations?.length) await db.consultations.bulkPut(vault.consultations);
      if (vault.sharingConsents?.length) await db.recordSharingConsents.bulkPut(vault.sharingConsents);
    });
    await refreshLocalState();
    await pushCurrentState({ type: 'state_sync' });
  };

  // Sync modal handlers
  const handleJoinSyncRoom = async (rawCode: string): Promise<{ ok: boolean; message: string }> => {
    const code = normalizeRoomCode(rawCode);
    const remote = await pullSyncRoom(code);
    if (!remote) {
      setSyncStatus('offline');
      return {
        ok: false,
        message: 'Unable to reach sync backend. Check that FastAPI is running or network is online.',
      };
    }

    setStoredRoomCode(code);
    syncRoomRef.current = code;
    setSyncRoomCode(code);
    setSyncStatus('connected');

    if (remote.exists && remote.snapshot) {
      await importDbSnapshot(remote.snapshot);
      setStoredSyncVersion(remote.version);
      setSyncVersion(remote.version);
      setLastSyncedAt(remote.updatedAt || new Date().toISOString());
      setLastSyncNote(`Connected to room ${code}`);
      await refreshLocalState();
      return {
        ok: true,
        message: `Paired with ${code}! Account and NFC tags synced to this device.`,
      };
    }

    await pushCurrentState({ type: 'state_sync' });
    setLastSyncNote(`Initialized sync room ${code}`);
    return {
      ok: true,
      message: `Created & linked room ${code} with this device's current data.`,
    };
  };

  const handleCreateNewSyncRoom = async () => {
    const nextCode = generateRoomCode();
    setStoredRoomCode(nextCode);
    syncRoomRef.current = nextCode;
    setSyncRoomCode(nextCode);
    setSyncVersion(0);
    setLastSyncNote(`Generated new sync code ${nextCode}`);
    await pushCurrentState({ type: 'state_sync' });
  };

  const handleForceSync = async () => {
    const code = syncRoomRef.current;
    const remote = await pullSyncRoom(code);
    if (!remote) {
      setSyncStatus('offline');
      return;
    }
    setSyncStatus('connected');
    if (remote.exists && remote.snapshot && remote.version > getStoredSyncVersion()) {
      await importDbSnapshot(remote.snapshot);
      setStoredSyncVersion(remote.version);
      setSyncVersion(remote.version);
      setLastSyncedAt(remote.updatedAt || new Date().toISOString());
      setLastSyncNote(`Pulled latest state (v${remote.version})`);
      await refreshLocalState();
    } else {
      await pushCurrentState({ type: 'state_sync' });
      setLastSyncNote('Pushed local state to sync room');
    }
  };

  if (portalRole === 'doctor') {
    return <DoctorPortal onSwitchToPatient={() => switchPortalRole('patient')} />;
  }

  if (authLoading || (authUser && isLoading)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-800 text-white flex items-center justify-center mx-auto animate-pulse">
            <span className="font-bold text-lg">HV</span>
          </div>
          <p className="text-xs font-semibold text-charcoal-700">
            {authLoading ? 'Checking HealthVault Session...' : 'Syncing Your HealthVault...'}
          </p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <LoginPage onAuthSuccess={handleAuthSuccess} initialPairCode={initialPairCode} />;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col antialiased">
      {/* Persistent Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSwitchToDoctor={() => switchPortalRole('doctor')}
      />

      {/* Main Content Area */}
      <div className="lg:pl-64 flex flex-col flex-1">
        {/* Top Header */}
        <Header
          user={user}
          authUser={authUser}
          activeDevices={activeDevices}
          medications={medications}
          doseEvents={doseEvents}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenNfcModal={() => setNfcModalOpen(true)}
          onOpenSyncModal={() => setSyncModalOpen(true)}
          syncRoomCode={syncRoomCode}
          syncStatus={syncStatus}
          saveStatus={saveStatus}
          saveError={saveError}
          onRetrySave={() => pushCurrentState(pendingSaveEventRef.current || { type: 'state_sync' })}
          onOpenAutoCall={() => setAutoCallModalOpen(true)}
          onLoadDemoData={handleLoadDemoData}
          onResetData={handleResetData}
          onLogout={handleLogout}
          onNavigate={setActiveTab}
        />

        {/* View Router */}
        <main key={activeTab} className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto animate-fade-up">
          {activeTab === 'overview' && (
            <OverviewView
              user={user}
              medications={medications}
              doseEvents={doseEvents}
              caregiver={caregiver}
              onNavigate={setActiveTab}
              onOpenNfcModal={() => setNfcModalOpen(true)}
              onConfirmManualDose={(medId, schedTime) => handleConfirmDose(medId, 'manual', schedTime).then(() => {})}
              onOpenAddMedication={() => {
                setActiveTab('medications');
                setAddMedModalOpen(true);
              }}
            />
          )}

          {activeTab === 'medications' && (
            <MedicationsView
              medications={medications}
              onAddMedication={handleAddMedication}
              onUpdateMedication={handleUpdateMedication}
              onDeleteMedication={handleDeleteMedication}
              onOpenNfcModal={() => setNfcModalOpen(true)}
              isAddModalOpen={addMedModalOpen}
              onCloseAddModal={() => setAddMedModalOpen(false)}
            />
          )}

          {activeTab === 'schedule' && (
            <ScheduleView
              medications={medications}
              doseEvents={doseEvents}
              onConfirmDose={(medId, schedTime) => handleConfirmDose(medId, 'manual', schedTime).then(() => {})}
              onCorrectDose={handleCorrectDose}
              onOpenNfcModal={() => setNfcModalOpen(true)}
            />
          )}

          {activeTab === 'stock' && (
            <StockMonitorView
              medications={medications}
              onUpdateStock={handleUpdateStock}
            />
          )}

          {activeTab === 'insights' && (
            <HealthInsightsView
              medications={medications}
              doseEvents={doseEvents}
              onSeedDemoData={handleLoadDemoData}
            />
          )}

          {activeTab === 'trackers' && (
            <HealthTrackersView
              medications={medications}
              userName={user?.fullName?.split(' ')[0] || authUser?.fullName?.split(' ')[0] || 'you'}
              persistedTrackers={healthTrackers}
              persistedBiometrics={biometrics}
              onUpdateTrackers={async (nextTrackers) => {
                await db.appKv.put({ key: 'healthTrackers', value: nextTrackers });
                await refreshLocalState();
                await pushCurrentState({ type: 'state_sync' });
              }}
              onUpdateBiometrics={async (nextBiometrics) => {
                await db.appKv.put({ key: 'biometrics', value: nextBiometrics });
                await refreshLocalState();
                await pushCurrentState({ type: 'state_sync' });
              }}
            />
          )}

          {activeTab === 'medical_history' && (
            <MedicalHistoryView
              user={user}
              medications={medications}
              conditions={conditions}
              surgeries={surgeries}
              medicationHistory={medicationHistory}
              allergies={allergies}
              familyHistory={familyHistory}
              reports={uploadedReports}
              bloodPressure={bloodPressureReadings}
              glucoseReadings={glucoseReadings}
              heartRateReadings={heartRateReadings}
              activityRecords={activityRecords}
              onToggleAiConsent={handleToggleAiHistoryConsent}
              onSaveCondition={makeHistoryUpsert(db.medicalConditions)}
              onDeleteCondition={makeHistoryDelete(db.medicalConditions)}
              onSaveSurgery={makeHistoryUpsert(db.surgeries)}
              onDeleteSurgery={makeHistoryDelete(db.surgeries)}
              onSaveMedHistory={makeHistoryUpsert(db.medicationHistory)}
              onDeleteMedHistory={makeHistoryDelete(db.medicationHistory)}
              onSaveAllergy={makeHistoryUpsert(db.allergies)}
              onDeleteAllergy={makeHistoryDelete(db.allergies)}
              onSaveFamilyHistory={makeHistoryUpsert(db.familyHistory)}
              onDeleteFamilyHistory={makeHistoryDelete(db.familyHistory)}
              onSaveReport={makeHistoryUpsert(db.uploadedReports)}
              onDeleteReport={makeHistoryDelete(db.uploadedReports)}
              onSaveBloodPressure={makeHistoryUpsert(db.bloodPressureReadings)}
              onDeleteBloodPressure={makeHistoryDelete(db.bloodPressureReadings)}
              onSaveGlucose={makeHistoryUpsert(db.glucoseReadings)}
              onDeleteGlucose={makeHistoryDelete(db.glucoseReadings)}
              onSaveHeartRate={makeHistoryUpsert(db.heartRateReadings)}
              onDeleteHeartRate={makeHistoryDelete(db.heartRateReadings)}
              onSaveActivity={makeHistoryUpsert(db.activityRecords)}
              onDeleteActivity={makeHistoryDelete(db.activityRecords)}
              onNavigateToMeds={() => setActiveTab('medications')}
            />
          )}

          {activeTab === 'chatbot' && (
            <SymptomChatbotView
              user={user}
              medications={medications}
              conditions={conditions}
              surgeries={surgeries}
              medicationHistory={medicationHistory}
              allergies={allergies}
              familyHistory={familyHistory}
              reports={uploadedReports}
              bloodPressure={bloodPressureReadings}
              glucoseReadings={glucoseReadings}
              heartRateReadings={heartRateReadings}
              activityRecords={activityRecords}
              onToggleAiConsent={handleToggleAiHistoryConsent}
              onNavigateToHistory={() => setActiveTab('medical_history')}
              dailyIssues={dailyIssues}
              persistedMessages={chatHistory}
              onUpdateChatHistory={async (nextMessages) => {
                await db.chatHistory.clear();
                if (nextMessages.length) await db.chatHistory.bulkPut(nextMessages);
                setChatHistory(nextMessages);
                await pushCurrentState({ type: 'state_sync' });
              }}
              savedAiChats={aiConversations}
              onSaveAiChatEntry={handleSaveAiChatEntry}
              onToggleAiChatShare={handleToggleAiChatShare}
              onAddIssue={handleAddDailyIssue}
              onToggleDiscussed={handleToggleDailyIssue}
              onDeleteIssue={handleDeleteDailyIssue}
              onOpenCallNow={() => setAutoCallModalOpen(true)}
            />
          )}

          {activeTab === 'caregiver' && (
            <CaregiverView
              caregiver={caregiver}
              medications={medications}
              escalationEvents={escalationEvents}
              onUpdateCaregiver={handleUpdateCaregiver}
              onTriggerEscalationEvent={handleTriggerEscalationEvent}
              onCancelEscalationEvent={handleCancelEscalationEvent}
            />
          )}

          {activeTab === 'teleconsultation' && (
            <TeleconsultationView
              patientId={user?.id}
              consultations={consultations}
              medications={medications}
              doseEvents={doseEvents}
              insights={[]}
              dailyIssues={dailyIssues}
              onBookConsultation={handleBookConsultation}
            />
          )}

          {activeTab === 'data_ownership' && (
            <DataOwnershipView
              user={user}
              medications={medications}
              doseEvents={doseEvents}
              caregiver={caregiver}
              consultations={consultations}
              sharingConsents={sharingConsents}
              documents={documents}
              onRefreshDocuments={refreshDocumentsList}
              onRevokeConsent={handleRevokeConsent}
              onGrantDoctorConsent={handleGrantDoctorConsent}
              onRestoreVaultData={handleRestoreVaultData}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              authUser={authUser}
              onUpdateProfile={async (u) => {
                await db.userProfile.put(u);
                await refreshLocalState();
                await pushCurrentState({ type: 'state_sync' });
              }}
              onLoadDemoData={handleLoadDemoData}
              onResetData={handleResetData}
              syncRoomCode={syncRoomCode}
              syncStatus={syncStatus}
              onOpenSyncModal={() => setSyncModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* NFC Modal */}
      <NfcModal
        isOpen={nfcModalOpen}
        onClose={() => setNfcModalOpen(false)}
        medications={medications}
        onConfirmDose={handleConfirmDose}
        onCorrectDose={handleCorrectDose}
        onLinkNfcTag={handleLinkNfcTag}
        syncRoomCode={syncRoomCode}
        syncStatus={syncStatus}
        autoConfirmNfc={preferences.autoConfirmNfc}
        onUpdateAutoConfirmNfc={async (enabled) => {
          const nextPrefs = { ...preferences, autoConfirmNfc: enabled };
          await db.appKv.put({ key: 'preferences', value: nextPrefs });
          setPreferences(nextPrefs);
          await pushCurrentState({ type: 'state_sync' });
        }}
      />

      {/* Cross-Device Phone <-> Mac Sync Modal */}
      <SyncDevicesModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        roomCode={syncRoomCode}
        syncStatus={syncStatus}
        syncVersion={syncVersion}
        lastSyncedAt={lastSyncedAt}
        lastSyncNote={lastSyncNote}
        activeDevices={activeDevices}
        accountEmail={authUser.email}
        onJoinRoom={handleJoinSyncRoom}
        onCreateNewRoom={handleCreateNewSyncRoom}
        onForceSync={handleForceSync}
      />

      {/* Auto-Call Reminder Modal (Judge Demo) */}
      <AutoCallModal
        isOpen={autoCallModalOpen}
        onClose={() => setAutoCallModalOpen(false)}
        onOpenChatbot={() => setActiveTab('chatbot')}
        onConfirmMeds={() => setNfcModalOpen(true)}
        onOpenCaregiver={() => setActiveTab('caregiver')}
        medications={medications}
        caregiver={caregiver}
        userName={user?.fullName?.split(' ')[0]}
      />

      {/* First-time Onboarding Wizard */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onComplete={handleCompleteOnboarding}
        onLoadDemo={handleLoadDemoData}
      />

      {/* On-Screen Animated NFC Tap Confirmation Notification */}
      <NfcTapNotification
        notification={nfcNotification}
        onDismiss={() => setNfcNotification(null)}
        onUndo={handleCorrectDose}
      />
    </div>
  );
};

export default App;
