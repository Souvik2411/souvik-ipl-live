import type { TeamShort } from '@ipl/shared';

export interface TeamSeed {
  name: string;
  short: TeamShort;
  captain: string;
  headCoach: string;
  homeGround: string;
  titles: number;
  wins: number;
  losses: number;
  points: number;
}

/**
 * Baseline data: IPL 2025 captains, coaches and league-stage results
 * (matches the reference UI). `npm run seed -- --reset` restores these values.
 */
export const TEAMS: readonly TeamSeed[] = [
  { name: 'Chennai Super Kings', short: 'CSK', captain: 'Ruturaj Gaikwad', headCoach: 'Stephen Fleming', homeGround: 'MA Chidambaram Stadium', titles: 5, wins: 4, losses: 10, points: 8 },
  { name: 'Mumbai Indians', short: 'MI', captain: 'Hardik Pandya', headCoach: 'Mahela Jayawardene', homeGround: 'Wankhede Stadium', titles: 5, wins: 8, losses: 6, points: 16 },
  { name: 'Royal Challengers Bengaluru', short: 'RCB', captain: 'Rajat Patidar', headCoach: 'Andy Flower', homeGround: 'M. Chinnaswamy Stadium', titles: 1, wins: 9, losses: 4, points: 19 },
  { name: 'Kolkata Knight Riders', short: 'KKR', captain: 'Ajinkya Rahane', headCoach: 'Chandrakant Pandit', homeGround: 'Eden Gardens', titles: 3, wins: 5, losses: 7, points: 12 },
  { name: 'Sunrisers Hyderabad', short: 'SRH', captain: 'Pat Cummins', headCoach: 'Daniel Vettori', homeGround: 'Rajiv Gandhi Intl. Stadium', titles: 1, wins: 6, losses: 7, points: 13 },
  { name: 'Rajasthan Royals', short: 'RR', captain: 'Sanju Samson', headCoach: 'Rahul Dravid', homeGround: 'Sawai Mansingh Stadium', titles: 1, wins: 4, losses: 10, points: 8 },
  { name: 'Delhi Capitals', short: 'DC', captain: 'Axar Patel', headCoach: 'Hemang Badani', homeGround: 'Arun Jaitley Stadium', titles: 0, wins: 7, losses: 6, points: 15 },
  { name: 'Punjab Kings', short: 'PBKS', captain: 'Shreyas Iyer', headCoach: 'Ricky Ponting', homeGround: 'Maharaja Yadavindra Singh Stadium', titles: 0, wins: 9, losses: 4, points: 19 },
  { name: 'Gujarat Titans', short: 'GT', captain: 'Shubman Gill', headCoach: 'Ashish Nehra', homeGround: 'Narendra Modi Stadium', titles: 1, wins: 9, losses: 5, points: 18 },
  { name: 'Lucknow Super Giants', short: 'LSG', captain: 'Rishabh Pant', headCoach: 'Justin Langer', homeGround: 'Ekana Cricket Stadium', titles: 0, wins: 6, losses: 8, points: 12 },
];
