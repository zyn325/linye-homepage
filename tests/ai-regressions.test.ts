import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates, chooseMove, immediateWinningMoves, routeCost } from '../src/game/ai';
import { legalMove, other, placeMove, winningPath, type GameState, type Move, type Side } from '../src/game/rules';

// Screenshot 1, before the computer's (4,11)/ move. That move lets blue
// win immediately at (11,5)/, even though red's own route looks promising.
const quickLoss: Move[] = [
  { x: 2, y: 9, orientation: '/', side: 'red' },
  { x: 3, y: 9, orientation: '\\', side: 'blue' },
  { x: 3, y: 11, orientation: '/', side: 'red' },
  { x: 3, y: 10, orientation: '/', side: 'blue' },
  { x: 11, y: 10, orientation: '\\', side: 'red' },
  { x: 4, y: 10, orientation: '/', side: 'blue' }
];
// The large red perimeter visible in screenshot 2. It surrounds a sizeable
// empty pocket, so counting local free cells alone cannot identify the seal.
const perimeter: Move[] = [
  [1,13,'/'],[2,13,'\\'],[3,13,'/'],[4,13,'\\'],[5,13,'/'],[6,13,'\\'],
  [1,12,'\\'],[6,12,'/'],[1,11,'/'],[6,11,'\\'],[1,10,'\\'],[6,10,'/'],
  [1,9,'/'],[1,8,'\\'],[2,8,'/'],[4,8,'/'],[4,7,'\\'],
  [1,6,'\\'],[2,6,'/'],[3,6,'\\'],[4,6,'/']
].map(([x,y,orientation]) => ({ x, y, orientation, side: 'red' } as Move));
const rotate = (moves: Move[]): Move[] => moves.map(move => ({ ...move, x: 14 - move.x, y: 14 - move.y, side: other(move.side) }));

test('both stronger levels and both colors avoid the screenshot one-move defeat', () => {
  const blunder: Move = { x: 4, y: 11, orientation: '/', side: 'red' };
  assert.equal(placeMove({ moves: [...quickLoss, blunder], turn: 'blue', outcome: null }, { x: 11, y: 5, side: 'blue', orientation: '/' }).outcome?.winner, 'blue');
  for (const difficulty of ['standard', 'hard'] as const) for (const rotated of [false, true]) {
    const moves = rotated ? rotate(quickLoss) : quickLoss, turn: Side = rotated ? 'blue' : 'red';
    const move = chooseMove({ moves, turn, outcome: null }, difficulty);
    assert.ok(move); assert.ok(legalMove(moves, move));
    assert.equal(immediateWinningMoves([...moves, move], other(turn)).length, 0);
  }
});

test('large enclosure is legal, detected with empty interior, and its final gap is contested', () => {
  for (let i = 0; i < perimeter.length; i++) assert.ok(legalMove(perimeter.slice(0, i), perimeter[i]));
  assert.equal(routeCost(perimeter, 'blue'), 15);
  for (const [x, y] of [[6,10],[4,8]] as const) for (const rotated of [false, true]) {
    let moves = perimeter.filter(move => move.x !== x || move.y !== y), seal = perimeter.find(move => move.x === x && move.y === y)!;
    if (rotated) { moves = rotate(moves); seal = rotate([seal])[0]; }
    const turn = other(seal.side), state: GameState = { moves, turn, outcome: null };
    assert.ok(routeCost(moves, turn) < 15);
    const move = chooseMove(state, 'standard'); assert.ok(move);
    assert.ok(!legalMove([...moves, move], seal) || routeCost([...moves, move, seal], turn) < 15 || placeMove(state, move).outcome?.winner === turn);
  }
});

test('computer disrupts the large perimeter before its last gap', () => {
  const gaps = perimeter.filter(move => move.x === 6 && [10,12].includes(move.y));
  const moves = perimeter.filter(move => !gaps.includes(move));
  const move = chooseMove({ moves, turn: 'blue', outcome: null }, 'standard'); assert.ok(move);
  assert.ok(gaps.some(gap => !legalMove([...moves, move], gap)));
});

test('fast tactical tracing agrees with authoritative rules across seeded legal positions', () => {
  let seed = 20261128;
  const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  for (let game = 0; game < 8; game++) {
    let state: GameState = { moves: [], turn: 'red', outcome: null };
    for (let ply = 0; ply < 65; ply++) {
      const options = candidates(state); if (!options.length || state.outcome) break;
      state = placeMove(state, options[Math.floor(random() * options.length)]);
      if (state.outcome || ply % 8 !== 0) continue;
      for (const side of ['red', 'blue'] as const) {
        const expected = candidates({ ...state, turn: side }).filter(move => placeMove({ ...state, turn: side }, move).outcome?.winner === side).map(move => `${move.x},${move.y},${move.orientation}`).sort();
        const actual = immediateWinningMoves(state.moves, side).map(move => `${move.x},${move.y},${move.orientation}`).sort();
        assert.deepEqual(actual, expected);
        assert.equal(routeCost(state.moves, side) === 0, !!winningPath(state.moves, side));
      }
    }
  }
});
