import { GameState } from '../game-state';
import { broadcastStateUpdate } from '../game.service';
import { env } from '../../../config/env';

export async function handleFavor(
  state: GameState,
  requesterId: string,
  targetId: string,
): Promise<void> {
  const { io } = await import('../../../server');
  const target = state.players.get(targetId);
  const requester = state.players.get(requesterId);

  if (!target || !requester) return;
  if (!target.isAlive) return;

  // Emit private favor request to target
  if (target.socketId) {
    io.to(target.socketId).emit('EVENT_FAVOR_REQUEST', {
      requesterId,
      requesterName: requester.displayName,
      timeoutMs: 30000,
    });
  }

  // Store favor context on state
  state.favorRequesterId = requesterId;

  // Auto-select random card after timeout
  state.favorTimer = setTimeout(() => {
    const currentState = state;
    const t = currentState.players.get(targetId);
    const r = currentState.players.get(requesterId);
    if (!t || !r || t.hand.length === 0) return;

    const idx = Math.floor(Math.random() * t.hand.length);
    const [card] = t.hand.splice(idx, 1);
    r.hand.push(card);
    state.favorRequesterId = null;

    io.to(state.roomCode).emit('EVENT_ACTION_LOG', {
      message: `${t.displayName} gave a card to ${r.displayName} (auto)`,
      type: 'play',
      actorName: t.displayName,
      timestamp: new Date().toISOString(),
    });
    broadcastStateUpdate(state.roomCode, state);
  }, env.TURN_TIMEOUT_MS);
}

export function completeFavor(state: GameState, giverId: string, cardId: string): boolean {
  if (state.favorTimer) {
    clearTimeout(state.favorTimer);
    state.favorTimer = null;
  }

  const giver = state.players.get(giverId);
  const requesterId = state.favorRequesterId;
  if (!giver || !requesterId) return false;

  const requester = state.players.get(requesterId);
  if (!requester) return false;

  const cardIndex = giver.hand.findIndex((c) => c.cardId === cardId);
  if (cardIndex === -1) return false;

  const [card] = giver.hand.splice(cardIndex, 1);
  requester.hand.push(card);
  state.favorRequesterId = null;

  return true;
}
