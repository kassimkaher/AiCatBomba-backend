import { randomInt } from 'crypto';
import { prisma } from '../../config/database';
import { GameState } from './game-state';
import { gameStateStore } from './game-state-store';
import { initializeDeck } from './deck.utils';
import { StateUpdatePayload, CardType } from '../../types/game.types';
import { AppError } from '../../middleware/error.middleware';
import { env } from '../../config/env';

// Lazy import of io to avoid circular dependency
async function getIo() {
  const { io } = await import('../../server');
  return io;
}

export const gameService = {
  async initializeGame(roomCode: string) {
    const lobby = await prisma.lobby.findUnique({
      where: { roomCode },
      include: { players: { include: { session: true } } },
    });
    if (!lobby) throw new AppError('Lobby not found', 404, 'NOT_FOUND');

    const io = await getIo();

    const playerIds = lobby.players.map((p) => p.session.id);
    const { deck, playerHands } = initializeDeck(playerIds);

    // Randomize turn order
    const shuffledOrder = [...playerIds].sort(() => Math.random() - 0.5);
    const startIndex = randomInt(0, shuffledOrder.length);

    const state = new GameState(roomCode);
    state.deck = deck;
    state.playerOrder = shuffledOrder;
    state.currentPlayerIndex = startIndex;

    for (const player of lobby.players) {
      const hand = playerHands.get(player.session.id) || [];
      // Find socket for this player
      const sockets = await io.fetchSockets();
      const playerSocket = sockets.find((s) => s.data.session?.id === player.session.id);

      state.players.set(player.session.id, {
        sessionId: player.session.id,
        displayName: player.session.displayName,
        socketId: playerSocket?.id ?? null,
        hand,
        turnsLeft: 1,
        isAlive: true,
        isConnected: !!playerSocket,
      });
    }

    // Update DB
    await prisma.lobby.update({ where: { roomCode }, data: { status: 'IN_PROGRESS' } });
    const game = await prisma.game.create({
      data: {
        lobbyId: lobby.id,
        players: {
          create: shuffledOrder.map((id, idx) => ({
            sessionId: id,
            turnOrder: idx,
          })),
        },
      },
    });
    state.gameId = game.id;

    gameStateStore.set(roomCode, state);

    broadcastStateUpdate(roomCode, state);

    // Log
    io.to(roomCode).emit('EVENT_ACTION_LOG', {
      message: `Game started! ${state.players.get(state.currentPlayerId)?.displayName ?? '?'} goes first.`,
      type: 'play',
      actorName: 'System',
      timestamp: new Date().toISOString(),
    });

    startTurnTimer(roomCode, state.currentPlayerId);
  },

  getState(roomCode: string): GameState {
    const state = gameStateStore.get(roomCode);
    if (!state) throw new AppError('Game not found', 404, 'NOT_FOUND');
    return state;
  },
};

export function broadcastStateUpdate(roomCode: string, state: GameState) {
  getIo().then((io) => {
    for (const [playerId, player] of state.players.entries()) {
      if (!player.socketId) continue;

      const opponentCounts: StateUpdatePayload['opponentCounts'] = {};
      for (const [oid, op] of state.players.entries()) {
        if (oid !== playerId) {
          opponentCounts[oid] = {
            name: op.displayName,
            cardCount: op.hand.length,
            isAlive: op.isAlive,
            isConnected: op.isConnected,
          };
        }
      }

      const payload: StateUpdatePayload = {
        activePlayerId: state.currentPlayerId,
        activePlayerName: state.currentPlayer?.displayName ?? '',
        turnsLeft: state.currentPlayer?.turnsLeft ?? 1,
        phase: state.phase,
        discardTop: state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1] : null,
        myHand: player.hand,
        opponentCounts,
        deckCount: state.deck.length,
      };

      io.to(player.socketId).emit('STATE_UPDATE', payload);
    }
  });
}

export function startTurnTimer(roomCode: string, playerId: string) {
  const state = gameStateStore.get(roomCode);
  if (!state) return;

  if (state.turnTimer) clearTimeout(state.turnTimer);

  state.turnTimer = setTimeout(async () => {
    const s = gameStateStore.get(roomCode);
    if (!s || s.currentPlayerId !== playerId) return;

    // Auto-draw on behalf of player
    const { handleDraw } = await import('./game.gateway');
    const io = await getIo();
    const sockets = await io.fetchSockets();
    const playerSocket = sockets.find((sk) => sk.data.session?.id === playerId);
    if (playerSocket) {
      handleDraw(roomCode, playerId);
    }
  }, env.TURN_TIMEOUT_MS);
}
