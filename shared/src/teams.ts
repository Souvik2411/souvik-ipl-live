/**
 * Team domain constants shared by the server and the web app.
 */

/** Short codes of the 10 IPL franchises, in display order. */
export const TEAM_SHORTS = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG'] as const;
export type TeamShort = (typeof TEAM_SHORTS)[number];

/**
 * Team fields a user can be notified about (and follow individually).
 * `name` and `short` are identity fields: they are not "news", so they are not notifiable.
 */
export const NOTIFIABLE_FIELDS = [
  'captain',
  'headCoach',
  'homeGround',
  'titles',
  'wins',
  'losses',
  'points',
] as const;
export type NotifiableField = (typeof NOTIFIABLE_FIELDS)[number];

/** Human-readable labels, used by the UI and in notification titles. */
export const FIELD_LABELS: Record<NotifiableField, string> = {
  captain: 'Captain',
  headCoach: 'Head coach',
  homeGround: 'Home ground',
  titles: 'Titles',
  wins: 'Wins',
  losses: 'Losses',
  points: 'Points',
};

export const STRING_FIELDS = ['captain', 'headCoach', 'homeGround'] as const satisfies readonly NotifiableField[];
export const NUMBER_FIELDS = ['titles', 'wins', 'losses', 'points'] as const satisfies readonly NotifiableField[];

export function isNotifiableField(value: string): value is NotifiableField {
  return (NOTIFIABLE_FIELDS as readonly string[]).includes(value);
}

/** Shape of a team as returned by the API. */
export interface TeamDTO {
  id: string;
  name: string;
  short: TeamShort;
  captain: string;
  headCoach: string;
  homeGround: string;
  titles: number;
  wins: number;
  losses: number;
  points: number;
  updatedAt: string;
}
