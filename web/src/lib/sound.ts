import { useSyncExternalStore } from 'react';

/**
 * Notification chime, synthesised with the Web Audio API (no audio file to download).
 * Browsers only allow audio after a user gesture; the user has always clicked "Log in"
 * before any notification can arrive, so the context can start.
 */
const STORAGE_KEY = 'ipl.muted';
let ctx: AudioContext | undefined;
const listeners = new Set<() => void>();

export function isMuted() {
  return localStorage.getItem(STORAGE_KEY) === '1';
}

export function setMuted(muted: boolean) {
  localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  listeners.forEach((l) => l());
}

export function useMuted(): [boolean, (m: boolean) => void] {
  const muted = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    isMuted,
  );
  return [muted, setMuted];
}

/** Two soft rising notes. */
export function playChime() {
  if (isMuted()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const start = ctx.currentTime + 0.01;
    [660, 880].forEach((freq, i) => {
      const t = start + i * 0.12;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch {
    /* audio unavailable: the toast still shows */
  }
}
