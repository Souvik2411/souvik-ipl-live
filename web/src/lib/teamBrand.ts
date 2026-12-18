import type { TeamShort } from '@ipl/shared';

export interface TeamBrand {
  name: string;
  /** Short place name fans use for the team (city or state), for compact labels. */
  city: string;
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
  CSK: { name: 'Chennai Super Kings', city: 'Chennai', primary: '#F9C80E', deep: '#E0A100', logo: logo('CSK') },
  MI: { name: 'Mumbai Indians', city: 'Mumbai', primary: '#0B5CB8', deep: '#063A78', logo: logo('MI') },
  RCB: { name: 'Royal Challengers Bengaluru', city: 'Bengaluru', primary: '#D7232A', deep: '#1F1F22', logo: logo('RCB') },
  KKR: { name: 'Kolkata Knight Riders', city: 'Kolkata', primary: '#4A2A7F', deep: '#2A1650', logo: logo('KKR') },
  SRH: { name: 'Sunrisers Hyderabad', city: 'Hyderabad', primary: '#F26B1D', deep: '#B8400A', logo: logo('SRH') },
  RR: { name: 'Rajasthan Royals', city: 'Rajasthan', primary: '#E8268F', deep: '#24489C', logo: logo('RR') },
  DC: { name: 'Delhi Capitals', city: 'Delhi', primary: '#1A4FA3', deep: '#0E2E66', logo: logo('DC') },
  PBKS: { name: 'Punjab Kings', city: 'Punjab', primary: '#D7192A', deep: '#8E0F1B', logo: logo('PBKS') },
  GT: { name: 'Gujarat Titans', city: 'Gujarat', primary: '#1C2A4D', deep: '#0C1530', logo: logo('GT') },
  LSG: { name: 'Lucknow Super Giants', city: 'Lucknow', primary: '#1E8BD0', deep: '#0F4F92', logo: logo('LSG') },
};

export const brandOf = (short: string): TeamBrand => TEAM_BRAND[short as TeamShort] ?? TEAM_BRAND.CSK;
