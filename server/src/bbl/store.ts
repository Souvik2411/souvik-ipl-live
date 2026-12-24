import type { MatchDTO, UpcomingMatch } from '@ipl/shared';
import mongoose from 'mongoose';
import type { Phase } from './normalize';

/**
 * One BBL fixture. Kept in its own collection (not the simulator's `matches`) so the two sources
 * never mix, even when servers running different sources share one database.
 */
export interface BblMatchDoc {
  _id: string; // "bbl:<fixture id>"
  source: 'bbl';
  fixtureId: number;
  startsAt: Date;
  /** The provider's raw status, e.g. "1st Innings", "Finished". */
  status: string;
  phase: Phase;
  finishedAt: Date | null;
  upcoming: UpcomingMatch;
  /** Full scorecard; null until the match starts (or until we fetch a finished match's detail). */
  match: MatchDTO | null;
  /** Fingerprint of `match`, so unchanged polls don't write (and don't wake every viewer). */
  hash: string | null;
  updatedAt: Date;
}

export const bblCollection = () => mongoose.connection.db!.collection<BblMatchDoc>('bbl_matches');
