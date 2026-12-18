import mongoose from 'mongoose';
import type { MatchState } from './match-sim';

/** The single live match lives in `matches` under the fixed id "live". */
export const LIVE_MATCH_ID = 'live' as const;
export const matchCollection = () => mongoose.connection.db!.collection<MatchState>('matches');
export const getLiveMatch = () => matchCollection().findOne({ _id: LIVE_MATCH_ID });
