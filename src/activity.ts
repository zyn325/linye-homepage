import { beijingDay, sources, type ActivityEvent } from '../shared/activity';

const params = new URLSearchParams(location.search);
const tag = params.get('src') || '';
const source = Object.hasOwn(sources, tag) ? tag as keyof typeof sources : params.has('room') ? 'friend' : 'direct';
const sent = new Set<string>();
export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function track(event: ActivityEvent['event'], mode?: ActivityEvent['mode'], game?: string, puzzle?: number) {
  if (location.hostname.endsWith('.github.io') || location.pathname.startsWith('/admin')) return;
  if (localStorage.getItem('lightpath-optout') === '1') return;
  const key = [beijingDay(Date.now()), event, game, puzzle].join(':');
  if (sent.has(key)) return;
  sent.add(key);
  try {
    const visitor = localStorage.getItem('lightpath-visitor') || randomId();
    localStorage.setItem('lightpath-visitor', visitor);
    const data: ActivityEvent = { visitor, source, event, mode, game, puzzle };
    if (event === 'visit' && !document.hidden) data.slow = performance.now() > 5000;
    void fetch('/api/activity', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data), keepalive: true }).then(response => {
        if (!response.ok) sent.delete(key);
      }).catch(() => sent.delete(key));
  } catch { sent.delete(key); }
}
