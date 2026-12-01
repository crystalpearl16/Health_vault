import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Smartphone,
  Laptop,
  RefreshCw,
  Copy,
  Check,
  QrCode,
  Link2,
  Radio,
  Wifi,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { generateQrMatrix } from '../utils/qrCode';
import {
  SyncConnectionState,
  fetchSyncInfo,
  getDeviceLabel,
  normalizeRoomCode,
} from '../utils/syncEngine';
import { ActiveDeviceSession, requestPairCode } from '../utils/authApi';

interface SyncDevicesModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
  syncStatus: SyncConnectionState;
  syncVersion: number;
  lastSyncedAt: string | null;
  lastSyncNote: string | null;
  activeDevices?: ActiveDeviceSession[];
  accountEmail?: string | null;
  onJoinRoom: (code: string) => Promise<{ ok: boolean; message: string }>;
  onCreateNewRoom: () => Promise<void>;
  onForceSync: () => Promise<void>;
}

export const SyncDevicesModal: React.FC<SyncDevicesModalProps> = ({
  isOpen,
  onClose,
  roomCode,
  syncStatus,
  syncVersion,
  lastSyncedAt,
  lastSyncNote,
  activeDevices = [],
  accountEmail,
  onJoinRoom,
  onCreateNewRoom,
  onForceSync,
}) => {
  const [lanIp, setLanIp] = useState<string | null>(null);
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [joinInput, setJoinInput] = useState('');
  const [joinFeedback, setJoinFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [copiedField, setCopiedField] = useState<'code' | 'url' | 'pair' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    fetchSyncInfo().then((info) => {
      if (info.localIp) setLanIp(info.localIp);
    });
    requestPairCode().then((res) => {
      if (res?.pairCode) setPairCode(res.pairCode);
    });
  }, [isOpen]);

  const phonePairingUrl = useMemo(() => {
    const qs = pairCode
      ? `?pair=${encodeURIComponent(pairCode)}`
      : `?sync=${encodeURIComponent(roomCode)}`;
    if (typeof window === 'undefined') return `https://healthvault.app/${qs}`;
    const { protocol, hostname, port, origin } = window.location;
    const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
    if (isLocalHost && lanIp) {
      const portPart = port ? `:${port}` : '';
      return `${protocol}//${lanIp}${portPart}/${qs}`;
    }
    return `${origin}/${qs}`;
  }, [roomCode, lanIp, pairCode]);

  const qrMatrix = useMemo(() => generateQrMatrix(phonePairingUrl), [phonePairingUrl]);
  const isHttpOnlyLan = phonePairingUrl.startsWith('http://');
  const deviceLabel = getDeviceLabel();

  if (!isOpen) return null;

  const handleCopy = async (text: string, field: 'code' | 'url' | 'pair') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinInput);
    if (cleaned.length < 3) {
      setJoinFeedback({ ok: false, text: 'Enter a valid sync code (e.g. HV-7K3M).' });
      return;
    }
    setIsJoining(true);
    setJoinFeedback(null);
    const result = await onJoinRoom(cleaned);
    setJoinFeedback({ ok: result.ok, text: result.message });
    setIsJoining(false);
    if (result.ok) {
      setJoinInput('');
    }
  };

  const handleManualSync = async () => {
    setIsSyncingNow(true);
    await onForceSync();
    setTimeout(() => setIsSyncingNow(false), 400);
  };

  const statusBadge =
    syncStatus === 'connected'
      ? {
          bg: 'bg-emerald-50 border-emerald-200 text-emerald-900',
          dot: 'bg-emerald-500 animate-pulse',
          label: 'Live Sync Active',
        }
      : syncStatus === 'reconnecting'
      ? {
          bg: 'bg-amber-50 border-amber-200 text-amber-900',
          dot: 'bg-amber-500 animate-pulse',
          label: 'Syncing / Polling',
        }
      : {
          bg: 'bg-rose-50 border-rose-200 text-rose-900',
          dot: 'bg-rose-500',
          label: 'Backend Offline',
        };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-md animate-fade-up">
      <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-charcoal-100 overflow-hidden flex flex-col animate-scale-pop">
        {/* Header */}
        <div className="px-6 py-4 border-b border-charcoal-100 flex items-center justify-between bg-surface/90">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center border border-emerald-200/70">
              <div className="flex items-center -space-x-1">
                <Smartphone className="w-4 h-4 text-emerald-700" />
                <Laptop className="w-4 h-4 text-emerald-900" />
              </div>
            </div>
            <div>
              <h2 className="text-sm font-bold text-charcoal-900 tracking-tight">
                Phone ↔ Mac Live Sync
              </h2>
              <p className="text-[11px] text-charcoal-500">
                Tap an NFC card on your phone and reflect it instantly on your Mac
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-charcoal-400 hover:text-charcoal-700 hover:bg-charcoal-50 transition-colors"
            aria-label="Close sync modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto max-h-[82vh] space-y-5">
          {/* Live Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-charcoal-50/80 border border-charcoal-100">
            <div className="flex items-center space-x-2">
              <span
                className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${statusBadge.bg}`}
              >
                <span className={`w-2 h-2 rounded-full ${statusBadge.dot}`} />
                <span>{statusBadge.label}</span>
              </span>
              <span className="text-[11px] font-medium text-charcoal-600">
                This device: <strong className="text-charcoal-900">{deviceLabel}</strong>
              </span>
            </div>

            <div className="flex items-center space-x-2 text-[11px] text-charcoal-500">
              <span>v{syncVersion}</span>
              {lastSyncedAt && (
                <span>· {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              )}
              <button
                onClick={handleManualSync}
                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-white border border-charcoal-200 hover:bg-charcoal-100 text-charcoal-800 font-semibold transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncingNow ? 'animate-spin text-emerald-700' : ''}`} />
                <span>Sync Now</span>
              </button>
            </div>
          </div>

          {lastSyncNote && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center space-x-2">
              <Radio className="w-4 h-4 text-emerald-700 shrink-0 animate-pulse" />
              <span className="font-medium">{lastSyncNote}</span>
            </div>
          )}

          {/* Signed-in Synced Devices */}
          {activeDevices.length > 0 && (
            <div className="p-4 rounded-2xl border border-charcoal-200 bg-surface space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-charcoal-900">
                  Signed-In Devices ({activeDevices.length})
                </span>
                {accountEmail && (
                  <span className="text-[11px] font-medium text-emerald-800 truncate max-w-[220px]">
                    {accountEmail}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeDevices.map((dev) => (
                  <div
                    key={dev.deviceId}
                    className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                      dev.isCurrent
                        ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                        : 'bg-white border-charcoal-200 text-charcoal-800'
                    }`}
                  >
                    <div className="flex items-center space-x-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      <span className="font-semibold truncate">{dev.deviceLabel}</span>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-charcoal-200 text-charcoal-600 shrink-0">
                      {dev.isCurrent ? 'This device' : 'Synced'}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-charcoal-500">
                Any device signed into this account automatically syncs in real time.
              </p>
            </div>
          )}

          {/* QR Code & Sync Code Card */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 p-4 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 to-white">
            {/* QR SVG */}
            <div className="sm:col-span-2 flex flex-col items-center justify-center p-3 bg-white rounded-2xl border border-charcoal-100 shadow-xs">
              <svg
                viewBox={`0 0 ${qrMatrix.length + 4} ${qrMatrix.length + 4}`}
                className="w-36 h-36"
                shapeRendering="crispEdges"
                aria-label={`QR code for sync room ${roomCode}`}
              >
                <rect width="100%" height="100%" fill="#FFFFFF" />
                {qrMatrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c + 2}
                        y={r + 2}
                        width={1}
                        height={1}
                        fill="#181A1B"
                      />
                    ) : null
                  )
                )}
              </svg>
              <span className="mt-2 inline-flex items-center space-x-1 text-[10px] font-semibold text-charcoal-600">
                <QrCode className="w-3 h-3 text-emerald-700" />
                <span>Scan with Phone Camera</span>
              </span>
            </div>

            {/* Code + URL */}
            <div className="sm:col-span-3 flex flex-col justify-between space-y-3">
              {pairCode && (
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                      6-Digit Quick Sign-In Code (Valid 10m)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        requestPairCode().then((res) => {
                          if (res?.pairCode) setPairCode(res.pairCode);
                        })
                      }
                      className="text-[10px] font-semibold text-emerald-800 hover:underline"
                    >
                      Refresh
                    </button>
                  </div>
                  <div className="mt-1 flex items-center space-x-2">
                    <div className="flex-1 px-3 py-2 rounded-xl bg-white border border-emerald-300 font-mono text-lg font-extrabold tracking-[0.25em] text-emerald-950 text-center shadow-xs">
                      {pairCode}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(pairCode, 'pair')}
                      className="px-3 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold flex items-center space-x-1 transition-colors"
                    >
                      {copiedField === 'pair' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedField === 'pair' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-charcoal-600">
                  Account Sync Room
                </span>
                <div className="mt-1 flex items-center space-x-2">
                  <div className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-charcoal-200 font-mono text-sm font-bold tracking-widest text-charcoal-900 text-center shadow-xs">
                    {roomCode}
                  </div>
                  <button
                    onClick={() => handleCopy(roomCode, 'code')}
                    className="px-3 py-2 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-xs font-semibold flex items-center space-x-1 transition-colors"
                  >
                    {copiedField === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'code' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold text-charcoal-700">
                    Direct Phone Pairing Link
                  </span>
                  <button
                    onClick={onCreateNewRoom}
                    className="text-[10px] font-semibold text-emerald-800 hover:underline"
                  >
                    Generate New Code
                  </button>
                </div>
                <div className="flex items-center space-x-1.5">
                  <input
                    type="text"
                    readOnly
                    value={phonePairingUrl}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-charcoal-200 text-[11px] font-mono text-charcoal-700 truncate"
                  />
                  <button
                    onClick={() => handleCopy(phonePairingUrl, 'url')}
                    className="px-2.5 py-1.5 rounded-lg bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-[11px] font-semibold flex items-center space-x-1 shrink-0"
                  >
                    {copiedField === 'url' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedField === 'url' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-charcoal-600 leading-relaxed flex items-start space-x-1.5">
                <Wifi className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  Opening this link on your phone loads your Mac account and syncs every NFC card tap automatically.
                </span>
              </div>
            </div>
          </div>

          {/* Join / Enter Code from Mac or Phone */}
          <form onSubmit={handleJoinSubmit} className="p-4 rounded-2xl border border-charcoal-200 bg-surface space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-charcoal-900 flex items-center space-x-1.5">
                <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                <span>Pair With Another Device&apos;s Sync Code</span>
              </span>
              <span className="text-[10px] text-charcoal-500">Pulls &amp; links account</span>
            </div>

            <div className="flex items-center space-x-2">
              <input
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                placeholder="Enter code (e.g. HV-7K3M)"
                className="flex-1 px-3 py-2 rounded-xl border border-charcoal-200 text-xs font-mono uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={isJoining}
                className="px-4 py-2 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-xs font-bold transition-colors disabled:opacity-60"
              >
                {isJoining ? 'Connecting...' : 'Connect & Sync'}
              </button>
            </div>

            {joinFeedback && (
              <p
                className={`text-[11px] font-medium p-2.5 rounded-xl border ${
                  joinFeedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {joinFeedback.text}
              </p>
            )}
          </form>

          {/* Web NFC HTTPS Tip when on local HTTP */}
          {isHttpOnlyLan ? (
            <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 text-[11px] text-amber-950 flex items-start space-x-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p>
                  <strong>Physical Phone NFC Tip:</strong> Android Chrome requires an <code className="font-mono bg-white px-1 rounded">https://</code> URL for the hardware <code className="font-mono bg-white px-1 rounded">NDEFReader</code> sensor (such as your Vercel deployment or an HTTPS tunnel like <code className="font-mono bg-white px-1 rounded">ngrok</code> / <code className="font-mono bg-white px-1 rounded">cloudflared</code>).
                </p>
                <p>
                  Over plain <code className="font-mono bg-white px-1 rounded">http://</code> on local Wi-Fi, you can still tap <strong>Simulate NFC Tap</strong> or <strong>Confirm Dose</strong> on your phone and it will sync live to your Mac.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-100 text-[11px] text-emerald-900 flex items-start space-x-2">
              <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong>HTTPS Active:</strong> Open the QR link on Android Chrome, tap your physical NFC card in <strong>NFC Dose Reader</strong>, and your Mac dashboard will chime, pop up the verification card, and update stock immediately.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
