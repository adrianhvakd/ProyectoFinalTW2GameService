import { Server, Socket } from 'socket.io';
import { ProblemGenerator, Problem } from '../services/problem.service';

const STATS_URL = process.env.STATS_URL || 'http://localhost:3003';

interface Player {
  id: string;
  socketId: string;
  lives: number;
  color: string;
  username: string;
}

interface GameRoom {
  players: Map<string, Player>;
  allPlayers: Player[];
  hostId: string;
  currentTurnIndex: number;
  timer: number;
  currentAnswer: string;
  timerInterval: NodeJS.Timeout | null;
  currentProblem: Problem;
  playAgainVotes: Map<string, boolean>;
  gameOver: boolean;
  currentLevel: number;
  correctAnswerCount: number;
}

const PLAYER_COLORS = ['azul', 'rojo', 'amarillo', 'verde'];
const MAX_LIVES = 3;
const TURN_TIMER = 10;

export class GameService {
  private rooms: Map<string, GameRoom> = new Map();

  generateRoomCode(): string {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  createRoom(hostId: string, hostName: string): { roomCode: string; player: Player } {
    let code = this.generateRoomCode();
    while (this.rooms.has(code)) code = this.generateRoomCode();

    const player: Player = { id: hostId, socketId: '', lives: MAX_LIVES, color: PLAYER_COLORS[0], username: hostName };
    const room: GameRoom = {
      players: new Map([[hostId, player]]),
      allPlayers: [player],
      hostId,
      currentTurnIndex: -1,
      timer: TURN_TIMER,
      currentAnswer: '',
      timerInterval: null,
      currentProblem: ProblemGenerator.generate(1),
      playAgainVotes: new Map(),
      gameOver: false,
      currentLevel: 1,
      correctAnswerCount: 0,
    };

    this.rooms.set(code, room);
    return { roomCode: code, player };
  }

  joinRoom(roomCode: string, playerId: string, playerName: string): Player | null {
    const room = this.rooms.get(roomCode);
    if (!room) return null;
    if (room.players.size >= 4) return null;
    if (room.players.has(playerId)) return null;

    const colorIndex = room.players.size % PLAYER_COLORS.length;
    const player: Player = { id: playerId, socketId: '', lives: MAX_LIVES, color: PLAYER_COLORS[colorIndex], username: playerName };
    room.players.set(playerId, player);
    room.allPlayers.push(player);
    return player;
  }

  startTurn(roomCode: string, io: Server): void {
    const room = this.rooms.get(roomCode);
    if (!room || room.gameOver) return;

    const arr = Array.from(room.players.values());
    if (arr.length < 2) return;

    room.currentTurnIndex = (room.currentTurnIndex + 1) % arr.length;
    const current = arr[room.currentTurnIndex];
    room.currentAnswer = room.currentProblem.answer.toString();
    room.timer = TURN_TIMER;

    io.to(roomCode).emit('turnStart', {
      playerId: current.id,
      problem: room.currentProblem,
      timer: room.timer,
      currentLevel: room.currentLevel,
    });

    if (room.timerInterval) clearInterval(room.timerInterval);

    room.timerInterval = setInterval(() => {
      room.timer--;
      io.to(roomCode).emit('timerUpdate', { timer: room.timer });

      if (room.timer <= 0) {
        clearInterval(room.timerInterval!);
        room.timerInterval = null;
        this.handleWrongAnswer(roomCode, current.id, io);
      }
    }, 1000);
  }

  handleWrongAnswer(roomCode: string, playerId: string, io: Server): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    const player = room.players.get(playerId);
    if (!player) return;

    player.lives--;
    io.to(roomCode).emit('playerLostLife', { playerId, lives: player.lives });

    if (player.lives <= 0) {
      io.to(roomCode).emit('playerEliminated', { playerId });

      const remaining = Array.from(room.players.values()).filter(p => p.lives > 0);

      const playersData = room.allPlayers.map(p => ({
        id: p.id,
        username: p.username,
        color: p.color,
        lives: p.lives,
      }));
      io.to(roomCode).emit('playerJoined', { players: playersData });

      if (remaining.length <= 1) {
        this.endGame(roomCode, io);
        return;
      }

      room.currentProblem = ProblemGenerator.generate(room.currentLevel);
      this.startTurn(roomCode, io);
    } else {
      room.currentProblem = ProblemGenerator.generate(room.currentLevel);
      this.startTurn(roomCode, io);
    }
  }

