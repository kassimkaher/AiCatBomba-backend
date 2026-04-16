import { lobbyRepository } from './lobby.repository';
import { AppError } from '../../middleware/error.middleware';
import { io } from '../../server';
import { prisma } from '../../config/database';

type LobbyWithPlayers = Awaited<ReturnType<typeof lobbyRepository.findByRoomCode>>;
type LobbyPlayer = NonNullable<LobbyWithPlayers>['players'][number];

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function buildPlayerModel(player: LobbyPlayer, hostToken: string, sessionToken: string) {
  return {
    playerId: player.session.id,
    displayName: player.session.displayName,
    isHost: sessionToken === hostToken,
    isAlive: true,
    isConnected: true,
  };
}

export const lobbyService = {
  async createLobby(sessionToken: string, maxPlayers: number) {
    let roomCode = generateRoomCode();
    // Ensure uniqueness
    let existing = await lobbyRepository.findByRoomCode(roomCode);
    while (existing) {
      roomCode = generateRoomCode();
      existing = await lobbyRepository.findByRoomCode(roomCode);
    }

    const session = await prisma.session.findUnique({ where: { token: sessionToken } });
    if (!session) throw new AppError('Session not found', 404, 'NOT_FOUND');

    const lobby = await lobbyRepository.create(roomCode, sessionToken, maxPlayers);
    await lobbyRepository.addPlayer(lobby.id, session.id);

    const fresh = await lobbyRepository.findByRoomCode(roomCode);
    return {
      roomCode: lobby.roomCode,
      lobbyId: lobby.id,
      hostPlayerId: session.id,
      maxPlayers: lobby.maxPlayers,
      players: fresh!.players.map((p) => buildPlayerModel(p, lobby.hostToken, p.session.token ?? '')),
    };
  },

  async getLobby(roomCode: string, sessionToken: string) {
    const lobby = await lobbyRepository.findByRoomCode(roomCode);
    if (!lobby) throw new AppError('Lobby not found', 404, 'NOT_FOUND');

    const session = await prisma.session.findUnique({ where: { token: sessionToken } });

    return {
      roomCode: lobby.roomCode,
      lobbyId: lobby.id,
      hostPlayerId: lobby.players.find((p) => p.session.token === lobby.hostToken)?.session.id ?? '',
      status: lobby.status.toLowerCase(),
      maxPlayers: lobby.maxPlayers,
      players: lobby.players.map((p) => ({
        playerId: p.session.id,
        displayName: p.session.displayName,
        isHost: p.session.token === lobby.hostToken,
        isAlive: true,
        isConnected: true,
      })),
    };
  },

  async joinLobby(roomCode: string, sessionToken: string) {
    const lobby = await lobbyRepository.findByRoomCode(roomCode);
    if (!lobby) throw new AppError('Lobby not found', 404, 'NOT_FOUND');
    if (lobby.status !== 'WAITING') throw new AppError('Game already in progress', 400, 'GAME_IN_PROGRESS');

    const playerCount = await lobbyRepository.playerCount(lobby.id);
    if (playerCount >= lobby.maxPlayers) throw new AppError('Lobby is full', 409, 'LOBBY_FULL');

    const session = await prisma.session.findUnique({ where: { token: sessionToken } });
    if (!session) throw new AppError('Session not found', 404, 'NOT_FOUND');

    const alreadyIn = lobby.players.some((p) => p.session.id === session.id);
    if (!alreadyIn) {
      await lobbyRepository.addPlayer(lobby.id, session.id);
    }

    const fresh = await lobbyRepository.findByRoomCode(roomCode);
    const hostPlayerId = fresh!.players.find((p) => p.session.token === fresh!.hostToken)?.session.id ?? '';
    const players = fresh!.players.map((p) => ({
      playerId: p.session.id,
      displayName: p.session.displayName,
      isHost: p.session.token === fresh!.hostToken,
      isAlive: true,
      isConnected: true,
    }));

    // Broadcast to room
    io.to(roomCode).emit('LOBBY_PLAYER_JOINED', {
      player: { playerId: session.id, displayName: session.displayName, isHost: false, isAlive: true, isConnected: true },
      playerCount: fresh!.players.length,
    });

    return { lobbyId: lobby.id, roomCode, players, hostPlayerId };
  },

  async leaveLobby(roomCode: string, sessionToken: string) {
    const lobby = await lobbyRepository.findByRoomCode(roomCode);
    if (!lobby) return;

    const session = await prisma.session.findUnique({ where: { token: sessionToken } });
    if (!session) return;

    await lobbyRepository.removePlayer(lobby.id, session.id).catch((e: unknown) => {
      if (process.env.NODE_ENV !== 'production') console.debug('[removePlayer]', e);
    });

    if (lobby.hostToken === sessionToken) {
      await lobbyRepository.updateStatus(lobby.id, 'FINISHED');
      io.to(roomCode).emit('LOBBY_DISBANDED', { reason: 'host_left' });
    } else {
      io.to(roomCode).emit('LOBBY_PLAYER_LEFT', {
        playerId: session.id,
        playerName: session.displayName,
        reason: 'left',
      });
    }
  },

  async kickPlayer(roomCode: string, sessionToken: string, targetPlayerId: string) {
    const lobby = await lobbyRepository.findByRoomCode(roomCode);
    if (!lobby) throw new AppError('Lobby not found', 404, 'NOT_FOUND');
    if (lobby.hostToken !== sessionToken) throw new AppError('Not the host', 403, 'FORBIDDEN');

    const targetPlayer = lobby.players.find((p) => p.session.id === targetPlayerId);
    if (!targetPlayer) throw new AppError('Player not in lobby', 404, 'NOT_FOUND');

    await lobbyRepository.removePlayer(lobby.id, targetPlayerId);

    // Notify the kicked player
    const targetSession = await prisma.session.findUnique({ where: { id: targetPlayerId } });
    io.to(roomCode).emit('LOBBY_PLAYER_LEFT', {
      playerId: targetPlayerId,
      playerName: targetSession?.displayName ?? 'Unknown',
      reason: 'kicked',
    });
  },

  async startGame(roomCode: string, sessionToken: string) {
    const lobby = await lobbyRepository.findByRoomCode(roomCode);
    if (!lobby) throw new AppError('Lobby not found', 404, 'NOT_FOUND');
    if (lobby.hostToken !== sessionToken) throw new AppError('Not the host', 403, 'FORBIDDEN');

    const playerCount = await lobbyRepository.playerCount(lobby.id);
    if (playerCount < 2) throw new AppError('Need at least 2 players', 400, 'NOT_ENOUGH_PLAYERS');
    if (lobby.status !== 'WAITING') throw new AppError('Game already started', 400, 'GAME_IN_PROGRESS');

    io.to(roomCode).emit('LOBBY_GAME_STARTING', { countdown: 3 });

    // Initialize game after 3s countdown
    setTimeout(async () => {
      const { gameService } = await import('../game/game.service');
      await gameService.initializeGame(roomCode);
    }, 3000);
  },

  async rematch(roomCode: string, sessionToken: string) {
    const lobby = await lobbyRepository.findByRoomCode(roomCode);
    if (!lobby) throw new AppError('Lobby not found', 404, 'NOT_FOUND');
    if (lobby.hostToken !== sessionToken) throw new AppError('Not the host', 403, 'FORBIDDEN');

    await lobbyRepository.updateStatus(lobby.id, 'WAITING');

    // Delete old game
    await prisma.game.deleteMany({ where: { lobbyId: lobby.id } });

    const fresh = await lobbyRepository.findByRoomCode(roomCode);
    const players = fresh!.players.map((p) => ({
      playerId: p.session.id,
      displayName: p.session.displayName,
      isHost: p.session.token === lobby.hostToken,
      isAlive: true,
      isConnected: true,
    }));

    io.to(roomCode).emit('LOBBY_PLAYER_JOINED', { player: players[0], playerCount: players.length });

    return { roomCode };
  },
};
