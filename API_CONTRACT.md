# CatBomba — API Contract

## Architecture
- **HTTP REST** — Lobby management (pre-game)
- **WebSocket (Socket.io)** — All in-game real-time events
- **Base URL (HTTP):** `http://localhost:3000/api`
- **WebSocket URL:** `ws://localhost:3000` (same server, Socket.io namespace: `/game`)

## Authentication
All HTTP requests must include session token in header:
```
X-Session-Token: <uuid>
```
WebSocket connections authenticate via handshake query param:
```
io('ws://localhost:3000/game', { query: { token: '<uuid>' } })
```

---

## HTTP Endpoints

### Session Management

#### POST `/api/session`
Create or validate a session.
- **Auth:** None (public)
- **Request:**
  ```json
  { "displayName": "string" }
  ```
- **Response 201:**
  ```json
  {
    "status": "success",
    "data": {
      "sessionToken": "uuid",
      "playerId": "uuid",
      "displayName": "string"
    }
  }
  ```

#### PUT `/api/session`
Update display name for existing session.
- **Auth:** `X-Session-Token` header required
- **Request:**
  ```json
  { "displayName": "string" }
  ```
- **Response 200:**
  ```json
  { "status": "success", "data": { "displayName": "string" } }
  ```

#### GET `/api/session/validate`
Validate an existing session token (used on app relaunch).
- **Auth:** `X-Session-Token` header required
- **Response 200:**
  ```json
  {
    "status": "success",
    "data": {
      "playerId": "uuid",
      "displayName": "string",
      "activeGame": {
        "roomCode": "string",
        "status": "in_progress"
      } | null
    }
  }
  ```
- **Response 404:** `{ "status": "error", "message": "Session not found" }`

---

### Lobby Management

#### POST `/api/lobby`
Create a new game lobby.
- **Auth:** `X-Session-Token` required
- **Request:**
  ```json
  { "maxPlayers": 2 | 3 | 4 | 5 }
  ```
- **Response 201:**
  ```json
  {
    "status": "success",
    "data": {
      "roomCode": "string (6 chars, uppercase)",
      "lobbyId": "uuid",
      "hostPlayerId": "uuid",
      "maxPlayers": 4,
      "players": [PlayerModel]
    }
  }
  ```

#### GET `/api/lobby/:roomCode`
Get current lobby state.
- **Auth:** `X-Session-Token` required
- **Response 200:**
  ```json
  {
    "status": "success",
    "data": {
      "roomCode": "string",
      "lobbyId": "uuid",
      "hostPlayerId": "uuid",
      "status": "waiting | in_progress | finished",
      "maxPlayers": 4,
      "players": [PlayerModel]
    }
  }
  ```
- **Response 404:** Lobby not found

#### POST `/api/lobby/:roomCode/join`
Join an existing lobby.
- **Auth:** `X-Session-Token` required
- **Request:** `{}` (player identified via session token)
- **Response 200:**
  ```json
  {
    "status": "success",
    "data": {
      "lobbyId": "uuid",
      "roomCode": "string",
      "players": [PlayerModel],
      "hostPlayerId": "uuid"
    }
  }
  ```
- **Response 404:** `{ "status": "error", "message": "Lobby not found" }`
- **Response 409:** `{ "status": "error", "message": "Lobby is full" }`
- **Response 400:** `{ "status": "error", "message": "Game already in progress" }`

#### DELETE `/api/lobby/:roomCode/leave`
Leave a lobby.
- **Auth:** `X-Session-Token` required
- **Response 200:** `{ "status": "success" }`
- **Side effects:** If host leaves → lobby disbanded, all players notified via `LOBBY_DISBANDED`

#### POST `/api/lobby/:roomCode/kick`
Kick a player (host only).
- **Auth:** `X-Session-Token` required (must be host)
- **Request:**
  ```json
  { "playerId": "uuid" }
  ```
- **Response 200:** `{ "status": "success" }`
- **Response 403:** `{ "status": "error", "message": "Not the host" }`

#### POST `/api/lobby/:roomCode/start`
Start the game (host only, ≥ 2 players required).
- **Auth:** `X-Session-Token` required (must be host)
- **Response 200:** `{ "status": "success" }`
- **Response 400:** `{ "status": "error", "message": "Need at least 2 players" }`
- **Response 403:** Not the host
- **Side effects:** Server initializes game state, broadcasts `LOBBY_GAME_STARTING` to all players

#### POST `/api/lobby/:roomCode/rematch`
Reset lobby to waiting state for rematch (host only).
- **Auth:** `X-Session-Token` required (must be host)
- **Response 200:** `{ "status": "success", "data": { "roomCode": "string" } }`

