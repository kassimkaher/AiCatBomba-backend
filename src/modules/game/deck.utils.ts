import { randomInt } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { Card, CardType } from '../../types/game.types';

const CARD_META: Record<CardType, { name: string; description: string }> = {
  [CardType.EXPLODING_KITTEN]: { name: 'Exploding Kitten', description: 'Triggers explosion. Defuse to survive.' },
  [CardType.DEFUSE]: { name: 'Defuse', description: 'Cancels an Exploding Kitten. Choose where to re-insert.' },
  [CardType.ATTACK]: { name: 'Attack', description: 'End turn without drawing. Next player takes 2 turns.' },
  [CardType.SKIP]: { name: 'Skip', description: 'End turn without drawing.' },
  [CardType.SEE_THE_FUTURE]: { name: 'See the Future', description: 'Privately peek at top 3 cards.' },
  [CardType.SHUFFLE]: { name: 'Shuffle', description: 'Shuffle the draw pile.' },
  [CardType.FAVOR]: { name: 'Favor', description: 'Force a player to give you one card.' },
  [CardType.NOPE]: { name: 'Nope', description: 'Cancel any action card. Can be Noped.' },
  [CardType.CAT_TACO]: { name: 'Taco Cat', description: 'No effect alone. Use in combos.' },
  [CardType.CAT_BEARD]: { name: 'Beard Cat', description: 'No effect alone. Use in combos.' },
  [CardType.CAT_WATERMELON]: { name: 'Watermelon Cat', description: 'No effect alone. Use in combos.' },
  [CardType.CAT_RAINBOW]: { name: 'Rainbow Cat', description: 'No effect alone. Use in combos.' },
  [CardType.CAT_POTATO]: { name: 'Potato Cat', description: 'No effect alone. Use in combos.' },
};

function makeCard(type: CardType): Card {
  const meta = CARD_META[type];
  return { cardId: uuidv4(), cardType: type, cardName: meta.name, description: meta.description };
}

function makeCards(type: CardType, count: number): Card[] {
  return Array.from({ length: count }, () => makeCard(type));
}

export function buildBaseDeck(): Card[] {
  return [
    ...makeCards(CardType.ATTACK, 4),
    ...makeCards(CardType.SKIP, 4),
    ...makeCards(CardType.SEE_THE_FUTURE, 5),
    ...makeCards(CardType.SHUFFLE, 4),
    ...makeCards(CardType.FAVOR, 4),
    ...makeCards(CardType.NOPE, 5),
    ...makeCards(CardType.CAT_TACO, 4),
    ...makeCards(CardType.CAT_BEARD, 4),
    ...makeCards(CardType.CAT_WATERMELON, 4),
    ...makeCards(CardType.CAT_RAINBOW, 4),
    ...makeCards(CardType.CAT_POTATO, 4),
  ];
}

export function fisherYatesShuffle(deck: Card[]): Card[] {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface InitDeckResult {
  deck: Card[];
  playerHands: Map<string, Card[]>;
  remainingDefuses: Card[];
}

export function initializeDeck(playerIds: string[]): InitDeckResult {
  const playerCount = playerIds.length;

  // Step 1: Build base deck (no kittens/defuses)
  let deck = buildBaseDeck();

  // Step 2: Shuffle and deal 4 cards to each player
  deck = fisherYatesShuffle(deck);
  const playerHands = new Map<string, Card[]>();
  for (const playerId of playerIds) {
    const hand = deck.splice(0, 4);
    playerHands.set(playerId, hand);
  }

  // Step 3: Add 1 defuse to each player hand
  for (const playerId of playerIds) {
    playerHands.get(playerId)!.push(makeCard(CardType.DEFUSE));
  }

  // Step 4: Create total defuses (6 total - playerCount already given out = remainder)
  const totalDefuses = 6;
  const remainingDefuseCount = totalDefuses - playerCount;
  const remainingDefuses = makeCards(CardType.DEFUSE, remainingDefuseCount);

  // Step 5: Create exploding kittens (playerCount - 1)
  const kittens = makeCards(CardType.EXPLODING_KITTEN, playerCount - 1);

  // Step 6: Seed deck with kittens + remaining defuses, then shuffle
  deck = fisherYatesShuffle([...deck, ...kittens, ...remainingDefuses]);

  return { deck, playerHands, remainingDefuses };
}
