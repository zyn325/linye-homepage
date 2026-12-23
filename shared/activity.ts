import type { AccountStore } from './accounts';

export const sources = { direct: '直接访问 / 其他', bili: 'B 站', practice: '练习分享', share: '题目分享', friend: '好友邀请', douyin: '抖音', xhs: '小红书' };
type Source = keyof typeof sources;
type Mode = 'ai' | 'friend';
const actions = ['visit', 'demo', 'learned', 'practice', 'cleared', 'gate', 'try', 'solve', 'share'] as const;
type EventName = typeof actions[number] | 'move' | 'finish';
export interface ActivityEvent { visitor: string; source: Source; event: EventName; game?: string; mode?: Mode; puzzle?: number; slow?: boolean }
interface Visit {
  source: Source;
  demo?: boolean;
  learned?: boolean;
  practiced?: boolean;
  cleared?: boolean;
  slow?: boolean;
  gate?: boolean;
  puzzles?: number[];
  tried?: boolean;
  solved?: boolean;
  shared?: boolean;
  guest?: boolean;
  games?: Record<string, Mode>;
  finished?: string[];
}
type Bucket = Record<string, Visit>;
const day = 86400_000;
export const beijingDay = (now: number) => Math.floor((now + 8 * 3600_000) / day);
const idPattern = /^[0-9a-f]{32}$/;
const slotKey = (date: number, shard: string) => 'plays:' + (date % 7) + ':' + shard;
interface Slot { date: number; visits: Bucket }

export function validEvent(data: unknown): data is ActivityEvent {
  if (!data || typeof data !== 'object' || !('visitor' in data && 'source' in data && 'event' in data)) return false;
  return typeof data.visitor === 'string' && idPattern.test(data.visitor)
    && typeof data.source === 'string' && Object.hasOwn(sources, data.source)
    && (!('puzzle' in data) || (typeof data.puzzle === 'number' && Number.isSafeInteger(data.puzzle) && data.puzzle > 0))
    && (!('slow' in data) || typeof data.slow === 'boolean')
    && (actions.some(name => name === data.event)
      || (data.event === 'move' || data.event === 'finish') && 'mode' in data && 'game' in data && (data.mode === 'ai' || data.mode === 'friend')
        && typeof data.game === 'string' && idPattern.test(data.game));
}

// Bounded rotating slots. Only the current Beijing week window is read.
export async function recordActivity(store: AccountStore, now: number, data: ActivityEvent, guest: boolean) {
  const date = beijingDay(now);
  const key = slotKey(date, data.visitor[0]);
  const slot = await store.get<Slot>(key);
  const visits: Bucket = slot?.date === date ? slot.visits : {};
  const visit = visits[data.visitor] ??= { source: data.source };
  if (data.event === 'visit' && data.slow !== undefined) visit.slow ??= data.slow;
  if (data.event === 'practice' || data.event === 'cleared') visit.practiced = true;
  if (data.event === 'cleared') visit.cleared = true;
  if (data.event === 'try' || data.event === 'solve') visit.tried = true;
  if (data.event === 'demo' || data.event === 'learned') visit.demo = true;
  if (data.event === 'learned') visit.learned = true;
  if (data.event === 'gate') visit.gate = true;
  if (data.event === 'solve') {
    visit.solved = true;
    if (data.puzzle) visit.puzzles = [...new Set([...(visit.puzzles ?? []), data.puzzle])].slice(0, 2);
  }
  if (data.event === 'share') visit.shared = true;
  if ((data.event === 'move' || data.event === 'finish') && data.game && data.mode) {
    visit.games ??= {};
    visit.games[data.game] = data.mode;
    if (guest) visit.guest = true;
    if (data.event === 'finish') {
      visit.finished ??= [];
      if (!visit.finished.includes(data.game)) visit.finished.push(data.game);
    }
  }
  await store.put(key, { date, visits });
}

function summarize(visits: Bucket) {
  const rows = Object.values(visits);
  const games = new Map(rows.flatMap(row => Object.entries(row.games || {})));
  const modes = [...games.values()];
  return {
    timed: rows.filter(r => r.slow !== undefined).length, slow: rows.filter(r => r.slow).length,
    practiced: rows.filter(r => r.practiced).length, cleared: rows.filter(r => r.cleared).length,
    demos: rows.filter(r => r.demo).length, learned: rows.filter(r => r.learned).length,
    gates: rows.filter(r => r.gate).length, multi: rows.filter(r => r.puzzles?.length === 2).length,
    visits: rows.length, tried: rows.filter(r => r.tried).length, solved: rows.filter(r => r.solved).length,
    shares: rows.filter(r => r.shared).length, players: rows.filter(r => r.games).length,
    guests: rows.filter(r => r.guest).length, completed: rows.filter(r => r.finished?.length).length,
    repeat: rows.filter(r => Object.keys(r.games || {}).length >= 2).length,
    ai: modes.filter(m => m === 'ai').length, friend: modes.filter(m => m === 'friend').length
  };
}
export async function activityStats(store: AccountStore, now: number) {
  const today = beijingDay(now);
  const week: Bucket = {};
  const days = [];
  let yesterday: Bucket = {};
  for (let date = today - 6; date <= today; date++) {
    const visits: Bucket = {};
    const slots = await Promise.all(Array.from('0123456789abcdef', shard => store.get<Slot>(slotKey(date, shard))));
    for (const slot of slots) if (slot?.date === date) Object.assign(visits, slot.visits);
    for (const [id, entry] of Object.entries(visits)) {
      const previous = week[id];
      week[id] = { ...entry, ...previous };
      if (entry.puzzles) week[id].puzzles = [...new Set([...(previous?.puzzles ?? []), ...entry.puzzles])].slice(0, 2);
      if (entry.games) week[id].games = { ...previous?.games, ...entry.games };
      if (entry.finished) week[id].finished = entry.finished;
    }
    const returned = Object.keys(visits).filter(id => yesterday[id]?.games && visits[id].games).length;
    days.push({ date: new Date(date * day).toISOString().slice(5, 10), ...summarize(visits), returned });
    yesterday = visits;
  }
  const channels = Object.entries(sources).map(([source, label]) => ({
    label, ...summarize(Object.fromEntries(Object.entries(week).filter(([, v]) => v.source === source)))
  }));
  return { days, channels, week: summarize(week) };
}
export type ActivityStats = Awaited<ReturnType<typeof activityStats>>;
