import { challenge, puzzleCount, todayNumber, type Point } from './game/challenge';
import { SOURCES } from './game/rules';
import { track } from './activity';

export function mountChallenge(toast: (message: string) => void) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const canvas = get<HTMLCanvasElement>('puzzle-board');
  const ctx = canvas.getContext('2d')!;
  const requested = Number(new URLSearchParams(location.search).get('p'));
  const fixed = Number.isInteger(requested) && requested > 0 && requested <= puzzleCount;
  let puzzle = challenge(fixed ? requested : todayNumber());
  const red = '#ff8171', blue = '#78bdff', gold = '#f1ce91';
  let selection = -1, frame = 0;
  let followingDay = !fixed;
  const letters = ['A', 'B'];
  const buttons = letters.map(letter => get('place-' + letter));
  const targets = letters.map(letter => get('target-' + letter));
  const result = get('puzzle-result');

  function paint(progress: number) {
    const { board, options } = puzzle;
    const chosen = options[selection];
    const points = [...board.moves, ...options.map(o => o.target), SOURCES.red, SOURCES.blue];
    const left = Math.min(...points.map(p => p.x)) - 1;
    const top = Math.max(...points.map(p => p.y)) + 1;
    const columns = Math.max(...points.map(p => p.x)) - left + 2;
    const rows = top - Math.min(...points.map(p => p.y)) + 2;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const cell = Math.min(width / columns, height / rows);
    const dpr = canvas.width / width;
    const originX = (width - columns * cell) / 2 + cell / 2;
    const originY = (height - rows * cell) / 2 + cell / 2;
    const x = (p: Point) => originX + (p.x - left) * cell;
    const y = (p: Point) => originY + (top - p.y) * cell;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    function line(a: number, b: number, c: number, d: number, color: string, size: number) {
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    }
    for (let i = -5; i <= columns + 5; i++) {
      const u = originX + (i - .5) * cell;
      line(u, 0, u, height, '#35494b', .8);
    }
    for (let i = -5; i <= rows + 5; i++) {
      const v = originY + (i - .5) * cell;
      line(0, v, width, v, '#35494b', .8);
    }
    function light(path: Point[], tint: string, amount: number, offset = 0) {
      const length = amount * (path.length - 1);
      ctx.shadowColor = tint;
      ctx.shadowBlur = 10 * dpr;
      for (let i = 0; i < length; i++) {
        const from = path[i], to = path[i+1];
        const dx = x(to) - x(from), dy = y(to) - y(from);
        const u = x(from) + offset, v = y(from) + offset;
        const step = Math.min(1, length - i);
        line(u,v,u + dx*step,v + dy*step,tint,2.3);
        if (i % 3 === 1 && step > .6) {
          const mx = u + .55 * dx, my = v + .55 * dy;
          for (const k of [-.11,.11]) line(mx,my,mx - dx*.15 + dy*k,my - dy*.15 - dx*k,tint,1.8);
        }
      }
      ctx.shadowBlur = 0;
    }
    if (chosen) {
      light(chosen.red,red,Math.min(1,progress*2),-2);
      light(chosen.blue,blue,Math.max(0,progress*2-1),2);
    } else {
      const first = options[0].red;
      const fork = first.findIndex((p,i) => p.direction !== options[1].red[i]?.direction);
      if (fork === 0) {
        for (const option of options) light(option.red.slice(0,3),red,1);
      } else light(first.slice(0, fork+1),red,1);
    }
    const mirrors = chosen ? [...board.moves, { ...chosen.target, orientation: puzzle.orientation, side: 'red' }] : board.moves;
    for (const mirror of mirrors) {
      const radius = cell * .32, slope = mirror.orientation === '/' ? 1 : -1;
      const color = mirror.side === 'red' ? red : blue;
      if (chosen?.red.some(s => s.action === 'transmit' && s.x === mirror.x && s.y === mirror.y)) ctx.setLineDash([cell*.12,cell*.085]);
      line(x(mirror)-radius,y(mirror)+radius*slope,x(mirror)+radius,y(mirror)-radius*slope,color,Math.max(3.2,cell*.11));
      ctx.setLineDash([]);
    }
    for (const side of ['red','blue'] as const) {
      const p = SOURCES[side], u = x(p), v = y(p);
      const tint = side === 'red' ? red : blue;
      const wall = cell * (side === 'red' ? .48 : -.48);
      line(u+wall,v-wall,u+wall,v+wall,'#b7c5bc',3);
      line(u+wall,v+wall,u-wall,v+wall,'#b7c5bc',3);
      ctx.shadowColor = tint;
      ctx.shadowBlur = 16 * dpr;
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.arc(u,v,cell*.39,0,Math.PI*2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#101b20';
      ctx.font = 'bold ' + Math.max(12,cell*.43) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(side === 'red' ? '红' : '蓝',u,v);
    }
    options.forEach(({target},i) => {
      const marker = targets[i];
      marker.style.left = x(target) + 'px';
      marker.style.top = y(target) + 'px';
      marker.style.setProperty('--cell', cell * .87 + 'px');
      marker.classList.toggle('placed', !!chosen);
      if (chosen) {
        ctx.font = '600 13px sans-serif';
        ctx.fillStyle = gold;
        ctx.fillText(letters[i], x(target) + (target.x === 9 ? cell : 0), y(target) + (target.x === 9 ? 0 : cell));
      }
    });
  }
  function resize() {
    canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
    canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
    paint(1);
  }
  function load(number: number) {
    cancelAnimationFrame(frame);
    puzzle = challenge(number);
    selection = -1;
    get('puzzle-mirror').textContent = puzzle.orientation === '/' ? '╱' : '╲';
    get('puzzle-title').textContent = (number === todayNumber() ? '每日一题' : '一手挑战') + '  /  ' + String(number).padStart(2,'0');
    get('quick-start').classList.add('hidden');
    get('puzzle-progress').textContent = localStorage.getItem('solved-' + number) ? '已解开' : '红方落镜';
    result.textContent = '红光可以穿过红镜，蓝光碰到红镜必须转弯。';
    buttons.forEach(button => button.setAttribute('aria-pressed','false'));
    resize();
  }
  function choose(i: number) {
    cancelAnimationFrame(frame);
    selection = i;
    get('quick-start').classList.toggle('hidden', !!localStorage.getItem('lightpath-ai'));
    const {won} = puzzle.options[i];
    track(won ? 'solve' : 'try');
    if (won) {
      localStorage.setItem('solved-' + puzzle.number, '1');
      get('puzzle-progress').textContent = '已解开';
    }
    buttons.forEach((button,index) => button.setAttribute('aria-pressed',String(index === i)));
    result.textContent = won ? '红方赢了！红光穿过虚线镜，蓝光回程时却被它折走。' : '蓝方赢了！蓝光沿原路返回，双方同时命中，落子方输。';
    const start = performance.now();
    function animate(time: number) {
      const progress = Math.min(1,Math.max(0,(time-start)/2000));
      paint(progress);
      if (progress < 1) frame = requestAnimationFrame(animate);
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) paint(1);
    else frame = requestAnimationFrame(animate);
  }
  buttons.forEach((button,i) => { button.onclick = targets[i].onclick = () => choose(i); });
  get('puzzle-next').onclick = () => {
    followingDay = false;
    load(puzzle.number % puzzleCount + 1);
    const url = new URL(location.href);
    url.searchParams.set('p',String(puzzle.number));
    history.replaceState(null,'',url);
  };
  get('puzzle-share').onclick = async () => {
    const url = new URL('.',location.href);
    url.searchParams.set('p',String(puzzle.number));
    url.searchParams.set('src','share');
    const text = '两格都能击中对手，只有一格能赢。你选 A 还是 B？';
    try {
      if (navigator.share) await navigator.share({ title: '光路棋', text, url: url.href });
      else { await navigator.clipboard.writeText(url.href); toast('题目链接已复制，发给朋友试试'); }
      track('share');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') prompt('复制这道题的链接',url.href);
    }
  };
  load(puzzle.number);
  new ResizeObserver(resize).observe(canvas);
  function refreshDay() {
    if (!document.hidden && followingDay && todayNumber() !== puzzle.number) load(todayNumber());
  }
  document.addEventListener('visibilitychange', refreshDay);
  window.setInterval(refreshDay, 60_000);
}
