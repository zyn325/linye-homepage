import { track } from './activity';
import { createBoard } from './board';
import { immediateWinningMoves } from './game/ai';
import { attempt, challenge, puzzleCount, todayNumber } from './game/challenge';
import { legalCell, legalMove, SIZE, winningPath, type Orientation, type Side } from './game/rules';

export function mountChallenge(toast: (message: string) => void, sitePath: string) {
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
  let hint = 0;
  let clue = '';
  let hintedCell: { x: number; y: number } | undefined;
  const field = get('puzzle-board');
  const result = get('puzzle-result');
  const confirm = button('puzzle-confirm');
  const progress = get('puzzle-progress');
  const board = createBoard(field, (x, y) => {
    selected = { x, y };
    render();
  });
  const solvedKey = () => 'mate-v1-' + puzzle.number;
  const puzzleURL = () => daily ? sitePath : sitePath + '?p=' + puzzle.number;
  const directions = [['puzzle-slash', '/'], ['puzzle-backslash', '\\']] as const;

  function paint(rayLimit?: number) {
    const redPath = review?.kind === 'both' && raySide === 'red' ? review.redPath : undefined;
    const counterMove = review?.kind === 'counter' ? selected : null;
    board.update({
      state: review?.state ?? puzzle.board, side: 'red', orientation,
      selected: review ? null : selected, interactive: !review,
      highlight: review ? counterMove ?? undefined : hintedCell,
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
    get('puzzle-controls').classList.toggle('hidden', !!review);
    get('puzzle-review').classList.toggle('hidden', !review);
    get('quick-start').classList.toggle('hidden', review?.kind !== 'win' || !!localStorage.getItem('lightpath-ai'));
    get('puzzle-hint').classList.toggle('hidden', !!review || hint >= 3);
    get('puzzle-hint').textContent = ['给点提示', '再提示一下', '标出落点'][hint] ?? '';
    progress.textContent = localStorage.getItem(solvedKey()) ? '已解开 ✓' : '第 ' + (puzzle.board.moves.length + 1) + ' 手';
    if (!review) {
      const invalid = selected && !legalMove(puzzle.board.moves, { ...selected, orientation, side: 'red' });
      confirm.disabled = !selected || !!invalid;
      for (const [id, value] of directions) {
        button(id).classList.toggle('active', orientation === value);
        button(id).setAttribute('aria-pressed', String(orientation === value));
      }
      const coordinate = selected ? '(' + selected.x + ', ' + selected.y + ')　' : '';
      const guide = selected ? '红光遇红镜可反射或直行，遇蓝镜必须反射。' : '点选棋盘空格，选择镜面朝向，再确认落子。';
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
    hint = 0;
    clue = '';
    hintedCell = undefined;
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
  confirm.onclick = () => {
    if (!selected || review || confirm.disabled) return;
    review = attempt(puzzle.board, { ...selected, side: 'red', orientation });
    const won = review.kind === 'win';
    raySide = won ? 'red' : 'blue';
    if (won) localStorage.setItem(solvedKey(), '1');
    track(won ? 'solve' : 'try');
    render();
  };
  get('puzzle-retry').onclick = reset;
  get('puzzle-replay').onclick = replay;
  get('puzzle-swap').onclick = () => {
    raySide = raySide === 'red' ? 'blue' : 'red';
    render();
  };
  get('puzzle-hint').onclick = () => {
    selected = null;
    const [solution] = immediateWinningMoves(puzzle.board.moves, 'red');
    hint++;
    if (hint === 1) {
      const path = winningPath([...puzzle.board.moves, solution], 'red')!;
      clue = '从红方光源向' + (path[0].direction === 0 ? '上' : '左') + '出发，遇到红镜也可以直行。';
    } else if (hint === 2) {
      clue = '试试横坐标为 ' + solution.x + ' 的这一列。';
    } else {
      hintedCell = { x: solution.x, y: solution.y };
      selected = hintedCell;
      clue = '金框是落点。哪种朝向能让红方获胜？';
    }
    render();
  };
  get('puzzle-next').onclick = () => {
    daily = false;
    load(puzzle.number % puzzleCount + 1);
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
    const text = '红方只有一手能赢。你能躲开蓝方的反杀吗？';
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
  return puzzleURL;
}
