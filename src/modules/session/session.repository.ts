import { Session } from '@prisma/client';
import { prisma } from '../../config/database';

export const sessionRepository = {
  async create(token: string, displayName: string): Promise<Session> {
    return prisma.session.create({ data: { token, displayName } });
  },

  async findByToken(token: string): Promise<Session | null> {
    return prisma.session.findUnique({ where: { token } });
  },

  async updateDisplayName(token: string, displayName: string): Promise<Session> {
    return prisma.session.update({ where: { token }, data: { displayName } });
  },
};
