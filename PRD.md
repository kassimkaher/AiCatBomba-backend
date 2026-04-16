# CatBomba — Product Requirements Document

## 1. App Overview

- **Purpose:** A real-time digital multiplayer adaptation of the "Exploding Kittens" card game, playable on mobile devices. Players take turns drawing cards and using action cards to survive; the last player alive wins.
- **Target Users:** Casual mobile gamers (2–5 players per session); no age-gating required beyond app store defaults.
- **Core Value:** Fast, asynchronous-friendly card gameplay with real-time multiplayer over WebSockets, built around a "Russian Roulette" tension loop — survive the Exploding Kitten or get eliminated.
- **Platform:** Mobile (Flutter) — iOS & Android, portrait mode only.

---

## 2. User Roles & Permissions

| Role   | Description                        | Key Capabilities                                               |
|--------|------------------------------------|----------------------------------------------------------------|
| Host   | Player who created the lobby       | Start the match, kick players, set game settings              |
| Player | Any participant in a game session  | Join lobby, play cards, draw, target opponents, chat/emotes   |

> There is no persistent user account system required. Identity is managed via session tokens stored locally on device. A display name is set at app launch.

---

## 3. Core Features

### 3.1 Identity & Session Management

- On first launch, prompt user to set a **display name**.
- Generate and store a **unique session token** locally on the device (persists across app restarts).
- Session token is used to rejoin an in-progress game after disconnection.
- No email/password authentication required in v1.

### 3.2 Lobby System

- **Create Lobby:** Host creates a room with a shareable **Room Code** (4–6 alphanumeric characters).
- **Join Lobby:** Players enter a Room Code to join. Support 2–5 players per lobby.
- **Lobby Waiting Room:** Shows connected players, their display names, and ready status. Host sees a "Start Game" button (enabled when ≥ 2 players are present).
- **Kick Player:** Host can remove a player from the lobby before the game starts.
- **Leave Lobby:** Any player can leave; if the host leaves, the lobby is disbanded.

### 3.3 Game Initialization (Server-Side)

When the host starts the match, the server executes:
1. Remove all Exploding Kitten and Defuse cards from the base deck.
2. Deal exactly 4 random cards to each player's hand.
3. Add 1 Defuse card to each player's hand (5 cards total per player at start).
4. Insert `(playerCount - 1)` Exploding Kitten cards into the deck.
5. Insert all remaining Defuse cards into the deck.
6. Apply a Fisher-Yates (cryptographic) shuffle to the deck.
7. Randomly assign the first `currentPlayerIndex`.
8. Broadcast initial `STATE_UPDATE` to all clients.

### 3.4 Core Game Loop (Turn State Machine)

Each turn has three sequential phases managed by the server:

**Phase 1 — Action Phase**
- Active player may play any number of valid cards from their hand.
- Each card played is moved to the `discardPile` and its effect is triggered.
- Playing zero cards is valid.

**Phase 2 — Draw Phase**
- Active player requests to draw the top card of the deck.
- Bypassed automatically if an Attack or Skip card was played.

**Phase 3 — Resolution Phase**
- **Safe Draw:** Drawn card goes to player's hand; turn passes to next player.
- **Explosion:** If drawn card is an Exploding Kitten, trigger Danger State (see §3.6).

### 3.5 Card Logic

#### Core Cards
| Card             | Effect                                                                                          |
|------------------|-------------------------------------------------------------------------------------------------|
| Exploding Kitten | Triggers Danger State. If undefused, player is eliminated; hand + kitten are purged.           |
| Defuse           | Cancels Danger State. Player must choose an index to re-insert the Kitten into the deck.       |

