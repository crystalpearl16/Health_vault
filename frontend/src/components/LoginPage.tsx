import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  Smartphone,
  Laptop,
  RefreshCw,
  Wifi,
  AlertCircle,
  CheckCircle2,
  Settings2,
} from 'lucide-react';
import { RotatingLogo } from './RotatingLogo';
import {
  AuthResponse,
  fetchAuthConfig,
  loginAccount,
  loginWithGoogle,
  loginWithPairCode,
  registerAccount,
  resetAccountPassword,
  saveGoogleClientId,
} from '../utils/authApi';
import { fetchSyncInfo, getDeviceLabel } from '../utils/syncEngine';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              width?: number;
              text?: 'signin_with' | 'signup_with' | 'continue_with';
              shape?: 'rectangular' | 'pill';
            }
          ) => void;
        };
      };
    };
  }
}

interface LoginPageProps {
  onAuthSuccess: (auth: AuthResponse, isNewRegistration?: boolean) => Promise<void>;
  initialPairCode?: string | null;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onAuthSuccess, initialPairCode }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Quick 6-digit device pairing
  const [showPairPanel, setShowPairPanel] = useState(Boolean(initialPairCode));
  const [pairCodeInput, setPairCodeInput] = useState(initialPairCode || '');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Google OAuth state
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [gisReady, setGisReady] = useState(false);
  const [showGooglePanel, setShowGooglePanel] = useState(false);
  const [googleConfigMode, setGoogleConfigMode] = useState<'dev' | 'oauth'>('dev');
  const [devGoogleEmail, setDevGoogleEmail] = useState('');
  const [devGoogleName, setDevGoogleName] = useState('');
  const [clientIdInput, setClientIdInput] = useState('');
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  // LAN IP for easy 2-device testing on localhost
  const [lanIp, setLanIp] = useState<string | null>(null);
  const deviceLabel = getDeviceLabel();

  useEffect(() => {
    fetchAuthConfig().then((cfg) => {
      setGoogleClientId(cfg.googleClientId);
      if (cfg.googleClientId) {
        setClientIdInput(cfg.googleClientId);
      }
    });
    fetchSyncInfo().then((info) => {
      if (info.localIp) setLanIp(info.localIp);
    });
  }, []);

  // Auto-sign in if opened via QR link with ?pair=<code>
  useEffect(() => {
    if (!initialPairCode) return;
    let cancelled = false;
    setIsSubmitting(true);
    setStatusMsg('Pairing with your signed-in device...');
    loginWithPairCode(initialPairCode)
      .then((auth) => {
        if (!cancelled) return onAuthSuccess(auth, false);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setStatusMsg(null);
          setErrorMsg(err?.message || 'Pairing code expired. Sign in with your email/Google or generate a new code.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsSubmitting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialPairCode]);

  // Load Google Identity Services script when googleClientId is present
  useEffect(() => {
    if (!googleClientId) {
      setGisReady(false);
      return;
    }

    let cancelled = false;
    const initGis = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      try {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (response: { credential?: string }) => {
            if (!response.credential) {
              setErrorMsg('Google did not return a credential.');
              return;
            }
            setErrorMsg(null);
            setIsSubmitting(true);
            try {
              const auth = await loginWithGoogle({ idToken: response.credential });
              await onAuthSuccess(auth, false);
            } catch (err: any) {
              setErrorMsg(err?.message || 'Google Sign-In failed.');
            } finally {
              setIsSubmitting(false);
            }
          },
        });
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          width: 360,
          text: 'continue_with',
          shape: 'pill',
        });
        setGisReady(true);
      } catch {
        setGisReady(false);
      }
    };

    if (window.google?.accounts?.id) {
      initGis();
      return () => {
        cancelled = true;
      };
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existingScript) {
      existingScript.addEventListener('load', initGis);
      return () => {
        cancelled = true;
        existingScript.removeEventListener('load', initGis);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [googleClientId, onAuthSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSubmitting(true);
    const cleanEmail = email.trim().toLowerCase();
    try {
      if (mode === 'register') {
        const auth = await registerAccount({
          email: cleanEmail,
          password,
          fullName: fullName.trim() || cleanEmail.split('@')[0],
        });
        await onAuthSuccess(auth, true);
      } else if (mode === 'reset') {
        const auth = await resetAccountPassword({
          email: cleanEmail,
          newPassword: password,
        });
        await onAuthSuccess(auth, false);
      } else {
        const auth = await loginAccount({ email: cleanEmail, password });
        await onAuthSuccess(auth, false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePairCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairCodeInput.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSubmitting(true);
    try {
      const auth = await loginWithPairCode(pairCodeInput);
      await onAuthSuccess(auth, false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid or expired pairing code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDevGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSubmitting(true);
    try {
      const auth = await loginWithGoogle({
        devEmail: devGoogleEmail.trim(),
        devName: devGoogleName.trim() || undefined,
      });
      await onAuthSuccess(auth, false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google Dev Sign-In failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveGoogleClientId = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSubmitting(true);
    try {
      const cfg = await saveGoogleClientId(clientIdInput);
      setGoogleClientId(cfg.googleClientId);
      setShowGooglePanel(false);
      setStatusMsg(
        cfg.googleClientId
          ? 'Google OAuth Client ID connected! Use the Google button below to sign in.'
          : 'Google Client ID cleared.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save Google Client ID.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const lanUrl =
    typeof window !== 'undefined' && lanIp
      ? `http://${lanIp}:${window.location.port || '3000'}`
      : null;

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8 antialiased">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Brand & Multi-Device Sync Showcase */}
        <div className="lg:col-span-6 space-y-6">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-800 flex items-center justify-center text-white shadow-md">
              <ShieldCheck className="w-6 h-6 text-emerald-200" />
              <RotatingLogo className="ml-1 w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-charcoal-900 tracking-tight">
                HealthVault
              </h1>
              <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wider">
                Local-First · Multi-Device Sync
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-charcoal-900 tracking-tight leading-tight">
              Sign in once. <br />
              <span className="text-emerald-800">Sync every device live.</span>
            </h2>
            <p className="text-sm text-charcoal-600 leading-relaxed max-w-md">
              Log in with the same account on your laptop, phone, or two browser windows at once—medications, NFC dose taps, stock levels, and notes mirror in real time.
            </p>
          </div>

          <div className="space-y-3 max-w-md">
            <div className="p-3.5 rounded-2xl bg-white/90 border border-charcoal-100 shadow-xs flex items-start space-x-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0 border border-emerald-200/70">
                <div className="flex items-center -space-x-1">
                  <Laptop className="w-3.5 h-3.5" />
                  <Smartphone className="w-3.5 h-3.5" />
                </div>
              </div>
              <div>
                <p className="text-xs font-bold text-charcoal-900">
                  Automatic 2-Device Account Sync
                </p>
                <p className="text-[11px] text-charcoal-600 mt-0.5 leading-normal">
                  Each account has a dedicated sync channel backed by live Server-Sent Events (SSE) and SQLite persistence.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/90 border border-charcoal-100 shadow-xs flex items-start space-x-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0 border border-emerald-200/70">
                <RefreshCw className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-charcoal-900">
                  This Device: {deviceLabel}
                </p>
                <p className="text-[11px] text-charcoal-600 mt-0.5 leading-normal">
                  {lanUrl ? (
                    <>
                      Open <span className="font-mono font-semibold text-emerald-900">{lanUrl}</span> on a second device on the same Wi-Fi (or a second browser/incognito tab on localhost) and log in to watch both sync live.
                    </>
                  ) : (
                    'Open http://localhost:3000 in a second browser or incognito window and log in with the same account to test live sync.'
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-6">
          <div className="bg-white rounded-3xl shadow-xl border border-charcoal-100 p-6 sm:p-8 space-y-5">
            {/* Mode Switcher */}
            <div className="flex p-1 rounded-2xl bg-charcoal-50 border border-charcoal-100">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  mode === 'login'
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-500 hover:text-charcoal-800'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  mode === 'register'
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-500 hover:text-charcoal-800'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
                  mode === 'reset'
                    ? 'bg-white text-charcoal-900 shadow-xs'
                    : 'text-charcoal-500 hover:text-charcoal-800'
                }`}
              >
                Reset Password
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2">
                <div className="flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                <div className="flex flex-wrap gap-2 pl-6">
                  {errorMsg.toLowerCase().includes('create account') && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setErrorMsg(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
                    >
                      Switch to Create Account
                    </button>
                  )}
                  {errorMsg.toLowerCase().includes('reset password') && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
                    >
                      Reset Password Now
                    </button>
                  )}
                  {errorMsg.toLowerCase().includes('google') && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowGooglePanel(true);
                        setDevGoogleEmail(email.trim());
                        setErrorMsg(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
                    >
                      Use Google Sign-In
                    </button>
                  )}
                </div>
              </div>
            )}

            {statusMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{statusMsg}</span>
              </div>
            )}

            {/* Google Sign-In Block */}
            <div className="space-y-2.5">
              {googleClientId ? (
                <div className="space-y-2">
                  <div
                    ref={googleBtnRef}
                    className="flex justify-center min-h-[44px]"
                    aria-label="Sign in with Google"
                  />
                  {!gisReady && (
                    <p className="text-[11px] text-center text-charcoal-500">
                      Loading Google Sign-In...
                    </p>
                  )}
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        setGoogleConfigMode('oauth');
                        setShowGooglePanel(!showGooglePanel);
                      }}
                      className="text-[11px] text-charcoal-500 hover:text-emerald-800 flex items-center space-x-1"
                    >
                      <Settings2 className="w-3 h-3" />
                      <span>Configure Google Client ID</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowGooglePanel(!showGooglePanel)}
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-800 text-xs font-bold flex items-center justify-center space-x-2.5 transition-all shadow-xs"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              )}

              {/* Expandable Google Dev / OAuth Config Panel */}
              {showGooglePanel && (
                <div className="p-4 rounded-2xl bg-charcoal-50/90 border border-charcoal-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-charcoal-800 uppercase tracking-wider">
                      Google Sign-In Setup
                    </span>
                    {!googleClientId && (
                      <div className="flex space-x-1">
                        <button
                          type="button"
                          onClick={() => setGoogleConfigMode('dev')}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            googleConfigMode === 'dev'
                              ? 'bg-emerald-800 text-white'
                              : 'bg-white text-charcoal-600 border border-charcoal-200'
                          }`}
                        >
                          Localhost Quick Google
                        </button>
                        <button
                          type="button"
                          onClick={() => setGoogleConfigMode('oauth')}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            googleConfigMode === 'oauth'
                              ? 'bg-emerald-800 text-white'
                              : 'bg-white text-charcoal-600 border border-charcoal-200'
                          }`}
                        >
                          Real OAuth Client ID
                        </button>
                      </div>
                    )}
                  </div>

                  {googleConfigMode === 'dev' && !googleClientId ? (
                    <form onSubmit={handleDevGoogleSubmit} className="space-y-2.5">
                      <p className="text-[11px] text-charcoal-600 leading-relaxed">
                        No <code className="font-mono bg-white px-1 rounded">GOOGLE_CLIENT_ID</code> is set yet. Enter your Google email below for instant localhost testing—using the same email on 2 devices syncs them live.
                      </p>
                      <input
                        type="email"
                        required
                        value={devGoogleEmail}
                        onChange={(e) => setDevGoogleEmail(e.target.value)}
                        placeholder="you@gmail.com"
                        className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <input
                        type="text"
                        value={devGoogleName}
                        onChange={(e) => setDevGoogleName(e.target.value)}
                        placeholder="Display Name (optional)"
                        className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-2 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-xs font-bold transition-colors disabled:opacity-60"
                      >
                        {isSubmitting ? 'Signing in...' : 'Sign in with Google Email'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleSaveGoogleClientId} className="space-y-2.5">
                      <p className="text-[11px] text-charcoal-600 leading-relaxed">
                        Paste your Web Client ID from Google Cloud Console (add{' '}
                        <code className="font-mono bg-white px-1 rounded">http://localhost:3000</code> as an Authorized JavaScript origin).
                      </p>
                      <input
                        type="text"
                        value={clientIdInput}
                        onChange={(e) => setClientIdInput(e.target.value)}
                        placeholder="1234567890-xxxx.apps.googleusercontent.com"
                        className="w-full px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <div className="flex space-x-2">
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="flex-1 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition-colors"
                        >
                          Save Google Client ID
                        </button>
                        {googleClientId && (
                          <button
                            type="button"
                            onClick={async () => {
                              setClientIdInput('');
                              await saveGoogleClientId('');
                              setGoogleClientId(null);
                              setShowGooglePanel(false);
                            }}
                            className="px-3 py-2 rounded-xl border border-charcoal-200 bg-white text-xs font-semibold text-charcoal-700 hover:bg-charcoal-100"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-charcoal-200" />
              <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-charcoal-400">
                or with email
              </span>
              <div className="flex-grow border-t border-charcoal-200" />
            </div>

            {/* Email & Password Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-charcoal-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Full Name"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-charcoal-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-charcoal-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-charcoal-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-charcoal-700 mb-1">
                  {mode === 'reset' ? 'New Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-charcoal-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Enter your password' : 'At least 6 characters'}
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-charcoal-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-charcoal-400 hover:text-charcoal-700"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-bold flex items-center justify-center space-x-2 transition-all shadow-sm disabled:opacity-60"
              >
                <span>
                  {isSubmitting
                    ? mode === 'register'
                      ? 'Creating Vault...'
                      : mode === 'reset'
                      ? 'Updating Password & Signing In...'
                      : 'Signing In & Syncing...'
                    : mode === 'register'
                    ? 'Create Account & Sync'
                    : mode === 'reset'
                    ? 'Save New Password & Sign In'
                    : 'Sign In & Sync'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Quick 6-digit Pairing Code from an already signed-in device */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowPairPanel(!showPairPanel)}
                className="w-full text-center text-[11px] font-semibold text-emerald-800 hover:underline"
              >
                {showPairPanel
                  ? 'Hide 6-digit Device Pairing'
                  : 'Already signed in on another device? Use a 6-digit Pairing Code'}
              </button>

              {showPairPanel && (
                <form
                  onSubmit={handlePairCodeSubmit}
                  className="mt-2.5 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2"
                >
                  <p className="text-[11px] text-emerald-950 leading-relaxed">
                    Open <strong>Sync / Pair Devices</strong> on your signed-in device to get a 6-digit code (or scan its QR code) for instant 1-tap login:
                  </p>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={pairCodeInput}
                      onChange={(e) => setPairCodeInput(e.target.value.replace(/\s+/g, ''))}
                      placeholder="6-digit code (e.g. 482910)"
                      className="flex-1 px-3 py-2 rounded-xl border border-emerald-200 bg-white text-xs font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="submit"
                      disabled={isSubmitting || !pairCodeInput.trim()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold disabled:opacity-50"
                    >
                      Pair &amp; Login
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="pt-2 border-t border-charcoal-100 flex items-center justify-between text-[11px] text-charcoal-500">
              <span className="flex items-center space-x-1.5">
                <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                <span>Real-time SSE + IndexedDB sync</span>
              </span>
              <span className="font-mono text-charcoal-600">localhost:3000</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
