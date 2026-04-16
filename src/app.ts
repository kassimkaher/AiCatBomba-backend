import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorMiddleware } from './middleware/error.middleware';
import { sessionRouter } from './modules/session/session.controller';
import { lobbyRouter } from './modules/lobby/lobby.controller';

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.use('/api/session', sessionRouter);
app.use('/api/lobby', lobbyRouter);

app.use(errorMiddleware);

export { app };
