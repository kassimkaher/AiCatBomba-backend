import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { lobbyService } from './lobby.service';
import { authMiddleware } from '../../middleware/auth.middleware';

export const lobbyRouter = Router();

lobbyRouter.use(authMiddleware);

const createSchema = z.object({ maxPlayers: z.number().int().min(2).max(5).default(4) });
const kickSchema = z.object({ playerId: z.string().uuid() });

// POST /api/lobby
lobbyRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { maxPlayers } = createSchema.parse(req.body);
    const data = await lobbyService.createLobby(req.session.token, maxPlayers);
    res.status(201).json({ status: 'success', data });
  } catch (err) { next(err); }
});

// GET /api/lobby/:roomCode
lobbyRouter.get('/:roomCode', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await lobbyService.getLobby(req.params.roomCode, req.session.token);
    res.json({ status: 'success', data });
  } catch (err) { next(err); }
});

// POST /api/lobby/:roomCode/join
lobbyRouter.post('/:roomCode/join', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await lobbyService.joinLobby(req.params.roomCode, req.session.token);
    res.json({ status: 'success', data });
  } catch (err) { next(err); }
});

// DELETE /api/lobby/:roomCode/leave
lobbyRouter.delete('/:roomCode/leave', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await lobbyService.leaveLobby(req.params.roomCode, req.session.token);
    res.json({ status: 'success' });
  } catch (err) { next(err); }
});

// POST /api/lobby/:roomCode/kick
lobbyRouter.post('/:roomCode/kick', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { playerId } = kickSchema.parse(req.body);
    await lobbyService.kickPlayer(req.params.roomCode, req.session.token, playerId);
    res.json({ status: 'success' });
  } catch (err) { next(err); }
});

// POST /api/lobby/:roomCode/start
lobbyRouter.post('/:roomCode/start', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await lobbyService.startGame(req.params.roomCode, req.session.token);
    res.json({ status: 'success' });
  } catch (err) { next(err); }
});

// POST /api/lobby/:roomCode/rematch
lobbyRouter.post('/:roomCode/rematch', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await lobbyService.rematch(req.params.roomCode, req.session.token);
    res.json({ status: 'success', data });
  } catch (err) { next(err); }
});
