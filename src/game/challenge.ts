import { beijingDay } from '../../shared/activity';
import { emptyGame, placeMove, winningPath, reflect, DELTA, SOURCES, type Direction, type Orientation, type Move } from './rules';

export type Point = { x: number; y: number };
export const puzzleCount = 84;

export function todayNumber(now = Date.now()) {
  return beijingDay(now) % puzzleCount + 1;
}

// A return ray must reflect at the first red mirror where the outgoing ray went straight.
function returnPath(moves: Move[], path: Point[]) {
  const result = [SOURCES.blue];
  let direction: Direction = path.at(-2)!.y === 5 ? 1 : 2;
  while (result.length <= 13 * 13 * 4) {
    const [dx, dy] = DELTA[direction];
    const last = result.at(-1)!;
    const x = last.x + dx, y = last.y + dy;
    result.push({ x, y });
    if (x < 1 || y < 1 || x > 13 || y > 13) return result;
    const mirror = moves.find(move => move.x === x && move.y === y);
    if (mirror) direction = reflect(direction, mirror.orientation);
  }
  throw new Error('挑战光路形成闭环');
}

export function challenge(number: number) {
  const index = (number - 1) * 17 % puzzleCount;
  const vertical = index % 2 === 1;
  const bottom = [5, 3, 2, 1][Math.floor(index / 2) % 4];
  const high = [11, 12, 13][Math.floor(index / 8) % 3];
  const bend = index >= 24;
  const near = 11, far = 13;
  const point = (x: number, y: number) => vertical ? { x: 14 - y, y: 14 - x } : { x, y };
  let board = emptyGame();
  function put(x: number, y: number, orientation: Orientation) {
    board = placeMove(board, { ...point(x, y), orientation, side: board.turn });
  }
  let choices: Point[];
  let orientation: Orientation = '/';
  if (index < 48) {
    put(near, high, '\\');
    put(5, high, '/');
    put(far, high, '\\');
    if (bottom === 5) put(6, 7, '\\');
    else put(9, bottom, '\\');
    if (bend) {
      const offset = high === 11 ? 2 : -2;
      const slash = offset > 0 ? '/' : '\\';
      put(7, high, slash);
      put(7, high + offset, slash);
      put(9, high + offset, offset > 0 ? '\\' : '/');
      put(9, high, offset > 0 ? '\\' : '/');
    }
    choices = [point(near, bottom), point(far, bottom)];
    if ((index % 5 === 1 || index % 5 === 3) !== vertical) choices.reverse();
  } else {
    // The two exits have independent paths, with one asymmetric return.
    const n = index - 48;
    const east = 11 + Math.floor(n / 12);
    const west = 3 - Math.floor(n / 4) % 3;
    const shieldEast = n % 4 < 2;
    const upper = 11 + n % 3, lower = 3 - Math.floor(n / 3) % 3;
    put(5, upper, '/');
    put(west, 9, '/');
    put(9, lower, '/');
    put(east, 5, '/');
    if (shieldEast) put(7, upper, '/');
    else put(west, 7, '/');
    put(6, 6, '/');
    choices = [point(east, upper), point(west, lower)];
    if (n % 5 < 2) choices.reverse();
    orientation = '\\';
  }
  const options = choices.map(target => {
    const state = placeMove(board, { ...target, side: 'red', orientation });
    const red = winningPath(state.moves, 'red')!;
    const blue = winningPath(state.moves, 'blue') ?? returnPath(state.moves, red);
    return { target, red, blue, won: state.outcome?.winner === 'red' };
  });
  return { number, board, options, orientation };
}
