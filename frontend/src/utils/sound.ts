/**
 * Synthesizes a soft, pleasant modern dual-frequency contactless NFC tap chime
 * using the HTML5 Web Audio API (zero external sound file dependencies).
 */
export function playNfcTapChime() {
  if (typeof window === 'undefined') return;

  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();

    // Primary harmonious resonant tone (D5: 587.33 Hz gliding smoothly to A5: 880 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc1.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);

    gain1.gain.setValueAtTime(0.001, ctx.currentTime);
    gain1.gain.linearRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);

    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.4);

    // Secondary bright sparkle harmonic (A5: 880 Hz gliding to E6: 1318.5 Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.08);
    osc2.frequency.exponentialRampToValueAtTime(1318.51, ctx.currentTime + 0.22);

    gain2.gain.setValueAtTime(0.001, ctx.currentTime + 0.08);
    gain2.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);

    osc2.connect(gain2);
    gain2.connect(ctx.destination);

    osc2.start(ctx.currentTime + 0.08);
    osc2.stop(ctx.currentTime + 0.46);
  } catch {
    // Autoplay restrictions or unsupported environment; gracefully fallback
  }

  // Also trigger physical haptic feedback on mobile / supported devices
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([35, 45, 90]);
    }
  } catch {
    // Ignore haptic failures
  }
}
