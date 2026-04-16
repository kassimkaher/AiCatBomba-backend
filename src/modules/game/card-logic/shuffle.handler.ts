import { GameState } from '../game-state';
import { fisherYatesShuffle } from '../deck.utils';
import { broadcastStateUpdate } from '../game.service';

export function handleShuffle(state: GameState): void {
  state.deck = fisherYatesShuffle(state.deck);
  broadcastStateUpdate(state.roomCode, state);
}
