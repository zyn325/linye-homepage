import type { AccountUser, Leaderboard } from '../shared/accounts';
import type { createAccounts } from './accounts';
import { track } from './activity';
import { createBoard } from './board';
import { immediateWinningMoves } from './game/ai';
import { attempt, challenge, puzzleCount, todayNumber } from './game/challenge';
import { legalCell, legalMove, SIZE, winningPath, type Orientation, type Side } from './game/rules';

export function mountChallenge(toast: (message: string) => void, sitePath: string, accounts: ReturnType<typeof createAccounts>) {
  const get = (id: string) => document.getElementById(id)!;
  const button = (id: string) => get(id) as HTMLButtonElement;
  const requested = Number(new URLSearchParams(location.search).get('p'));
  let daily = !(Number.isInteger(requested) && requested > 0 && requested <= puzzleCount);
  let puzzle = challenge(daily ? todayNumber() : requested);
  let selected: { x: number; y: number } | null = null;
  let orientation: Orientation = '/';
  let review: ReturnType<typeof attempt> | null = null;
  let raySide: Side = 'red';
  let timer = 0;
  let user: AccountUser | null = null;
  let solved = new Set<number>();
  let failedAttempt = false;
  const rank = get('rank-dialog') as HTMLDialogElement;
  const sync = button('puzzle-sync');
  type Submission = { number: number; x: number; y: number; orientation: Orientation; accountId: string };
  const pending = new Map<number, Submission>();
  const sending = new Set<Submission>();
  let clue = '';
  const field = get('puzzle-board');
  const result = get('puzzle-result');
  const confirm = button('puzzle-confirm');
  const progress = get('puzzle-progress');
  const board = createBoard(field, (x, y) => {
    selected = { x, y };
    render();
  });
  const puzzleURL = () => daily ? sitePath : sitePath + '?p=' + puzzle.number;
  const directions = [['puzzle-slash', '/'], ['puzzle-backslash', '\\']] as const;

  function paint(rayLimit?: number) {
    const redPath = review?.kind === 'both' && raySide === 'red' ? review.redPath : undefined;
    const counterMove = review?.kind === 'counter' ? selected : null;
    board.update({
      state: review?.state ?? puzzle.board, side: 'red', orientation,
      selected: review ? null : selected, interactive: !review,
      highlight: review ? counterMove ?? undefined : undefined,
      showRays: !!review, rayPath: redPath, raySide, rayLimit
    });
  }

  function replay() {
    clearTimeout(timer);
    const path = review?.kind === 'both' && raySide === 'red' ? review.redPath : review?.state.outcome?.path;
    if (!path || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      paint();
      return;
    }
    const length = path.length;
    let limit = 1;
    function advance() {
      paint(limit++);
      if (limit <= length) timer = window.setTimeout(advance, Math.min(65, 2100 / length));
    }
    advance();
  }

  function render() {
    clearTimeout(timer);
    get('open-demo').classList.toggle('hidden', !!review || !!user);
    get('puzzle-controls').classList.toggle('hidden', !!review);
    get('puzzle-review').classList.toggle('hidden', !review);
    get('quick-start').classList.toggle('hidden', review?.kind !== 'win' || !!localStorage.getItem('lightpath-ai'));
    get('puzzle-hint').classList.toggle('hidden', !!review || !failedAttempt || !!clue || !user);
    get('puzzle-share').textContent = review?.kind === 'win' ? '挑战朋友 ↗' : '分享本题 ↗';
    updateProgress();
    if (!review) {
      const invalid = selected && !legalMove(puzzle.board.moves, { ...selected, orientation, side: 'red' });
      confirm.disabled = !!user && (!selected || !!invalid);
      confirm.textContent = user ? '确认落子' : '登录挑战';
      for (const [id, value] of directions) {
        button(id).classList.toggle('active', orientation === value);
        button(id).setAttribute('aria-pressed', String(orientation === value));
      }
      const coordinate = selected ? '(' + selected.x + ', ' + selected.y + ')　' : '';
      const guide = selected ? '红光遇红镜可反射或直行，遇蓝镜必须反射。' : user
        ? '点选棋盘空格，选择镜面朝向，再确认落子。'
        : '可以先选格和朝向。登录后落子，解开即上榜。';
      result.textContent = coordinate + (invalid ? '同色镜子不能首尾相接成直线，请换朝向或位置。' : clue || guide);
      paint();
      return;
    }
    get('puzzle-replay').classList.toggle('hidden', !review.state.outcome?.path.length);
    get('puzzle-swap').classList.toggle('hidden', review.kind !== 'both');
    get('puzzle-swap').textContent = raySide === 'blue' ? '看红光' : '看蓝光';
    get('puzzle-retry').textContent = review.kind === 'win' ? '重做本题' : '再试一次';
    switch (review.kind) {
      case 'win': {
        const path = review.state.outcome!.path;
        const reflections = path.filter(step => step.action === 'reflect').length;
        const passes = path.filter(step => step.action === 'transmit').length;
        result.textContent = '一步绝杀！红光反射 ' + reflections + ' 次、透射 ' + passes + ' 次，击中蓝方。';
        break;
      }
      case 'both':
        result.textContent = '双方同时命中，落子的红方判负。切换红蓝光路，看看蓝光是怎么回来的。';
        break;
      case 'counter': {
        const { x, y, orientation } = review.reply;
        result.textContent = '漏杀了！蓝方在 (' + x + ', ' + y + ') 放 ' + orientation + ' 镜反杀。金框是你的落点。';
        break;
      }
      case 'loss':
        result.textContent = '这面镜子把蓝光引向了红方光源，蓝方获胜。';
        break;
      case 'miss':
        result.textContent = '红光还没击中蓝方。试试让红光穿过自己的镜子，换条路线。';
    }
    replay();
  }

  function reset() {
    review = null;
    selected = null;
    render();
  }

  function load(number: number) {
    puzzle = challenge(number);
    failedAttempt = false;
    clue = '';
    orientation = '/';
    reset();
    updateTitle();
  }

  function updateTitle() {
    const today = puzzle.number === todayNumber();
    get('puzzle-title').textContent = (today ? '每日一题' : '残局挑战') + '  /  ' + String(puzzle.number).padStart(2, '0');
    get('puzzle-today').classList.toggle('hidden', today);
  }

  for (const [id, value] of directions) {
    button(id).onclick = () => { orientation = value; render(); };
  }
  function updateProgress() {
    progress.textContent = solved.has(puzzle.number) ? '已解开 ✓' : user
      ? '已解 ' + solved.size + ' / ' + puzzleCount : '共 ' + puzzleCount + ' 题';
    sync.classList.toggle('hidden', !pending.size);
    sync.disabled = [...pending.values()].every(move => sending.has(move));
    sync.textContent = sync.disabled ? '正在同步成绩…' : '有 ' + pending.size + ' 题待同步，点击重试';
  }

  function savePending() {
    if (user) sessionStorage.setItem('puzzle-pending-' + user.id, JSON.stringify([...pending.values()]));
    updateProgress();
  }

  async function submit(move: Submission) {
    if (sending.has(move)) return;
    sending.add(move);
    updateProgress();
    try {
      const response = await fetch('/api/puzzles/solve', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(move),
        signal: AbortSignal.timeout(20000), keepalive: true
      });
      if (pending.get(move.number) !== move) return;
      if (response.status === 401 || response.status === 409) {
        toast('登录状态已变更，请登录原账号同步成绩');
        await accounts.refresh();
        return;
      }
      if (!response.ok) throw new Error();
      const data: { solved: number[] } = await response.json();
      if (pending.get(move.number) !== move) return;
      for (const number of data.solved) {
        solved.add(number);
        if (pending.delete(number)) track('solve', undefined, undefined, number);
      }
      savePending();
      if (rank.open) void showRanking();
    } catch {
      if (pending.get(move.number) === move) toast('成绩同步失败，可点击重试');
    } finally {
      sending.delete(move);
      updateProgress();
    }
  }

  function retryPending() {
    for (const move of pending.values()) void submit(move);
  }
  sync.onclick = retryPending;
  window.addEventListener('online', retryPending);

  function setUser(next: AccountUser | null) {
    if (user?.id !== next?.id) {
      pending.clear();
      sending.clear();
      solved.clear();
      if (user) load(puzzle.number);
      if (next) {
        try {
          const saved: Submission[] = JSON.parse(sessionStorage.getItem('puzzle-pending-' + next.id) || '[]');
          for (const move of saved) if (move.accountId === next.id) pending.set(move.number, move);
        } catch { pending.clear(); }
      }
    }
    user = next;
    for (const number of user?.solved ?? []) {
      solved.add(number);
      pending.delete(number);
    }
    savePending();
    render();
    retryPending();
    if (rank.open) void showRanking();
  }

  let rankRequest = 0;
  async function showRanking() {
    if (location.hostname.endsWith('.github.io')) {
      location.assign('https://guangluqi.com/?p=' + puzzle.number + '&rank=1');
      return;
    }
    const request = ++rankRequest;
    if (!rank.open) rank.showModal();
    const status = get('rank-status');
    const rows = get('rank-rows');
    rows.replaceChildren();
    status.textContent = '正在读取排名…';
    try {
      const response = await fetch('/api/puzzles/leaderboard', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error();
      const data: Leaderboard = await response.json();
      if (rankRequest !== request) return;
      status.textContent = data.self ? '我的排名　' + data.self.rank + ' 名　·　已解 ' + data.self.count + ' 题'
        : !data.rows.length ? '榜首还空着，解开一题就能上榜。' : user ? '解开第一题即可上榜' : '登录后挑战，解开第一题即可上榜';
      for (const entry of data.rows) {
        const row = document.createElement('tr');
        row.classList.toggle('leading', entry.rank <= 3);
        row.classList.toggle('mine', entry.username === data.self?.username);
        for (const value of [entry.rank, entry.username, entry.count]) {
          const cell = document.createElement('td');
          cell.textContent = String(value);
          row.append(cell);
        }
        rows.append(row);
      }
    } catch {
      if (rankRequest === request) status.textContent = '暂时无法读取排名，请刷新榜单。';
    }
  }
  get('puzzle-rank').onclick = showRanking;
  get('rank-refresh').onclick = showRanking;
  get('rank-close').onclick = () => rank.close();
  if (new URLSearchParams(location.search).get('rank') === '1') void showRanking();

  confirm.onclick = () => {
    if (!user) {
      track('gate');
      accounts.open();
      return;
    }
    if (!selected || review || confirm.disabled) return;
    review = attempt(puzzle.board, { ...selected, side: 'red', orientation });
    const won = review.kind === 'win';
    raySide = won ? 'red' : 'blue';
    track('try');
    if (!won) failedAttempt = true;
    if (won && !solved.has(puzzle.number) && !pending.has(puzzle.number)) {
      const move = { number: puzzle.number, ...selected, orientation, accountId: user.id };
      pending.set(move.number, move);
      savePending();
      void submit(move);
    } else if (won && solved.has(puzzle.number)) {
      track('solve', undefined, undefined, puzzle.number);
    }
    render();
  };
  get('puzzle-retry').onclick = reset;
  get('puzzle-replay').onclick = replay;
  get('puzzle-swap').onclick = () => {
    raySide = raySide === 'red' ? 'blue' : 'red';
    render();
  };
  get('puzzle-hint').onclick = () => {
    if (!user || clue || !failedAttempt) return;
    const [solution] = immediateWinningMoves(puzzle.board.moves, 'red');
    const path = winningPath([...puzzle.board.moves, solution], 'red')!;
    clue = '试着让红光从光源向' + (path[0].direction === 0 ? '上' : '左') + '出发。';
    render();
  };
  get('puzzle-next').onclick = () => {
    daily = false;
    let next = puzzle.number % puzzleCount + 1;
    for (let i = 0; i < puzzleCount - 1; i++) {
      if (!solved.has(next) && !pending.has(next)) break;
      next = next % puzzleCount + 1;
    }
    if (next === puzzle.number) next = puzzle.number % puzzleCount + 1;
    load(next);
    history.replaceState(null, '', puzzleURL());
  };
  get('puzzle-today').onclick = () => {
    daily = true;
    load(todayNumber());
    history.replaceState(null, '', puzzleURL());
  };
  get('puzzle-share').onclick = async () => {
    const url = new URL(sitePath, location.origin);
    url.searchParams.set('p', String(puzzle.number));
    url.searchParams.set('src', 'share');
    const text = (review?.kind === 'win' ? '我解开了光路棋第 ' + puzzle.number + ' 题！' : '红方只有一手能赢。') + '你能躲开蓝方的反杀吗？';
    try {
      if (navigator.share) await navigator.share({ title: '光路棋', text, url: url.href });
      else { await navigator.clipboard.writeText(url.href); toast('题目链接已复制，发给朋友试试'); }
      track('share');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') prompt('复制这道题的链接', url.href);
    }
  };

  field.onkeydown = event => {
    if (review) return;
    const arrows: Record<string, number[]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] };
    if (event.key in arrows) {
      event.preventDefault();
      const [dx, dy] = arrows[event.key];
      let { x, y } = selected ?? { x: 7, y: 7 };
      for (let step = 0; step < SIZE; step++) {
        x = (x - 1 + dx + SIZE) % SIZE + 1;
        y = (y - 1 + dy + SIZE) % SIZE + 1;
        if (legalCell(puzzle.board.moves, x, y)) { selected = { x, y }; break; }
      }
    } else if (event.key.toLowerCase() === 'r') orientation = orientation === '/' ? '\\' : '/';
    else if (event.key === 'Escape') selected = null;
    else if (event.key === 'Enter') { confirm.click(); return; }
    else return;
    render();
  };

  function refreshDay() {
    if (document.hidden) return;
    if (daily && todayNumber() !== puzzle.number) load(todayNumber());
    else updateTitle();
  }
  updateTitle();
  render();
  document.addEventListener('visibilitychange', refreshDay);
  window.setInterval(refreshDay, 60_000);
  return { url: puzzleURL, setUser };
}
