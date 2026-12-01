import React, { useEffect, useState } from 'react';
import {
  Stethoscope,
  ShieldCheck,
  Lock,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  User,
} from 'lucide-react';
import { VerifiedDoctorProfile } from '../types';
import { fetchDoctorDirectory, loginDoctor } from '../utils/doctorApi';

interface DoctorLoginViewProps {
  onLoginSuccess: (doctor: VerifiedDoctorProfile) => void;
  onSwitchToPatient: () => void;
}

export const DoctorLoginView: React.FC<DoctorLoginViewProps> = ({
  onLoginSuccess,
  onSwitchToPatient,
}) => {
  const [directory, setDirectory] = useState<VerifiedDoctorProfile[]>([]);
  const [email, setEmail] = useState('sarah.mitchell@healthvault.org');
  const [password, setPassword] = useState('DoctorVault#2026');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchDoctorDirectory().then(setDirectory);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await loginDoctor(email, password);
      onLoginSuccess(res.doctor);
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Left: Clinician Security Context */}
        <div className="lg:col-span-5 p-7 bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <button
              type="button"
              onClick={onSwitchToPatient}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Patient Portal</span>
            </button>

            <div className="flex items-center space-x-3 pt-2">
              <div className="w-11 h-11 rounded-2xl bg-emerald-700/90 text-white flex items-center justify-center shadow-md">
                <Stethoscope className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white">HealthVault Clinician</h1>
                <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">
                  Verified Doctor Portal
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Role-isolated clinical workspace. Access is restricted strictly to patients who have granted explicit record-sharing consent or via audited emergency NFC break-glass.
            </p>
          </div>

          <div className="space-y-2.5 text-[11px] text-slate-300">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Backend PBKDF2-SHA256 &amp; Bearer session verification</span>
            </div>
            <div className="flex items-center space-x-2">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Zero unauthorized patient directory browsing</span>
            </div>
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Every clinical view &amp; NFC scan logged to audit trail</span>
            </div>
          </div>
        </div>

        {/* Right: Login Form + Verified Clinician Quick Picker */}
        <div className="lg:col-span-7 p-7 bg-white text-charcoal-900 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-charcoal-900">Verified Clinician Sign In</h2>
            <p className="text-xs text-charcoal-500">
              Sign in with your verified HealthVault clinician credentials to open your clinical workspace.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                Clinician Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 text-xs focus:ring-2 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold shadow-xs transition-all disabled:opacity-60"
            >
              {isSubmitting ? 'Verifying Credentials...' : 'Sign In to Doctor Portal'}
            </button>
          </form>

          {/* Verified Clinician Demo Selector */}
          {directory.length > 0 && (
            <div className="pt-3 border-t border-charcoal-100 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-charcoal-700 flex items-center space-x-1">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Verified Clinician Accounts (Demo Password: <code className="font-mono bg-charcoal-100 px-1 rounded">DoctorVault#2026</code>)</span>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {directory.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setEmail(doc.email);
                      setPassword('DoctorVault#2026');
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all flex items-center space-x-2.5 ${
                      email.toLowerCase() === doc.email.toLowerCase()
                        ? 'border-emerald-700 bg-emerald-50'
                        : 'border-charcoal-200 hover:bg-charcoal-50'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-full bg-charcoal-100 border border-charcoal-200 flex items-center justify-center shrink-0 text-charcoal-500">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-charcoal-900 truncate">{doc.name}</p>
                      <p className="text-[10px] text-charcoal-500 truncate">{doc.specialty}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
