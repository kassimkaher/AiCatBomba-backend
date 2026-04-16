import { Server as SocketIOServer, Socket } from 'socket.io';
import { z } from 'zod';
import { gameStateStore } from './game-state-store';
import { GameState } from './game-state';
import { broadcastStateUpdate, startTurnTimer } from './game.service';
import { CardType } from '../../types/game.types';
import { handleAttack } from './card-logic/attack.handler';
import { handleSkip } from './card-logic/skip.handler';
import { handleSeeTheFuture } from './card-logic/see-the-future.handler';
import { handleShuffle } from './card-logic/shuffle.handler';
import { handleFavor, completeFavor } from './card-logic/favor.handler';
import { handleCombo } from './card-logic/combo.handler';
import { startNopeWindow, playNope } from './card-logic/nope.handler';
import { handleDefuseInsert } from './card-logic/defuse.handler';
import { prisma } from '../../config/database';

const playCardSchema = z.object({
  cardIds: z.array(z.string()).min(1).max(5),
  targetPlayerId: z.string().optional(),
  demandedCardType: z.string().optional(),
  discardCardId: z.string().optional(),
});

const defuseSchema = z.object({ insertIndex: z.number().int().min(0) });
const favorSchema = z.object({ cardId: z.string() });

export function setupGameGateway(io: SocketIOServer): void {
  io.on('connection', (socket: Socket) => {
    const session = socket.data.session;
    if (!session) return;

    // Find which room this player belongs to and join it
    findAndJoinRoom(socket, session.id);

    socket.on('REQ_PLAY_CARD', (payload: unknown) => {
      const roomCode = getRoomCode(socket);
      if (!roomCode) return emitError(socket, 'NOT_IN_GAME', 'Not in a game');

      try {
        const data = playCardSchema.parse(payload);
        handlePlayCard(socket, roomCode, session.id, data);
      } catch {
        emitError(socket, 'INVALID_PAYLOAD', 'Invalid card payload');
      }
    });

    socket.on('REQ_DRAW', () => {
      const roomCode = getRoomCode(socket);
      if (!roomCode) return emitError(socket, 'NOT_IN_GAME', 'Not in a game');
      handleDraw(roomCode, session.id, socket);
    });

    socket.on('REQ_DEFUSE_INSERT', (payload: unknown) => {
      const roomCode = getRoomCode(socket);
      if (!roomCode) return emitError(socket, 'NOT_IN_GAME', 'Not in a game');
      try {
        const { insertIndex } = defuseSchema.parse(payload);
        handleDefuseInsert(gameStateStore.get(roomCode)!, session.id, insertIndex);
      } catch (e: any) {
        emitError(socket, e.code ?? 'INVALID_ACTION', e.message);
      }
    });

    socket.on('REQ_FAVOR_GIVE', (payload: unknown) => {
      const roomCode = getRoomCode(socket);
      if (!roomCode) return emitError(socket, 'NOT_IN_GAME', 'Not in a game');
      try {
        const { cardId } = favorSchema.parse(payload);
        const state = gameStateStore.get(roomCode);
        if (!state) return;
        const success = completeFavor(state, session.id, cardId);
        if (success) {
          io.to(roomCode).emit('EVENT_ACTION_LOG', {
            message: `${state.players.get(session.id)?.displayName} gave a card`,
            type: 'play',
            actorName: state.players.get(session.id)?.displayName ?? '',
            timestamp: new Date().toISOString(),
          });
          broadcastStateUpdate(roomCode, state);
        }
      } catch {
        emitError(socket, 'INVALID_PAYLOAD', 'Invalid favor payload');
      }
    });

    socket.on('REQ_RECONNECT', async (payload: { token: string }) => {
      if (!payload?.token) return emitError(socket, 'INVALID_PAYLOAD', 'Missing token');
      const sess = await prisma.session.findUnique({ where: { token: payload.token } });
      if (!sess) return emitError(socket, 'UNAUTHORIZED', 'Invalid session token');

      socket.data.session = sess;
      findAndJoinRoom(socket, sess.id);

      const state = getStateForPlayer(sess.id);
      if (state) {
        const player = state.players.get(sess.id);
        if (player) {
          player.socketId = socket.id;
          player.isConnected = true;
          broadcastStateUpdate(state.roomCode, state);
        }
      }
    });

    socket.on('disconnect', () => {
      const state = getStateForPlayer(session.id);
      if (!state) return;
      const player = state.players.get(session.id);
      if (player) {
        player.isConnected = false;
        broadcastStateUpdate(state.roomCode, state);
      }
    });
  });
}

