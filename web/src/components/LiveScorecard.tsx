import { useEffect, useState } from 'react';
import type { MatchDTO, MatchEvent, ScoreBoard, UpcomingMatch } from '@ipl/shared';
import { economy, strikeRate, useNow } from '../lib/format';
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
          : value.endsWith('Wd') || value.startsWith('Nb')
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
    interrupted: { text: 'INTERRUPTED', cls: 'bg-amber-400 text-ink', dot: false },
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

function MatchCard({ match, status, snapshotSeq }: { match: MatchDTO; status: SocketStatus; snapshotSeq: number }) {
  const moment = useBigMoment(match.lastEvent ?? null, snapshotSeq);

  const batting = brandOf(match.battingTeam.short);
  const [legal = 0, partial = 0] = match.overs.split('.').map(Number);
  const progress = Math.min(((legal * 6 + partial) / (match.totalOvers * 6)) * 100, 100);
  const overRuns = match.thisOverRuns;
  const currentOver = legal + (partial > 0 || match.thisOver.length === 0 ? 1 : 0);
  const lastBallFresh = !!match.lastEvent && match.lastEvent.seq > snapshotSeq;

  return (
    <div id={`match-${match.id}`} role="tabpanel" aria-label={`${match.battingTeam.name} v ${match.bowlingTeam.name}`} className="overflow-hidden rounded-2xl border border-line shadow-sm">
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
              <TeamBadge short={match.battingTeam.short} logo={match.battingTeam.logo} size="sm" />
              <span className="truncate">{match.battingTeam.name}</span>
              <span className="text-white/40">v</span>
              <TeamBadge short={match.bowlingTeam.short} logo={match.bowlingTeam.logo} size="sm" />
              <span className="hidden truncate sm:inline">{match.bowlingTeam.name}</span>
            </span>
          </div>
          <span className="flex items-center gap-1.5 text-xs text-white/60">
            <span className={`h-1.5 w-1.5 rounded-full ${status === 'open' ? 'animate-live-dot bg-emerald-400' : 'bg-amber-400'}`} />
            {status === 'open' ? 'Feed live' : 'Reconnecting…'}
          </span>
        </div>

        {(match.title || match.venue) && (
          <p className="mt-2 truncate text-xs text-white/50">{[match.title, match.venue].filter(Boolean).join(' · ')}</p>
        )}

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <p className="flex items-center gap-3" aria-live="off">
            <TeamBadge short={match.battingTeam.short} logo={match.battingTeam.logo} size="xl" title={match.battingTeam.name} />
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
                Target {match.target}
                {match.dls && <abbr title="Revised by the Duckworth-Lewis-Stern method (rain)"> (DLS)</abbr>} · <strong className="text-white">Need {match.need.runs} off {match.need.balls} balls</strong>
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
            <span>{match.status === 'completed' ? 'LAST OVER' : 'THIS OVER'} · {currentOver}</span>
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
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Board: tabs for double-headers, next fixture, nothing-in-play state
// ---------------------------------------------------------------------------------------------

const startFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function countdown(startsAt: string, now: number) {
  const mins = Math.round((new Date(startsAt).getTime() - now) / 60_000);
  if (mins <= 0) return 'Starting soon';
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `in ${h} h ${mins % 60} min`;
  return `in ${Math.floor(h / 24)} d ${h % 24} h`;
}

function Fixture({ next, now, dark }: { next: UpcomingMatch; now: number; dark?: boolean }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex items-center gap-1.5 font-bold">
        <TeamBadge short={next.home.short} logo={next.home.logo} size="sm" />
        <span>{next.home.name}</span>
        <span className={dark ? 'text-white/40' : 'text-ink-3'}>v</span>
        <TeamBadge short={next.away.short} logo={next.away.logo} size="sm" />
        <span>{next.away.name}</span>
      </span>
      <span className={`text-sm ${dark ? 'text-white/70' : 'text-ink-2'}`}>
        {startFormat.format(new Date(next.startsAt))}
        {next.venue && ` · ${next.venue}`}
      </span>
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${dark ? 'bg-white/15 text-white' : 'bg-brand/10 text-brand'}`}>
        {countdown(next.startsAt, now)}
      </span>
    </div>
  );
}

export function LiveScorecard({ board, status, snapshotSeqs }: { board: ScoreBoard | undefined; status: SocketStatus; snapshotSeqs: Record<string, number> }) {
  const [selected, setSelected] = useState<string | null>(null);
  const now = useNow(30_000);

  if (board === undefined) {
    return <div className="h-[300px] animate-pulse rounded-2xl bg-panel/90" aria-label="Loading live score" />;
  }

  const { matches, next } = board;
  const current = matches.find((m) => m.id === selected) ?? matches[0];
  const tabLabel = (m: MatchDTO) => {
    const [a, b] = m.innings === 2 && m.firstInnings ? [m.firstInnings.team, m.battingTeam] : [m.battingTeam, m.bowlingTeam];
    return `${a.short} v ${b.short}`;
  };

  return (
    <section aria-label="Live score" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold tracking-widest text-ink-3 uppercase">{board.competition}</p>
        {matches.length > 1 && (
          <div role="tablist" aria-label="Matches" className="flex gap-1 rounded-full bg-canvas p-1">
            {matches.map((m) => {
              const active = m.id === current?.id;
              const live = m.status !== 'completed';
              return (
                <button
                  key={m.id}
                  role="tab"
                  aria-selected={active}
                  aria-controls={`match-${m.id}`}
                  onClick={() => setSelected(m.id)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${active ? 'bg-white text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}
                >
                  {live ? <span className="animate-live-dot h-1.5 w-1.5 rounded-full bg-wicket" /> : <span className="text-won">✓</span>}
                  {tabLabel(m)}
                  <span className="sr-only">{live ? '(live)' : '(result)'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {current ? (
        <MatchCard key={current.id} match={current} status={status} snapshotSeq={snapshotSeqs[current.id] ?? 0} />
      ) : (
        <div className="rounded-2xl bg-panel px-5 py-6 text-white sm:px-6">
          <p className="text-lg font-black">No match in play right now</p>
          {next ? (
            <div className="mt-3 space-y-1">
              <p className="text-[10px] font-bold tracking-widest text-white/50">NEXT MATCH</p>
              <Fixture next={next} now={now} dark />
            </div>
          ) : (
            <p className="mt-1 text-sm text-white/70">No upcoming matches are scheduled.</p>
          )}
        </div>
      )}

      {current && next && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-sm">
          <span className="text-[10px] font-bold tracking-widest text-ink-3">NEXT</span>
          <Fixture next={next} now={now} />
        </div>
      )}
    </section>
  );
}
