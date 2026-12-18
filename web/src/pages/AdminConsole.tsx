import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  FIELD_LABELS,
  NOTIFIABLE_FIELDS,
  NUMBER_FIELDS,
  TEAM_SHORTS,
  adminTeamUpdateSchema,
  type AdminTeamDTO,
  type AdminTeamUpdate,
  type NotifiableField,
  type TeamShort,
  type UserDTO,
} from '@ipl/shared';
import { inputClass } from '../components/AuthLayout';
import { LiveScorecard } from '../components/LiveScorecard';
import { TeamBadge } from '../components/TeamBadge';
import { useToast } from '../components/Toasts';
import { Logo } from '../components/TopBar';
import { ApiRequestError } from '../lib/api';
import { plural } from '../lib/format';
import { useAdminTeams, useAdminUpdateTeam, useLogout, useMatchAction } from '../lib/queries';
import { useLiveScore } from '../realtime/useLiveScore';

function MatchControls() {
  const toast = useToast();
  const score = useLiveScore();
  const action = useMatchAction();
  const [home, setHome] = useState<TeamShort>('RCB');
  const [away, setAway] = useState<TeamShort>('CSK');
  const m = score.match;

  const run = (a: Parameters<typeof action.mutate>[0], success: string) =>
    action.mutate(a, {
      onSuccess: () => toast({ tone: 'success', title: success }),
      onError: (err) => toast({ tone: 'error', title: err instanceof ApiRequestError ? err.message : 'Action failed' }),
    });

  const select = (value: TeamShort, onChange: (v: TeamShort) => void, label: string) => (
    <label className="text-sm">
      <span className="mb-1 block font-bold">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as TeamShort)} className={inputClass}>
        {TEAM_SHORTS.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="space-y-4" aria-labelledby="match-heading">
      <h2 id="match-heading" className="text-lg font-black">
        Live match
      </h2>
      <LiveScorecard match={m} status={score.status} snapshotSeq={score.snapshotSeq} />

      <div className="grid gap-4 rounded-2xl border border-line bg-white p-4 shadow-sm md:grid-cols-2">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (home === away) return toast({ tone: 'error', title: 'Pick two different teams' });
            run({ type: 'start', body: { home, away } }, `New match: ${home} v ${away}`);
          }}
        >
          <p className="text-sm font-bold text-ink-2">Start a new match (replaces the current one)</p>
          <div className="grid grid-cols-2 gap-3">
            {select(home, setHome, 'Home')}
            {select(away, setAway, 'Away')}
          </div>
          <button disabled={action.isPending} className="rounded-lg bg-brand px-4 py-2 text-sm font-bold text-white hover:bg-brand-600 disabled:opacity-60">
            Start match
          </button>
        </form>

        <div className="space-y-3">
          <p className="text-sm font-bold text-ink-2">Controls</p>
          <div className="flex flex-wrap gap-2">
            {m?.status === 'paused' ? (
              <button onClick={() => run({ type: 'resume' }, 'Match resumed')} className="rounded-lg bg-won px-4 py-2 text-sm font-bold text-white">
                ▶ Resume
              </button>
            ) : (
              <button
                onClick={() => run({ type: 'pause' }, 'Match paused')}
                disabled={!m || (m.status !== 'live' && m.status !== 'innings_break')}
                className="rounded-lg border border-line px-4 py-2 text-sm font-bold hover:bg-canvas disabled:opacity-50"
              >
                ❚❚ Pause
              </button>
            )}
          </div>
          <fieldset className="flex items-center gap-3 text-sm">
            <legend className="sr-only">Speed</legend>
            <span className="font-bold">Speed</span>
            {(['normal', 'fast'] as const).map((s) => (
              <label key={s} className="flex items-center gap-1.5">
                <input type="radio" name="speed" checked={m?.speed === s} disabled={!m} onChange={() => run({ type: 'settings', body: { speed: s } }, `Speed: ${s}`)} />
                {s === 'normal' ? 'Normal (3.5s/ball)' : 'Fast (1.2s/ball)'}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={m?.autoRestart ?? true}
              disabled={!m}
              onChange={(e) => run({ type: 'settings', body: { autoRestart: e.target.checked } }, e.target.checked ? 'Auto-restart on' : 'Auto-restart off')}
            />
            Start a new match automatically when one ends
          </label>
        </div>
      </div>
    </section>
  );
}

function TeamEditor({ team, onDone }: { team: AdminTeamDTO; onDone: () => void }) {
  const toast = useToast();
  const update = useAdminUpdateTeam();
  const [form, setForm] = useState<Record<NotifiableField, string>>(
    () => Object.fromEntries(NOTIFIABLE_FIELDS.map((f) => [f, String(team[f])])) as Record<NotifiableField, string>,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Only send what actually changed: one PATCH = one write = one grouped notification.
  const diff: AdminTeamUpdate = {};
  for (const f of NOTIFIABLE_FIELDS) {
    const raw = form[f].trim();
    const isNum = (NUMBER_FIELDS as readonly string[]).includes(f);
    const value = isNum ? (raw === '' ? NaN : Number(raw)) : raw;
    if (value !== team[f]) (diff as Record<string, unknown>)[f] = value;
  }
  const changed = Object.keys(diff) as NotifiableField[];

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = adminTeamUpdateSchema.safeParse(diff);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? 'form'), i.message])));
      return;
    }
    setErrors({});
    update.mutate(
      { id: team.id, update: parsed.data },
      {
        onSuccess: (r) => {
          toast({
            tone: 'success',
            team: team.short,
            title: `${team.short} updated`,
            body: `${r.changed.map((f) => FIELD_LABELS[f as NotifiableField]).join(', ')}. ${plural(team.followerCount, 'follower')} notified.`,
          });
          onDone();
        },
        onError: (err) => toast({ tone: 'error', title: err instanceof ApiRequestError ? err.message : 'Update failed' }),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-3 border-t border-line pt-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        {(['captain', 'headCoach', 'homeGround'] as const).map((f) => (
          <label key={f} className="text-sm">
            <span className="mb-1 block font-bold">{FIELD_LABELS[f]}</span>
            <input value={form[f]} onChange={(e) => setForm({ ...form, [f]: e.target.value })} className={`${inputClass} ${changed.includes(f) ? 'border-amber-400 bg-amber-50' : ''}`} aria-invalid={!!errors[f]} />
            {errors[f] && <span className="mt-1 block text-xs text-red-700">{errors[f]}</span>}
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {NUMBER_FIELDS.map((f) => (
          <label key={f} className="text-sm">
            <span className="mb-1 block font-bold">{FIELD_LABELS[f]}</span>
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={form[f]}
              onChange={(e) => setForm({ ...form, [f]: e.target.value })}
              className={`${inputClass} ${changed.includes(f) ? 'border-amber-400 bg-amber-50' : ''}`}
              aria-invalid={!!errors[f]}
            />
            {errors[f] && <span className="mt-1 block text-xs text-red-700">{errors[f]}</span>}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={changed.length === 0 || update.isPending} className="rounded-lg bg-brand px-4 py-2 text-sm font-bold text-white hover:bg-brand-600 disabled:opacity-50">
          {update.isPending ? 'Saving…' : changed.length > 1 ? `Save ${changed.length} changes` : 'Save change'}
        </button>
        <button type="button" onClick={onDone} className="rounded-lg px-3 py-2 text-sm font-bold text-ink-2 hover:bg-canvas">
          Cancel
        </button>
        <span className="text-xs text-ink-3">
          {changed.length === 0 ? 'No changes yet' : `Changed: ${changed.map((f) => FIELD_LABELS[f]).join(', ')} → one grouped notification`}
        </span>
      </div>
    </form>
  );
}

export function AdminConsole({ user }: { user: UserDTO }) {
  const teams = useAdminTeams();
  const logout = useLogout();
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-full bg-panel px-2.5 py-0.5 text-xs font-bold text-white">Admin Console</span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/" className="rounded-lg px-3 py-1.5 text-sm font-bold text-brand hover:bg-brand-50">
              Fan dashboard
            </Link>
            <span className="hidden text-sm font-bold sm:inline">{user.username}</span>
            <button onClick={() => logout.mutate()} className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-bold text-ink-2 hover:text-ink">
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <MatchControls />

        <section aria-labelledby="teams-heading">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <h2 id="teams-heading" className="text-lg font-black">
              Teams
            </h2>
            <p className="text-sm text-ink-3">Edits here, in Compass or in mongosh all notify followers in real time.</p>
          </div>
          {teams.isPending ? (
            <div className="h-64 animate-pulse rounded-2xl bg-white" />
          ) : teams.isError ? (
            <p className="text-sm text-red-700">Couldn't load teams.</p>
          ) : (
            <ul className="space-y-2">
              {teams.data.map((t) => (
                <li key={t.id} className="rounded-2xl border border-line bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center gap-3">
                    <TeamBadge short={t.short} />
                    <div className="min-w-0 flex-1">
                      <p className="font-black">{t.name}</p>
                      <p className="truncate text-xs text-ink-3">
                        {t.captain} · {t.headCoach} · {t.homeGround} · {t.titles}T {t.wins}W {t.losses}L {t.points}pts
                      </p>
                    </div>
                    <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-bold text-ink-2">{plural(t.followerCount, 'follower')}</span>
                    <button
                      onClick={() => setEditing(editing === t.id ? null : t.id)}
                      aria-expanded={editing === t.id}
                      className="rounded-lg border border-line px-3 py-1.5 text-sm font-bold hover:bg-canvas"
                    >
                      {editing === t.id ? 'Close' : 'Edit'}
                    </button>
                  </div>
                  {editing === t.id && <TeamEditor key={t.updatedAt} team={t} onDone={() => setEditing(null)} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
