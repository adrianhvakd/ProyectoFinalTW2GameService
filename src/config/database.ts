import { DataSource } from 'typeorm';
import { Room } from '../models/room.model';
import dotenv from 'dotenv';

dotenv.config();

export const GameDataSource = new DataSource({
  type: 'mongodb',
  url: process.env.MONGODB_URI,
  database: process.env.MONGODB_GAME_DB || 'quickmath_game',
  synchronize: true,
  logging: false,
  entities: [Room],
});

export const initGameDatabase = async () => {
  try {
    await GameDataSource.initialize();
    console.log('🎮 Game Service DB connected');
  } catch (error) {
    console.error('Error connecting to Game DB:', error);
  }
};
