import { Server, Socket } from 'socket.io';
import { GameService } from '../services/game.service';

export class GameController {
  private gameService: GameService;
  private io: Server | null = null;

  constructor() {
    this.gameService = new GameService();
  }

  setIO(io: Server) {
    this.io = io;
    this.setupSocketHandlers(io);
  }

  private setupSocketHandlers(io: Server) {
    io.on('connection', (socket: Socket) => {
      console.log('Cliente conectado:', socket.id);

      socket.on('createRoom', (data: { playerId: string; playerName: string }) => {
        const { playerId, playerName } = data;
        const { roomCode, player } = this.gameService.createRoom(playerId, playerName);
        socket.join(roomCode);
        const room = this.gameService.getRoom(roomCode);
        const players = Array.from(room!.players.values()).map(p => ({
          id: p.id,
          username: p.username,
          color: p.color,
          lives: p.lives,
        }));

        socket.emit('roomReady', {
          roomCode,
          playerId: player.id,
          color: player.color,
          players,
          isHost: true,
          gameStarted: false,
        });
        console.log(`Sala ${roomCode} creada por ${playerName}`);
      });

      socket.on('joinRoom', (data: { roomCode: string; playerId: string; playerName: string }) => {
        const { roomCode, playerId, playerName } = data;
        const player = this.gameService.joinRoom(roomCode, playerId, playerName);

        if (!player) {
          socket.emit('roomError', { message: 'No se puede unir a la sala' });
          return;
        }

        socket.join(roomCode);
        const room = this.gameService.getRoom(roomCode);
        const players = Array.from(room!.players.values()).map(p => ({
          id: p.id,
          username: p.username,
          color: p.color,
          lives: p.lives,
        }));

        io.to(roomCode).emit('playerJoined', { players });
        
        socket.emit('roomReady', {
          roomCode,
          playerId: player.id,
          color: player.color,
          players,
          isHost: room!.hostId === playerId,
          gameStarted: room!.gameOver === false && room!.currentTurnIndex >= 0,
        });
        console.log(`${playerName} se unió a ${roomCode}`);
      });

      socket.on('getRoomState', (data: { roomCode: string; playerId: string }) => {
        const { roomCode, playerId } = data;
        const room = this.gameService.getRoom(roomCode);
        if (!room) {
          socket.emit('roomError', { message: 'Sala no encontrada' });
          return;
        }

        const players = Array.from(room.players.values()).map(p => ({
          id: p.id,
          username: p.username,
          color: p.color,
          lives: p.lives,
        }));

        socket.emit('roomState', {
          roomCode,
          players,
          isHost: room.hostId === playerId,
          gameStarted: !room.gameOver && room.currentTurnIndex >= 0,
        });
        console.log(`Estado de sala ${roomCode} enviado a ${playerId}`);
      });

      socket.on('submitAnswer', (data: { roomCode: string; playerId: string; answer: string }) => {
        const { roomCode, playerId, answer } = data;
        const room = this.gameService.getRoom(roomCode);
        if (!room || room.gameOver) return;

        const arr = Array.from(room.players.values());
        const current = arr[room.currentTurnIndex];
        if (current?.id !== playerId) {
          socket.emit('answerRejected', { message: 'No es tu turno' });
          return;
        }

        const parsed = parseInt(answer, 10);
        if (isNaN(parsed)) {
          socket.emit('answerRejected', { message: 'Respuesta inválida' });
          return;
        }

        if (parsed === room.currentProblem.answer) {
          this.gameService.handleCorrectAnswer(roomCode, playerId, io);
        } else {
          this.gameService.handleWrongAnswer(roomCode, playerId, io);
        }
      });

      socket.on('startGame', (data: { roomCode: string }) => {
        const { roomCode } = data;
        const room = this.gameService.getRoom(roomCode);
        if (!room) return;

        if (room.allPlayers.length < 2) {
          socket.emit('roomError', { message: 'Se necesitan al menos 2 jugadores' });
          return;
        }

        room.gameOver = false;
        room.currentTurnIndex = -1;
        room.currentLevel = 1;

        for (const player of room.allPlayers) {
          player.lives = 3; // MAX_LIVES
        }

        room.players.clear();
        for (const player of room.allPlayers) {
          room.players.set(player.id, player);
        }

        io.to(roomCode).emit('gameStarted');
        console.log(`Juego iniciado en sala ${roomCode}`);
        this.gameService.startTurn(roomCode, io);
      });

      socket.on('playAgain', (data: { roomCode: string; playerId: string }) => {
        const { roomCode, playerId } = data;
        const room = this.gameService.getRoom(roomCode);
        if (!room) return;

        room.playAgainVotes.set(playerId, true);
        const arr = Array.from(room.players.values());
        const votesNeeded = Math.max(2, Math.ceil(arr.length / 2));
        const votes = room.playAgainVotes.size;

        io.to(roomCode).emit('playAgainVote', { votes, votesNeeded });

        if (votes >= votesNeeded) {
          console.log(`[playAgain] Votos suficientes, reseteando juego en sala ${roomCode}`);
          this.gameService.resetGame(roomCode, io);
        }
      });

      socket.on('leaveRoom', (data: { roomCode: string }) => {
        const { roomCode } = data;
        const room = this.gameService.getRoom(roomCode);
        if (room) {
          const playerId = [...room.players.values()].find(p => p.socketId === socket.id)?.id;
          if (playerId) {
            this.gameService.removePlayerFromRoom(roomCode, playerId);
            const updatedRoom = this.gameService.getRoom(roomCode);
            if (updatedRoom) {
              const players = [...updatedRoom.players.values()].map(p => ({
                id: p.id,
                username: p.username,
                color: p.color,
                lives: p.lives,
              }));
              io.to(roomCode).emit('playerJoined', { players });
            }
          }
        }
        io.to(roomCode).emit('playerLeftRoom');
        this.gameService.removeRoom(roomCode);
      });

      socket.on('disconnect', () => {
        console.log('Cliente desconectado:', socket.id);
        
        for (const [roomCode, room] of this.gameService.getRooms()) {
          const playerId = [...room.players.values()].find(p => p.socketId === socket.id)?.id;
          if (playerId) {
            console.log(`Jugador ${playerId} se desconectó de la sala ${roomCode}`);
            this.gameService.removePlayerFromRoom(roomCode, playerId);
            
            const updatedRoom = this.gameService.getRoom(roomCode);
            if (updatedRoom) {
              const players = [...updatedRoom.players.values()].map(p => ({
                id: p.id,
                username: p.username,
                color: p.color,
                lives: p.lives,
              }));
              io.to(roomCode).emit('playerJoined', { players });
              
              if (updatedRoom.players.size < 2) {
                io.to(roomCode).emit('notEnoughPlayers');
              }
            }
            break;
          }
        }
      });
    });
  }
}
