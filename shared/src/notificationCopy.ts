import { FIELD_LABELS, type NotifiableField } from './teams';

/**
 * Human, fan-style wording for team notifications.
 *
 * One update can change several fields, so we pick the most newsworthy story for the headline
 * (a new captain beats a points change) and mention how many other updates there are. The full
 * list of changed fields is still shown under the message.
 *
 * Each story has several versions. The version is picked from a seed (the change event's id),
 * so the wording is stable: the same event always reads the same way on every device and after
 * a replay, while different events rotate through the versions.
 */

export interface CopyChange {
  field: NotifiableField;
  value: string | number;
  /** Value before the change, when known. */
  from?: string | number;
}

export interface NotificationCopy {
  /** Short line with one emoji, e.g. "👑 CSK have a new captain!" */
  headline: string;
  /** One or two sentences under the headline. */
  message: string;
}

interface Ctx {
  /** Team short code, e.g. "CSK". */
  t: string;
  /** Full team name. */
  name: string;
  byField: Partial<Record<NotifiableField, CopyChange>>;
}

type Template = (c: Ctx) => [headline: string, message: string];

/** FNV-1a: tiny, fast, good-enough spread for picking a variant. */
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}

const num = (c: CopyChange | undefined) => (c ? Number(c.value) : NaN);
/** True when a numeric field went up (or we don't know the old value). */
const wentUp = (c: CopyChange | undefined) => !!c && (c.from === undefined || Number(c.value) > Number(c.from));

/** Points that changed in the same update, if any. */
const pointsNow = (c: Ctx) => (c.byField.points ? c.byField.points.value : undefined);

// ---------------------------------------------------------------------------------------------
// Stories. Each returns the fields it covers and its versions.
// ---------------------------------------------------------------------------------------------

interface Story {
  covers: NotifiableField[];
  versions: Template[];
}

