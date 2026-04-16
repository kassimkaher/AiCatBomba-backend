export enum CardType {
  EXPLODING_KITTEN = 'exploding_kitten',
  DEFUSE = 'defuse',
  ATTACK = 'attack',
  SKIP = 'skip',
  SEE_THE_FUTURE = 'see_the_future',
  SHUFFLE = 'shuffle',
  FAVOR = 'favor',
  NOPE = 'nope',
  CAT_TACO = 'cat_taco',
  CAT_BEARD = 'cat_beard',
  CAT_WATERMELON = 'cat_watermelon',
  CAT_RAINBOW = 'cat_rainbow',
  CAT_POTATO = 'cat_potato',
}

export type GamePhase = 'action' | 'draw' | 'danger';

export interface Card {
  cardId: string;
  cardType: CardType;
  cardName: string;
  description: string;
}

export interface PlayerState {
  sessionId: string;
  displayName: string;
  socketId: string | null;
  hand: Card[];
  turnsLeft: number;
  isAlive: boolean;
  isConnected: boolean;
}

export interface OpponentCount {
  name: string;
  cardCount: number;
  isAlive: boolean;
  isConnected: boolean;
}

export interface StateUpdatePayload {
  activePlayerId: string;
  activePlayerName: string;
  turnsLeft: number;
  phase: GamePhase;
  discardTop: Card | null;
  myHand: Card[];
  opponentCounts: Record<string, OpponentCount>;
  deckCount: number;
}
