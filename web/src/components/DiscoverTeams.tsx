import type { TeamDTO } from '@ipl/shared';
import { plural } from '../lib/format';
import { brandOf } from '../lib/teamBrand';
import { TeamBadge } from './TeamBadge';

export function DiscoverTeams({ teams, onFollow, pendingId }: { teams: TeamDTO[]; onFollow: (t: TeamDTO) => void; pendingId?: string }) {
  if (teams.length === 0) {
    return <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-ink-3">You're following every team. 🏏</p>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {teams.map((t) => (
        <li
          key={t.id}
          className="flex items-center gap-3 rounded-2xl border border-l-4 border-line bg-white p-3 shadow-sm transition-shadow hover:shadow-md"
          style={{ borderLeftColor: brandOf(t.short).primary }}
        >
          <TeamBadge short={t.short} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="leading-tight font-black">{t.name}</p>
            <p className="truncate text-xs text-ink-3">
              {plural(t.titles, 'title')} · {t.captain}
            </p>
          </div>
          <button
            onClick={() => onFollow(t)}
            disabled={pendingId === t.id}
            className="rounded-lg bg-brand-50 px-3 py-1.5 text-sm font-bold text-brand hover:bg-brand hover:text-white disabled:opacity-60"
            aria-label={`Follow ${t.name}`}
          >
            Follow
          </button>
        </li>
      ))}
    </ul>
  );
}
