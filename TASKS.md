# CatBomba Backend — Implementation Tasks

> Reference files in every task: API_CONTRACT.md, PCONSTITUTION.md, BACKEND_STANDARDS.md
> Game state (deck/hands) is in-memory. Only results persist to PostgreSQL.

---

## Phase 0: Infrastructure

- [x] **0.1** Scaffold backend project
  - Init `npm` project, install all dependencies from BACKEND_STANDARDS.md
  - Configure `tsconfig.json` (target: ES2022, module: CommonJS, outDir: dist, strict: true)
  - Create full folder structure from BACKEND_STANDARDS.md
  - Add `.env` with all vars from BACKEND_STANDARDS.md
  - Add `package.json` scripts: dev, build, start, db:migrate, db:seed

- [x] **0.2** Configure Prisma + PostgreSQL
  - Write `prisma/schema.prisma` with all models from BACKEND_STANDARDS.md (Session, Lobby, LobbyPlayer, Game, GamePlayer)
  - Write `src/config/database.ts` (Prisma client singleton)
  - Run `npx prisma migrate dev --name init` to create migrations

- [x] **0.3** Configure Express app
  - Write `src/app.ts`: Express instance, `cors`, `helmet`, `express.json()`
  - Write `src/middleware/error.middleware.ts`: global error handler → standard `{ status: 'error', message, code }` format
  - Write `src/middleware/auth.middleware.ts`: reads `X-Session-Token` header, validates session exists in DB, attaches `req.session` to request

- [x] **0.4** Configure Socket.io server
  - Write `src/server.ts`: create HTTP server from Express app, attach Socket.io to same port
  - Socket.io auth: validate `query.token` on connection handshake, reject invalid tokens
  - Export `io` instance for use in `game.gateway.ts`

- [x] **0.5** Configure in-memory game state store
  - Write `src/modules/game/game-state-store.ts`: singleton `Map<roomCode, GameState>`
  - Write `src/modules/game/game-state.ts`: `GameState` class with all fields from BACKEND_STANDARDS.md

---

## Phase 1: Database Seed

- [x] **1.1** Write `src/prisma/seed.ts`
  - Seed 3 test sessions from MOCK_DATA.json
  - Seed 1 sample lobby (WAITING status)
  - Run: `ts-node src/prisma/seed.ts`

---

## Phase 2: Session Module

- [x] **2.1** `POST /api/session` — Create session
  - `session.controller.ts`: parse `displayName`, call service, return `{ sessionToken, playerId, displayName }`
  - `session.service.ts`: generate UUID token, create Prisma `Session` record
  - `session.repository.ts`: `create()` and `findByToken()` methods
  - Contract: API_CONTRACT.md#POST-/api/session

- [x] **2.2** `PUT /api/session` — Update display name
  - Auth middleware required
  - Update `displayName` on Session record
  - Contract: API_CONTRACT.md#PUT-/api/session

- [x] **2.3** `GET /api/session/validate` — Validate session + check active game
  - Find session by token
  - Check if session is in an active `in_progress` lobby → return `activeGame` or `null`
  - Contract: API_CONTRACT.md#GET-/api/session/validate

---

## Phase 3: Lobby Module (HTTP)

- [x] **3.1** `POST /api/lobby` — Create lobby
  - Generate unique 6-char uppercase room code
  - Create Lobby + LobbyPlayer records
  - Contract: API_CONTRACT.md#POST-/api/lobby

- [x] **3.2** `GET /api/lobby/:roomCode` — Get lobby
  - Fetch lobby with all players
  - Return PlayerModel array with `isHost` flag
  - Contract: API_CONTRACT.md#GET-/api/lobby/:roomCode

- [x] **3.3** `POST /api/lobby/:roomCode/join` — Join lobby
  - Validate: lobby exists, status=WAITING, player count < maxPlayers, player not already in lobby
  - Create LobbyPlayer record
  - Emit `LOBBY_PLAYER_JOINED` to all sockets in room (via `io.to(roomCode).emit(...)`)
  - Contract: API_CONTRACT.md#POST-/api/lobby/:roomCode/join

- [x] **3.4** `DELETE /api/lobby/:roomCode/leave` — Leave lobby
  - Remove LobbyPlayer record
  - If host left: set lobby `status=FINISHED`, emit `LOBBY_DISBANDED`
  - Else: emit `LOBBY_PLAYER_LEFT`
  - Contract: API_CONTRACT.md#DELETE-/api/lobby/:roomCode/leave

- [x] **3.5** `POST /api/lobby/:roomCode/kick` — Kick player (host only)
  - Validate requester is host
  - Remove target LobbyPlayer record
  - Emit `LOBBY_PLAYER_LEFT { reason: 'kicked' }` to room
  - Emit `EVENT_ERROR { code: 'KICKED' }` to kicked player's socket
  - Contract: API_CONTRACT.md#POST-/api/lobby/:roomCode/kick

