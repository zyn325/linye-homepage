import { beijingDay, sources, type ActivityEvent } from '../shared/activity';

const params = new URLSearchParams(location.search);
// Expand the short address printed in the video before the demo reads the URL.
if (location.pathname === '/4' || location.pathname === '/4/') {
  params.set('practice', '1');
  params.set('src', 'biliPuzzle');
  history.replaceState(null, '', '/?' + params + location.hash);
}
let tag = params.get('src') || '';
if (tag === 'bili') {
  if (params.get('p') === '1') tag = 'biliVideo';
  else if (params.get('practice') === '1' && !params.has('p')) tag = 'biliPost';
}
const source = Object.hasOwn(sources, tag) ? tag as keyof typeof sources : params.has('room') ? 'friend' : 'direct';
const sent = new Set<string>();
const creatorKey = 'lightpath-creator-browser';
export const creatorBrowser = () => localStorage.getItem(creatorKey) === '1';

// Keep guest tests out of the figures even after the creator signs out.
export function rememberCreator() {
  localStorage.setItem(creatorKey, '1');
}

export async function excludeBrowser() {
  const visitor = localStorage.getItem('lightpath-visitor');
  if (!visitor || localStorage.getItem('lightpath-optout') === '1') return true;
  try {
    const response = await fetch('/api/admin/exclude-browser', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor }), keepalive: true, signal: AbortSignal.timeout(8000)
    });
    return response.ok;
  } catch { return false; }
}

export function resumeTracking() {
  localStorage.removeItem(creatorKey);
  localStorage.removeItem('lightpath-visitor');
  sent.clear();
  track('visit');
}
export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function track(event: ActivityEvent['event'], mode?: ActivityEvent['mode'], game?: string, puzzle?: number) {
  if (location.hostname.endsWith('.github.io') || location.pathname.startsWith('/admin')) return;
  if (creatorBrowser() || localStorage.getItem('lightpath-optout') === '1') return;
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
