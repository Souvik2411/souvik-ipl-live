import { brandOf } from '../lib/teamBrand';

const SIZES = { sm: 32, md: 40, lg: 48, xl: 64 } as const;

/**
 * A team's logo as a rounded square tile. Decorative by default (the team name is always
 * written next to it); pass `title` where the logo stands alone so it gets an accessible name.
 * IPL logos are bundled; other teams (BBL) pass the provider's `logo` URL. With no logo at all,
 * the tile shows the team code on its colour.
 */
export function TeamBadge({ short, size = 'md', title, logo: logoUrl }: { short: string; size?: keyof typeof SIZES; title?: string; logo?: string | null }) {
  const px = SIZES[size];
  const brand = brandOf(short);
  const logo = brand.logo || logoUrl;
  const primary = brand.primary;
  if (!logo) {
    return (
      <span
        role={title ? 'img' : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
        className="inline-flex shrink-0 select-none items-center justify-center font-black text-white shadow-sm ring-1 ring-black/5"
        style={{ width: px, height: px, borderRadius: Math.round(px * 0.22), background: primary, fontSize: Math.round(px * 0.3) }}
      >
        {short}
      </span>
    );
  }
  return (
    <img
      src={logo}
      width={px}
      height={px}
      alt={title ?? ''}
      decoding="async"
      draggable={false}
      className={`shrink-0 select-none shadow-sm ring-1 ring-black/5 ${brand.logo ? 'object-cover' : 'object-contain'}`}
      // Fixed size (so flex rows can't stretch it), ~22% radius reads as an app icon. Bundled tiles show the team
      // colour while loading; provider logos (transparent PNGs) sit on white with a little padding.
      style={{
        width: px,
        height: px,
        borderRadius: Math.round(px * 0.22),
        background: brand.logo ? primary : '#fff',
        padding: brand.logo ? 0 : Math.round(px * 0.08),
      }}
    />
  );
}