---

## WebSocket Events

### Connection
```javascript
// Client connects with session token
const socket = io('ws://localhost:3000/game', {
  query: { token: '<sessionToken>' }
})
```

---

### Client → Server Events

#### `REQ_PLAY_CARD`
Play one or more cards from hand.
```json
{
  "cardIds": ["uuid"],
  "targetPlayerId": "uuid | null"
}
```
Server validates: it is the player's turn, cards are in their hand, action is legal.

#### `REQ_DRAW`
Draw a card from the deck to end a turn.
```json
{}
```
Server validates: it is the player's turn and they haven't played Attack/Skip.

#### `REQ_DEFUSE_INSERT`
Re-insert Exploding Kitten into deck after playing Defuse.
```json
{ "insertIndex": 0 }
```
Server validates: player is in Danger State, insertIndex is within `[0, deckLength]`.

#### `REQ_FAVOR_GIVE`
Give a card to the Favor requester (targeted player only).
```json
{ "cardId": "uuid" }
```

#### `REQ_RECONNECT`
Re-authenticate and restore game state after disconnection.
```json
{ "token": "sessionToken" }
```

---

### Server → Client Events

#### `STATE_UPDATE` (broadcast to all players, personalized per player)
```json
{
  "activePlayerId": "uuid",
  "activePlayerName": "string",
  "turnsLeft": 1,
  "phase": "action | draw | danger",
  "discardTop": {
    "cardId": "uuid",
    "cardType": "string",
    "cardName": "string"
  },
  "myHand": [CardModel],
  "opponentCounts": {
    "uuid": { "name": "string", "cardCount": 5, "isAlive": true, "isConnected": true }
  },
  "deckCount": 34
}
```

#### `EVENT_ACTION_LOG` (broadcast)
```json
{
  "message": "Sarah played See the Future",
  "type": "play | nope | draw | explosion | defuse",
  "actorName": "string",
  "timestamp": "ISO8601"
}
```

#### `EVENT_NOPE_WINDOW` (broadcast)
```json
{
  "durationMs": 5000,
  "cardType": "string",
  "playedBy": "string",
  "currentResolution": "yup | nope"
}
```

#### `EVENT_EXPLOSION` (broadcast)
```json
{
  "playerId": "uuid",
  "playerName": "string",
  "hasDefuse": true
}
```

#### `EVENT_GAME_OVER` (broadcast)
```json
{
  "winnerId": "uuid",
  "winnerName": "string",
  "finalRanking": [
    { "playerId": "uuid", "name": "string", "rank": 1, "eliminatedAt": null },
    { "playerId": "uuid", "name": "string", "rank": 2, "eliminatedAt": "ISO8601" }
  ]
}
```

#### `EVENT_SEE_FUTURE` (private — sent only to requesting player)
```json
{
  "top3": [
    { "cardType": "string", "cardName": "string" },
    { "cardType": "string", "cardName": "string" },
    { "cardType": "string", "cardName": "string" }
  ]
}
```

#### `EVENT_FAVOR_REQUEST` (private — sent only to targeted player)
```json
{
  "requesterId": "uuid",
  "requesterName": "string",
  "timeoutMs": 30000
}
```

#### `LOBBY_PLAYER_JOINED` (broadcast in lobby)
```json
{ "player": PlayerModel, "playerCount": 3 }
```

#### `LOBBY_PLAYER_LEFT` (broadcast in lobby)
```json
{ "playerId": "uuid", "playerName": "string", "reason": "left | kicked | disconnected" }
```

#### `LOBBY_GAME_STARTING` (broadcast in lobby)
```json
{ "countdown": 3 }
```

#### `LOBBY_DISBANDED` (broadcast)
```json
{ "reason": "host_left" }
```

---

## Data Models

### PlayerModel
| Field | Type | Description |
|-------|------|-------------|
| playerId | string (UUID) | Unique player ID (tied to session) |
| displayName | string | Player's chosen name |
| isHost | boolean | Whether this player is the lobby host |
| isAlive | boolean | Game: alive/eliminated (in-game only) |
| isConnected | boolean | WebSocket connection status |

### CardModel
| Field | Type | Description |
|-------|------|-------------|
| cardId | string (UUID) | Unique instance ID for this card |
| cardType | string | `exploding_kitten` / `defuse` / `attack` / `skip` / `see_the_future` / `shuffle` / `favor` / `nope` / `cat_taco` / `cat_beard` / `cat_watermelon` / `cat_rainbow` / `cat_potato` |
| cardName | string | Display name |
| description | string | Effect description |

### ErrorResponse
```json
{ "status": "error", "message": "Human-readable error", "code": "ERROR_CODE" }
```
