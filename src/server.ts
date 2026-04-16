import './config/env';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { app } from './app';
import { env } from './config/env';
import { prisma } from './config/database';
import { setupGameGateway } from './modules/game/game.gateway';

const httpServer = http.createServer(app);

export const io = new SocketIOServer(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
});

// Authenticate socket connections
io.use(async (socket, next) => {
  const token = socket.handshake.query.token as string | undefined;
  if (!token) return next(new Error('Missing session token'));

  const session = await prisma.session.findUnique({ where: { token } });
  if (!session) return next(new Error('Invalid session token'));

  socket.data.session = session;
  next();
});

setupGameGateway(io);

httpServer.listen(env.PORT, () => {
  console.log(`CatBomba server running on port ${env.PORT}`);
});

process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
