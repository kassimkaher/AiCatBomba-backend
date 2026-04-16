import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { sessionService } from './session.service';
import { authMiddleware } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';

export const sessionRouter = Router();

const createSchema = z.object({ displayName: z.string().min(1).max(20) });
const updateSchema = z.object({ displayName: z.string().min(1).max(20) });

// POST /api/session
sessionRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { displayName } = createSchema.parse(req.body);
    const data = await sessionService.createSession(displayName);
    res.status(201).json({ status: 'success', data });
  } catch (err) {
    next(err);
  }
});

// PUT /api/session
sessionRouter.put('/', authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { displayName } = updateSchema.parse(req.body);
    const data = await sessionService.updateDisplayName(req.session.token, displayName);
    res.json({ status: 'success', data });
  } catch (err) {
    next(err);
  }
});

// GET /api/session/validate
sessionRouter.get('/validate', authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await sessionService.validateSession(req.session.token);
    if (!data) return next(new AppError('Session not found', 404, 'NOT_FOUND'));
    res.json({ status: 'success', data });
  } catch (err) {
    next(err);
  }
});
