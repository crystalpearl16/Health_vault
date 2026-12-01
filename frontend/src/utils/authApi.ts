import { getDeviceId, getDeviceLabel } from './syncEngine';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  authProvider: string;
  avatarUrl?: string | null;
  syncRoomCode: string;
  createdAt?: string;
}

export interface ActiveDeviceSession {
  deviceId: string;
  deviceLabel: string;
  connectedAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
  activeDevices: ActiveDeviceSession[];
  isDevGoogle?: boolean;
}

export interface AuthConfig {
  googleClientId: string | null;
  googleEnabled: boolean;
}

const STORAGE_AUTH_TOKEN = 'hv_auth_token';
const STORAGE_AUTH_USER = 'hv_auth_user';

export function getStoredAuthToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(STORAGE_AUTH_TOKEN);
}

export function getStoredAuthUser(): AuthUser | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(STORAGE_AUTH_USER);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setStoredAuthSession(token: string, user: AuthUser): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_AUTH_TOKEN, token);
  localStorage.setItem(STORAGE_AUTH_USER, JSON.stringify(user));
}

export function clearStoredAuthSession(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(STORAGE_AUTH_TOKEN);
  localStorage.removeItem(STORAGE_AUTH_USER);
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (typeof data?.message === 'string') return data.message;
  } catch {
    // Ignore parse error
  }
  return fallback;
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const envClientId = ((import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '').trim();
  try {
    const res = await fetch('/api/auth/config');
    if (res.ok) {
      const data = await res.json();
      const clientId = (data.googleClientId || envClientId || '').trim() || null;
      return {
        googleClientId: clientId,
        googleEnabled: Boolean(clientId),
      };
    }
  } catch {
    // Fallback to Vite env
  }
  return {
    googleClientId: envClientId || null,
    googleEnabled: Boolean(envClientId),
  };
}

export async function saveGoogleClientId(googleClientId: string): Promise<AuthConfig> {
  const res = await fetch('/api/auth/config/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ googleClientId: googleClientId.trim() }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to save Google Client ID.'));
  }
  const data = await res.json();
  return {
    googleClientId: data.googleClientId || null,
    googleEnabled: Boolean(data.googleEnabled),
  };
}

export async function registerAccount(params: {
  email: string;
  password: string;
  fullName: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      deviceId: getDeviceId(),
      deviceLabel: getDeviceLabel(),
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not create account.'));
  }
  const data = (await res.json()) as AuthResponse;
  setStoredAuthSession(data.token, data.user);
  return data;
}

export async function loginAccount(params: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      deviceId: getDeviceId(),
      deviceLabel: getDeviceLabel(),
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Invalid email or password.'));
  }
  const data = (await res.json()) as AuthResponse;
  setStoredAuthSession(data.token, data.user);
  return data;
}

export async function loginWithGoogle(params: {
  idToken?: string;
  accessToken?: string;
  devEmail?: string;
  devName?: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      deviceId: getDeviceId(),
      deviceLabel: getDeviceLabel(),
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Google Sign-In failed.'));
  }
  const data = (await res.json()) as AuthResponse;
  setStoredAuthSession(data.token, data.user);
  return data;
}

export async function fetchCurrentSession(): Promise<{
  user: AuthUser;
  activeDevices: ActiveDeviceSession[];
} | null> {
  const token = getStoredAuthToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      clearStoredAuthSession();
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    setStoredAuthSession(token, data.user);
    return data;
  } catch {
    return null;
  }
}

export async function sendAuthHeartbeat(): Promise<ActiveDeviceSession[] | null> {
  const token = getStoredAuthToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/auth/heartbeat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ deviceLabel: getDeviceLabel() }),
    });
    if (res.status === 401) return null;
    if (!res.ok) return null;
    const data = await res.json();
    return data.activeDevices || [];
  } catch {
    return null;
  }
}

export async function logoutCurrentDevice(): Promise<void> {
  const token = getStoredAuthToken();
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Best-effort server logout
  }
}

export async function resetAccountPassword(params: {
  email: string;
  newPassword: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: params.email.trim().toLowerCase(),
      newPassword: params.newPassword,
      deviceId: getDeviceId(),
      deviceLabel: getDeviceLabel(),
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not reset password.'));
  }
  const data = (await res.json()) as AuthResponse;
  setStoredAuthSession(data.token, data.user);
  return data;
}

export async function requestPairCode(): Promise<{ pairCode: string; expiresAt: string } | null> {
  const token = getStoredAuthToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/auth/pair-code', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function loginWithPairCode(pairCode: string): Promise<AuthResponse> {
  const res = await fetch('/api/auth/pair-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pairCode: pairCode.trim(),
      deviceId: getDeviceId(),
      deviceLabel: getDeviceLabel(),
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Invalid or expired pairing code.'));
  }
  const data = (await res.json()) as AuthResponse;
  setStoredAuthSession(data.token, data.user);
  return data;
}
