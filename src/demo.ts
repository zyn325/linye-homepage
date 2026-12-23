import { track } from './activity';
import { createBoard } from './board';
import { DELTA, emptyGame, placeMove, reflect, SIZE, winningPath, type Move, type RayStep, type Side } from './game/rules';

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

export function mountDemo() {
  const home = document.getElementById('home')!;
  const demo = document.createElement('div');
  demo.id = 'demo';
  demo.className = 'hidden';
  demo.innerHTML = '<div class="intro">' +
    '<div class="challenge-meta">新手试玩 · 免注册<button class="text-button" id="demo-skip">直接看原题 →</button></div>' +
    '<h1 aria-live="polite"></h1><p class="intro-copy"></p></div>' +
    '<div class="challenge-field" id="demo-board" aria-label="新手演示棋盘"></div>' +
    '<div class="challenge-actions"><div class="puzzle-controls">' +
    '<button class="orientation hidden" id="demo-beam"></button>' +
    '<button class="primary" id="demo-action"></button></div>' +
    '<div class="puzzle-links"><button class="text-button" id="demo-repeat">从头再试</button>' +
    '<button class="text-button" id="demo-original">挑战原题 →</button></div></div>';
  home.prepend(demo);
  const action = demo.querySelector<HTMLButtonElement>('#demo-action')!;
  const beam = demo.querySelector<HTMLButtonElement>('#demo-beam')!;
  const repeat = demo.querySelector<HTMLButtonElement>('#demo-repeat')!;
  const original = demo.querySelector<HTMLButtonElement>('#demo-original')!;
  const skip = demo.querySelector<HTMLButtonElement>('#demo-skip')!;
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
  let stage = 0;
  let showingReturn = false;
  const board = createBoard(demo.querySelector('#demo-board')!, (x, y) => {
    const expected = stage === 0 ? target : block;
    if (x === expected.x && y === expected.y) action.click();
  });

  function draw(state: typeof first, side: Side, path?: RayStep[], highlight?: Move) {
    clearTimeout(timer);
    let limit = matchMedia('(prefers-reduced-motion: reduce)').matches ? path?.length : 1;
    function paint() {
      board.update({ state, side: 'red', selected: null, orientation: highlight?.orientation ?? '/',
        interactive: !!highlight, highlight, showRays: !!path, raySide: side, rayPath: path, rayLimit: limit });
      if (path && limit && limit < path.length) {
        limit++;
        timer = window.setTimeout(paint, 50);
      }
    }
    paint();
  }

  function show(step: number) {
    stage = step;
    const title = demo.querySelector('h1')!;
    const copy = demo.querySelector('.intro-copy')!;
    beam.classList.toggle('hidden', step !== 3);
    repeat.hidden = step === 0;
    original.hidden = step !== 3;
    skip.hidden = step === 3;
    if (step === 0) {
      title.innerHTML = '打中蓝方，<span>就赢了？</span>';
      copy.innerHTML = '你执红方。红光从左上绕到右边。<br>点金框放一面镜子，把红光引向蓝方。';
      action.textContent = '在金框放一面 ╱ 镜';
      draw(first, 'red', redPath.slice(0, redPath.findIndex(p => p.x === target.x && p.y === target.y)), target);
    } else if (step === 1) {
      title.innerHTML = '红光<span>打中了！</span>';
      copy.innerHTML = '但这面镜子，蓝光也能用。<br>沿着红线倒着走，会打到谁？';
      action.textContent = '看看蓝光怎么走';
      draw(lost, 'red', redPath);
      track('demo');
    } else if (step === 2) {
      title.innerHTML = '双方命中，<span>你输了</span>';
      copy.innerHTML = '双方同时命中，最后落子的人输。<br>换个开局，把 (3, 11) 的红镜放到金框。';
      action.textContent = '换个摆法，再放同一面镜子';
      draw(lost, 'blue', lost.outcome!.path, block);
    } else {
      title.innerHTML = '这次，<span>你赢了！</span>';
      copy.innerHTML = '红光能穿过自己的红镜，蓝光遇到它却必须转弯。<br>这面虚线红镜，挡住了回程的蓝光。';
      showingReturn = false;
      beam.textContent = '看蓝光回程';
      action.textContent = localStorage.getItem('lightpath-ai') ? '人机对战' : '来一局入门人机';
      draw(won, 'red', won.outcome!.path);
      track('learned');
    }
  }

  function open() {
    home.classList.add('show-demo');
    demo.classList.remove('hidden');
    show(0);
    window.scrollTo(0, 0);
  }

  function close() {
    clearTimeout(timer);
    home.classList.remove('show-demo');
    demo.classList.add('hidden');
    if (new URLSearchParams(location.search).get('src') === 'bili') sessionStorage.setItem('bili-intro-seen', '1');
    window.scrollTo(0, 0);
  }

  action.onclick = () => {
    if (stage < 3) show(stage + 1);
    else {
      close();
      document.getElementById('quick-start')!.click();
    }
  };
  beam.onclick = () => {
    if (!showingReturn) {
      showingReturn = true;
      beam.textContent = '看红光去程';
      demo.querySelector('.intro-copy')!.innerHTML = '看左上方，蓝光撞上红镜后向右飞出棋盘。<br>红方光源安全了。';
      draw(won, 'blue', deflected);
    } else show(3);
  };
  skip.onclick = original.onclick = close;
  repeat.onclick = () => show(0);
  document.getElementById('open-demo')!.onclick = open;
  const query = new URLSearchParams(location.search);
  if (query.get('src') === 'bili' && query.get('p') === '1' && !sessionStorage.getItem('bili-intro-seen')
    && !query.has('room') && !query.has('account') && !query.has('rank') && !query.has('mode') && !location.pathname.startsWith('/admin')) open();
}
