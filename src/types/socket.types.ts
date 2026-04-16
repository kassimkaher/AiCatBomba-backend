export interface ReqPlayCard {
  cardIds: string[];
  targetPlayerId?: string;
  demandedCardType?: string;
  discardCardId?: string;
}

export interface ReqDraw {}

export interface ReqDefuseInsert {
  insertIndex: number;
}

export interface ReqFavorGive {
  cardId: string;
}

export interface ReqReconnect {
  token: string;
}

export interface SocketError {
  code: string;
  message: string;
}
