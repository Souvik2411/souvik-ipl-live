import type { ReactNode } from 'react';
import { TEAM_SHORTS } from '@ipl/shared';
import { TEAM_BRAND } from '../lib/teamBrand';
import { TeamBadge } from './TeamBadge';
import { Logo } from './TopBar';

export function AuthLayout({ children, eyebrow }: { children: ReactNode; eyebrow?: string }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <aside className="relative flex flex-col justify-between bg-panel px-8 py-8 text-white sm:px-12 lg:py-10">
        <div className="flex items-center gap-2">
          <Logo />
          {eyebrow && <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-white/80">{eyebrow}</span>}
        </div>
        <div className="my-10 max-w-lg lg:my-0">
          <h1 className="text-4xl leading-tight font-black sm:text-5xl">
            Your team changes.
            <br />
            You know first.
          </h1>
          <p className="mt-5 text-white/70">
            Follow the franchises you care about, choose exactly which details matter, and get every update the moment it happens — even the
            ones you missed while away.
          </p>
        </div>
        <div className="lg:max-w-lg">
          <ul className="grid grid-cols-5 gap-x-2 gap-y-4" aria-label="The 10 IPL teams">
            {TEAM_SHORTS.map((s, i) => (
              <li
                key={s}
                className="animate-slide-in group flex flex-col items-center gap-1.5"
                style={{ animationDelay: `${i * 45}ms` }}
                title={TEAM_BRAND[s].name}
              >
                <span className="transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-105">
                  <TeamBadge short={s} size="xl" title={TEAM_BRAND[s].name} />
                </span>
                <span className="hidden text-center text-[11px] leading-tight text-white/55 sm:block">{TEAM_BRAND[s].city}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[11px] leading-snug text-white/40">
            Team names and logos are trademarks of their respective franchises. Unofficial demo project, not affiliated with the IPL or
            BCCI.
          </p>
        </div>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">{children}</main>
    </div>
  );
}

export function Field({ label, id, error, children }: { label: string; id: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm outline-none focus-visible:outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:ring-2 focus:ring-brand/20 aria-[invalid=true]:border-red-400';