- [x] **3.6** `POST /api/lobby/:roomCode/start` — Start game (host only)
  - Validate: requester is host, playerCount ≥ 2, lobby status = WAITING
  - Emit `LOBBY_GAME_STARTING { countdown: 3 }`
  - After 3s: call `game.service.initializeGame(roomCode)` (Phase 5)
  - Contract: API_CONTRACT.md#POST-/api/lobby/:roomCode/start

- [x] **3.7** `POST /api/lobby/:roomCode/rematch` — Rematch (host only)
  - Reset lobby status to WAITING, remove old Game record
  - Emit `LOBBY_PLAYER_JOINED` for all current players
  - Contract: API_CONTRACT.md#POST-/api/lobby/:roomCode/rematch

---

## Phase 4: Deck & Card Utilities

- [x] **4.1** Write `src/modules/game/deck.utils.ts`
  - `buildBaseDeck()`: return full array of CardModel objects (4× attack, 4× skip, 5× see_future, 4× shuffle, 4× favor, 5× nope, 4× each cat type)
  - `fisherYatesShuffle(deck: Card[])`: cryptographic shuffle using `crypto.randomInt()`
  - `initializeDeck(playerCount: number, sessions: PlayerSession[])`: full PRD §2 setup
    1. Clean deck (no kittens/defuses)
    2. Deal 4 cards to each player
    3. Add 1 defuse to each player hand
    4. Seed `playerCount - 1` Exploding Kittens + remaining defuses into deck
    5. Shuffle
    6. Return `{ deck, playerHands: Map<playerId, Card[]> }`

- [x] **4.2** Write `CardType` enum and `Card` interface in `src/types/game.types.ts`
  - All card types from API_CONTRACT.md#CardModel
  - `GamePhase` enum: `action | draw | danger`
  - `PlayerState` interface: `{ hand, turnsLeft, isAlive, socketId, displayName }`

---

## Phase 5: Game Initialization & STATE_UPDATE Broadcast

- [x] **5.1** Write `src/modules/game/game.service.ts — initializeGame(roomCode)`
  - Fetch lobby + players from DB
  - Call `initializeDeck()`, create `GameState`, store in `gameStateStore`
  - Randomly set `currentPlayerIndex`
  - Update lobby status to `IN_PROGRESS` in DB
  - Create `Game` record in DB
  - Call `broadcastStateUpdate(roomCode)` to all players

- [x] **5.2** Write `broadcastStateUpdate(roomCode)` in `game.service.ts`
  - For each player, build a personalized payload:
    - `myHand`: player's own hand
    - `opponentCounts`: `{ [playerId]: { name, cardCount, isAlive, isConnected } }` — NO hand contents
    - `discardTop`: top of discard pile
    - `deckCount`: deck.length
    - `activePlayerId`, `turnsLeft`, `phase`
  - Send via `io.to(playerSocketId).emit('STATE_UPDATE', payload)` — personalized per socket
  - **NEVER** `io.to(roomCode).emit(...)` — different data per player

---

## Phase 6: Card Logic Modules

- [x] **6.1** Write `src/modules/game/card-logic/attack.handler.ts`
  - End current turn without draw
  - Set next player's `turnsLeft += 2` (or += current player's remaining turns if stacked)
  - Advance `currentPlayerIndex`
  - Broadcast `EVENT_ACTION_LOG` + `STATE_UPDATE`

- [x] **6.2** Write `src/modules/game/card-logic/skip.handler.ts`
  - Decrement `turnsLeft` by 1
  - If `turnsLeft === 0` → advance `currentPlayerIndex`, reset `turnsLeft = 1`
  - Broadcast `STATE_UPDATE`

- [x] **6.3** Write `src/modules/game/card-logic/see-the-future.handler.ts`
  - Read top 3 cards of deck (do NOT remove them)
  - Emit `EVENT_SEE_FUTURE { top3 }` to requesting player's socket ONLY
  - Broadcast `EVENT_ACTION_LOG`

- [x] **6.4** Write `src/modules/game/card-logic/shuffle.handler.ts`
  - Apply `fisherYatesShuffle()` to `gameState.deck`
  - Broadcast `EVENT_ACTION_LOG` + `STATE_UPDATE`

- [x] **6.5** Write `src/modules/game/card-logic/favor.handler.ts`
  - Validate `targetPlayerId` is alive
  - Emit `EVENT_FAVOR_REQUEST { requesterId, requesterName, timeoutMs: 30000 }` to target socket only
  - Start 30s timer; on expiry → auto-select random card from target's hand
  - Wait for `REQ_FAVOR_GIVE` from target (handled in game.gateway.ts)
  - Transfer card from target hand → requester hand
  - Broadcast `EVENT_ACTION_LOG` + `STATE_UPDATE`

- [x] **6.6** Write `src/modules/game/card-logic/combo.handler.ts`
  - **Pair (2-of-a-kind):** Randomly remove 1 card from target's hand, add to attacker's hand
  - **Three-of-a-kind:** Validate `demandedCardType` exists in target's hand; transfer; emit error if not found
  - **Five unique:** Validate 5 distinct card types played; let player select from `discardPile` by `cardId`; transfer
  - All combos: broadcast `EVENT_ACTION_LOG` + `STATE_UPDATE`