function handlePlayCard(
  socket: Socket,
  roomCode: string,
  playerId: string,
  data: z.infer<typeof playCardSchema>,
) {
  const state = gameStateStore.get(roomCode);
  if (!state) return emitError(socket, 'NOT_IN_GAME', 'Game not found');

  const player = state.players.get(playerId);
  if (!player) return emitError(socket, 'NOT_IN_GAME', 'Player not in game');

  // Validate cards are in player's hand
  const cardsToPlay = data.cardIds.map((id) => player.hand.find((c) => c.cardId === id)).filter(Boolean);
  if (cardsToPlay.length !== data.cardIds.length) {
    return emitError(socket, 'CARD_NOT_FOUND', 'Card not in hand');
  }

  const cardTypes = cardsToPlay.map((c) => c!.cardType);
  const io = socket.nsp.server;

  // Handle Nope — can be played at any time
  if (cardTypes.length === 1 && cardTypes[0] === CardType.NOPE) {
    const card = cardsToPlay[0]!;
    const cardIndex = player.hand.findIndex((c) => c.cardId === card.cardId);
    player.hand.splice(cardIndex, 1);
    state.discardPile.push(card);

    playNope(state, card, player.displayName);
    io.to(state.roomCode).emit('EVENT_ACTION_LOG', {
      message: `${player.displayName} played Nope!`,
      type: 'nope',
      actorName: player.displayName,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // All other actions require it to be the player's turn and action phase
  if (state.currentPlayerId !== playerId) {
    return emitError(socket, 'NOT_YOUR_TURN', 'Not your turn');
  }
  if (state.phase !== 'action') {
    return emitError(socket, 'INVALID_PHASE', 'Cannot play cards in this phase');
  }

  // Remove cards from hand and add to discard
  for (const card of cardsToPlay) {
    const idx = player.hand.findIndex((c) => c.cardId === card!.cardId);
    if (idx !== -1) player.hand.splice(idx, 1);
    state.discardPile.push(card!);
  }

  const mainCard = cardsToPlay[0]!;
  const mainType = mainCard.cardType;

  const executeAction = () => {
    switch (mainType) {
      case CardType.ATTACK:
        handleAttack(state);
        io.to(roomCode).emit('EVENT_ACTION_LOG', {
          message: `${player.displayName} played Attack!`,
          type: 'play', actorName: player.displayName, timestamp: new Date().toISOString(),
        });
        break;

      case CardType.SKIP:
        handleSkip(state);
        io.to(roomCode).emit('EVENT_ACTION_LOG', {
          message: `${player.displayName} played Skip`,
          type: 'play', actorName: player.displayName, timestamp: new Date().toISOString(),
        });
        break;

      case CardType.SEE_THE_FUTURE:
        handleSeeTheFuture(state, playerId);
        io.to(roomCode).emit('EVENT_ACTION_LOG', {
          message: `${player.displayName} peeked at the future`,
          type: 'play', actorName: player.displayName, timestamp: new Date().toISOString(),
        });
        broadcastStateUpdate(roomCode, state);
        break;

      case CardType.SHUFFLE:
        handleShuffle(state);
        io.to(roomCode).emit('EVENT_ACTION_LOG', {
          message: `${player.displayName} shuffled the deck`,
          type: 'play', actorName: player.displayName, timestamp: new Date().toISOString(),
        });
        break;

      case CardType.FAVOR:
        if (!data.targetPlayerId) return emitError(socket, 'MISSING_TARGET', 'Target required for Favor');
        handleFavor(state, playerId, data.targetPlayerId);
        io.to(roomCode).emit('EVENT_ACTION_LOG', {
          message: `${player.displayName} asked ${state.players.get(data.targetPlayerId)?.displayName} for a favor`,
          type: 'play', actorName: player.displayName, timestamp: new Date().toISOString(),
        });
        broadcastStateUpdate(roomCode, state);
        break;

      default:
        // Cat card combo
        if (!data.targetPlayerId) return emitError(socket, 'MISSING_TARGET', 'Target required for combo');
        handleCombo(state, playerId, cardTypes, data.targetPlayerId, data.demandedCardType, data.discardCardId);
        io.to(roomCode).emit('EVENT_ACTION_LOG', {
          message: `${player.displayName} played a combo`,
          type: 'play', actorName: player.displayName, timestamp: new Date().toISOString(),
        });
    }
  };

  // All action cards go through the Nope window
  if (mainType !== CardType.SHUFFLE) {
    startNopeWindow(state, mainCard, player.displayName, (isCancelled) => {
      if (!isCancelled) executeAction();
      else {
        io.to(roomCode).emit('EVENT_ACTION_LOG', {
          message: `${player.displayName}'s ${mainCard.cardName} was Noped!`,
          type: 'nope', actorName: 'System', timestamp: new Date().toISOString(),
        });
        broadcastStateUpdate(roomCode, state);
      }
    });
  } else {
    executeAction();
  }
}

export function handleDraw(roomCode: string, playerId: string, socket?: Socket): void {
  const state = gameStateStore.get(roomCode);
  if (!state) return;

  if (state.currentPlayerId !== playerId) {
    if (socket) emitError(socket, 'NOT_YOUR_TURN', 'Not your turn');
    return;
  }
  if (state.phase !== 'draw' && state.phase !== 'action') {
    if (socket) emitError(socket, 'INVALID_PHASE', 'Cannot draw in this phase');
    return;
  }
  if (state.deck.length === 0) {
    if (socket) emitError(socket, 'EMPTY_DECK', 'Deck is empty');
    return;
  }

  if (state.turnTimer) {
    clearTimeout(state.turnTimer);
    state.turnTimer = null;
  }

  const drawnCard = state.deck.shift()!;
  const io = socket?.nsp.server ?? { to: () => ({ emit: () => {} }) };

  if (drawnCard.cardType === CardType.EXPLODING_KITTEN) {
    const player = state.players.get(playerId);
    state.phase = 'danger';
    state.dangerPlayerId = playerId;

    const hasDefuse = player?.hand.some((c) => c.cardType === CardType.DEFUSE) ?? false;

    (socket?.nsp.server ?? { to: () => ({ emit: () => {} }) })
      .to(state.roomCode)
      .emit('EVENT_EXPLOSION', {
        playerId,
        playerName: player?.displayName ?? '',
        hasDefuse,
      });

    broadcastStateUpdate(roomCode, state);

    if (!hasDefuse) {
      // Auto-eliminate after 3s
      setTimeout(() => eliminatePlayer(state, playerId), 3000);
    }
  } else {
    const player = state.players.get(playerId);
    if (player) player.hand.push(drawnCard);

    state.advanceTurn();
    broadcastStateUpdate(roomCode, state);
    startTurnTimer(roomCode, state.currentPlayerId);

    (socket?.nsp.server ?? { to: () => ({ emit: () => {} }) })
      .to(state.roomCode)
      .emit('EVENT_ACTION_LOG', {
        message: `${state.players.get(playerId)?.displayName ?? ''} drew a card safely`,
        type: 'draw', actorName: state.players.get(playerId)?.displayName ?? '', timestamp: new Date().toISOString(),
      });
  }
}

async function eliminatePlayer(state: GameState, playerId: string): Promise<void> {
  const player = state.players.get(playerId);
  if (!player) return;

  player.isAlive = false;
  player.hand = [];
  state.phase = 'action';
  state.dangerPlayerId = null;
  state.advanceTurn();

  const { io } = await import('../../server');

  io.to(state.roomCode).emit('EVENT_ACTION_LOG', {
    message: `💥 ${player.displayName} was eliminated!`,
    type: 'explosion', actorName: player.displayName, timestamp: new Date().toISOString(),
  });

  // Update DB
  if (state.gameId) {
    await prisma.gamePlayer.updateMany({
      where: { gameId: state.gameId, sessionId: playerId },
      data: { isAlive: false, eliminatedAt: new Date(), finalRank: state.alivePlayers.length + 1 },
    });
  }

  broadcastStateUpdate(state.roomCode, state);

  // Check win condition
  if (state.alivePlayerIds.length === 1) {
    await handleGameOver(state);
  } else {
    startTurnTimer(state.roomCode, state.currentPlayerId);
  }
}

async function handleGameOver(state: GameState): Promise<void> {
  const { io } = await import('../../server');
  const winnerId = state.alivePlayerIds[0];
  const winner = state.players.get(winnerId);

  const allPlayers = [...state.players.entries()].map(([id, p]) => ({ id, player: p }));
  const alivePlayers = allPlayers.filter(({ player: p }) => p.isAlive);
  const eliminatedPlayers = allPlayers
    .filter(({ player: p }) => !p.isAlive)
    .sort((a, b) => (b.player.hand.length - a.player.hand.length)); // rough rank order

  const finalRanking = [
    { playerId: winnerId, name: winner?.displayName ?? '', rank: 1, eliminatedAt: null },
    ...eliminatedPlayers.map(({ id, player: p }, idx) => ({
      playerId: id, name: p.displayName, rank: idx + 2, eliminatedAt: new Date().toISOString(),
    })),
  ];

  io.to(state.roomCode).emit('EVENT_GAME_OVER', {
    winnerId,
    winnerName: winner?.displayName ?? '',
    finalRanking,
  });

  if (state.gameId) {
    await prisma.game.update({
      where: { id: state.gameId },
      data: { status: 'FINISHED', winnerId, endedAt: new Date() },
    });
    await prisma.gamePlayer.updateMany({
      where: { gameId: state.gameId, sessionId: winnerId },
      data: { finalRank: 1 },
    });
  }

  gameStateStore.delete(state.roomCode);
}

function findAndJoinRoom(socket: Socket, playerId: string): void {
  for (const [roomCode, state] of gameStateStore.store.entries()) {
    if (state.players.has(playerId)) {
      socket.join(roomCode);
      const player = state.players.get(playerId);
      if (player) {
        player.socketId = socket.id;
        player.isConnected = true;
      }
      return;
    }
  }
  // Also check DB for lobby membership
  prisma.lobbyPlayer.findFirst({
    where: { session: { id: playerId }, lobby: { status: { in: ['WAITING', 'IN_PROGRESS'] } } },
    include: { lobby: true },
  }).then((lp) => {
    if (lp) socket.join(lp.lobby.roomCode);
  }).catch((e: unknown) => {
    if (process.env.NODE_ENV !== 'production') console.debug('[findAndJoinRoom]', e);
  });
}

function getRoomCode(socket: Socket): string | null {
  const rooms = [...socket.rooms].filter((r) => r !== socket.id);
  return rooms[0] ?? null;
}

function getStateForPlayer(playerId: string): GameState | null {
  for (const [, state] of gameStateStore.store.entries()) {
    if (state.players.has(playerId)) return state;
  }
  return null;
}

function emitError(socket: Socket, code: string, message: string): void {
  if (process.env.NODE_ENV !== 'production') {
    console.debug(`[SocketError] ${socket.id} → ${code}: ${message}`);
  }
  socket.emit('EVENT_ERROR', { code, message });
}

