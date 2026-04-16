import { Card, GamePhase, PlayerState } from '../../types/game.types';

export class GameState {
  roomCode: string;
  deck: Card[];
  discardPile: Card[];
  players: Map<string, PlayerState>;
  playerOrder: string[];
  currentPlayerIndex: number;
  phase: GamePhase;
  nopeStack: Card[];
  nopeTimer: ReturnType<typeof setTimeout> | null;
  dangerPlayerId: string | null;
  favorRequesterId: string | null;
  favorTimer: ReturnType<typeof setTimeout> | null;
  turnTimer: ReturnType<typeof setTimeout> | null;
  gameId: string | null;

  constructor(roomCode: string) {
    this.roomCode = roomCode;
    this.deck = [];
    this.discardPile = [];
    this.players = new Map();
    this.playerOrder = [];
    this.currentPlayerIndex = 0;
    this.phase = 'action';
    this.nopeStack = [];
    this.nopeTimer = null;
    this.dangerPlayerId = null;
    this.favorRequesterId = null;
    this.favorTimer = null;
    this.turnTimer = null;
    this.gameId = null;
  }

  get currentPlayerId(): string {
    return this.playerOrder[this.currentPlayerIndex];
  }

  get currentPlayer(): PlayerState | undefined {
    return this.players.get(this.currentPlayerId);
  }

  get alivePlayers(): PlayerState[] {
    return this.playerOrder
      .map((id) => this.players.get(id)!)
      .filter((p) => p.isAlive);
  }

  get alivePlayerIds(): string[] {
    return this.playerOrder.filter((id) => this.players.get(id)?.isAlive);
  }

  advanceTurn(): void {
    const current = this.players.get(this.currentPlayerId);
    if (current) {
      current.turnsLeft -= 1;
      if (current.turnsLeft <= 0) {
        current.turnsLeft = 1;
        // Move to next alive player
        let attempts = 0;
        do {
          this.currentPlayerIndex =
            (this.currentPlayerIndex + 1) % this.playerOrder.length;
          attempts++;
        } while (
          !this.players.get(this.currentPlayerId)?.isAlive &&
          attempts < this.playerOrder.length
        );
        const next = this.players.get(this.currentPlayerId);
        if (next) next.turnsLeft = 1;
      }
    }
    this.phase = 'action';
  }
}
