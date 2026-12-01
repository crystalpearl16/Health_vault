import { MedicalDocumentMeta } from '../types';
import { getStoredAuthToken } from './authApi';
import {
  SyncEventMetadata,
  SyncSnapshot,
  exportDbSnapshot,
  getDeviceId,
  getDeviceLabel,
  setStoredSyncVersion,
} from './syncEngine';

export interface FullVaultResponse {
  exists: boolean;
  userId: string;
  version: number;
  updatedAt?: string | null;
  updatedBy?: string | null;
  snapshot: Partial<SyncSnapshot>;
  documents: MedicalDocumentMeta[];
}

export interface VaultBackupMeta {
  id: string;
  version: string;
  uploadedAt: string;
}

export function getAuthHeaders(): Record<string, string> {
  const token = getStoredAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchFullVaultFromServer(): Promise<FullVaultResponse | null> {
  const token = getStoredAuthToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/vault/full', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as FullVaultResponse;
  } catch {
    return null;
  }
}

export async function saveFullVaultToServer(
  event?: Omit<SyncEventMetadata, 'eventId' | 'timestamp'> & {
    eventId?: string;
    timestamp?: string;
  }
): Promise<{ success: boolean; version?: number; updatedAt?: string; error?: string }> {
  const token = getStoredAuthToken();
  if (!token) {
    return { success: false, error: 'Not authenticated' };
  }

  try {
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

    const res = await fetch('/api/vault/full', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        deviceId,
        deviceLabel,
        snapshot,
        event: eventPayload,
      }),
    });

    if (!res.ok) {
      let msg = `Server returned ${res.status}`;
      try {
        const err = await res.json();
        if (err?.detail) msg = String(err.detail);
      } catch {}
      return { success: false, error: msg };
    }

    const data = await res.json();
    if (typeof data.version === 'number') {
      setStoredSyncVersion(data.version);
    }
    return {
      success: !!data.success,
      version: data.version,
      updatedAt: data.updatedAt,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while saving' };
  }
}

export async function listUserDocuments(): Promise<MedicalDocumentMeta[]> {
  const token = getStoredAuthToken();
  if (!token) return [];
  try {
    const res = await fetch('/api/vault/documents', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.documents || [];
  } catch {
    return [];
  }
}

export async function uploadUserDocument(params: {
  file: File;
  title: string;
  category: string;
  doctorName?: string;
  hospitalName?: string;
  reportDate?: string;
  notes?: string;
}): Promise<MedicalDocumentMeta> {
  const token = getStoredAuthToken();
  if (!token) throw new Error('Authentication required');

  const form = new FormData();
  form.append('file', params.file);
  form.append('title', params.title);
  form.append('category', params.category);
  form.append('doctorName', params.doctorName || '');
  form.append('hospitalName', params.hospitalName || '');
  form.append('reportDate', params.reportDate || '');
  form.append('notes', params.notes || '');

  const res = await fetch('/api/vault/documents', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  if (!res.ok) {
    let msg = 'Failed to upload document.';
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {}
    throw new Error(msg);
  }
  const data = await res.json();
  return data.document as MedicalDocumentMeta;
}

export async function downloadUserDocument(doc: MedicalDocumentMeta): Promise<void> {
  const token = getStoredAuthToken();
  if (!token) throw new Error('Authentication required');
  const res = await fetch(`/api/vault/documents/${encodeURIComponent(doc.id)}/download`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Unable to download document.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = doc.originalFilename || `${doc.title}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function deleteUserDocument(docId: string): Promise<void> {
  const token = getStoredAuthToken();
  if (!token) throw new Error('Authentication required');
  const res = await fetch(`/api/vault/documents/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to delete document.');
}

export async function listServerVaultBackups(): Promise<VaultBackupMeta[]> {
  const token = getStoredAuthToken();
  if (!token) return [];
  try {
    const res = await fetch('/api/vault/backups', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.backups || [];
  } catch {
    return [];
  }
}

export async function createServerVaultBackup(payload: Record<string, any>): Promise<VaultBackupMeta> {
  const token = getStoredAuthToken();
  if (!token) throw new Error('Authentication required');
  const res = await fetch('/api/vault/backup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ payload }),
  });
  if (!res.ok) throw new Error('Failed to save encrypted backup.');
  const data = await res.json();
  return {
    id: data.vaultId,
    version: String(payload.version || '1.0'),
    uploadedAt: data.uploadedAt,
  };
}

export async function fetchServerVaultBackup(vaultId: string): Promise<any> {
  const token = getStoredAuthToken();
  if (!token) throw new Error('Authentication required');
  const res = await fetch(`/api/vault/backups/${encodeURIComponent(vaultId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to retrieve encrypted backup.');
  return await res.json();
}
