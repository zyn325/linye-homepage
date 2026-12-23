import { beijingDay } from '../../shared/activity';
import { immediateWinningMoves } from './ai';
import { emptyGame, placeMove, winningPath, type GameState, type Move } from './rules';
import { positions } from './positions';

export const puzzleCount = positions.length;

export function todayNumber(now = Date.now()) {
  return beijingDay(now) % puzzleCount + 1;
}

export function challenge(number: number) {
  let board = emptyGame();
  for (const token of positions[number - 1].split(' ')) {
    const [x, y] = token.slice(0, -1).split(',').map(Number);
    const orientation = token.endsWith('/') ? '/' : '\\';
    board = placeMove(board, { x, y, orientation, side: board.turn });
  }
  return { number, board };
}

export function attempt(board: GameState, move: Move) {
  const after = placeMove(board, move);
  if (after.outcome?.winner === 'red') return { kind: 'win', state: after } as const;
  if (after.outcome?.winner === 'blue') {
    const redPath = winningPath(after.moves, 'red');
    if (redPath) return { kind: 'both', state: after, redPath } as const;
    return { kind: 'loss', state: after } as const;
  }
  if (!after.outcome) {
    const [reply] = immediateWinningMoves(after.moves, 'blue');
    if (reply) return { kind: 'counter', state: placeMove(after, reply), reply } as const;
  }
  return { kind: 'miss', state: after } as const;
}
