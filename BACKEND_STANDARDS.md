# CatBomba Backend — Engineering Standards

## Project Structure

```
backend/
├── src/
│   ├── config/
│   │   ├── env.ts              (process.env validation with zod)
│   │   └── database.ts         (Prisma client singleton)
│   ├── middleware/
│   │   ├── auth.middleware.ts  (validate X-Session-Token header)
│   │   └── error.middleware.ts (global error handler)
│   ├── modules/
│   │   ├── session/
│   │   │   ├── session.controller.ts
│   │   │   ├── session.service.ts
│   │   │   └── session.repository.ts
│   │   ├── lobby/
│   │   │   ├── lobby.controller.ts
│   │   │   ├── lobby.service.ts
│   │   │   └── lobby.repository.ts
│   │   └── game/
│   │       ├── game.gateway.ts          (Socket.io handlers — REQ_* events)
│   │       ├── game.service.ts          (orchestrates state + broadcasts)
│   │       ├── game-state.ts            (in-memory GameState class)
│   │       ├── game-state-store.ts      (Map<roomCode, GameState> singleton)
│   │       ├── deck.utils.ts            (Fisher-Yates shuffle, deck init)
│   │       └── card-logic/
│   │           ├── index.ts             (dispatch to card handlers)
│   │           ├── attack.handler.ts
│   │           ├── skip.handler.ts
│   │           ├── see-the-future.handler.ts
│   │           ├── shuffle.handler.ts
│   │           ├── favor.handler.ts
│   │           ├── nope.handler.ts
│   │           ├── combo.handler.ts     (pair, 3-of-a-kind, 5-unique)
│   │           └── defuse.handler.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── types/
│   │   ├── game.types.ts        (CardType enum, GamePhase, GameState interface)
│   │   └── socket.types.ts      (typed socket event interfaces)
│   ├── app.ts                   (Express app setup, routes)
│   └── server.ts                (HTTP + Socket.io server bootstrap)
├── prisma/
│   └── migrations/
├── package.json
├── tsconfig.json
└── .env
```

## Dependencies (pinned)

```json
{
  "dependencies": {
    "express": "^4.18.3",
    "@prisma/client": "^5.22.0",
    "socket.io": "^4.8.1",
    "zod": "^3.23.8",
    "jsonwebtoken": "^9.0.2",
    "uuid": "^10.0.0",
    "dotenv": "^16.4.5",
    "cors": "^2.8.5",
    "helmet": "^8.0.0"
  },
  "devDependencies": {
    "typescript": "^5.6.3",
    "prisma": "^5.22.0",
    "ts-node": "^10.9.2",
    "ts-node-dev": "^2.0.0",
    "@types/express": "^4.17.21",
    "@types/node": "^22.0.0",
    "@types/cors": "^2.8.17",
    "@types/uuid": "^10.0.0"
  }
}
```

## API Response Format

ALL HTTP responses must follow this format:
```typescript
// Success
{ status: 'success', data: T, message?: string }
// Error
{ status: 'error', message: string, code: string }
```

## Error Handling Pattern

```typescript
// In controller
try {
  const result = await service.doSomething();
  res.json({ status: 'success', data: result });
} catch (err) {
  next(err); // forwarded to error.middleware.ts
}

// error.middleware.ts
app.use((err, req, res, next) => {
  const status = err.statusCode || 500;
  res.status(status).json({ status: 'error', message: err.message, code: err.code || 'INTERNAL_ERROR' });
});
```

## Socket Error Pattern

```typescript
// In game.gateway.ts handlers
socket.on('REQ_PLAY_CARD', (payload) => {
  try {
    // validate + execute
  } catch (err) {
    socket.emit('EVENT_ERROR', { code: err.code, message: err.message });
  }
});
```

## In-Memory Game State

```typescript
// game-state.ts
class GameState {
  roomCode: string;
  deck: Card[];          // NEVER sent to clients
  discardPile: Card[];
  players: Map<string, PlayerState>; // playerId → { hand, turnsLeft, isAlive, socketId }
  currentPlayerIndex: number;
  phase: 'action' | 'draw' | 'danger';
  nopeStack: Card[];
  nopeTimer: NodeJS.Timeout | null;
  dangerPlayerId: string | null;
}
```

## Database

- Use Prisma 5 with PostgreSQL 16
- `prisma.config.ts` at project root (Prisma 5 pattern) — datasource URL defined there, NOT in schema.prisma
- Run migrations: `npx prisma migrate dev`
- GameState (deck/hands) is **in-memory only** — only final game results are persisted

## Prisma Schema (Key Models)

```prisma
model Session {
  id          String   @id @default(uuid())
  token       String   @unique
  displayName String
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model Lobby {
  id         String      @id @default(uuid())
  roomCode   String      @unique
  hostToken  String
  status     LobbyStatus @default(WAITING)
  maxPlayers Int         @default(4)
  createdAt  DateTime    @default(now())
  players    LobbyPlayer[]
  game       Game?
}

enum LobbyStatus { WAITING IN_PROGRESS FINISHED }

model LobbyPlayer {
  id        String   @id @default(uuid())
  lobbyId   String
  lobby     Lobby    @relation(fields: [lobbyId], references: [id], onDelete: Cascade)
  sessionId String
  joinedAt  DateTime @default(now())
  @@unique([lobbyId, sessionId])
}

model Game {
  id        String     @id @default(uuid())
  lobbyId   String     @unique
  lobby     Lobby      @relation(fields: [lobbyId], references: [id])
  status    GameStatus @default(IN_PROGRESS)
  winnerId  String?
  startedAt DateTime   @default(now())
  endedAt   DateTime?
  players   GamePlayer[]
}

enum GameStatus { IN_PROGRESS FINISHED }

model GamePlayer {
  id           String    @id @default(uuid())
  gameId       String
  game         Game      @relation(fields: [gameId], references: [id])
  sessionId    String
  turnOrder    Int
  isAlive      Boolean   @default(true)
  finalRank    Int?
  eliminatedAt DateTime?
}
```

## Environment Variables

```env
DATABASE_URL=postgresql://user:pass@localhost:5432/catbomba
PORT=3000
NODE_ENV=development
TURN_TIMEOUT_MS=30000
NOPE_WINDOW_MS=5000
```

## Scripts

```json
"scripts": {
  "dev": "ts-node-dev --respawn src/server.ts",
  "build": "tsc",
  "start": "node dist/server.js",
  "db:migrate": "prisma migrate dev",
  "db:seed": "ts-node src/prisma/seed.ts",
  "db:studio": "prisma studio"
}
```
