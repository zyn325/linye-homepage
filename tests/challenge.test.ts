import test from 'node:test';
import assert from 'node:assert/strict';
import { attempt, challenge, puzzleCount, todayNumber } from '../src/game/challenge';
import { candidates, immediateWinningMoves } from '../src/game/ai';
import { practice } from '../src/game/tutorial';
import { key, placeMove, winningPath, type Move } from '../src/game/rules';
import { activityStats, recordActivity, validEvent, type ActivityEvent } from '../shared/activity';
import type { AccountStore } from '../shared/accounts';

test('the guest exercise has exactly one win and demonstrates transmission', () => {
  const wins = candidates(practice).filter(move => placeMove(practice, move).outcome?.winner === 'red');
  assert.deepEqual(wins, [{ x: 9, y: 2, orientation: '/', side: 'red' }]);
  const path = placeMove(practice, wins[0]).outcome!.path;
  assert.ok(path.some(p => p.action === 'transmit' && p.x === 3 && p.y === 9));
});

test('each endgame has one distinct winning square, multiple false hits and a real blue threat', () => {
  const boards = new Set<string>();
  const originalSolutions = new Set<string>();
  for (let number = 1; number <= puzzleCount; number++) {
    const { board } = challenge(number);
    assert.equal(board.turn, 'red');
    assert.equal(board.outcome, null);
    assert.ok(board.moves.length >= 32);
    const traps = new Set<string>();
    const wins: Move[] = [];
    let counter = false;
    for (const move of candidates(board)) {
      const { moves, outcome } = placeMove(board, move);
      if (outcome?.winner === 'red') {
        wins.push(move);
        assert.ok(outcome.path.filter(step => step.action === 'reflect').length >= 5);
        assert.ok(outcome.path.some(step => step.action === 'transmit'));
        assert.ok(outcome.path.some(step => board.moves.some(m => m.x === step.x && m.y === step.y && m.side === 'blue')));
        assert.equal(attempt(board, move).kind, 'win');
      } else if (outcome?.winner === 'blue' && winningPath(moves, 'red')) {
        traps.add(key(move.x, move.y));
        assert.equal(attempt(board, move).kind, 'both');
      } else if (!outcome && !counter) {
        const result = attempt(board, move);
        if (result.kind === 'counter') {
          assert.equal(result.state.outcome?.winner, 'blue');
          assert.equal(result.state.moves.length, board.moves.length + 2);
          counter = true;
        }
      }
    }
    assert.equal(wins.length, 1, 'puzzle ' + number);
    assert.deepEqual(immediateWinningMoves(board.moves, 'red'), wins);
    assert.ok(traps.size >= 2);
    assert.ok(counter);
    boards.add(board.moves.map(m => m.side + key(m.x, m.y) + m.orientation).sort().join(' '));
    if (number <= 84) originalSolutions.add(key(wins[0].x, wins[0].y));
  }
  assert.equal(originalSolutions.size, 84);
  assert.equal(boards.size, puzzleCount);
  assert.ok(puzzleCount >= 365);
});

test('the daily puzzle changes at Beijing midnight', () => {
  const midnight = Date.parse('2026-12-24T00:00:00+08:00');
  assert.notEqual(todayNumber(midnight),todayNumber(midnight - 1));
});

test('activity deduplicates both seats, retries, returning guests and expires a week later', async () => {
  const values = new Map<string, unknown>();
  const store: AccountStore = {
    async get<T>(key: string) { return structuredClone(values.get(key)) as T | undefined; },
    async put(key,value) { values.set(key,structuredClone(value)); },
    async delete(key) { values.delete(key); }
  };
  const now = Date.parse('2026-12-24T00:00:00+08:00');
  const event: ActivityEvent = { visitor:'a'.repeat(32), event:'move', mode:'friend', game:'1'.repeat(32), source:'bili' };
  assert.equal(validEvent({...event,source:'constructor'}),false);
  assert.equal(validEvent({...event,game:'unexpected'}),false);
  assert.equal(validEvent(event),true);
  await recordActivity(store,now-1,event,true);
  await recordActivity(store,now-1,{...event,event:'visit',slow:true},true);
  await recordActivity(store,now,{...event,event:'visit',slow:false},true);
  for (const action of ['demo', 'demo', 'learned', 'select', 'select', 'practice', 'cleared', 'cleared'] as const) {
    const sample = { ...event, event: action };
    assert.equal(validEvent(sample), true);
    await recordActivity(store,now-1,sample,true);
  }
  await recordActivity(store,now-1,{...event,event:'gate'},true);
  await recordActivity(store,now-1,{...event,event:'solve',puzzle:1},false);
  await recordActivity(store,now,{...event,event:'solve',puzzle:1},false);
  assert.equal((await activityStats(store,now)).week.multi,0);
  await recordActivity(store,now,{...event,event:'solve',puzzle:2},false);
  await recordActivity(store,now,{...event,visitor:'b'.repeat(32),source:'friend'},false);
  for (let i=0;i<2;i++) await recordActivity(store,now,{...event,event:'finish'},false);
  await recordActivity(store,now,{...event,source:'direct',mode:'ai',game:'2'.repeat(32)},false);
  const {week,days,channels} = await activityStats(store,now);
  assert.deepEqual(week,{timed:1,slow:1,selected:1,practiced:1,cleared:1,demos:1,learned:1,gates:1,multi:1,visits:2,tried:1,solved:1,shares:0,players:2,guests:1,completed:1,repeat:1,ai:1,friend:1});
  assert.equal(days.at(-1)?.slow,0);
  assert.equal(days.at(-1)?.returned,1);
  assert.equal(channels.find(c => c.label === 'B 站')?.players,1);
  assert.equal((await activityStats(store,now+7*86400_000)).week.visits,0);
});
