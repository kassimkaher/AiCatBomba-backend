import { GameState } from '../game-state';
import { Card } from '../../../types/game.types';
import { env } from '../../../config/env';

type NopeResolveCallback = (isCancelled: boolean) => void;

const pendingResolutions = new Map<string, NopeResolveCallback>();

export function startNopeWindow(
  state: GameState,
  playedCard: Card,
  playedBy: string,
  onResolve: NopeResolveCallback,
): void {
  getIo().then((io) => {
    if (state.nopeTimer) clearTimeout(state.nopeTimer);

    pendingResolutions.set(state.roomCode, onResolve);

    io.to(state.roomCode).emit('EVENT_NOPE_WINDOW', {
      durationMs: env.NOPE_WINDOW_MS,
      cardType: playedCard.cardType,
      playedBy,
      currentResolution: state.nopeStack.length % 2 === 0 ? 'yup' : 'nope',
    });

    state.nopeTimer = setTimeout(() => {
      const isCancelled = state.nopeStack.length % 2 === 1;
      state.nopeStack = [];
      state.nopeTimer = null;
      pendingResolutions.delete(state.roomCode);
      onResolve(isCancelled);
    }, env.NOPE_WINDOW_MS);
  });
}

export function playNope(state: GameState, nopeCard: Card, playedBy: string): void {
  getIo().then((io) => {
    state.nopeStack.push(nopeCard);

    // Reset timer
    if (state.nopeTimer) clearTimeout(state.nopeTimer);

    const currentResolution = state.nopeStack.length % 2 === 0 ? 'yup' : 'nope';

    io.to(state.roomCode).emit('EVENT_NOPE_WINDOW', {
      durationMs: env.NOPE_WINDOW_MS,
      cardType: 'nope',
      playedBy,
      currentResolution,
    });

    state.nopeTimer = setTimeout(() => {
      const isCancelled = state.nopeStack.length % 2 === 1;
      state.nopeStack = [];
      state.nopeTimer = null;

      const resolver = pendingResolutions.get(state.roomCode);
      if (resolver) {
        pendingResolutions.delete(state.roomCode);
        resolver(isCancelled);
      }
    }, env.NOPE_WINDOW_MS);
  });
}

async function getIo() {
  const { io } = await import('../../../server');
  return io;
}
