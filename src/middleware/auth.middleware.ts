import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { AppError } from './error.middleware';
import { Session } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      session: Session;
    }
  }
}

export async function authMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = req.headers['x-session-token'] as string | undefined;

  if (!token) {
    return next(new AppError('Missing X-Session-Token header', 401, 'UNAUTHORIZED'));
  }

  const session = await prisma.session.findUnique({ where: { token } });

  if (!session) {
    return next(new AppError('Invalid session token', 401, 'UNAUTHORIZED'));
  }

  req.session = session;
  next();
}
