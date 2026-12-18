import { useEffect, useState } from 'react';

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** Re-renders the caller every `ms`, so relative times ("2 min ago") stay fresh. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const strikeRate = (runs: number, balls: number) => (balls === 0 ? '0.0' : ((runs / balls) * 100).toFixed(1));

export function economy(overs: string, runs: number) {
  const [o, b] = overs.split('.').map(Number);
  const balls = (o ?? 0) * 6 + (b ?? 0);
  return balls === 0 ? '0.0' : (runs / (balls / 6)).toFixed(1);
}