- [x] **6.7** Write `src/modules/game/card-logic/nope.handler.ts`
  - Push Nope to `gameState.nopeStack`
  - Reset 5-second Nope timer (`clearTimeout` + new `setTimeout`)
  - Broadcast `EVENT_NOPE_WINDOW { durationMs: 5000, currentResolution: nopeStack.length % 2 === 0 ? 'yup' : 'nope' }`
  - On timer expiry: if `nopeStack.length % 2 === 0` → execute original card; else → cancel (do nothing)
  - Clear `nopeStack` after resolution

---

## Phase 7: Game Gateway (WebSocket Handlers)

- [x] **7.1** Write `src/modules/game/game.gateway.ts` — base setup
  - Register Socket.io namespace `/game`
  - On connection: validate auth token, store `socketId` on `PlayerState`
  - On disconnect: set `isConnected = false` on `PlayerState`, start turn-timer if it's their turn
  - Join socket to room: `socket.join(roomCode)`
  - Handle `REQ_RECONNECT`: validate token → find player's game → update socketId → `broadcastStateUpdate`

- [x] **7.2** Handle `REQ_PLAY_CARD`
  - Validate: it is this player's turn, phase = 'action', all `cardIds` are in player's hand
  - Detect play type: single card, combo (2 matching, 3 matching, 5 unique)
  - If single card: dispatch to appropriate card handler
  - If combo: dispatch to `combo.handler.ts`
  - If Nope played: dispatch to `nope.handler.ts` (any time — not just on your turn)
  - Move card(s) from hand to `discardPile`
  - Contract: API_CONTRACT.md#REQ_PLAY_CARD

- [x] **7.3** Handle `REQ_DRAW`
  - Validate: it is this player's turn, phase = 'draw'
  - Pop top card from deck
  - If `cardType === 'exploding_kitten'`: set `phase = 'danger'`, broadcast `EVENT_EXPLOSION`
  - Else: add card to player hand, advance turn, broadcast `STATE_UPDATE`
  - Contract: API_CONTRACT.md#REQ_DRAW

- [x] **7.4** Handle `REQ_DEFUSE_INSERT`
  - Validate: this player is in danger state, `insertIndex` within `[0, deck.length]`
  - Remove Exploding Kitten from drawn state
  - Insert back into deck at `insertIndex`
  - Clear `phase = 'action'`, advance turn
  - Broadcast `EVENT_ACTION_LOG` + `STATE_UPDATE`
  - Contract: API_CONTRACT.md#REQ_DEFUSE_INSERT

- [x] **7.5** Handle `REQ_FAVOR_GIVE`
  - Validate: this player received a `EVENT_FAVOR_REQUEST`, `cardId` is in their hand
  - Call `favor.handler.ts` to complete transfer
  - Contract: API_CONTRACT.md#REQ_FAVOR_GIVE

---

## Phase 8: Elimination & Game End

- [x] **8.1** Player elimination logic
  - When Exploding Kitten drawn and no Defuse played (turn timer expiry in danger phase):
    - Set `player.isAlive = false`
    - Purge player's hand + the Kitten card from game state
    - Broadcast `EVENT_ACTION_LOG { type: 'explosion' }` + `STATE_UPDATE`
    - Update `GamePlayer.isAlive = false` in DB

- [x] **8.2** Win condition check
  - After every elimination: count `isAlive` players
  - If `aliveCount === 1`: trigger game end
  - Emit `EVENT_GAME_OVER { winnerId, winnerName, finalRanking }` to all sockets in room
  - Update DB: set `Game.status = FINISHED`, `Game.winnerId`, `Game.endedAt`, `GamePlayer.finalRank` for all

---

## Phase 9: Turn Timer & Reconnection

- [x] **9.1** Implement turn timer
  - On each turn start: set `setTimeout(TURN_TIMEOUT_MS)` stored on `GameState`
  - On timer expiry: auto-call `REQ_DRAW` on behalf of active player (prevents stalling)
  - Clear timer on: valid `REQ_PLAY_CARD`, `REQ_DRAW`, or player reconnect

- [x] **9.2** Disconnection handling
  - On socket disconnect: keep `PlayerState.isAlive = true`, mark `isConnected = false`
  - Broadcast `STATE_UPDATE` (opponents see "disconnected" state)
  - If disconnected player's turn: start turn timer, auto-draw on expiry

- [x] **9.3** Reconnection handling
  - `REQ_RECONNECT { token }`: validate, find player in active `gameStateStore`
  - Update `PlayerState.socketId` to new socket
  - Re-join socket to room: `socket.join(roomCode)`
  - Emit immediate personalized `STATE_UPDATE` to restore client

---

## Phase 10: Validation & Error Events

- [x] **10.1** Write Zod schemas for all socket event payloads
  - Validate all `REQ_*` payloads on receipt
  - Emit `EVENT_ERROR { code, message }` back to sender on validation failure
  - Emit `EVENT_ERROR { code: 'NOT_YOUR_TURN' }` if player acts out of turn
  - Emit `EVENT_ERROR { code: 'CARD_NOT_FOUND' }` if Three-of-a-kind demand fails
