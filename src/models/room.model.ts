import 'reflect-metadata';
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

export enum OperationType {
  SUM = 'SUM',
  SUB = 'SUB',
  MUL = 'MUL',
  DIV = 'DIV',
}

@Entity('rooms')
export class Room {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  roomCode!: string;

  @Column({ type: 'simple-array' })
  playerIds!: string[];

  @Column({ default: 0 })
  currentLevel!: number;

  @Column({ default: false })
  isActive!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}
