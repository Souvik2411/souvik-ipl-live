import type { MatchDTO, ScoreBoard, ScoreSource, UpcomingMatch } from '@ipl/shared';
import { COMPETITION } from '../bbl/normalize';
import { bblCollection, type BblMatchDoc } from '../bbl/store';
import { toMatchDTO } from '../simulator/match-sim';
import { getLiveMatch } from '../simulator/match-store';

/** A finished match stays next to a live one this long (double-headers), so fans see how it ended. */
export const RECENT_RESULT_MS = 60 * 60 * 1000;

type BoardDoc = Pick<BblMatchDoc, 'phase' | 'startsAt' | 'finishedAt' | 'match' | 'upcoming'>;

/**
 * Decides what the scorecard shows (pure, so it's unit-tested):
 * - matches in play, oldest first, plus any that finished within the last hour;
 * - with nothing in play, the latest result;
 * - and the next fixture that hasn't started.
 */
export function pickBoard(docs: BoardDoc[], now: Date): { matches: MatchDTO[]; next: UpcomingMatch | null } {
  const byStart = [...docs].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const live = byStart.filter((d) => d.phase === 'live' && d.match);
  const finished = byStart.filter((d) => d.phase === 'finished' && d.match);
  const recent = finished.filter((d) => d.finishedAt && now.getTime() - d.finishedAt.getTime() < RECENT_RESULT_MS);

  let shown = [...live, ...recent];
  if (shown.length === 0 && finished.length > 0) shown = [finished.at(-1)!];

  const next = byStart.find((d) => d.phase === 'scheduled');
  return { matches: shown.map((d) => d.match!), next: next?.upcoming ?? null };
}

export async function currentBoard(source: ScoreSource, now = new Date()): Promise<ScoreBoard> {
  if (source === 'simulator') {
    const match = await getLiveMatch();
    return { source, competition: 'Simulated IPL match', matches: match ? [toMatchDTO(match)] : [], next: null };
  }
  // Only recent and upcoming fixtures matter; older results are kept but never shown.
  const docs = await bblCollection()
    .find(
      { source: 'bbl', $or: [{ phase: { $ne: 'finished' } }, { startsAt: { $gte: new Date(now.getTime() - 14 * 864e5) } }] },
      { projection: { phase: 1, startsAt: 1, finishedAt: 1, match: 1, upcoming: 1 } },
    )
    .toArray();
  return { source, competition: COMPETITION, ...pickBoard(docs, now) };
}
