import { track } from './activity';
import { createBoard } from './board';
import { DELTA, emptyGame, legalMove, placeMove, reflect, SIZE, winningPath, type Move, type Orientation, type RayStep, type Side } from './game/rules';
import { practice } from './game/tutorial';

const target: Move = { x: 12, y: 5, side: 'red', orientation: '/' };
const block: Move = { x: 5, y: 11, side: 'red', orientation: '\\' };

function example(protectedPath: boolean) {
  const mirrors: Move[] = [
    { x: 5, y: 13, side: 'red', orientation: '/' },
    { x: 12, y: 13, side: 'blue', orientation: '\\' },
    protectedPath ? block : { ...block, x: 3 },
    { x: 9, y: 3, side: 'blue', orientation: '/' }
  ];
  return mirrors.reduce(placeMove, emptyGame());
}

export function mountDemo(toast: (message: string) => void) {
  const home = document.getElementById('home')!;
  const demo = document.createElement('div');
  demo.id = 'demo';
  demo.className = 'hidden';
  demo.innerHTML = '<div class="intro">' +
    '<div class="challenge-meta">新手试玩 · 免注册<button class="text-button" id="demo-skip"></button></div>' +
    '<h1 aria-live="polite"></h1><p class="intro-copy"></p></div>' +
    '<div class="challenge-field" id="demo-board" aria-label="新手演示棋盘">' +
    '<button id="demo-target" aria-label="在金框放镜" hidden></button></div>' +
    '<div class="challenge-actions"><div class="puzzle-controls">' +
    '<button class="orientation hidden" id="practice-slash" aria-label="正斜镜">╱</button>' +
    '<button class="orientation hidden" id="practice-backslash" aria-label="反斜镜">╲</button>' +
    '<button class="orientation hidden" id="demo-beam"></button>' +
    '<button class="primary" id="demo-action"></button></div>' +
    '<div class="puzzle-links"><button class="text-button" id="demo-repeat">从头再试</button>' +
    '<button class="text-button" id="practice-start">自己解一题</button>' +
    '<button class="text-button" id="practice-share">考考朋友 ↗</button>' +
    '<button class="text-button" id="demo-original"></button></div></div>';
  home.prepend(demo);
  const action = demo.querySelector<HTMLButtonElement>('#demo-action')!;
  const marker = demo.querySelector<HTMLButtonElement>('#demo-target')!;
  marker.onclick = () => action.click();
  const beam = demo.querySelector<HTMLButtonElement>('#demo-beam')!;
  const repeat = demo.querySelector<HTMLButtonElement>('#demo-repeat')!;
  const original = demo.querySelector<HTMLButtonElement>('#demo-original')!;
  const skip = demo.querySelector<HTMLButtonElement>('#demo-skip')!;
  const title = demo.querySelector('h1')!;
  const copy = demo.querySelector('.intro-copy')!;
  const start = demo.querySelector<HTMLButtonElement>('#practice-start')!;
  const share = demo.querySelector<HTMLButtonElement>('#practice-share')!;
  const slash = demo.querySelector<HTMLButtonElement>('#practice-slash')!;
  const backslash = demo.querySelector<HTMLButtonElement>('#practice-backslash')!;
  const query = new URLSearchParams(location.search);
  const fromVideo = query.get('src') === 'bili' && query.get('p') === '1';
  const seen = 'lightpath-intro-seen';
  let selection: { x: number; y: number } | null = null;
  let orientation: Orientation = '/';
  let misses = 0;
  const first = example(false);
  const lost = placeMove(first, target);
  const won = placeMove(example(true), target);
  const redPath = winningPath(lost.moves, 'red')!;
  const bluePath = lost.outcome!.path;
  // The returning beam follows the same route until the new red mirror turns it toward the edge.
  const turn = bluePath.findIndex(p => p.x === block.x && p.y === block.y);
  const direction = reflect(bluePath[turn].direction, block.orientation);
  const [dx, dy] = DELTA[direction];
  const deflected = bluePath.slice(0, turn);
  deflected.push({ x: block.x, y: block.y, direction, action: 'reflect' });
  for (let x = block.x + dx, y = block.y + dy; x >= 1 && x <= SIZE && y >= 1 && y <= SIZE; x += dx, y += dy) {
    deflected.push({ x, y, direction });
  }
  let timer = 0;
  let returnTimer = 0;
  let stage = 0;
  let showingReturn = false;
  const board = createBoard(demo.querySelector('#demo-board')!, (x, y) => {
    if (stage === 4) {
      selection = { x, y };
      track('select');
      preview();
      return;
    }
    const expected = stage === 0 ? target : block;
    if (x === expected.x && y === expected.y) action.click();
    else toast('点金框，或用棋盘旁的金色按钮落镜。');
  });

  function preview() {
    for (const button of [slash, backslash]) {
      const active = button === (orientation === '/' ? slash : backslash);
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    const valid = selection && legalMove(practice.moves, { ...selection, orientation, side: 'red' });
    action.disabled = !valid;
    action.textContent = selection ? `落镜 (${selection.x}, ${selection.y})` : '先选空格';
    copy.innerHTML = selection && !valid ? '这面镜子会和红镜连成直线。<br>试试另一种朝向。'
      : '让红光从右边或下方击中蓝方。<br>点空格，选镜面朝向，再点「落镜」。';
    board.update({ state: practice, selected: selection, orientation, side: 'red', interactive: true, showRays: false });
  }

  function tryMove() {
    if (!selection || action.disabled) return;
    const result = placeMove(practice, { ...selection, orientation, side: 'red' });
    track('practice');
    if (result.outcome?.winner === 'red') {
      show(5);
      draw(result, 'red', result.outcome.path);
      track('cleared');
      return;
    }
    misses++;
    title.innerHTML = '差一点，<span>再试试</span>';
    copy.innerHTML = misses === 1 ? '红光还没接通。红镜可以透光，蓝镜必须反射。<br>换个位置或朝向，再落一次。'
      : '试着让红光向左，穿过第一面红镜。<br>到左下角的蓝镜后，它会往哪儿走？';
  }

  slash.onclick = () => { orientation = '/'; preview(); };
  backslash.onclick = () => { orientation = '\\'; preview(); };

  function draw(state: typeof first, side: Side, path?: RayStep[], highlight?: Move) {
    clearTimeout(timer);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let limit = reduced ? path?.length : 1;
    function paint() {
      board.update({ state, side: 'red', selected: null, orientation: highlight?.orientation ?? '/',
        interactive: !!highlight, highlight, showRays: !!path, raySide: side, rayPath: path, rayLimit: limit });
      if (path && limit && limit < path.length) {
        limit++;
        timer = window.setTimeout(paint, 50);
      } else if (stage === 1 && !reduced) {
        returnTimer = window.setTimeout(() => show(2), 900);
      }
    }
    paint();
  }

  function show(step: number) {
    clearTimeout(timer);
    clearTimeout(returnTimer);
    stage = step;
    marker.hidden = step !== 0 && step !== 2;
    if (!marker.hidden) {
      const cell = step === 0 ? target : block;
      const position = board.position(cell.x, cell.y);
      marker.style.left = position.left;
      marker.style.top = position.top;
      marker.textContent = cell.orientation === '/' ? '╱' : '╲';
      marker.setAttribute('aria-label', step === 0 ? '在金框放镜' : '换个开局，挡住蓝光');
    }
    action.disabled = false;
    const numbered = new URLSearchParams(location.search).has('p');
    original.textContent = numbered ? '挑战原题 →' : '每日一题 →';
    skip.textContent = numbered ? '直接看原题 →' : '每日一题 →';
    beam.classList.toggle('hidden', step !== 3);
    slash.classList.toggle('hidden', step !== 4);
    backslash.classList.toggle('hidden', step !== 4);
    repeat.hidden = step === 0 || step === 3;
    repeat.textContent = step >= 4 ? '看演示' : '从头再试';
    start.hidden = step !== 0 && step !== 3;
    share.hidden = step < 4;
    original.hidden = step !== 3 && step !== 5;
    skip.hidden = !original.hidden;
    if (step === 0) {
      title.innerHTML = '打中蓝方，<span>就赢了？</span>';
      copy.innerHTML = '你是红方，点亮起的金框放镜。<br>红光会拐弯，打中蓝方光源。';
      action.textContent = '放下镜子，看看谁赢';
      draw(first, 'red', redPath.slice(0, redPath.findIndex(p => p.x === target.x && p.y === target.y) + 1), target);
    } else if (step === 1) {
      title.innerHTML = '红光<span>打中了！</span>';
      copy.innerHTML = '蓝光也能用这面镜子。<br>沿着红线倒着走，会打到谁？';
      action.textContent = '看看蓝光怎么走';
      draw(lost, 'red', redPath);
      track('demo');
    } else if (step === 2) {
      title.innerHTML = '蓝光反杀，<span>你输了</span>';
      copy.innerHTML = '双方同时命中，最后放镜的人输。<br>换个开局，把左上角的红镜移到金框。';
      action.textContent = '移好红镜，再试一次';
      draw(lost, 'blue', lost.outcome!.path, block);
    } else if (step === 3) {
      title.innerHTML = '这次，<span>你赢了！</span>';
      copy.innerHTML = '红光能穿过自己的红镜，蓝光遇到它却必须转弯。<br>这面虚线红镜，挡住了回程的蓝光。';
      showingReturn = false;
      beam.textContent = '看蓝光回程';
      action.textContent = localStorage.getItem('lightpath-ai') ? '人机对战' : '来一局入门人机';
      draw(won, 'red', won.outcome!.path);
      track('learned');
    } else if (step === 4) {
      title.innerHTML = '换你了，<span>一手能赢吗？</span>';
      selection = null;
      orientation = '/';
      misses = 0;
      preview();
    } else {
      title.innerHTML = '这一手，<span>你赢了！</span>';
      copy.innerHTML = '红光从下方击中蓝方。蓝光原路返回时，<br>会被 (3, 9) 的红镜挡开。';
      action.textContent = localStorage.getItem('lightpath-ai') ? '人机对战' : '来一局入门人机';
    }
  }

  function open(step = 0) {
    home.classList.add('show-demo');
    demo.classList.remove('hidden');
    show(step);
    window.scrollTo(0, 0);
  }

  function close() {
    if (!home.classList.contains('show-demo')) return;
    clearTimeout(timer);
    clearTimeout(returnTimer);
    home.classList.remove('show-demo');
    demo.classList.add('hidden');
    localStorage.setItem(seen, '1');
    if (fromVideo) sessionStorage.setItem('bili-intro-seen', '1');
    if (new URLSearchParams(location.search).has('practice')) history.replaceState(null, '', location.pathname);
    window.scrollTo(0, 0);
  }

  action.onclick = () => {
    if (stage < 3) show(stage + 1);
    else if (stage === 4) tryMove();
    else {
      close();
      document.getElementById('quick-start')!.click();
    }
  };
  beam.onclick = () => {
    if (!showingReturn) {
      showingReturn = true;
      beam.textContent = '看红光去程';
      copy.innerHTML = '看左上方，蓝光撞上红镜后向右飞出棋盘。<br>红方光源安全了。';
      draw(won, 'blue', deflected);
    } else show(3);
  };
  skip.onclick = original.onclick = close;
  repeat.onclick = () => show(0);
  start.onclick = () => show(4);
  share.onclick = async () => {
    const url = new URL('?practice=1&src=practice', location.href).href;
    try {
      if (navigator.share) await navigator.share({ title: '光路棋', text: '只放一面红镜，能打中蓝方又躲过反杀吗？', url });
      else { await navigator.clipboard.writeText(url); toast('练习题链接已复制'); }
      track('share');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') prompt('复制免注册练习题链接', url);
    }
  };
  document.getElementById('open-demo')!.onclick = () => open();
  const explicit = ['room', 'account', 'rank', 'mode'].some(key => query.has(key)) || location.pathname.startsWith('/admin');
  const returning = [seen, 'lightpath-name', 'lightpath-ai', 'lightpath-tutorial-done', 'lightpath-visitor']
    .some(key => localStorage.getItem(key));
  if (!explicit) {
    if (fromVideo && !sessionStorage.getItem('bili-intro-seen')) open();
    else if (!query.has('p') && query.get('practice') === '1') open(4);
    else if (!query.has('p') && !returning) open();
  }
  return { close, dismissWelcome() {
    if (stage === 0 && !fromVideo && !returning && !query.has('practice')) close();
  } };
}
