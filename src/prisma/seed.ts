import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Seed test sessions
  await prisma.session.upsert({
    where: { token: 'tok_aaa111' },
    update: {},
    create: { id: 'p_001', token: 'tok_aaa111', displayName: 'Ali Hassan' },
  });
  await prisma.session.upsert({
    where: { token: 'tok_bbb222' },
    update: {},
    create: { id: 'p_002', token: 'tok_bbb222', displayName: 'Sara Ahmed' },
  });
  await prisma.session.upsert({
    where: { token: 'tok_ccc333' },
    update: {},
    create: { id: 'p_003', token: 'tok_ccc333', displayName: 'Omar Khalid' },
  });

  // Seed sample lobby
  const lobby = await prisma.lobby.upsert({
    where: { roomCode: 'SEED01' },
    update: {},
    create: {
      roomCode: 'SEED01',
      hostToken: 'tok_aaa111',
      maxPlayers: 4,
      status: 'WAITING',
    },
  });

  await prisma.lobbyPlayer.upsert({
    where: { lobbyId_sessionId: { lobbyId: lobby.id, sessionId: 'p_001' } },
    update: {},
    create: { lobbyId: lobby.id, sessionId: 'p_001' },
  });

  console.log('Seed complete.');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
