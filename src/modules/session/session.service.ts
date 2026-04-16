import { v4 as uuidv4 } from 'uuid';
import { sessionRepository } from './session.repository';
import { prisma } from '../../config/database';

export const sessionService = {
  async createSession(displayName: string) {
    const token = uuidv4();
    const session = await sessionRepository.create(token, displayName);
    return {
      sessionToken: session.token,
      playerId: session.id,
      displayName: session.displayName,
    };
  },

  async updateDisplayName(token: string, displayName: string) {
    const session = await sessionRepository.updateDisplayName(token, displayName);
    return { displayName: session.displayName };
  },

  async validateSession(token: string) {
    const session = await sessionRepository.findByToken(token);
    if (!session) return null;

    // Check if in active game
    const lobbyPlayer = await prisma.lobbyPlayer.findFirst({
      where: {
        sessionId: session.id,
        lobby: { status: 'IN_PROGRESS' },
      },
      include: { lobby: true },
    });

    return {
      playerId: session.id,
      displayName: session.displayName,
      activeGame: lobbyPlayer
        ? { roomCode: lobbyPlayer.lobby.roomCode, status: 'in_progress' }
        : null,
    };
  },
};
