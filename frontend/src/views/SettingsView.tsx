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

interface SettingsViewProps {
  user: UserProfile | null;
  onUpdateProfile: (user: UserProfile) => Promise<void>;
  onLoadDemoData: (profileType?: DemoProfileType) => Promise<void>;
  onResetData: () => Promise<void>;
  syncRoomCode?: string;
  syncStatus?: SyncConnectionState;
  onOpenSyncModal?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  onUpdateProfile,
  onLoadDemoData,
  onResetData,
  syncRoomCode,
  syncStatus,
  onOpenSyncModal,
}) => {
  const [fullName, setFullName] = useState(user?.fullName || 'Ananya Sharma');
  const [age, setAge] = useState(user?.age || 32);
  const [emergencyContact, setEmergencyContact] = useState(user?.emergencyContact || 'Rohan (+1 555-234-5678)');
  const [profilePhoto, setProfilePhoto] = useState(
    user?.profilePhoto || 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80'
  );
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [backendStatus, setBackendStatus] = useState<string>('Testing...');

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
    if (!user) return;
    await onUpdateProfile({
      ...user,
      fullName: fullName.trim(),
      age: Number(age) || 30,
      emergencyContact: emergencyContact.trim(),
      profilePhoto: profilePhoto.trim(),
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
          <div className="flex items-center space-x-2 border-b border-charcoal-100 pb-3">
            <User className="w-4 h-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-charcoal-900">Personal Health Profile</h2>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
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
              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  Emergency Contact
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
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
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                Avatar Photo URL
              </label>
              <input
                type="text"
                value={profilePhoto}
                onChange={(e) => setProfilePhoto(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
              />
            </div>

            <div className="pt-2 flex items-center justify-between">
              {saveSuccess ? (
                <span className="text-xs text-emerald-800 font-bold flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Profile updated locally.</span>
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
