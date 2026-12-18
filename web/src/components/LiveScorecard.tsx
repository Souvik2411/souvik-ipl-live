import { useEffect, useState } from 'react';
import type { MatchDTO, MatchEvent } from '@ipl/shared';
import { economy, strikeRate } from '../lib/format';
import { brandOf } from '../lib/teamBrand';
import { TeamBadge } from './TeamBadge';
import type { SocketStatus } from '../realtime/useSocket';

const BIG_MOMENTS = {
  FOUR: { label: 'FOUR!', color: 'var(--color-four)' },
  SIX: { label: 'SIX!', color: 'var(--color-six)' },
  WICKET: { label: 'WICKET!', color: 'var(--color-wicket)' },
} as const;
type BigMoment = keyof typeof BIG_MOMENTS;
const isBigMoment = (e: MatchEvent | null | undefined): e is MatchEvent & { kind: BigMoment } =>
  !!e && e.kind in BIG_MOMENTS;

/** Shows a short burst for a 4, 6 or wicket: each event exactly once, never for the on-connect snapshot. */
function useBigMoment(event: MatchEvent | null, snapshotSeq: number) {
  const [moment, setMoment] = useState<(MatchEvent & { kind: BigMoment }) | null>(null);
  useEffect(() => {
    if (!isBigMoment(event) || event.seq <= snapshotSeq) return;
    setMoment(event);
    const t = setTimeout(() => setMoment(null), 1700);
    return () => clearTimeout(t);
  }, [event?.seq, snapshotSeq]); // eslint-disable-line react-hooks/exhaustive-deps
  return moment;
}

function Ball({ value, fresh }: { value: string; fresh: boolean }) {
  const style =
    value === 'W'
      ? 'bg-wicket text-white border-wicket'
      : value === '6'
        ? 'bg-six text-white border-six'
        : value === '4'
          ? 'bg-four text-white border-four'
          : value === 'Wd'
            ? 'bg-wide/70 text-ink border-wide'
            : value === '•'
              ? 'bg-canvas text-ink-3 border-line'
              : 'bg-white text-ink border-line';
  return (
    <span
      className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full border-2 px-1.5 text-sm font-bold ${style} ${
        fresh ? 'animate-pop-in' : ''
      }`}
    >
      {value}
    </span>
  );
}

function StatusPill({ match }: { match: MatchDTO }) {
  const map = {
    live: { text: 'LIVE', cls: 'bg-wicket text-white', dot: true },
    paused: { text: 'PAUSED', cls: 'bg-amber-400 text-ink', dot: false },
    innings_break: { text: 'INNINGS BREAK', cls: 'bg-white/15 text-white', dot: false },
    completed: { text: 'RESULT', cls: 'bg-won text-white', dot: false },
  } as const;
  const s = map[match.status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-black tracking-wider ${s.cls}`}>
      {s.dot && <span className="animate-live-dot h-1.5 w-1.5 rounded-full bg-white" />}
      {s.text}
    </span>
  );
}

