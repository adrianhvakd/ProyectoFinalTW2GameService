export enum OperationType {
  SUM = 'SUM',
  SUB = 'SUB',
  MUL = 'MUL',
  DIV = 'DIV',
}

export interface Problem {
  num1: number;
  num2: number;
  answer: number;
  operation: OperationType;
  display: string;
}

const LEVEL_CONFIG = [
  { operation: OperationType.SUM, min: 1, max: 10, description: 'Sumas básicas' },
  { operation: OperationType.SUM, min: 10, max: 100, description: 'Sumas medianas' },
  { operation: OperationType.SUB, min: 10, max: 100, description: 'Restas' },
  { operation: OperationType.MUL, min: 5, max: 15, description: 'Multiplicaciones' },
  { operation: OperationType.DIV, min: 2, max: 20, description: 'Divisiones complejas' },
];

export class ProblemGenerator {
  static generate(level: number): Problem {
    const config = LEVEL_CONFIG[Math.min(level - 1, LEVEL_CONFIG.length - 1)];
    const { operation, min, max } = config;

    let num1: number, num2: number, answer: number;

    switch (operation) {
      case OperationType.SUM:
        num1 = Math.floor(Math.random() * (max - min + 1)) + min;
        num2 = Math.floor(Math.random() * (max - min + 1)) + min;
        answer = num1 + num2;
        break;
      case OperationType.SUB:
        num1 = Math.floor(Math.random() * (max - min + 1)) + min;
        num2 = Math.floor(Math.random() * num1) + 1;
        answer = num1 - num2;
        break;
      case OperationType.MUL:
        num1 = Math.floor(Math.random() * (max - min + 1)) + min;
        num2 = Math.floor(Math.random() * (max - min + 1)) + min;
        answer = num1 * num2;
        break;
      case OperationType.DIV:
        num2 = Math.floor(Math.random() * (max - min + 1)) + min;
        answer = Math.floor(Math.random() * (max - min + 1)) + min;
        num1 = num2 * answer;
        break;
    }

    const symbols: Record<OperationType, string> = {
      [OperationType.SUM]: '+',
      [OperationType.SUB]: '-',
      [OperationType.MUL]: '×',
      [OperationType.DIV]: '÷',
    };

    return {
      num1,
      num2,
      answer,
      operation,
      display: `${num1} ${symbols[operation]} ${num2}`,
    };
  }
}
