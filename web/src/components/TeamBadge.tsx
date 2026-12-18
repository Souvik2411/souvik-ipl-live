import { useId, type ReactElement } from 'react';
import { brandOf, type Emblem } from '../lib/teamBrand';

/*
 * Original team crests: a shield in the team's colours, an emblem, and the team code.
 * Drawn as inline SVG, so they're crisp at any size, need no image requests, and can't break.
 * Emblems live in a 24×24 box.
 */

function starPoints(cx: number, cy: number, spikes: number, outer: number, inner: number) {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

const EMBLEMS: Record<Emblem, (accent: string, primary: string) => ReactElement> = {
  // Lion's mane: a sunburst with a face disc
  mane: (a, p) => (
    <>
      <polygon points={starPoints(12, 12, 12, 11.5, 7.5)} fill={a} />
      <circle cx="12" cy="12" r="5.2" fill={p} />
      <path d="M9.6 11.2h.01M14.4 11.2h.01" stroke={a} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10.4 14.2q1.6 1.2 3.2 0" stroke={a} strokeWidth="1.1" fill="none" strokeLinecap="round" />
    </>
  ),
  // Spinning disc with spokes
  chakra: (a) => (
    <>
      <circle cx="12" cy="12" r="9.5" fill="none" stroke={a} strokeWidth="2" />
      <circle cx="12" cy="12" r="2.6" fill={a} />
      {Array.from({ length: 8 }, (_, i) => {
        const ang = (i * Math.PI) / 4;
        return (
          <line key={i} x1={12 + 3.6 * Math.cos(ang)} y1={12 + 3.6 * Math.sin(ang)} x2={12 + 8.2 * Math.cos(ang)} y2={12 + 8.2 * Math.sin(ang)} stroke={a} strokeWidth="1.5" strokeLinecap="round" />
        );
      })}
    </>
  ),
  crown: (a) => (
    <>
      <path d="M3 17.5 4.5 7l4.6 4.3L12 4.5l2.9 6.8L19.5 7 21 17.5Z" fill={a} />
      <rect x="3" y="18.6" width="18" height="2.6" rx="0.8" fill={a} />
      <circle cx="4.5" cy="6.4" r="1.4" fill={a} />
      <circle cx="12" cy="3.6" r="1.4" fill={a} />
      <circle cx="19.5" cy="6.4" r="1.4" fill={a} />
    </>
  ),
  // Knight's helmet with plume
  helmet: (a, p) => (
    <>
      <path d="M12 2.5c1.8-.4 4.6.3 5.8 2.6-2.3-.6-4.2-.2-5.8.9Z" fill={a} />
      <path d="M5.5 21.5V12a6.5 6.5 0 0 1 13 0v9.5Z" fill={a} />
      <rect x="7.2" y="11.4" width="9.6" height="2.2" rx="0.6" fill={p} />
      <path d="M12 14.5v5.5" stroke={p} strokeWidth="1.3" />
    </>
  ),
  // Rising sun over the horizon
  sun: (a) => (
    <>
      <path d="M5 17a7 7 0 0 1 14 0Z" fill={a} />
      {[-70, -35, 0, 35, 70].map((deg) => {
        const r = (deg * Math.PI) / 180;
        return <line key={deg} x1={12 + 8.6 * Math.sin(r)} y1={17 - 8.6 * Math.cos(r)} x2={12 + 11 * Math.sin(r)} y2={17 - 11 * Math.cos(r)} stroke={a} strokeWidth="1.8" strokeLinecap="round" />;
      })}
      <rect x="2" y="18.4" width="20" height="2" rx="1" fill={a} />
    </>
  ),
  // Palace with an arched gate and a flag
  palace: (a) => (
    <>
      <path d="M3.5 21.5V10L12 4l8.5 6v11.5h-5.2V15.6a3.3 3.3 0 0 0-6.6 0v5.9Z" fill={a} />
      <path d="M12 4V1.2l3 1.2-3 1.1" fill={a} stroke={a} strokeWidth="0.6" strokeLinejoin="round" />
    </>
  ),
  // Classical column (a "capital")
  column: (a) => (
    <>
      <path d="M3.5 4.5h17l-1.6 2.6H5.1Z" fill={a} />
      <rect x="6.3" y="8" width="11.4" height="10.6" fill={a} />
      <path d="M9.1 8.6v9.4M12 8.6v9.4M14.9 8.6v9.4" stroke="rgba(0,0,0,.28)" strokeWidth="1" />
      <rect x="4.5" y="19.2" width="15" height="2.4" rx="0.6" fill={a} />
    </>
  ),
  // Crossed swords
  swords: (a) => (
    <>
      <path d="M4 3.5 17.5 17M20 3.5 6.5 17" stroke={a} strokeWidth="2.2" strokeLinecap="round" />
      <path d="m14.8 19.6 5-5M4.2 14.6l5 5" stroke={a} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="19.6" cy="19.6" r="1.7" fill={a} />
      <circle cx="4.4" cy="19.6" r="1.7" fill={a} />
    </>
  ),
  // Mountain peak (a titan)
  peak: (a) => (
    <>
      <path d="M2 20.5 9.5 6l3.6 6.6 2.4-3.4 6.5 11.3Z" fill={a} />
      <path d="m9.5 6 2 3.8-2 1.2-1.9-1.4Z" fill="rgba(255,255,255,.55)" />
    </>
  ),
  // Spread wings
  wings: (a) => (
    <>
      <path d="M12 11.2C8.6 5 3.6 5.6 1.5 8.6c3.2-.2 5.6 1.6 7 4.2-2 .1-3.6.9-4.6 2.2 3.5-.6 5.9.4 8.1 3.6 2.2-3.2 4.6-4.2 8.1-3.6-1-1.3-2.6-2.1-4.6-2.2 1.4-2.6 3.8-4.4 7-4.2-2.1-3-7.1-3.6-10.5 2.6Z" fill={a} />
      <circle cx="12" cy="7.2" r="1.8" fill={a} />
    </>
  ),
};

const SIZES = { sm: 32, md: 40, lg: 48, xl: 64 } as const;
const SHIELD = 'M32 2 60 10v24c0 18-13 30-28 36C17 64 4 52 4 34V10Z';
const TRIM = 'M32 6.2 56 13v21c0 15.6-11 26.2-24 31.6C19 60.2 8 49.6 8 34V13Z';

export function TeamBadge({ short, size = 'md', title }: { short: string; size?: keyof typeof SIZES; title?: string }) {
  const id = useId();
  const b = brandOf(short);
  const h = SIZES[size];
  const compact = size === 'sm'; // too small for an emblem: show the code large instead
  const codeSize = short.length > 3 ? (compact ? 15 : 11) : compact ? 20 : 13;

  return (
    <svg
      width={(h * 64) / 72}
      height={h}
      viewBox="0 0 64 72"
      className="shrink-0 drop-shadow-sm"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={b.primary} />
          <stop offset="1" stopColor={b.deep} />
        </linearGradient>
      </defs>
      <path d={SHIELD} fill={`url(#${id}-g)`} />
      <path d={TRIM} fill="none" stroke={b.accent} strokeOpacity="0.55" strokeWidth="1.6" />
      {!compact && <g transform="translate(18.2 8.6) scale(1.15)">{EMBLEMS[b.emblem](b.accent, b.primary)}</g>}
      <text
        x="32"
        y={compact ? 43 : 53.5}
        textAnchor="middle"
        fontFamily="Lato, system-ui, sans-serif"
        fontWeight="900"
        fontSize={codeSize}
        letterSpacing={short.length > 3 ? 0 : 0.5}
        fill={b.ink === '#FFFFFF' ? '#FFFFFF' : b.ink}
      >
        {short}
      </text>
    </svg>
  );
}
