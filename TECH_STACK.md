# Technology Stack — CatBomba

## Database
- **Engine:** PostgreSQL 16
- **ORM:** Prisma 5

## Backend
- **Framework:** Node.js + Express
- **Language:** TypeScript
- **Real-time:** Socket.io (WebSocket — mandatory per PRD)
- **Key Packages:**
  ```
  node:                    20.x LTS
  express:                 ^4.18.3
  typescript:              ^5.6.3
  @prisma/client:          ^5.22.0
  prisma:                  ^5.22.0
  socket.io:               ^4.8.1
  zod:                     ^3.23.8
  jsonwebtoken:            ^9.0.2
  uuid:                    ^10.0.0
  dotenv:                  ^16.4.5
  cors:                    ^2.8.5
  helmet:                  ^8.0.0
  ts-node:                 ^10.9.2
  @types/express:          ^4.17.21
  @types/jsonwebtoken:     ^9.0.7
  @types/node:             ^22.0.0
  ```

## Web Dashboard
- **Skipped** — mobile-only product.

## Mobile
- **Framework:** Flutter 3.x (Dart 3.x)
- **State Management:** Riverpod 2
- **Key Packages:**
  ```
  flutter_riverpod:        ^2.5.1
  riverpod_annotation:     ^2.3.5
  socket_io_client:        ^2.0.3+1
  go_router:               ^14.6.0
  shared_preferences:      ^2.3.3
  flutter_animate:         ^4.5.0
  vibration:               ^2.0.0
  audioplayers:            ^6.0.0
  uuid:                    ^4.4.2
  ```

## Shared
- **API Protocol:** REST (HTTP) for lobby management; WebSocket (Socket.io) for all in-game events
- **Auth:** Session tokens (UUID v4, stored in SharedPreferences on device + validated server-side via Redis or PostgreSQL table)
- **Monorepo:** Yes — `backend/` and `mobile/` under project root
