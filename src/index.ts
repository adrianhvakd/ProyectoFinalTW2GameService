import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import { initGameDatabase } from './config/database';
import { GameController } from './controllers/game.controller';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

const PORT = process.env.GAME_PORT || 3002;

app.use(cors());
app.use(express.json());

const gameController = new GameController();
gameController.setIO(io);

app.get('/health', (req, res) => {
  res.json({ service: 'game', status: 'ok' });
});

const start = async () => {
  await initGameDatabase();
  httpServer.listen(PORT, () => {
    console.log(`🎮 Game Service running on port ${PORT}`);
  });
};

start();
