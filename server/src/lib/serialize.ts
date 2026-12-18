import type { Types } from 'mongoose';
import {
  notificationCopy,
  TEAM_SHORTS,
  type FieldChange,
  type NotifiableField,
  type NotificationDTO,
  type SubscriptionDTO,
  type TeamDTO,
  type TeamShort,
  type UserDTO,
} from '@ipl/shared';
import type { UserDoc } from '../models';

// Serializers are explicit allow-lists of the fields that may leave the server.

export function toUserDTO(user: UserDoc): UserDTO {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

interface TeamLike {
  _id: Types.ObjectId | string;
  name: string;
  short: string;
  captain: string;
  headCoach: string;
  homeGround: string;
  titles: number;
  wins: number;
  losses: number;
  points: number;
  updatedAt?: Date;
}

export function toTeamDTO(team: TeamLike): TeamDTO {
  return {
    id: String(team._id),
    name: team.name,
    short: team.short as TeamShort,
    captain: team.captain,
    headCoach: team.headCoach,
    homeGround: team.homeGround,
    titles: team.titles,
    wins: team.wins,
    losses: team.losses,
    points: team.points,
    updatedAt: (team.updatedAt ?? new Date(0)).toISOString(),
  };
}

/** Canonical display order: CSK, MI, RCB, ... */
export const byTeamOrder = (a: { short: string }, b: { short: string }) =>
  TEAM_SHORTS.indexOf(a.short as TeamShort) - TEAM_SHORTS.indexOf(b.short as TeamShort);

interface NotificationLike {
  _id: Types.ObjectId | string;
  teamId: Types.ObjectId | string;
  teamShort: string;
  teamName: string;
  changes: { field: string; value: unknown; from?: unknown }[];
  headline?: string | null;
  message?: string | null;
  read: boolean;
  createdAt: Date;
}

export function toNotificationDTO(n: NotificationLike): NotificationDTO {
  const changes: FieldChange[] = n.changes.map((c) => ({
    field: c.field as NotifiableField,
    value: c.value as FieldChange['value'],
    ...(c.from !== undefined && c.from !== null ? { from: c.from as FieldChange['value'] } : {}),
  }));
  // Notifications saved before friendly wording existed get it here, seeded by their id so it's stable.
  const copy =
    n.headline && n.message
      ? { headline: n.headline, message: n.message }
      : notificationCopy({ teamShort: n.teamShort, teamName: n.teamName, changes, seed: String(n._id) });
  return {
    id: String(n._id),
    teamId: String(n.teamId),
    teamShort: n.teamShort as TeamShort,
    teamName: n.teamName,
    ...copy,
    changes,
    read: n.read,
    createdAt: n.createdAt.toISOString(),
  };
}

interface SubscriptionLike {
  teamId: Types.ObjectId | string;
  fields: string[];
  createdAt: Date;
}

export function toSubscriptionDTO(s: SubscriptionLike, teamShort: string): SubscriptionDTO {
  return {
    teamId: String(s.teamId),
    teamShort: teamShort as TeamShort,
    fields: s.fields as NotifiableField[],
    createdAt: s.createdAt.toISOString(),
  };
}