  handleCorrectAnswer(roomCode: string, playerId: string, io: Server): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    const arr = Array.from(room.players.values());
    const current = arr[room.currentTurnIndex];
    if (current?.id !== playerId) return;

    room.correctAnswerCount++;

    const ANSWERS_FOR_LEVEL_UP = 5;
    const shouldLevelUp = room.correctAnswerCount % ANSWERS_FOR_LEVEL_UP === 0;
    const levelBefore = room.currentLevel;

    if (shouldLevelUp && room.currentLevel < 5) {
      room.currentLevel = Math.min(room.currentLevel + 1, 5);
      console.log(`[Level Up] Sala ${roomCode}: Nivel subió de ${levelBefore} a ${room.currentLevel} (${room.correctAnswerCount} aciertos)`);
    }

    room.currentProblem = ProblemGenerator.generate(room.currentLevel);
    io.to(roomCode).emit('correctAnswer', { playerId, level: room.currentLevel, levelChanged: shouldLevelUp && levelBefore < room.currentLevel });
    this.startTurn(roomCode, io);
  }

  endGame(roomCode: string, io: Server): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    if (room.timerInterval) {
      clearInterval(room.timerInterval);
      room.timerInterval = null;
    }
    room.gameOver = true;

    const remaining = Array.from(room.players.values()).filter(p => p.lives > 0);
    const winner = remaining.length > 0 ? remaining[0] : null;
    
    const playersData = room.allPlayers.map(p => ({
      id: p.id,
      username: p.username,
      color: p.color,
      lives: p.lives,
    }));
    const playerIds = room.allPlayers.map(p => p.id);

    io.to(roomCode).emit('gameOver', {
      winnerId: winner?.id || null,
      winnerUsername: winner?.username || null,
      roomCode,
      playerIds,
      maxLevel: room.currentLevel,
      players: playersData,
    });

    this.saveGameStats(roomCode, playerIds, winner?.id || '', winner?.username || '', room.currentLevel, playersData);
  }

  private async saveGameStats(
    roomCode: string, 
    playerIds: string[], 
    winnerId: string, 
    winnerUsername: string, 
    maxLevel: number,
    playersData?: { id: string; username: string; color: string; lives: number }[]
  ): Promise<void> {
    const playersWithResult = playersData?.map(p => ({
      id: p.id,
      username: p.username,
      won: p.id === winnerId,
    })) || [];
    
    try {
      await fetch(`${STATS_URL}/api/stats/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          roomCode, 
          playerIds, 
          winnerId, 
          winnerUsername, 
          maxLevel,
          players: playersWithResult,
        }),
      });
    } catch (error) {
      console.error('Error saving game stats:', error);
    }
  }

  getRoom(roomCode: string): GameRoom | undefined {
    return this.rooms.get(roomCode);
  }

  getRooms(): Map<string, GameRoom> {
    return this.rooms;
  }

  removePlayerFromRoom(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (room) {
      room.players.delete(playerId);
      if (room.players.size === 0) {
        this.removeRoom(roomCode);
      }
    }
  }

  removeRoom(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (room?.timerInterval) clearInterval(room.timerInterval);
    this.rooms.delete(roomCode);
  }

  resetGame(roomCode: string, io: Server): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    console.log(`[resetGame] Iniciando reset para sala ${roomCode}`);

    room.playAgainVotes.clear();
    room.currentTurnIndex = -1;
    room.timer = TURN_TIMER;
    room.currentAnswer = '';
    room.gameOver = false;
    room.currentLevel = 1;
    room.correctAnswerCount = 0;

    console.log(`[resetGame] allPlayers antes:`, room.allPlayers.map(p => ({ id: p.id, lives: p.lives })));

    for (const p of room.allPlayers) {
      p.lives = MAX_LIVES;
    }

    room.players.clear();
    for (const p of room.allPlayers) {
      room.players.set(p.id, p);
    }

    console.log(`[resetGame] allPlayers después:`, room.allPlayers.map(p => ({ id: p.id, lives: p.lives })));
    console.log(`[resetGame] players después:`, Array.from(room.players.values()).map(p => ({ id: p.id, lives: p.lives })));

    room.currentProblem = ProblemGenerator.generate(room.currentLevel);

    const playersData = room.allPlayers.map(p => ({
      id: p.id,
      username: p.username,
      color: p.color,
      lives: p.lives,
    }));

    console.log(`[resetGame] Enviando gameRestarted con ${playersData.length} jugadores:`, playersData);

    io.to(roomCode).emit('gameRestarted', { players: playersData });

    this.startTurn(roomCode, io);
  }
}