function pickStory(c: Ctx): Story {
  const f = c.byField;

  if (f.captain) {
    const { value: v, from: p } = f.captain;
    return {
      covers: ['captain'],
      versions: [
        () => [`👑 ${c.t} have a new captain!`, p ? `${v} takes the armband from ${p}.` : `${v} will lead the side from here.`],
        () => [`👑 Captaincy change at ${c.t}!`, `${v} is leading the side now. Over to you, skipper.`],
        () => [`👑 New skipper alert: ${c.t}`, p ? `${p} hands the reins to ${v}.` : `${v} is the new man in charge.`],
        () => [`👑 ${v} to lead ${c.t}!`, `Big call from the ${c.name} camp. ${v} is the new captain.`],
      ],
    };
  }

  if (f.headCoach) {
    const { value: v, from: p } = f.headCoach;
    return {
      covers: ['headCoach'],
      versions: [
        () => [`🧢 ${c.t} have a new head coach`, `${v} takes charge of the dressing room.`],
        () => [`🧢 Fresh voice in the ${c.t} dugout`, p ? `${v} replaces ${p} as head coach.` : `${v} is the new head coach.`],
        () => [`🧢 Coaching shake-up at ${c.t}!`, `${v} is the new head coach. New plans incoming.`],
      ],
    };
  }

  if (f.titles) {
    const n = num(f.titles);
    if (wentUp(f.titles)) {
      return {
        covers: ['titles'],
        versions: [
          () => [`🏆 ${c.t} are champions!`, `That's title number ${n}. What a side!`],
          () => [`🏆 Trophy cabinet update: ${c.t}`, `${c.name} now have ${plural(n, 'IPL title')}.`],
          () => [`🏆 Another one for ${c.t}!`, `Their ${ordinal(n)} IPL title. The fans are going wild.`],
        ],
      };
    }
    return {
      covers: ['titles'],
      versions: [
        () => [`🏆 Title count corrected for ${c.t}`, `${c.name} now show ${plural(n, 'IPL title')}.`],
        () => [`🏆 Record books updated: ${c.t}`, `Their title count is now ${n}.`],
      ],
    };
  }

  if (f.homeGround) {
    const { value: v, from: p } = f.homeGround;
    return {
      covers: ['homeGround'],
      versions: [
        () => [`🏟️ ${c.t} are moving house!`, `${v} is their new home ground.`],
        () => [`🏟️ New fortress for ${c.t}`, `Home games will now be played at ${v}.`],
        () => [`🏟️ ${c.t} change their home ground`, p ? `Goodbye ${p}, hello ${v}.` : `Next stop: ${v}.`],
      ],
    };
  }

  // A win (usually wins + points together) is one story, not two.
  if (f.wins && wentUp(f.wins)) {
    const w = num(f.wins);
    return {
      covers: ['wins', 'points'],
      versions: [
        () => {
          const p = pointsNow(c);
          return [`🏏 ${c.t} get the job done!`, `Win number ${w} this season${p !== undefined ? `, and they're up to ${p} points` : ''}.`];
        },
        () => {
          const p = pointsNow(c);
          return [`🔥 ${c.t} win again!`, `That's ${plural(w, 'win')} now${p !== undefined ? `, with ${p} points in the bag` : ''}.`];
        },
        () => {
          const p = pointsNow(c);
          return [`🏏 Victory for ${c.t}!`, `${c.name} move to ${plural(w, 'win')}${p !== undefined ? ` and ${p} points` : ''}.`];
        },
      ],
    };
  }

  if (f.losses && wentUp(f.losses)) {
    const l = num(f.losses);
    return {
      covers: ['losses', 'points'],
      versions: [
        () => [`😬 Tough day for ${c.t}`, `Loss number ${l} this season. Time to bounce back.`],
        () => [`💔 ${c.t} fall short`, `That's ${l} ${l === 1 ? 'loss' : 'losses'} so far. Plenty of cricket left.`],
        () => [`😤 ${c.t} drop one`, `${l} ${l === 1 ? 'loss' : 'losses'} on the season. The comeback starts now.`],
      ],
    };
  }

  if (f.points) {
    const { value: v, from: p } = f.points;
    if (wentUp(f.points)) {
      return {
        covers: ['points'],
        versions: [
          () => [`📈 ${c.t} climb the table`, `They're on ${v} points now.`],
          () => [`📈 Points on the board for ${c.t}`, p !== undefined ? `Up from ${p} to ${v} points.` : `${v} points and counting.`],
          () => [`📈 ${c.t} keep climbing`, `${c.name} move to ${v} points.`],
        ],
      };
    }
    return {
      covers: ['points'],
      versions: [
        () => [`📉 Points update for ${c.t}`, `${c.name} are now on ${v} points.`],
        () => [`📉 ${c.t} slip to ${v} points`, `Some ground to make up.`],
      ],
    };
  }

  // Anything else (e.g. a correction that lowers wins or losses).
  const [first] = Object.values(f) as CopyChange[];
  const label = first ? FIELD_LABELS[first.field].toLowerCase() : 'details';
  return {
    covers: first ? [first.field] : [],
    versions: [
      () => [`📝 Record updated for ${c.t}`, first ? `Their ${label} is now ${first.value}.` : `Fresh details on the team page.`],
      () => [`📝 ${c.t} update`, first ? `${FIELD_LABELS[first.field]} now stands at ${first.value}.` : `Fresh details on the team page.`],
    ],
  };
}

const MORE = [
  (k: number) => `Plus ${plural(k, 'more update')} below.`,
  (k: number) => `That's not all: ${plural(k, 'more change')} below.`,
  (k: number) => `${plural(k, 'more update')} in the details below.`,
];

export function notificationCopy(args: { teamShort: string; teamName: string; changes: CopyChange[]; seed: string }): NotificationCopy {
  const byField: Ctx['byField'] = {};
  for (const ch of args.changes) byField[ch.field] = ch;
  const ctx: Ctx = { t: args.teamShort, name: args.teamName, byField };

  const story = pickStory(ctx);
  const h = hash(args.seed);
  const [headline, message] = story.versions[h % story.versions.length]!(ctx);

  const extra = args.changes.filter((ch) => !story.covers.includes(ch.field)).length;
  const more = extra > 0 ? ` ${MORE[(h >>> 8) % MORE.length]!(extra)}` : '';
  return { headline, message: message + more };
}
