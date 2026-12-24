import type { TeamShort } from '@ipl/shared';

export interface TeamBrand {
  name: string;
  /** Main team colour (accent strips, tints). */
  primary: string;
  /** Darker partner colour for gradients. */
  deep: string;
  /** Hashed URL of the square logo tile (src/assets/teams/<short>.webp). */
  logo: string;
}

// Square 192px WebP tiles cropped from the official logo artwork. Vite fingerprints the URLs,
// so they can be cached forever.
const LOGOS = import.meta.glob<string>('../assets/teams/*.webp', { eager: true, query: '?url', import: 'default' });
const logo = (short: string) => LOGOS[`../assets/teams/${short.toLowerCase()}.webp`] ?? '';

/** Team names, colours and logos, keyed by short code. */
export const TEAM_BRAND: Record<TeamShort, TeamBrand> = {
  CSK: { name: 'Chennai Super Kings', primary: '#F9C80E', deep: '#E0A100', logo: logo('CSK') },
  MI: { name: 'Mumbai Indians', primary: '#0B5CB8', deep: '#063A78', logo: logo('MI') },
  RCB: { name: 'Royal Challengers Bengaluru', primary: '#D7232A', deep: '#1F1F22', logo: logo('RCB') },
  KKR: { name: 'Kolkata Knight Riders', primary: '#4A2A7F', deep: '#2A1650', logo: logo('KKR') },
  SRH: { name: 'Sunrisers Hyderabad', primary: '#F26B1D', deep: '#B8400A', logo: logo('SRH') },
  RR: { name: 'Rajasthan Royals', primary: '#E8268F', deep: '#24489C', logo: logo('RR') },
  DC: { name: 'Delhi Capitals', primary: '#1A4FA3', deep: '#0E2E66', logo: logo('DC') },
  PBKS: { name: 'Punjab Kings', primary: '#D7192A', deep: '#8E0F1B', logo: logo('PBKS') },
  GT: { name: 'Gujarat Titans', primary: '#1C2A4D', deep: '#0C1530', logo: logo('GT') },
  LSG: { name: 'Lucknow Super Giants', primary: '#1E8BD0', deep: '#0F4F92', logo: logo('LSG') },
};

/**
 * Big Bash League colours, keyed by the data provider's team codes. Logos come from the provider
 * (each match carries a logo URL), so only colours live here.
 */
const BBL_COLOURS: Record<string, { name: string; primary: string; deep: string }> = {
  AS: { name: 'Adelaide Strikers', primary: '#00A3E0', deep: '#005B96' },
  BH: { name: 'Brisbane Heat', primary: '#00A19A', deep: '#00615C' },
  HH: { name: 'Hobart Hurricanes', primary: '#6A2C91', deep: '#3E1760' },
  MLS: { name: 'Melbourne Stars', primary: '#2E9E44', deep: '#17642A' },
  MR: { name: 'Melbourne Renegades', primary: '#E0262E', deep: '#8C1218' },
  PS: { name: 'Perth Scorchers', primary: '#F26722', deep: '#B03E0A' },
  SS: { name: 'Sydney Sixers', primary: '#E5157A', deep: '#8F0A4A' },
  SYT: { name: 'Sydney Thunder', primary: '#7AC143', deep: '#3F7A1C' },
};

/** Neutral look for a team we have no colours for. */
const UNKNOWN: TeamBrand = { name: '', primary: '#64748b', deep: '#334155', logo: '' };

export const brandOf = (short: string): TeamBrand =>
  TEAM_BRAND[short as TeamShort] ?? (BBL_COLOURS[short] ? { ...BBL_COLOURS[short], logo: '' } : UNKNOWN);
