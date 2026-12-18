import { Router } from 'express';
import { byTeamOrder, toTeamDTO } from '../lib/serialize';
import { requireAuth } from '../middleware/auth';
import { TeamModel } from '../models';

export const teamsRouter = Router();

teamsRouter.get('/', requireAuth, async (_req, res) => {
  const teams = await TeamModel.find().lean();
  res.json({ teams: teams.sort(byTeamOrder).map(toTeamDTO) });
});
