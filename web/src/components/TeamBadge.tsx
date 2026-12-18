import { brandOf } from '../lib/teamBrand';

const SIZES = { sm: 32, md: 40, lg: 48, xl: 64 } as const;

/**
 * A team's logo as a rounded square tile. Decorative by default (the team name is always
 * written next to it); pass `title` where the logo stands alone so it gets an accessible name.
 */
export function TeamBadge({ short, size = 'md', title }: { short: string; size?: keyof typeof SIZES; title?: string }) {
  const px = SIZES[size];
  const { logo, primary } = brandOf(short);
  return (
    <img
      src={logo}
      width={px}
      height={px}
      alt={title ?? ''}
      decoding="async"
      draggable={false}
      className="shrink-0 select-none object-cover shadow-sm ring-1 ring-black/5"
      // Fixed size (so flex rows can't stretch it), ~22% radius reads as an app icon, team colour shows while loading
      style={{ width: px, height: px, borderRadius: Math.round(px * 0.22), background: primary }}
    />
  );
}
