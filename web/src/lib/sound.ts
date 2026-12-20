import { useSyncExternalStore } from 'react';

/**
 * Notification chime, synthesised with the Web Audio API (no audio file to download).
 *
 * Browsers (Safari most strictly) only let a page start audio from inside a user gesture:
 * a click, tap or key press ON THIS PAGE. A notification arrives from a WebSocket message,
 * which is not a gesture, and a returning user may never click before the first one arrives.
 * So we "unlock" audio on the first gesture anywhere on the page, and expose whether it's
 * unlocked so the UI can hint "click to enable sound" until then.
 */
const STORAGE_KEY = 'ipl.muted';
const GESTURES = ['pointerdown', 'keydown', 'touchend'] as const;

let ctx: AudioContext | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function isMuted() {
  return localStorage.getItem(STORAGE_KEY) === '1';
}

export function setMuted(muted: boolean) {
  localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  notify();
}

export function useMuted(): [boolean, (m: boolean) => void] {
  return [useSyncExternalStore(subscribe, isMuted), setMuted];
}

/** True once the browser lets this page play sound. */
export function isAudioUnlocked() {
  return ctx?.state === 'running';
}

export function useAudioUnlocked(): boolean {
  return useSyncExternalStore(subscribe, isAudioUnlocked);
}

/** Must be called from inside a user gesture handler to take effect. */
export function unlockAudio() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      ctx.addEventListener('statechange', notify);
    }
    if (ctx.state !== 'running') void ctx.resume().then(notify, () => {});
    // Safari also wants a sound started during the gesture: a one-sample silent buffer.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    /* Web Audio unavailable: toasts still show */
  }
}

/** Unlock audio on the first click / tap / key press anywhere on the page. Returns a cleanup. */
export function installAudioUnlock(): () => void {
  const onGesture = () => {
    unlockAudio();
    if (isAudioUnlocked()) remove();
  };
  const remove = () => GESTURES.forEach((g) => window.removeEventListener(g, onGesture, true));
  GESTURES.forEach((g) => window.addEventListener(g, onGesture, true));
  // resume() settles asynchronously: stop listening once it reports "running".
  const stop = subscribe(() => isAudioUnlocked() && remove());
  return () => {
    remove();
    stop();
  };
}

/** Two soft rising notes. `preview` plays even when muted (used when the user turns sound on). */
export function playChime({ preview = false } = {}) {
  if (!preview && isMuted()) return;
  if (!ctx) return; // never unlocked: the toast still shows
  if (ctx.state === 'running') return chime(ctx);
  // A preview comes from a click, so resuming is allowed: play once it has resumed.
  if (preview) void ctx.resume().then(() => chime(ctx!), () => {});
}

function chime(ctx: AudioContext) {
  const start = ctx.currentTime + 0.01;
  [660, 880].forEach((freq, i) => {
    const t = start + i * 0.12;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.4);
  });
}
