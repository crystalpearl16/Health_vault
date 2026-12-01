import React, { useState } from 'react';
import {
  Settings as SettingsIcon,
  User,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  ShieldCheck,
  Server,
  Radio,
  Lock,
  Database,
  Phone,
  Smartphone
} from 'lucide-react';
import { UserProfile } from '../types';
import { DemoProfileType } from '../db/demoData';
import { isWebCryptoAvailable } from '../utils/crypto';
import { isWebNfcSupported } from '../utils/nfc';
import { SyncConnectionState } from '../utils/syncEngine';
import { AuthUser } from '../utils/authApi';

interface SettingsViewProps {
  user: UserProfile | null;
  authUser?: AuthUser | null;
  onUpdateProfile: (user: UserProfile) => Promise<void>;
  onLoadDemoData: (profileType?: DemoProfileType) => Promise<void>;
  onResetData: () => Promise<void>;
  syncRoomCode?: string;
  syncStatus?: SyncConnectionState;
  onOpenSyncModal?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  authUser,
  onUpdateProfile,
  onLoadDemoData,
  onResetData,
  syncRoomCode,
  syncStatus,
  onOpenSyncModal,
}) => {
  const [fullName, setFullName] = useState(user?.fullName || authUser?.fullName || '');
  const [age, setAge] = useState(user?.age || 30);
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || '');
  const [bloodGroup, setBloodGroup] = useState(user?.bloodGroup || '');
  const [allergies, setAllergies] = useState(user?.allergies || '');
  const [medicalConditions, setMedicalConditions] = useState(user?.medicalConditions || '');
  const [emergencyContact, setEmergencyContact] = useState(user?.emergencyContact || '');
  const [doctorName, setDoctorName] = useState(user?.doctorName || '');
  const [hospitalName, setHospitalName] = useState(user?.hospitalName || '');
  const [doctorPhone, setDoctorPhone] = useState(user?.doctorPhone || '');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [backendStatus, setBackendStatus] = useState<string>('Testing...');

  React.useEffect(() => {
    if (user) {
      setFullName(user.fullName || authUser?.fullName || '');
      setAge(user.age || 30);
      setDateOfBirth(user.dateOfBirth || '');
      setBloodGroup(user.bloodGroup || '');
      setAllergies(user.allergies || '');
      setMedicalConditions(user.medicalConditions || '');
      setEmergencyContact(user.emergencyContact || '');
      setDoctorName(user.doctorName || '');
      setHospitalName(user.hospitalName || '');
      setDoctorPhone(user.doctorPhone || '');
    }
  }, [user, authUser?.fullName]);

  React.useEffect(() => {
    fetch('/api/health')
      .then(res => res.json())
      .then(data => {
        setBackendStatus(data.status === 'healthy' ? 'Online (FastAPI :8000)' : 'Error');
      })
      .catch(() => {
        setBackendStatus('Local Offline Fallback (FastAPI optional)');
      });
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const baseUser: UserProfile = user || {
      id: authUser?.id || `user-${Date.now()}`,
      fullName: fullName.trim() || authUser?.fullName || 'User',
      age: Number(age) || 30,
      emergencyContact: emergencyContact.trim(),
      createdAt: new Date().toISOString(),
      onboarded: true,
    };
    await onUpdateProfile({
      ...baseUser,
      fullName: fullName.trim(),
      age: Number(age) || 30,
      dateOfBirth: dateOfBirth.trim(),
      bloodGroup: bloodGroup.trim(),
      allergies: allergies.trim(),
      medicalConditions: medicalConditions.trim(),
      emergencyContact: emergencyContact.trim(),
      doctorName: doctorName.trim(),
      hospitalName: hospitalName.trim(),
      doctorPhone: doctorPhone.trim(),
    });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-charcoal-900 tracking-tight">
          Settings & System Diagnostics
        </h1>
        <p className="text-xs text-charcoal-500">
          Manage your personal profile, review system capabilities, and trigger demo states.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Profile Settings Form */}
        <div className="p-6 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b border-charcoal-100 pb-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-full bg-charcoal-100 border border-charcoal-200 flex items-center justify-center text-charcoal-600 shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-charcoal-900">Personal & Medical Profile</h2>
                {authUser?.email && (
                  <p className="text-[11px] text-charcoal-500">{authUser.email}</p>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  Age
                </label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  Blood Group
                </label>
                <input
                  type="text"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  placeholder="e.g. O+, A-, B+"
                  className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                Emergency Contact
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="text"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="Name & phone number"
                  className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
                {emergencyContact.replace(/[^+\d]/g, '') && (
                  <a
                    href={`tel:${emergencyContact.replace(/[^+\d]/g, '')}`}
                    title="Call Emergency Contact"
                    className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shrink-0 transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                Allergies
              </label>
              <input
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="e.g. Penicillin, Peanuts, None"
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                Medical History / Chronic Conditions
              </label>
              <textarea
                rows={2}
                value={medicalConditions}
                onChange={(e) => setMedicalConditions(e.target.value)}
                placeholder="e.g. Hypertension, Type 2 Diabetes, Past surgeries..."
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
              />
            </div>

            <div className="pt-2 border-t border-charcoal-100 space-y-3">
              <p className="text-[11px] font-bold text-charcoal-700 uppercase tracking-wider">
                Primary Doctor & Hospital Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                    Doctor Name
                  </label>
                  <input
                    type="text"
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    placeholder="e.g. Dr. Patel"
                    className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                    Doctor Phone
                  </label>
                  <input
                    type="text"
                    value={doctorPhone}
                    onChange={(e) => setDoctorPhone(e.target.value)}
                    placeholder="+1 555-0100"
                    className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  Hospital / Clinic Affiliation
                </label>
                <input
                  type="text"
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  placeholder="e.g. City General Hospital"
                  className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between">
              {saveSuccess ? (
                <span className="text-xs text-emerald-800 font-bold flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Saved permanently to your HealthVault account.</span>
                </span>
              ) : <div />}

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold shadow-xs"
              >
                Save Profile
              </button>
            </div>
          </form>
        </div>

        {/* Demo Controls & Diagnostics */}
        <div className="space-y-6">
          {/* Demo Controls Box */}
          <div className="p-6 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-4">
            <div className="flex items-center space-x-2 border-b border-charcoal-100 pb-3">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-bold text-charcoal-900">wHACKiest 2026 Demo Data Controls</h2>
            </div>
            <p className="text-xs text-charcoal-600 leading-normal">
              Switch between the <strong>Green Profile</strong> (takes meds on time) and <strong>Red Profile</strong> (regularly misses meds) with matching reviews & stock alerts.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <button
                onClick={() => onLoadDemoData('green')}
                className="p-3.5 rounded-xl border-2 border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all"
              >
                <Sparkles className="w-4 h-4 text-emerald-700" />
                <span>Green Profile · Ananya</span>
                <span className="text-[10px] text-emerald-700 font-normal">On-time meds · Green reviews</span>
              </button>

              <button
                onClick={() => onLoadDemoData('red')}
                className="p-3.5 rounded-xl border-2 border-rose-500 bg-rose-50 hover:bg-rose-100 text-rose-900 text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all"
              >
                <Sparkles className="w-4 h-4 text-rose-600" />
                <span>Red Profile · Vikram</span>
                <span className="text-[10px] text-rose-700 font-normal">Missed meds · Red reviews</span>
              </button>

              <button
                onClick={() => {
                  if (confirm('Clear local database and reset?')) {
                    onResetData();
                  }
                }}
                className="p-3.5 rounded-xl border border-charcoal-200 bg-charcoal-50 hover:bg-charcoal-100 text-charcoal-800 text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all"
              >
                <RotateCcw className="w-4 h-4 text-charcoal-600" />
                <span>Reset Database</span>
                <span className="text-[10px] text-charcoal-500 font-normal">Clear all records</span>
              </button>
            </div>
          </div>

          {/* System Diagnostics */}
          <div className="p-6 rounded-2xl bg-surface border border-charcoal-100 shadow-xs space-y-3">
            <h2 className="text-xs font-bold text-charcoal-900 uppercase tracking-wider">
              System Architecture & Diagnostic Checks
            </h2>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-charcoal-50">
                <span className="flex items-center space-x-2 text-charcoal-700">
                  <Database className="w-3.5 h-3.5 text-emerald-700" />
                  <span>IndexedDB (Dexie.js)</span>
                </span>
                <span className="text-emerald-800 font-bold">Operational (Local)</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-charcoal-50">
                <span className="flex items-center space-x-2 text-charcoal-700">
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Web Crypto API (AES-GCM-256)</span>
                </span>
                <span className="text-emerald-800 font-bold">
                  {isWebCryptoAvailable() ? 'Supported' : 'Unavailable'}
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-charcoal-50">
                <span className="flex items-center space-x-2 text-charcoal-700">
                  <Radio className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Web NFC Standard</span>
                </span>
                <span className="text-charcoal-700 font-medium">
                  {isWebNfcSupported() ? 'Hardware Supported' : 'Simulated Sandbox Mode'}
                </span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-charcoal-50">
                <span className="flex items-center space-x-2 text-charcoal-700">
                  <Server className="w-3.5 h-3.5 text-emerald-700" />
                  <span>FastAPI Backend API</span>
                </span>
                <span className="text-charcoal-700 font-medium">{backendStatus}</span>
              </div>

              {onOpenSyncModal && (
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                  <span className="flex items-center space-x-2 text-emerald-950 font-medium">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                    <span>
                      Phone ↔ Mac Sync ({syncRoomCode || 'HV-SYNC'}) ·{' '}
                      <strong className="capitalize">{syncStatus || 'connected'}</strong>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={onOpenSyncModal}
                    className="px-2.5 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold transition-colors"
                  >
                    Pair / QR
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
