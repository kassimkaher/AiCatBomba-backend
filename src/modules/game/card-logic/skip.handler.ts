import { GameState } from '../game-state';
import { broadcastStateUpdate } from '../game.service';

export function handleSkip(state: GameState): void {
  const current = state.players.get(state.currentPlayerId);
  if (!current) return;

  current.turnsLeft -= 1;

  if (current.turnsLeft <= 0) {
    current.turnsLeft = 1;
    // Advance to next alive player
    let attempts = 0;
    do {
      state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.playerOrder.length;
      attempts++;
    } while (
      !state.players.get(state.playerOrder[state.currentPlayerIndex])?.isAlive &&
      attempts < state.playerOrder.length
    );
    const next = state.players.get(state.currentPlayerId);
    if (next && next.turnsLeft <= 0) next.turnsLeft = 1;
  }

  state.phase = 'action';
  broadcastStateUpdate(state.roomCode, state);
}
