import { GameState } from '../game-state';

export async function handleSeeTheFuture(state: GameState, requesterId: string): Promise<void> {
  const { io } = await import('../../../server');
  const requester = state.players.get(requesterId);
  if (!requester?.socketId) return;

  const top3 = state.deck.slice(0, 3).map((c) => ({
    cardType: c.cardType,
    cardName: c.cardName,
  }));

  // Private emit — ONLY to the requesting player's socket
  io.to(requester.socketId).emit('EVENT_SEE_FUTURE', { top3 });
}