#### Action Cards
| Card           | Effect                                                                                                                |
|----------------|-----------------------------------------------------------------------------------------------------------------------|
| Attack         | End turn without drawing. Next player's `turnsLeft` += 2 (stacks if already under attack).                          |
| Skip           | End turn without drawing. Current player's `turnsLeft` -= 1.                                                         |
| See the Future | Privately returns the top 3 cards of the deck to the requesting client only. Deck is not altered.                    |
| Shuffle        | Randomizes the remaining draw deck (server-side).                                                                     |
| Favor          | Targets a player by ID. That player chooses 1 card from their hand to transfer to the active player.                 |
| Nope           | Asynchronous interrupt. Reverses the last played action. Nope-on-Nope toggles (Yup → Nope → Yup). See §3.7.         |

#### Combo Mechanics (Typeless Cat Cards)
| Combo              | Trigger              | Effect                                                                                       |
|--------------------|----------------------|----------------------------------------------------------------------------------------------|
| Pair               | 2 matching cat cards | Blindly steal 1 random card from a target opponent's hand.                                   |
| Three of a Kind    | 3 matching cat cards | Demand a specific card by name from a target; server transfers it if the target has it.      |
| Five Unique Cards  | 5 distinct cat cards | Choose any 1 card from the discard pile and add it to your hand.                             |

### 3.6 Danger State (Explosion Handling)

- Server halts the turn sequence and broadcasts `EVENT_EXPLOSION`.
- Client displays an explosion overlay with a prompt to play a Defuse card.
- If the player has a Defuse: they play it and enter the **Defuse Insert UI** (§4.3).
- If no Defuse is available: the player is marked `isAlive = false`, their hand is purged, the game continues.
- Win condition: last player with `isAlive = true` wins.

### 3.7 Nope Interruption System

- When any action card is played, the server broadcasts `EVENT_NOPE_WINDOW { durationMs: 5000 }`.
- Any eligible player may play a Nope card during this 5-second window.
- Each Nope played resets the 5-second timer.
- Multiple Nopes toggle the resolution state: odd count = Noped (cancelled), even count = Yup (executed).
- When the timer reaches 0, the server executes the final resolution state.
- Exploding Kitten draws and Defuse plays are NOT nopeable.

### 3.8 Reconnection & Disconnection Handling

- Each player's session token is registered server-side at game start.
- On disconnect: player's `isAlive` state is preserved; they remain in the game.
- On reconnect with valid session token: server pushes immediate `STATE_UPDATE` to restore the client's full view.
- If a disconnected player's turn timer expires: server auto-draws a card on their behalf to prevent game stalling.
- If a player does not reconnect within a configurable timeout (e.g., 2 full rounds), they may be auto-eliminated.

### 3.9 Game End

- When only 1 player remains `isAlive = true`, the server broadcasts a game-over event.
- Display: winner name, final player order (1st, 2nd… eliminated), option to rematch or return to lobby.

---

## 4. Screen Inventory

| # | Screen Name          | Role    | Purpose                                                              |
|---|----------------------|---------|----------------------------------------------------------------------|
| 1 | Splash / Name Setup  | All     | First launch: set display name, generate session token              |
| 2 | Main Menu            | All     | Create or join a game lobby                                          |
| 3 | Create Lobby         | Host    | Configure and create a room, get shareable Room Code                |
| 4 | Join Lobby           | Player  | Enter Room Code to join an existing lobby                           |
| 5 | Lobby Waiting Room   | All     | See connected players; host can kick and start the game             |
| 6 | Game Screen          | All     | Main gameplay: hand, deck, discard pile, opponent info, action feed |
| 7 | Defuse Insert Overlay| Player  | Drag-to-position UI for re-inserting Exploding Kitten after Defuse  |
| 8 | Card Inspect Overlay | All     | Long-press zoom view of any card                                     |
| 9 | Favor Target Screen  | Player  | Overlay for the Favor target to choose which card to give away      |
| 10| Game Over Screen     | All     | Show winner, elimination order, rematch or exit options             |
| 11| Settings Screen      | All     | Display name edit, haptics toggle, sound toggle                      |

---

## 5. Navigation Flow

