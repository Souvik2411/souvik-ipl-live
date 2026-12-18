import type { TeamShort } from '@ipl/shared';

export interface TeamBrand {
  name: string;
  /** Short place name fans use for the team (city or state), for compact labels. */
  city: string;
  /** Main shield colour. */
  primary: string;
  /** Darker end of the shield gradient. */
  deep: string;
  /** Emblem, trim and initials colour (chosen for contrast on `primary`). */
  accent: string;
  /** Text colour that reads on `primary`. */
  ink: string;
  /** Which original emblem to draw. */
  emblem: Emblem;
}

export type Emblem = 'mane' | 'chakra' | 'crown' | 'helmet' | 'sun' | 'palace' | 'column' | 'swords' | 'peak' | 'wings';

/**
 * Original crests in each franchise's colours. These are our own simple designs
 * (not the official, trademarked logos).
 */
export const TEAM_BRAND: Record<TeamShort, TeamBrand> = {
  CSK: { name: 'Chennai Super Kings', city: 'Chennai', primary: '#F9C80E', deep: '#E0A100', accent: '#1B3A7A', ink: '#1B3A7A', emblem: 'mane' },
  MI: { name: 'Mumbai Indians', city: 'Mumbai', primary: '#0B5CB8', deep: '#063A78', accent: '#E3C15B', ink: '#FFFFFF', emblem: 'chakra' },
  RCB: { name: 'Royal Challengers Bengaluru', city: 'Bengaluru', primary: '#D7232A', deep: '#1F1F22', accent: '#E8C46A', ink: '#FFFFFF', emblem: 'crown' },
  KKR: { name: 'Kolkata Knight Riders', city: 'Kolkata', primary: '#4A2A7F', deep: '#2A1650', accent: '#D9B648', ink: '#FFFFFF', emblem: 'helmet' },
  SRH: { name: 'Sunrisers Hyderabad', city: 'Hyderabad', primary: '#F26B1D', deep: '#B8400A', accent: '#1F1F22', ink: '#FFFFFF', emblem: 'sun' },
  RR: { name: 'Rajasthan Royals', city: 'Rajasthan', primary: '#E8268F', deep: '#24489C', accent: '#FFFFFF', ink: '#FFFFFF', emblem: 'palace' },
  DC: { name: 'Delhi Capitals', city: 'Delhi', primary: '#1A4FA3', deep: '#0E2E66', accent: '#EF3B3F', ink: '#FFFFFF', emblem: 'column' },
  PBKS: { name: 'Punjab Kings', city: 'Punjab', primary: '#D7192A', deep: '#8E0F1B', accent: '#E9E9EC', ink: '#FFFFFF', emblem: 'swords' },
  GT: { name: 'Gujarat Titans', city: 'Gujarat', primary: '#1C2A4D', deep: '#0C1530', accent: '#C9A657', ink: '#FFFFFF', emblem: 'peak' },
  LSG: { name: 'Lucknow Super Giants', city: 'Lucknow', primary: '#1E8BD0', deep: '#0F4F92', accent: '#F59E1B', ink: '#FFFFFF', emblem: 'wings' },
};

export const brandOf = (short: string): TeamBrand => TEAM_BRAND[short as TeamShort] ?? TEAM_BRAND.CSK;
