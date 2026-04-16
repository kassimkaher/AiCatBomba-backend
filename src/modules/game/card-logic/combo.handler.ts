import { GameState } from '../game-state';
import { CardType } from '../../../types/game.types';
import { AppError } from '../../../middleware/error.middleware';
import { broadcastStateUpdate } from '../game.service';

export function handleCombo(
  state: GameState,
  playerId: string,
  cardTypes: CardType[],
  targetId: string,
  demandedCardType?: string,
  discardCardId?: string,
): void {
  const player = state.players.get(playerId);
  const target = state.players.get(targetId);

  if (!player || !target) throw new AppError('Invalid players', 400, 'INVALID_ACTION');
  if (!target.isAlive) throw new AppError('Target is eliminated', 400, 'INVALID_ACTION');

  const uniqueTypes = new Set(cardTypes);

  if (cardTypes.length === 2 && uniqueTypes.size === 1) {
    // Pair — steal random card
    if (target.hand.length === 0) return; // nothing to steal
    const idx = Math.floor(Math.random() * target.hand.length);
    const [card] = target.hand.splice(idx, 1);
    player.hand.push(card);

  } else if (cardTypes.length === 3 && uniqueTypes.size === 1) {
    // Three of a kind — demand specific card
    if (!demandedCardType) throw new AppError('No demanded card type specified', 400, 'INVALID_ACTION');
    const cardIdx = target.hand.findIndex((c) => c.cardType === demandedCardType);
    if (cardIdx === -1) throw new AppError('Target does not have that card', 400, 'CARD_NOT_FOUND');
    const [card] = target.hand.splice(cardIdx, 1);
    player.hand.push(card);

  } else if (cardTypes.length === 5 && uniqueTypes.size === 5) {
    // Five unique — pick from discard pile
    if (!discardCardId) throw new AppError('No discard card ID specified', 400, 'INVALID_ACTION');
    const discardIdx = state.discardPile.findIndex((c) => c.cardId === discardCardId);
    if (discardIdx === -1) throw new AppError('Card not in discard pile', 400, 'CARD_NOT_FOUND');
    const [card] = state.discardPile.splice(discardIdx, 1);
    player.hand.push(card);

  } else {
    throw new AppError('Invalid combo', 400, 'INVALID_COMBO');
  }

  broadcastStateUpdate(state.roomCode, state);
}