```
[Splash / Name Setup] → Main Menu
  Main Menu → Create Lobby → Lobby Waiting Room → Game Screen
  Main Menu → Join Lobby  → Lobby Waiting Room → Game Screen
  Game Screen → Defuse Insert Overlay (on explosion + defuse played)
  Game Screen → Favor Target Screen (when Favor targets this player)
  Game Screen → Card Inspect Overlay (on long-press)
  Game Screen → Game Over Screen (on game end)
  Game Over Screen → Lobby Waiting Room (rematch) | Main Menu (exit)
  Main Menu → Settings Screen
```

---

## 6. Business Rules

1. The server is the sole authority on game state. Clients are "dumb" renderers — they only display what the server sends.
2. The server must **never** transmit the full draw deck array or opponent hand contents to any client.
3. Clients receive: their own full hand, the top card of the discard pile, and integer counts for the deck and opponent hands.
4. A minimum of 2 players and a maximum of 5 players are required to start a game.
5. The host must have at least 2 players in the lobby before the "Start Game" button is enabled.
6. Attack cards stack: if a player under an Attack plays their own Attack, the next player receives the accumulated total (e.g., 2 + 2 = 4 turns).
7. The See the Future card reveals data only to the requesting player — no broadcast to others.
8. The Defuse Insert index must be a valid integer within `[0, currentDeckLength]`. The server rejects out-of-range values.
9. Nope cards cannot be played on: Exploding Kitten draws, Defuse plays, Combo steals.
10. If a demanded card (Three of a Kind combo) is not in the target's hand, the server rejects the action and the cards are returned to the player's hand.
11. A player's turn timer must be defined server-side. Inactivity auto-draws to prevent stalling.
12. The discard pile is visible to all players (top card + count). Players may not browse the full discard pile unless they use the Five Unique Cards combo.

---

## 7. WebSocket Event Contract

### Client → Server
| Event               | Payload                                              |
|---------------------|------------------------------------------------------|
| `REQ_PLAY_CARD`     | `{ cardId: String, targetId?: String }`              |
| `REQ_DRAW`          | `{}`                                                 |
| `REQ_DEFUSE_INSERT` | `{ insertIndex: Integer }`                           |
| `REQ_JOIN_LOBBY`    | `{ roomCode: String, sessionToken: String, displayName: String }` |
| `REQ_RECONNECT`     | `{ sessionToken: String }`                           |
| `REQ_FAVOR_GIVE`    | `{ cardId: String }` (sent by target player)         |

### Server → Client
| Event               | Payload                                                                         |
|---------------------|---------------------------------------------------------------------------------|
| `STATE_UPDATE`      | `{ activePlayer: String, discardTop: String, myHand: Array, opponentCounts: Object, deckCount: Integer, turnsLeft: Integer }` |
| `EVENT_ACTION_LOG`  | `{ message: String }`                                                           |
| `EVENT_NOPE_WINDOW` | `{ durationMs: Integer, cardPlayed: String, playedBy: String }`                |
| `EVENT_EXPLOSION`   | `{ playerId: String }`                                                          |
| `EVENT_GAME_OVER`   | `{ winnerId: String, finalRanking: Array }`                                     |
| `EVENT_SEE_FUTURE`  | `{ top3: Array }` (private — sent only to requesting client)                   |
| `EVENT_FAVOR_REQUEST`| `{ requesterId: String }` (sent only to target player)                        |

---

## 8. API Requirements (HTTP — Lobby & Pre-Game)

- **Session:** Generate session token, validate session token
- **Lobby:** Create lobby (returns Room Code), join lobby, leave lobby, kick player, list players in lobby
- **Game Control:** Start game (host only), request rematch
- **Settings:** Update display name

> All in-game actions (card plays, draws, etc.) are handled exclusively via WebSocket. HTTP is for lobby management only.

---

## 9. Out of Scope (v1)

- User accounts, leaderboards, or persistent stats
- In-app purchases or cosmetics
- Spectator mode
- AI/bot opponents
- Chat or voice during gameplay (Action Feed log is sufficient)
- Tablet or landscape layout
- Push notifications for async gameplay
