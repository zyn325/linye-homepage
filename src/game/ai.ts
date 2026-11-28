import { DELTA, OPEN, SIZE, SOURCES, isForbidden, legalCell, legalMove, type Direction, type GameState, type Move, type Side } from './rules';

export type Difficulty = 'easy' | 'standard' | 'hard';
export const difficultyNames: Record<Difficulty, string> = { easy: '入门', standard: '标准', hard: '挑战' };
export const parseDifficulty = (value: unknown): Difficulty => value === 'easy' || value === 'hard' ? value : 'standard';
export function candidates(state: GameState): Move[] {
  const moves: Move[] = [];
  for (let y = 1; y <= SIZE; y++) for (let x = 1; x <= SIZE; x++) if (legalCell(state.moves, x, y)) {
    for (const orientation of ['/', '\\'] as const) {
      const move = { x, y, side: state.turn, orientation };
      if (legalMove(state.moves, move)) moves.push(move);
    }
  }
  return moves;
}

// The search uses the same four directed rays and ownership rules as rules.ts,
// with a compact board so every legal first move can receive a tactical check.
const CELLS = SIZE * SIZE, STATES = CELLS * 4, SEALED = 1000, WIN = 1_000_000;
const cellOf = (x: number, y: number) => (y - 1) * SIZE + x - 1;
const sources = [cellOf(SOURCES.red.x, SOURCES.red.y), cellOf(SOURCES.blue.x, SOURCES.blue.y)];
const open = [OPEN.red, OPEN.blue];
const forbidden = Uint8Array.from({ length: CELLS }, (_, c) => +isForbidden(c % SIZE + 1, Math.floor(c / SIZE) + 1));
const neighbor = new Int16Array(STATES).fill(-1);
const reflected = [[1, 0, 3, 2], [3, 2, 1, 0]];
const moveTable: Move[][] = [0, 1].map(side => Array.from({ length: CELLS * 2 }, (_, id) => ({
  x: Math.floor(id / 2) % SIZE + 1, y: Math.floor(id / 2 / SIZE) + 1,
  orientation: id % 2 ? '\\' : '/', side: side ? 'blue' : 'red'
})));
for (let c = 0; c < CELLS; c++) for (let d = 0; d < 4; d++) {
  const [dx, dy] = DELTA[d], x = c % SIZE + dx, y = Math.floor(c / SIZE) + dy;
  if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) neighbor[c * 4 + d] = y * SIZE + x;
}
// Stable double hashes are used only for heuristic caching, never for legality.
let seed = 0x732fc18a;
const hashes = Array.from({ length: CELLS * 4 * 2 }, () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; });
interface Access { cost: number; cells: number; local: number; boundary: number }
interface Ranked { id: number; score: number; unsafe: boolean; permitsSeal: boolean }
class Search {
  board = new Int8Array(CELLS);
  hashA = 0; hashB = 0;
  cache = new Map<string, number>();
  distance = new Int16Array(STATES);
  // At most one relaxation per incoming edge; the directed graph has < 3*STATES edges.
  deque = new Int16Array(8192);
  seen = new Uint8Array(STATES);
  touched = new Uint8Array(CELLS);
  constructor(moves: Move[]) { for (const move of moves) this.set(cellOf(move.x, move.y) * 2 + +(move.orientation === '\\'), move.side === 'red' ? 0 : 1, true); }
  set(id: number, side: number, add: boolean) {
    const c = id >> 1, code = side * 2 + id % 2, index = (c * 4 + code) * 2;
    this.board[c] = add ? (side ? -1 : 1) * (id % 2 + 1) : 0;
    this.hashA ^= hashes[index]; this.hashB ^= hashes[index + 1];
  }
  legal(id: number, side: number) {
    const c = id >> 1;
    if (this.board[c] || forbidden[c]) return false;
    const x = c % SIZE, y = Math.floor(c / SIZE), dy = id % 2 ? -1 : 1, code = (side ? -1 : 1) * (id % 2 + 1);
    for (const dx of [-1, 1]) {
      const nx = x + dx, ny = y + dy * dx;
      if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && this.board[ny * SIZE + nx] === code) return false;
    }
    return true;
  }
  options(side: number) { const result: number[] = []; for (let id = 0; id < CELLS * 2; id++) if (this.legal(id, side)) result.push(id); return result; }
  // 0–1 shortest paths: existing transitions cost zero; a legal future turn
  // costs one. No fixed mirror-count cap: a long possible route is not a seal.
  access(side: number, reverse = false): Access {
    const source = sources[reverse ? 1 - side : side], target = sources[reverse ? side : 1 - side];
    this.distance.fill(SEALED); this.touched.fill(0);
    let head = 4096, tail = head, cost = SEALED;
    for (const d of open[reverse ? 1 - side : side]) { this.distance[source * 4 + d] = 0; this.deque[tail++] = source * 4 + d; }
    while (head < tail) {
      const state = this.deque[head++], current = this.distance[state], d = state % 4, c = neighbor[state];
      if (c < 0 || c === source) continue;
      if (c === target) { if (open[reverse ? side : 1 - side].includes(((d + 2) % 4) as Direction)) cost = Math.min(cost, current); continue; }
      this.touched[c] = 1;
      const push = (direction: number, extra: number) => {
        const next = c * 4 + direction, value = current + extra;
        if (this.distance[next] <= value) return;
        this.distance[next] = value;
        if (extra) this.deque[tail++] = next; else this.deque[--head] = next;
      };
      const mirror = this.board[c];
      if (mirror) {
        push(reflected[Math.abs(mirror) - 1][d], 0);
        if ((mirror > 0) === (side === 0)) push(d, 0);
      } else {
        push(d, 0);
        if (this.legal(c * 2, side)) push(reflected[0][d], 1);
        if (this.legal(c * 2 + 1, side)) push(reflected[1][d], 1);
      }
    }
    let cells = 0, local = 0, boundary = 0;
    for (let c = 0; c < CELLS; c++) if (this.touched[c] && !this.board[c] && !forbidden[c]) {
      cells++; const x = c % SIZE, y = Math.floor(c / SIZE);
      if (Math.abs(x - source % SIZE) <= 3 && Math.abs(y - Math.floor(source / SIZE)) <= 3) local++;
      if (x === 0 || x === SIZE - 1 || y === 0 || y === SIZE - 1) boundary++;
    }
    return { cost, cells, local, boundary };
  }
  // Trace actual light only. Any new winning mirror must touch an existing ray,
  // allowing exhaustive winning-reply checks without evaluating irrelevant cells.
  rays(side: number, collect = false): { wins: boolean; options: number[] } {
    this.seen.fill(0); this.touched.fill(0);
    const queue: number[] = open[side].map(d => sources[side] * 4 + d);
    for (const state of queue) this.seen[state] = 1;
    let wins = false;
    for (let i = 0; i < queue.length; i++) {
      const state = queue[i], d = state % 4, c = neighbor[state];
      if (c < 0 || c === sources[side]) continue;
      if (c === sources[1 - side]) { if (open[1 - side].includes(((d + 2) % 4) as Direction)) wins = true; continue; }
      const push = (direction: number) => { const next = c * 4 + direction; if (!this.seen[next]) { this.seen[next] = 1; queue.push(next); } };
      const mirror = this.board[c];
      if (mirror) { push(reflected[Math.abs(mirror) - 1][d]); if ((mirror > 0) === (side === 0)) push(d); }
      else { if (collect) this.touched[c] = 1; push(d); }
    }
    const options: number[] = [];
    if (collect) for (let c = 0; c < CELLS; c++) if (this.touched[c]) for (const id of [c * 2, c * 2 + 1]) if (this.legal(id, side)) options.push(id);
    return { wins, options };
  }
  winningMoves(side: number): number[] {
    const options = this.rays(side, true).options, result: number[] = [];
    for (const id of options) {
      this.set(id, side, true);
      // The non-moving side wins simultaneous connections.
      if (this.rays(side).wins && !this.rays(1 - side).wins) result.push(id);
      this.set(id, side, false);
    }
    return result;
  }
  seals(side: number): number[] {
    const result: number[] = [];
    for (const id of this.options(side)) {
      this.set(id, side, true);
      if (this.access(1 - side).cost === SEALED && !this.rays(1 - side).wins) result.push(id);
      this.set(id, side, false);
    }
    return result;
  }
  enclosurePlans(side: number): [number, number][] {
    const baseline = this.access(1 - side, true).cells;
    const builds: { id: number; room: number; cost: number }[] = [];
    for (const id of this.options(side)) {
      this.set(id, side, true);
      const access = this.access(1 - side, true), room = access.cells;
      this.set(id, side, false);
      if (room < baseline) builds.push({ id, room, cost: access.cost });
    }
    builds.sort((a, b) => b.cost - a.cost || a.room - b.room);
    const plans: [number, number][] = [], seen = new Set<string>();
    for (const build of builds.slice(0, 10)) {
      this.set(build.id, side, true);
      for (const end of this.seals(side)) {
        const pair: [number, number] = build.id < end ? [build.id, end] : [end, build.id];
        const key = pair.join(','); if (!seen.has(key)) { seen.add(key); plans.push(pair); }
      }
      this.set(build.id, side, false);
    }
    return plans;
  }
  evaluate(side: number) {
    const hash = `${this.hashA},${this.hashB},${side}`, cached = this.cache.get(hash);
    if (cached !== undefined) return cached;
    const mine = this.access(side), theirs = this.access(1 - side);
    let value: number;
    if (mine.cost === SEALED && theirs.cost === SEALED) value = -500;
    else if (mine.cost === SEALED) value = -80000;
    else if (theirs.cost === SEALED) value = 60000;
    else {
      // Reverse access measures the entire reachable region around each source,
      // including large remote perimeters, rather than just a 7x7 neighbourhood.
      const target = this.access(side, true), home = this.access(1 - side, true);
      value = theirs.cost * 180 - mine.cost * 230
        + (target.cells - home.cells) * 4 + (target.local - home.local) * 7
        + (target.boundary - home.boundary) * 9;
    }
    if (this.cache.size < 24000) this.cache.set(hash, value);
    return value;
  }
  rank(side: number, protectSeals: boolean): Ranked[] {
    const enemy = 1 - side, options = this.options(side);
    const seals = protectSeals && this.access(side).cost !== SEALED ? this.seals(enemy) : [];
    const ranked: Ranked[] = [];
    for (const id of options) {
      this.set(id, side, true);
      const ownWin = this.rays(side).wins, enemyWin = this.rays(enemy).wins;
      let unsafe = enemyWin, permitsSeal = false, score: number;
      if (enemyWin) score = -WIN;
      else if (ownWin) score = WIN;
      else {
        // This scan covers EVERY legal first move, before any beam pruning or
        // time limit. A low-ranked defensive square can never be skipped.
        unsafe = this.winningMoves(enemy).length > 0;
        score = this.evaluate(side);
        if (unsafe) score -= WIN / 2;
        permitsSeal = seals.some(threat => {
          if (!this.legal(threat, enemy)) return false;
          this.set(threat, enemy, true);
          const sealed = this.access(side).cost === SEALED && !this.rays(side).wins;
          this.set(threat, enemy, false); return sealed;
        });
        if (permitsSeal) score -= 160000;
      }
      this.set(id, side, false); ranked.push({ id, score, unsafe, permitsSeal });
    }
    // An avoidable one-turn defeat always overrides positional preferences.
    const safe = ranked.filter(move => !move.unsafe);
    const tactical = safe.length ? safe : ranked;
    const openRoute = tactical.filter(move => !move.permitsSeal);
    return (openRoute.length ? openRoute : tactical).sort((a, b) => b.score - a.score);
  }
}

