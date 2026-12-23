import { beijingDay } from '../../shared/activity';
import { immediateWinningMoves } from './ai';
import { emptyGame, placeMove, winningPath, type GameState, type Move } from './rules';
import { positions } from './positions';

export const puzzleCount = positions.length;
export const rankedAttempts = 3;
export interface PuzzleStatus { mistakes: number; hinted: boolean }

export function practiceOnly(status?: PuzzleStatus) {
  return !!status && (status.hinted || status.mistakes >= rankedAttempts);
}

export function todayNumber(now = Date.now()) {
  // Keep the existing December 23 puzzle when extending the rotation.
  const offset = beijingDay(now) - beijingDay(Date.parse('2026-12-23T00:00:00+08:00')) + 62;
  return ((offset % puzzleCount) + puzzleCount) % puzzleCount + 1;
}

export function challenge(number: number) {
  let board = emptyGame();
  const position = positions[number - 1];
  for (let i = 0; i < position.length; i += 2) {
    const column = position[i].toUpperCase();
    const x = column.charCodeAt(0) - 64;
    const y = parseInt(position[i + 1], 16);
    const orientation = position[i] === column ? '/' : '\\';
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
