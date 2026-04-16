import { Lobby, LobbyStatus } from '@prisma/client';
import { prisma } from '../../config/database';

export const lobbyRepository = {
  async create(roomCode: string, hostToken: string, maxPlayers: number) {
    return prisma.lobby.create({
      data: { roomCode, hostToken, maxPlayers },
      include: { players: { include: { session: true } } },
    });
  },

  async findByRoomCode(roomCode: string) {
    return prisma.lobby.findUnique({
      where: { roomCode },
      include: { players: { include: { session: true } } },
    });
  },

  async addPlayer(lobbyId: string, sessionId: string) {
    return prisma.lobbyPlayer.create({
      data: { lobbyId, sessionId },
      include: { session: true },
    });
  },

  async removePlayer(lobbyId: string, sessionId: string) {
    return prisma.lobbyPlayer.delete({
      where: { lobbyId_sessionId: { lobbyId, sessionId } },
    });
  },

  async updateStatus(lobbyId: string, status: LobbyStatus) {
    return prisma.lobby.update({ where: { id: lobbyId }, data: { status } });
  },

  async playerCount(lobbyId: string): Promise<number> {
    return prisma.lobbyPlayer.count({ where: { lobbyId } });
  },
};