// Compatibility helpers used by enclosure diagnostics. 15 remains the public
// sentinel for unreachable, but internally long routes are kept distinct.
export function routeCost(moves: Move[], side: Side): number {
  const cost = new Search(moves).access(side === 'red' ? 0 : 1).cost;
  return cost === SEALED ? 15 : Math.min(14, cost);
}
export function sourceAccess(moves: Move[], attacker: Side): number {
  return new Search(moves).access(attacker === 'red' ? 0 : 1, true).local;
}
export function immediateWinningMoves(moves: Move[], side: Side): Move[] {
  const index = side === 'red' ? 0 : 1;
  return new Search(moves).winningMoves(index).map(id => moveTable[index][id]);
}

export function chooseMove(state: GameState, difficulty: Difficulty): Move | null {
  if (state.outcome) return null;
  const side = state.turn === 'red' ? 0 : 1, search = new Search(state.moves);
  const wins = search.winningMoves(side);
  if (wins.length) return moveTable[side][wins[0]];
  const ranked = search.rank(side, difficulty !== 'easy');
  if (!ranked.length) return null;
  if (difficulty === 'easy') {
    const pool = ranked.filter(option => option.score >= ranked[0].score - 160).slice(0, 6);
    return moveTable[side][pool[Math.floor(Math.random() * pool.length)].id];
  }
  // Notice a larger perimeter while it still has two gaps. Occupying a gap or
  // making a planned mirror illegal is useful before the last-turn alarm fires.
  if (search.access(side).cost !== SEALED) {
    const plans = search.enclosurePlans(1 - side);
    if (plans.length) {
      for (const candidate of ranked) {
        search.set(candidate.id, side, true);
        const disrupted = plans.filter(pair => pair.some(id => !search.legal(id, 1 - side))).length;
        search.set(candidate.id, side, false);
        candidate.score += 12000 * disrupted / plans.length;
      }
      ranked.sort((a, b) => b.score - a.score);
    }
  }
  // Iterative deepening only publishes completed iterations, so an expensive
  // first variation cannot crowd every other candidate out of the time budget.
  const deadline = performance.now() + (difficulty === 'hard' ? 4500 : 1800);
  const expired = Symbol('search deadline');
  const root = ranked.slice(0, difficulty === 'hard' ? 18 : 12);
  let best = root[0].id;
  function minimax(turn: number, depth: number, alpha: number, beta: number): number {
    if (performance.now() >= deadline) throw expired;
    const winning = search.winningMoves(turn);
    if (winning.length) return turn === side ? WIN + depth : -WIN - depth;
    if (!depth) return search.evaluate(side);
    const options = search.rank(turn, true);
    if (performance.now() >= deadline) throw expired;
    if (!options.length) return 0;
    let value = turn === side ? -Infinity : Infinity;
    for (const option of options.slice(0, difficulty === 'hard' ? 7 : 5)) {
      search.set(option.id, turn, true);
      let next: number;
      try {
        const ownWin = search.rays(turn).wins, enemyWin = search.rays(1 - turn).wins;
        next = enemyWin ? (1 - turn === side ? WIN + depth : -WIN - depth)
          : ownWin ? (turn === side ? WIN + depth : -WIN - depth)
          : minimax(1 - turn, depth - 1, alpha, beta);
      } finally { search.set(option.id, turn, false); }
      if (turn === side) { value = Math.max(value, next); alpha = Math.max(alpha, value); }
      else { value = Math.min(value, next); beta = Math.min(beta, value); }
      if (alpha >= beta) break;
    }
    return value;
  }
  for (let depth = 1; depth <= (difficulty === 'hard' ? 3 : 2); depth++) {
    let iterationBest = best, bestValue = -Infinity;
    try {
      for (const candidate of root) {
        if (performance.now() >= deadline) throw expired;
        search.set(candidate.id, side, true);
        let value: number;
        try { value = minimax(1 - side, depth, -Infinity, Infinity); }
        finally { search.set(candidate.id, side, false); }
        // Root safety is authoritative even if a deep variation looks attractive.
        value += candidate.score * 0.02;
        if (value > bestValue) { bestValue = value; iterationBest = candidate.id; }
      }
      best = iterationBest;
      root.sort((a, b) => +(b.id === best) - +(a.id === best) || b.score - a.score);
    } catch (error) { if (error !== expired) throw error; break; }
  }
  return moveTable[side][best];
}
