import type { AccountUser, Leaderboard, PuzzleReceipt } from '../shared/accounts';
import type { createAccounts } from './accounts';
import { randomId, track } from './activity';
import { createBoard } from './board';
import { immediateWinningMoves } from './game/ai';
import { attempt, challenge, practiceOnly, puzzleCount, rankedAttempts, todayNumber, type PuzzleStatus } from './game/challenge';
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
  const solved = new Set<number>();
  const statuses = new Map<number, PuzzleStatus>();
  const hint = button('puzzle-hint');
  const score = get('puzzle-score');
  const rank = get('rank-dialog') as HTMLDialogElement;
  const sync = button('puzzle-sync');
  type Placement = { x: number; y: number; orientation: Orientation };
  type Submission = { number: number; accountId: string } & (
    { hint: true } | (Placement & { hint?: false; requestId?: string })
  );
  const pending = new Map<number, Submission>();
  const sending = new Set<Submission>();
  let clue = '';
  function showClue() {
    const [solution] = immediateWinningMoves(puzzle.board.moves, 'red');
    const path = winningPath([...puzzle.board.moves, solution], 'red')!;
    clue = '试着让红光从光源向' + (path[0].direction === 0 ? '上' : '左') + '出发。';
  }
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
      selected: review ? null : selected, interactive: !review && !pending.has(puzzle.number),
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
    get('open-demo').classList.toggle('hidden', !!review);
    get('puzzle-controls').classList.toggle('hidden', !!review);
    get('puzzle-review').classList.toggle('hidden', !review);
    get('quick-start').classList.toggle('hidden', review?.kind !== 'win' || !!localStorage.getItem('lightpath-ai'));
    const status = statuses.get(puzzle.number);
    const busy = pending.has(puzzle.number);
    if (status?.hinted && !clue) showClue();
    hint.classList.toggle('hidden', !!review || !status?.mistakes || !!clue || !user || solved.has(puzzle.number));
    hint.disabled = busy;
    get('puzzle-share').textContent = review?.kind === 'win' ? '挑战朋友 ↗' : '分享本题 ↗';
    updateProgress();
    if (!review) {
      const invalid = selected && !legalMove(puzzle.board.moves, { ...selected, orientation, side: 'red' });
      confirm.disabled = busy || (!!user && (!selected || !!invalid));
      confirm.textContent = user ? '确认落子' : '登录挑战';
      for (const [id, value] of directions) {
        button(id).disabled = busy;
        button(id).classList.toggle('active', orientation === value);
        button(id).setAttribute('aria-pressed', String(orientation === value));
      }
      const coordinate = selected ? '(' + selected.x + ', ' + selected.y + ')　' : '';
      const guide = selected ? '红光遇红镜可反射或直行，遇蓝镜必须反射。' : user
        ? '点选棋盘空格，选择镜面朝向，再确认落子。'
        : '可以先选格和朝向，登录后确认落子。';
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
    const status = statuses.get(puzzle.number);
    const practice = practiceOnly(status);
    score.classList.toggle('practice', practice);
    if (!user) {
      score.textContent = '每题限 ' + rankedAttempts + ' 次计分机会 · 独立解开可上榜';
    } else if (solved.has(puzzle.number)) {
      score.textContent = practice ? '练习已完成 · 仅保存进度' : '本题已计入排行榜 ✓';
    } else if (practice) {
      score.textContent = (status?.hinted ? '已查看提示' : '已答错 ' + rankedAttempts + ' 次') + ' · 本题仅供练习';
    } else {
      const remaining = rankedAttempts - (status?.mistakes ?? 0);
      score.textContent = '计分机会剩 ' + remaining + ' 次 · 查看提示后本题不计分';
    }
    sync.classList.toggle('hidden', !pending.size);
    sync.disabled = [...pending.values()].every(move => sending.has(move));
    sync.textContent = sync.disabled ? '正在确认…' : '有 ' + pending.size + ' 题待同步，点击重试';
  }

  function savePending() {
    if (user) sessionStorage.setItem('puzzle-pending-' + user.id, JSON.stringify([...pending.values()]));
    updateProgress();
  }

  function showAttempt(move: Placement) {
    selected = { x: move.x, y: move.y };
    orientation = move.orientation;
    review = attempt(puzzle.board, { ...selected, orientation, side: 'red' });
    raySide = review.kind === 'win' ? 'red' : 'blue';
    return review;
  }

  function enqueue(action: Submission) {
    pending.set(action.number, action);
    savePending();
    void submit(action);
    render();
  }

  async function submit(move: Submission) {
    if (sending.has(move)) return;
    sending.add(move);
    updateProgress();
    try {
      const response = await fetch(move.hint ? '/api/puzzles/hint' : '/api/puzzles/attempt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(move),
        signal: AbortSignal.timeout(20000), keepalive: true
      });
      if (pending.get(move.number) !== move) return;
      if (response.status === 401 || response.status === 409) {
        toast('登录状态已变更，请登录原账号同步进度');
        await accounts.refresh();
        return;
      }
      if (response.status === 400) {
        pending.delete(move.number);
        savePending();
        render();
        toast('落子无效，请重新选择');
        return;
      }
      if (!response.ok) throw new Error();
      const data: PuzzleReceipt = await response.json();
      if (pending.get(move.number) !== move) return;
      pending.delete(move.number);
      statuses.set(move.number, { mistakes: data.mistakes, hinted: data.hinted });
      if (data.solved) {
        solved.add(move.number);
        track('solve', undefined, undefined, move.number);
      }
      savePending();
      if (move.number === puzzle.number) {
        if (!move.hint && !review) showAttempt(move);
        render();
      }
      if (rank.open && data.solved) void showRanking();
    } catch {
      if (pending.get(move.number) === move) toast('进度同步失败，请点击重试');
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
      statuses.clear();
      if (user) load(puzzle.number);
      if (next) {
        try {
          const saved: Submission[] = JSON.parse(sessionStorage.getItem('puzzle-pending-' + next.id) || '[]');
          for (const move of saved) if (move.accountId === next.id) pending.set(move.number, move);
        } catch { pending.clear(); }
      }
    }
    user = next;
    for (const [key, status] of Object.entries(user?.puzzleStatus ?? {})) {
      const number = Number(key);
      const old = statuses.get(number);
      if (!old || (!old.hinted && status.mistakes >= old.mistakes)) statuses.set(number, status);
      if (status.hinted && pending.get(number)?.hint) pending.delete(number);
    }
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
      status.textContent = data.self ? '我的排名　' + data.self.rank + ' 名　·　计分 ' + data.self.count + ' 题'
        : !data.rows.length ? '榜首还空着，独立解题来争第一。' : user ? '获得 1 分即可上榜' : '登录后挑战，获得 1 分即可上榜';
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
    const move = { ...selected, orientation };
    track('try');
    const completed = solved.has(puzzle.number);
    if (completed || practiceOnly(statuses.get(puzzle.number))) {
      const won = showAttempt(move).kind === 'win';
      if (won && completed) track('solve', undefined, undefined, puzzle.number);
      if (!won || completed) return render();
    }
    // A ranked move or hint is only revealed after the server has recorded it.
    enqueue({ number: puzzle.number, ...move, accountId: user.id, requestId: randomId() });
  };
  get('puzzle-retry').onclick = reset;
  get('puzzle-replay').onclick = replay;
  get('puzzle-swap').onclick = () => {
    raySide = raySide === 'red' ? 'blue' : 'red';
    render();
  };
  hint.onclick = () => {
    const status = statuses.get(puzzle.number);
    if (!user || clue || !status?.mistakes || review || hint.disabled || solved.has(puzzle.number)) return;
    if (!practiceOnly(status) && !window.confirm('查看提示后，本题将永久转为练习。解开会保存进度，但不计入排行榜。确定查看吗？')) return;
    enqueue({ number: puzzle.number, accountId: user.id, hint: true });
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
    if (review || pending.has(puzzle.number)) return;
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
