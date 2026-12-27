import { SOURCES, isForbidden, legalCell, legalMove, type GameState, type Orientation, type RayStep, type Side } from './game/rules';

const GRID = 40;
const PAD = 30;
const DIM = GRID * 13 + PAD * 2;
const COLORS = { red: '#f07867', blue: '#79b6ed', grid: '#354245' };
export interface BoardView {
  state: GameState;
  selected: { x: number; y: number } | null;
  orientation: Orientation;
  side: Side;
  interactive: boolean;
  showRays: boolean;
  rayPath?: RayStep[];
  rayLimit?: number;
  raySide?: Side;
  highlight?: { x: number; y: number };
}
export function createBoard(parent: HTMLElement, onSelect: (x: number, y: number) => void) {
  let view: BoardView = { state: { moves: [], turn: 'red', outcome: null }, selected: null, orientation: '/', side: 'red', interactive: false, showRays: true };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DIM * 2;
  canvas.style.width = canvas.style.height = '100%';
  canvas.style.touchAction = 'manipulation';
  canvas.style.userSelect = 'none';
  canvas.style.setProperty('-webkit-tap-highlight-color', 'transparent');
  parent.append(canvas);
  const g = canvas.getContext('2d')!;
  g.scale(2,2);
  g.lineCap = 'round';
  g.font = '14px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let hover: BoardView['selected'] = null;
  let lastMoveKey = '';
  let frame = 0;
  let flashAt = -Infinity;
  function cell(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * DIM / rect.width;
    const y = (event.clientY - rect.top) * DIM / rect.height;
    return { x: Math.floor((x - PAD) / GRID) + 1, y: 13 - Math.floor((y - PAD) / GRID) };
  }
  canvas.onpointermove = event => {
    if (event.pointerType === 'touch') return;
    const next = cell(event);
    if (hover?.x === next.x && hover.y === next.y) return;
    hover = next;
    paint();
  };
  canvas.onpointerleave = () => { hover = null; paint(); };
  canvas.onclick = event => {
    const { x, y } = cell(event);
    if (view.interactive && legalCell(view.state.moves, x, y)) onSelect(x, y);
  };
  function stroke(width: number, color: string, opacity = 1) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.globalAlpha = opacity;
  }
  function fill(color: string, opacity = 1) {
    g.fillStyle = color;
    g.globalAlpha = opacity;
  }
  function line(x: number, y: number, tx: number, ty: number) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(tx, ty);
    g.stroke();
  }
  function dot(x: number, y: number, radius: number) {
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
  }
  function center(x: number, y: number) { return { x: PAD + (x - 0.5) * GRID, y: PAD + (13.5 - y) * GRID }; }
  function mirror(x: number, y: number, orientation: Orientation, color: string, alpha = 1, dashed = false) {
    const p = center(x, y);
    const start = orientation === '/' ? 1 : -1;
    stroke(4, color, alpha);
    if (dashed) {
      for (let i = 0; i < 5; i++) {
        const a = -13 + i * 5.6;
        line(p.x + a, p.y - start * a, p.x + a + 3, p.y - start * (a + 3));
      }
    } else line(p.x - 13, p.y + start * 13, p.x + 13, p.y - start * 13);
    fill(color, alpha * 0.8);
    dot(p.x - 13, p.y + start * 13, 2);
    dot(p.x + 13, p.y - start * 13, 2);
  }
  function paint() {
    g.clearRect(0,0,DIM,DIM);
    fill('#95a9aa');
    for (let index = 1; index <= 13; index++) {
      const position = PAD + (index - .5) * GRID;
      g.fillText(String(index), position, DIM - 12);
      g.fillText(String(index), 11, DIM - position);
    }
    fill('#162124');
    g.fillRect(PAD, PAD, GRID * 13, GRID * 13);
    for (let x = 1; x <= 13; x++) for (let y = 1; y <= 13; y++) {
      const p = center(x, y);
      if (isForbidden(x, y)) {
        fill('#263335', 0.7);
        g.fillRect(p.x - 19, p.y - 19, 38, 38);
        stroke(1, '#607173', 0.45);
        for (let offset = -14; offset <= 14; offset += 7) line(p.x + offset - 3, p.y + 3, p.x + offset + 3, p.y - 3);
      }
    }
    stroke(1, COLORS.grid, 0.8);
    for (let i = 0; i <= 13; i++) {
      line(PAD + i * GRID, PAD, PAD + i * GRID, PAD + 13 * GRID);
      line(PAD, PAD + i * GRID, PAD + 13 * GRID, PAD + i * GRID);
    }
    const last = view.state.moves.at(-1);
    if (last) {
      const p = center(last.x, last.y);
      fill(COLORS[last.side], 0.09);
      g.fillRect(p.x - 19, p.y - 19, 38, 38);
      fill(COLORS[last.side], 0.85);
      dot(p.x + 14, p.y + 14, 2);
      stroke(1.5, COLORS[last.side], 0.85);
      g.strokeRect(p.x - 17, p.y - 17, 34, 34);
      const progress = (performance.now() - flashAt) / 420;
      if (progress < 1) {
        const radius = 17 + 11 * progress;
        stroke(2, COLORS[last.side], 1 - progress);
        g.strokeRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
      }
    }
    if (view.highlight) {
      const p = center(view.highlight.x, view.highlight.y);
      fill('#e8c995', 0.16);
      g.fillRect(p.x - 19, p.y - 19, 38, 38);
      stroke(2, '#e8c995');
      g.strokeRect(p.x - 18, p.y - 18, 36, 36);
    }
    const fullPath = view.rayPath ?? view.state.outcome?.path;
    const path = fullPath?.slice(0, view.rayLimit ?? fullPath.length);
    if (view.showRays && path?.length) {
      const color = COLORS[view.raySide ?? view.state.outcome!.winner as Side];
      for (const [width, alpha] of [[10, 0.06], [5, 0.12], [2, 0.95]]) {
        stroke(width, color, alpha);
        g.beginPath();
        path.forEach((step, index) => {
          const p = center(step.x, step.y);
          if (index === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
        });
        g.stroke();
      }
      for (let i = 2; i < path.length - 1; i += 3) {
        const p = center(path[i].x, path[i].y);
        const previous = center(path[i - 1].x, path[i - 1].y);
        const angle = Math.atan2(p.y - previous.y, p.x - previous.x);
        stroke(1.5, color);
        line(p.x, p.y, p.x - 6 * Math.cos(angle - 0.6), p.y - 6 * Math.sin(angle - 0.6));
        line(p.x, p.y, p.x - 6 * Math.cos(angle + 0.6), p.y - 6 * Math.sin(angle + 0.6));
      }
    }
    for (const move of view.state.moves) {
      const transmitted = view.showRays && path?.some(step => step.x === move.x && step.y === move.y && step.action === 'transmit');
      mirror(move.x, move.y, move.orientation, COLORS[move.side], 1, transmitted);
    }
    for (const side of ['red', 'blue'] as Side[]) {
      const p = center(SOURCES[side].x, SOURCES[side].y);
      const color = COLORS[side];
      const glow = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, 23);
      glow.addColorStop(0, color + '99');
      glow.addColorStop(1, color + '00');
      g.globalAlpha = 1;
      g.fillStyle = glow;
      dot(p.x, p.y, 23);
      fill(side === 'red' ? '#ffdfcb' : '#ddf5ff');
      dot(p.x, p.y, 3.5);
      stroke(2.5, color);
      g.beginPath();
      g.arc(p.x, p.y, 6, 0, Math.PI * 2);
      g.stroke();
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        line(p.x + Math.cos(angle) * 10, p.y + Math.sin(angle) * 10, p.x + Math.cos(angle) * 15, p.y + Math.sin(angle) * 15);
      }
      stroke(5, '#b9c3bc');
      if (side === 'red') {
        line(p.x + 20, p.y - 20, p.x + 20, p.y + 20);
        line(p.x - 20, p.y + 20, p.x + 20, p.y + 20);
      } else {
        line(p.x - 20, p.y - 20, p.x - 20, p.y + 20);
        line(p.x - 20, p.y - 20, p.x + 20, p.y - 20);
      }
    }
    const ghost = view.selected || hover;
    if (view.interactive && ghost && legalCell(view.state.moves, ghost.x, ghost.y)) {
      const p = center(ghost.x, ghost.y);
      const valid = legalMove(view.state.moves, { ...ghost, side: view.side, orientation: view.orientation });
      const color = valid ? COLORS[view.side] : '#e8c995';
      fill(color, 0.12);
      g.fillRect(p.x - 19, p.y - 19, 38, 38);
      stroke(1.5, color, view.selected ? 0.9 : 0.4);
      g.strokeRect(p.x - 18, p.y - 18, 36, 36);
      mirror(ghost.x, ghost.y, view.orientation, color, view.selected ? 0.85 : 0.35);
    }
  }
  function animate() {
    paint();
    if (performance.now() - flashAt < 420) frame = requestAnimationFrame(animate);
  }
  return {
    position(x: number, y: number) {
      const point = center(x, y);
      return { left: `${100 * point.x / DIM}%`, top: `${100 * point.y / DIM}%` };
    },
    update(next: BoardView) {
      view = next;
      const last = view.state.moves.at(-1);
      const nextKey = last ? [view.state.moves.length, last.x, last.y, last.orientation, last.side].join(':') : '';
      if (nextKey !== lastMoveKey) {
        lastMoveKey = nextKey;
        cancelAnimationFrame(frame);
        flashAt = last && !matchMedia('(prefers-reduced-motion: reduce)').matches ? performance.now() : -Infinity;
        animate();
      } else paint();
    },
    destroy() { cancelAnimationFrame(frame); canvas.remove(); }
  };
}
