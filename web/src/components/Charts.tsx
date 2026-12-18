import type { TeamDTO } from '@ipl/shared';

/*
 * Two small charts built from plain elements (no chart library).
 * Specs: bars <= 24px, 4px rounded data-end and square baseline, hairline baseline,
 * one value label per bar, a legend for 2 series, per-bar hover tooltip, and a
 * screen-reader table. The grey "Other"/"Lost" is context, so every bar also carries
 * a visible label (its contrast alone is low by design).
 */

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex items-center gap-3 text-xs text-ink-2">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Hidden tooltips use display:none (not opacity) so they never widen the page; edge bars anchor inward. */
function Tooltip({ children, align = 'center' }: { children: React.ReactNode; align?: 'start' | 'center' | 'end' }) {
  const pos = align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2';
  return (
    <span
      role="tooltip"
      className={`pointer-events-none absolute bottom-full z-10 mb-1.5 hidden rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-white shadow group-hover:block group-focus-visible:block ${pos}`}
    >
      {children}
    </span>
  );
}

export function TitlesChart({ teams, followed }: { teams: TeamDTO[]; followed: Set<string> }) {
  const max = Math.max(1, ...teams.map((t) => t.titles));
  const PLOT_H = 120;

  return (
    <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="titles-heading">
      <div className="flex items-center justify-between">
        <h3 id="titles-heading" className="font-black">
          IPL titles
        </h3>
        <Legend items={[{ label: 'Following', color: 'var(--color-brand-600)' }, { label: 'Other', color: 'var(--color-muted-bar)' }]} />
      </div>

      <div className="mt-6 flex items-end justify-between gap-1 border-b border-line" style={{ height: PLOT_H + 22 }} aria-hidden>
        {teams.map((t, i) => {
          const on = followed.has(t.id);
          const align = i < 2 ? 'start' : i > teams.length - 3 ? 'end' : 'center';
          return (
            <div key={t.id} tabIndex={0} className="group relative flex flex-1 flex-col items-center justify-end outline-none">
              <Tooltip align={align}>
                {t.name} · {t.titles} {t.titles === 1 ? 'title' : 'titles'}
              </Tooltip>
              <span className={`mb-1 text-xs tabular-nums ${on ? 'font-black text-ink' : 'text-ink-2'}`}>{t.titles}</span>
              <span
                className="w-full max-w-6 rounded-t transition-[height] duration-500"
                style={{
                  height: Math.max(2, (t.titles / max) * PLOT_H),
                  background: on ? 'var(--color-brand-600)' : 'var(--color-muted-bar)',
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between gap-1" aria-hidden>
        {teams.map((t) => (
          <span key={t.id} className={`flex-1 text-center text-[10px] ${followed.has(t.id) ? 'font-black text-ink' : 'text-ink-3'}`}>
            {t.short}
          </span>
        ))}
      </div>

      <table className="sr-only">
        <caption>IPL titles by team</caption>
        <thead>
          <tr><th>Team</th><th>Titles</th><th>Following</th></tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id}><td>{t.name}</td><td>{t.titles}</td><td>{followed.has(t.id) ? 'Yes' : 'No'}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function SeasonRecordChart({ teams }: { teams: TeamDTO[] }) {
  const maxGames = Math.max(1, ...teams.map((t) => t.wins + t.losses));

  return (
    <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="record-heading">
      <div className="flex items-center justify-between">
        <h3 id="record-heading" className="font-black">
          Season record
        </h3>
        <Legend items={[{ label: 'Won', color: 'var(--color-won)' }, { label: 'Lost', color: 'var(--color-muted-bar)' }]} />
      </div>

      {teams.length === 0 ? (
        <p className="mt-6 text-sm text-ink-3">Follow a team to compare season records.</p>
      ) : (
        <ul className="mt-5 space-y-3.5" aria-hidden>
          {teams.map((t) => (
            <li key={t.id} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3">
              <span className="text-xs font-black">{t.short}</span>
              <div tabIndex={0} className="group relative flex h-3 outline-none" style={{ width: `${((t.wins + t.losses) / maxGames) * 100}%` }}>
                <Tooltip align="start">
                  {t.name}: {t.wins} won, {t.losses} lost
                </Tooltip>
                {/* 2px surface gap between the two segments; rounded data-end only on the outer end. */}
                <span className="h-full rounded-l-sm bg-won transition-[flex-grow] duration-500" style={{ flexGrow: t.wins, flexBasis: 0 }} />
                {t.wins > 0 && t.losses > 0 && <span className="w-0.5 shrink-0 bg-white" />}
                <span className="h-full rounded-r bg-muted-bar transition-[flex-grow] duration-500" style={{ flexGrow: t.losses, flexBasis: 0 }} />
              </div>
              <span className="text-xs whitespace-nowrap text-ink-2 tabular-nums">
                {t.wins}W {t.losses}L · <strong className="text-ink">{t.points} pts</strong>
              </span>
            </li>
          ))}
        </ul>
      )}

      <table className="sr-only">
        <caption>Season record of followed teams</caption>
        <thead>
          <tr><th>Team</th><th>Won</th><th>Lost</th><th>Points</th></tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id}><td>{t.name}</td><td>{t.wins}</td><td>{t.losses}</td><td>{t.points}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
