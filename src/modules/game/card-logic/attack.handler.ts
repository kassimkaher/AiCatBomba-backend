import { GameState } from '../game-state';
import { broadcastStateUpdate } from '../game.service';

export function handleAttack(state: GameState): void {
  const current = state.players.get(state.currentPlayerId);
  if (!current) return;

  // Determine next alive player
  let nextIndex = state.currentPlayerIndex;
  let attempts = 0;
  do {
    nextIndex = (nextIndex + 1) % state.playerOrder.length;
    attempts++;
  } while (!state.players.get(state.playerOrder[nextIndex])?.isAlive && attempts < state.playerOrder.length);

  const nextPlayer = state.players.get(state.playerOrder[nextIndex]);
  if (nextPlayer) {
    // Stack: add 2 to next player's turnsLeft (or the current player's remaining if under attack)
    const turnsToAdd = current.turnsLeft <= 1 ? 2 : current.turnsLeft + 2 - current.turnsLeft;
    nextPlayer.turnsLeft = (nextPlayer.turnsLeft > 1 ? nextPlayer.turnsLeft : 0) + 2;
  }

  state.currentPlayerIndex = nextIndex;
  state.phase = 'action';

  broadcastStateUpdate(state.roomCode, state);
}
