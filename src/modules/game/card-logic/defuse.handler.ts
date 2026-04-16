import { GameState } from '../game-state';
import { CardType } from '../../../types/game.types';
import { broadcastStateUpdate, startTurnTimer } from '../game.service';
import { AppError } from '../../../middleware/error.middleware';

export function handleDefuseInsert(state: GameState, playerId: string, insertIndex: number): void {
  if (state.phase !== 'danger') throw new AppError('Not in danger state', 400, 'INVALID_ACTION');
  if (state.dangerPlayerId !== playerId) throw new AppError('Not your explosion', 400, 'INVALID_ACTION');

  if (insertIndex < 0 || insertIndex > state.deck.length) {
    throw new AppError('Invalid insert index', 400, 'INVALID_INDEX');
  }

  // Re-insert the Exploding Kitten at chosen position
  const kitten = {
    cardId: crypto.randomUUID(),
    cardType: CardType.EXPLODING_KITTEN,
    cardName: 'Exploding Kitten',
    description: 'Triggers explosion. Defuse to survive.',
  };
  state.deck.splice(insertIndex, 0, kitten);
  state.dangerPlayerId = null;
  state.advanceTurn();

  broadcastStateUpdate(state.roomCode, state);
  startTurnTimer(state.roomCode, state.currentPlayerId);
}
