import { useEffect, useRef, useState } from 'react';
import {
  FIELD_LABELS,
  NOTIFIABLE_FIELDS,
  type NotifiableField,
  type SubscriptionDTO,
  type TeamDTO,
  type TeamNotificationCount,
} from '@ipl/shared';
import { plural } from '../lib/format';
import { brandOf } from '../lib/teamBrand';
import { TeamBadge } from './TeamBadge';

/** Briefly highlights a value when it changes live (e.g. the admin just edited it). */
function Flash({ value, children, className = '' }: { value: unknown; children: React.ReactNode; className?: string }) {
  // Compare with the previous value (not a "first run" flag): stays correct when StrictMode
  // runs effects twice, and when a refetch returns the same value.
  const previous = useRef(value);
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (Object.is(previous.current, value)) return;
    previous.current = value;
    setKey((k) => k + 1);
  }, [value]);
  return (
    <span key={key} className={`rounded px-1 -mx-1 ${key > 0 ? 'animate-flash' : ''} ${className}`}>
      {children}
    </span>
  );
}

/** Chip logic: "Everything" = []; picking fields narrows it; picking all (or none) = everything again. */
export function toggleField(current: NotifiableField[], field: NotifiableField | 'all'): NotifiableField[] {
  if (field === 'all') return [];
  const next = current.includes(field) ? current.filter((f) => f !== field) : [...current, field];
  return next.length === NOTIFIABLE_FIELDS.length ? [] : NOTIFIABLE_FIELDS.filter((f) => next.includes(f));
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
        active ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink-2 hover:border-ink-3 hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

export function TeamCard({
  team,
  subscription,
  counts,
  onFieldsChange,
  onUnfollow,
}: {
  team: TeamDTO;
  subscription: SubscriptionDTO;
  counts?: TeamNotificationCount;
  onFieldsChange: (fields: NotifiableField[]) => void;
  onUnfollow: () => void;
}) {
  const brand = brandOf(team.short);
  const fields = subscription.fields;
  const everything = fields.length === 0;
  const follows = (f: NotifiableField) => everything || fields.includes(f);
  const scope = everything ? 'All updates' : fields.map((f) => FIELD_LABELS[f]).join(', ');

  return (
    <article
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-sm"
      aria-label={team.name}
    >
      {/* Team colour strip + a soft tint of it behind the header */}
      <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${brand.primary}, ${brand.deep})` }} aria-hidden />
      <div className="flex flex-1 flex-col p-4 pt-3" style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${brand.primary} 9%, white) 0, white 88px)` }}>
        <header className="flex items-center gap-3">
          <TeamBadge short={team.short} size="lg" />
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-black">{team.name}</h3>
            <p className="truncate text-xs text-ink-3">
              {scope} · {plural(counts?.total ?? 0, 'notification')}
              {counts?.unread ? <span className="font-bold text-brand"> ({counts.unread} new)</span> : null}
            </p>
          </div>
          <button
            onClick={onUnfollow}
            className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-ink-2 hover:border-red-300 hover:text-red-700"
          >
            Unfollow
          </button>
        </header>

        <dl className="mt-4 grid grid-cols-3 gap-2">
          {[
            { label: 'TITLES', value: team.titles, key: team.titles },
            { label: 'RECORD', value: `${team.wins}–${team.losses}`, key: `${team.wins}-${team.losses}` },
            { label: 'POINTS', value: team.points, key: team.points },
          ].map((s) => (
            <div key={s.label} className="rounded-xl bg-canvas px-3 py-2">
              <dt className="text-[10px] font-bold tracking-widest text-ink-3">{s.label}</dt>
              <dd className="text-xl font-black tabular-nums">
                <Flash value={s.key}>{s.value}</Flash>
              </dd>
            </div>
          ))}
        </dl>

        <dl className="mt-3 divide-y divide-line text-sm">
          {(['captain', 'headCoach', 'homeGround'] as const).map((f) => (
            <div key={f} className="flex items-center justify-between gap-3 py-2">
              <dt className="flex shrink-0 items-center gap-2 text-ink-2">
                <span className={`h-1.5 w-1.5 rounded-full ${follows(f) ? 'bg-brand' : 'bg-line'}`} aria-hidden />
                {FIELD_LABELS[f]}
              </dt>
              <dd className="min-w-0 truncate text-right font-bold">
                <Flash value={team[f]}>{team[f]}</Flash>
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-auto pt-3">
          <p className="mb-2 text-xs font-bold text-ink-2" id={`notify-${team.id}`}>
            Notify me about
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`notify-${team.id}`}>
            <Chip active={everything} onClick={() => onFieldsChange(toggleField(fields, 'all'))}>
              Everything
            </Chip>
            {NOTIFIABLE_FIELDS.map((f) => (
              <Chip key={f} active={!everything && fields.includes(f)} onClick={() => onFieldsChange(toggleField(fields, f))}>
                {FIELD_LABELS[f]}
              </Chip>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
