import { GameState } from './game-state';

class GameStateStore {
  readonly store: Map<string, GameState> = new Map();

  get(roomCode: string): GameState | undefined {
    return this.store.get(roomCode);
  }

  set(roomCode: string, state: GameState): void {
    this.store.set(roomCode, state);
  }

  delete(roomCode: string): void {
    this.store.delete(roomCode);
  }

  has(roomCode: string): boolean {
    return this.store.has(roomCode);
  }
}

export const gameStateStore = new GameStateStore();