export function LiveScorecard({ match, status, snapshotSeq }: { match: MatchDTO | null | undefined; status: SocketStatus; snapshotSeq: number }) {
  const moment = useBigMoment(match?.lastEvent ?? null, snapshotSeq);

  if (match === undefined) {
    return <div className="h-[300px] animate-pulse rounded-2xl bg-panel/90" aria-label="Loading live score" />;
  }
  if (match === null) {
    return (
      <div className="rounded-2xl bg-panel p-6 text-white/80">
        No match right now. The next one will start shortly.
      </div>
    );
  }

  const batting = brandOf(match.battingTeam.short);
  const [legal = 0, partial = 0] = match.overs.split('.').map(Number);
  const progress = ((legal * 6 + partial) / (match.totalOvers * 6)) * 100;
  const overRuns = match.thisOver.reduce((sum, b) => sum + (b === 'Wd' ? 1 : Number(b) || 0), 0);
  const currentOver = legal + (partial > 0 || match.thisOver.length === 0 ? 1 : 0);
  const lastBallFresh = !!match.lastEvent && match.lastEvent.seq > snapshotSeq;

  return (
    <section aria-label="Live match" className="overflow-hidden rounded-2xl border border-line shadow-sm">
      {/* ---------- dark header ---------- */}
      <div
        className={`relative bg-panel px-5 pt-4 pb-5 text-white transition-[background] duration-700 sm:px-6 ${moment?.kind === 'WICKET' ? 'animate-shake' : ''}`}
        style={{
          // The batting side's colours wash in from the right; the score itself stays on dark for contrast.
          background: `linear-gradient(110deg, var(--color-panel) 0%, var(--color-panel) 45%, color-mix(in srgb, ${batting.primary} 55%, var(--color-panel)) 100%)`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <StatusPill match={match} />
            <span className="flex min-w-0 items-center gap-1.5 truncate text-sm text-white/75">
              <TeamBadge short={match.battingTeam.short} size="sm" />
              <span className="truncate">{match.battingTeam.name}</span>
              <span className="text-white/40">v</span>
              <TeamBadge short={match.bowlingTeam.short} size="sm" />
              <span className="hidden truncate sm:inline">{match.bowlingTeam.name}</span>
            </span>
          </div>
          <span className="flex items-center gap-1.5 text-xs text-white/60">
            <span className={`h-1.5 w-1.5 rounded-full ${status === 'open' ? 'animate-live-dot bg-emerald-400' : 'bg-amber-400'}`} />
            {status === 'open' ? 'Feed live' : 'Reconnecting…'}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <p className="flex items-center gap-3" aria-live="off">
            <TeamBadge short={match.battingTeam.short} size="xl" title={match.battingTeam.name} />
            <span className="text-5xl font-black tabular-nums sm:text-6xl">
              {match.runs}/{match.wickets}
            </span>
          </p>
          <div className="flex gap-6 text-right">
            <div>
              <p className="text-[10px] font-bold tracking-widest text-white/50">OVERS</p>
              <p className="text-2xl font-black tabular-nums">
                {match.overs} <span className="text-base font-bold text-white/50">/ {match.totalOvers}</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-widest text-white/50">RUN RATE</p>
              <p className="text-2xl font-black tabular-nums">{match.runRate.toFixed(2)}</p>
            </div>
            {match.need && match.status !== 'completed' && (
              <div>
                <p className="text-[10px] font-bold tracking-widest text-white/50">REQ. RATE</p>
                <p className="text-2xl font-black tabular-nums">{match.need.requiredRate.toFixed(2)}</p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label="Innings progress">
          <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${progress}%` }} />
        </div>

        {/* Chase / break / result line */}
        {(match.firstInnings || match.result) && (
          <p className="mt-3 text-sm text-white/80">
            {match.result ? (
              <strong className="text-white">{match.result}</strong>
            ) : match.status === 'innings_break' ? (
              <>
                Innings break · <strong className="text-white">{match.bowlingTeam.short}</strong> need {match.target} to win
              </>
            ) : match.need ? (
              <>
                Target {match.target} · <strong className="text-white">Need {match.need.runs} off {match.need.balls} balls</strong>
              </>
            ) : null}
            {match.firstInnings && (
              <span className="text-white/50">
                {' '}
                · {match.firstInnings.team.short} {match.firstInnings.runs}/{match.firstInnings.wickets} ({match.firstInnings.overs})
              </span>
            )}
          </p>
        )}

        {/* 4 / 6 / WICKET burst */}
        {moment && (
          <div key={moment.seq} className="pointer-events-none absolute inset-0 flex items-center justify-center" role="img" aria-label={moment.text}>
            <span className="animate-ring absolute h-40 w-40 rounded-full" style={{ background: BIG_MOMENTS[moment.kind].color }} />
            <span
              className="animate-burst relative rounded-2xl px-6 py-2 text-5xl font-black tracking-tight text-white shadow-2xl sm:text-6xl"
              style={{ background: BIG_MOMENTS[moment.kind].color }}
            >
              {BIG_MOMENTS[moment.kind].label}
            </span>
          </div>
        )}
      </div>

      {/* ---------- white body ---------- */}
      <div className="grid gap-5 bg-white px-5 py-4 sm:grid-cols-[1.1fr_1fr] sm:px-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[10px] font-bold tracking-widest text-ink-3">
              <th className="pb-1.5 text-left font-bold">BATTER</th>
              <th className="pb-1.5 text-right font-bold">R</th>
              <th className="pb-1.5 text-right font-bold">B</th>
              <th className="pb-1.5 text-right font-bold">SR</th>
            </tr>
          </thead>
          <tbody>
            {match.batters.map((b) => (
              <tr key={b.name}>
                <td className="py-1 font-bold">
                  {b.name}
                  {b.onStrike && <span className="text-brand" title="On strike" aria-label="on strike">*</span>}
                </td>
                <td className="py-1 text-right font-black tabular-nums">{b.runs}</td>
                <td className="py-1 text-right text-ink-2 tabular-nums">{b.balls}</td>
                <td className="py-1 text-right text-ink-3 tabular-nums">{strikeRate(b.runs, b.balls)}</td>
              </tr>
            ))}
            {match.bowler && (
              <>
                <tr className="text-[10px] font-bold tracking-widest text-ink-3">
                  <td className="pt-3 pb-1">BOWLER</td>
                  <td className="pt-3 pb-1 text-right">O</td>
                  <td className="pt-3 pb-1 text-right">R-W</td>
                  <td className="pt-3 pb-1 text-right">ECON</td>
                </tr>
                <tr>
                  <td className="py-1 font-bold">{match.bowler.name}</td>
                  <td className="py-1 text-right tabular-nums">{match.bowler.overs}</td>
                  <td className="py-1 text-right font-black tabular-nums">
                    {match.bowler.runs}-{match.bowler.wickets}
                  </td>
                  <td className="py-1 text-right text-ink-3 tabular-nums">{economy(match.bowler.overs, match.bowler.runs)}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>

        <div>
          <div className="flex items-center justify-between text-[10px] font-bold tracking-widest text-ink-3">
            <span>THIS OVER · {currentOver}</span>
            <span className="text-xs tracking-normal text-ink">{overRuns} runs</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2" aria-label={`This over: ${match.thisOver.join(', ') || 'no balls yet'}`}>
            {match.thisOver.length === 0 && <span className="text-sm text-ink-3">New over coming up…</span>}
            {match.thisOver.map((b, i) => (
              <Ball key={`${currentOver}-${i}`} value={b} fresh={lastBallFresh && i === match.thisOver.length - 1} />
            ))}
          </div>
          {match.lastEvent && <p className="mt-3 text-sm text-ink-2">{match.lastEvent.text}</p>}
        </div>
      </div>
    </section>
  );
}
