import { JSX, PointerEvent as ReactPointerEvent, useRef, useState } from 'react';
import { Board, COLS, Move, Piece, ROWS, Side, Square, fileNumber, findKing, sameSquare } from '../engine';
import { pieceLabel } from './pieces';

const CELL = 60;
const PAD = 60;
const W = PAD * 2 + CELL * (COLS - 1);
const H = PAD * 2 + CELL * (ROWS - 1);
const R = 26;

interface Props {
  board: Board;
  flipped: boolean;
  selected: Square | null;
  targets: Square[];
  lastMove: Move | null;
  checkSide: Side | null;
  interactive: boolean;
  onSquareClick: (sq: Square) => void;
  /** Quân ở ô này có kéo được không (quân của bên đang đi). Không truyền = không kéo thả. */
  canDrag?: (sq: Square) => boolean;
  /** Bắt đầu kéo một quân: chọn quân đó để hiện các ô đi được. */
  onSelect?: (sq: Square) => void;
  /** Thả quân đang kéo xuống ô `to`. */
  onDrop?: (from: Square, to: Square) => void;
}

interface Placed {
  id: number;
  piece: Piece;
  r: number;
  c: number;
}

/**
 * Gán cho mỗi quân một số id cố định giữa các lần vẽ, để quân di chuyển thì
 * phần tử SVG cũ được dời đi (có hiệu ứng trượt) thay vì vẽ quân mới.
 * Quân ở nguyên ô giữ id; quân mới xuất hiện được ghép với quân cùng loại vừa biến mất.
 */
function trackPieces(prev: Placed[], board: Board, nextId: { n: number }): Placed[] {
  const prevAt = new Map(prev.map((p) => [p.r * COLS + p.c, p]));
  const out: Placed[] = [];
  const unmatched: Square[] = [];
  const used = new Set<number>();
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const old = prevAt.get(r * COLS + c);
      if (old && old.piece.side === piece.side && old.piece.type === piece.type) {
        out.push({ id: old.id, piece, r, c });
        used.add(old.id);
      } else unmatched.push({ r, c });
    }
  const gone = prev.filter((p) => !used.has(p.id));
  for (const { r, c } of unmatched) {
    const piece = board[r][c]!;
    let best = -1;
    let bestDist = Infinity;
    gone.forEach((g, i) => {
      if (g.piece.side !== piece.side || g.piece.type !== piece.type) return;
      const d = Math.abs(g.r - r) + Math.abs(g.c - c);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    const id = best >= 0 ? gone.splice(best, 1)[0].id : nextId.n++;
    out.push({ id, piece, r, c });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** Kéo quá bao nhiêu đơn vị (toạ độ bàn cờ) thì tính là kéo thả chứ không phải bấm. */
const DRAG_THRESHOLD = 8;

interface Drag {
  from: Square;
  /** Bấm vào quân kéo được; false = chỉ là bấm vào ô. */
  draggable: boolean;
  pointerId: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  active: boolean;
}

export function BoardView({
  board,
  flipped,
  selected,
  targets,
  lastMove,
  checkSide,
  interactive,
  onSquareClick,
  canDrag,
  onSelect,
  onDrop,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tracked = useRef<{ board: Board | null; placed: Placed[]; next: { n: number } }>({ board: null, placed: [], next: { n: 1 } });
  if (tracked.current.board !== board) {
    tracked.current.placed = trackPieces(tracked.current.placed, board, tracked.current.next);
    tracked.current.board = board;
  }
  const placed = tracked.current.placed;
  const [drag, setDrag] = useState<Drag | null>(null);

  // Đổi toạ độ thật -> toạ độ vẽ (khi lật bàn thì xoay 180°).
  const x = (c: number) => PAD + CELL * (flipped ? COLS - 1 - c : c);
  const y = (r: number) => PAD + CELL * (flipped ? ROWS - 1 - r : r);

  const lines: JSX.Element[] = [];
  for (let r = 0; r < ROWS; r++)
    lines.push(<line key={`h${r}`} x1={PAD} y1={PAD + r * CELL} x2={W - PAD} y2={PAD + r * CELL} />);
  for (let c = 0; c < COLS; c++) {
    if (c === 0 || c === COLS - 1) {
      lines.push(<line key={`v${c}`} x1={PAD + c * CELL} y1={PAD} x2={PAD + c * CELL} y2={H - PAD} />);
    } else {
      lines.push(<line key={`vt${c}`} x1={PAD + c * CELL} y1={PAD} x2={PAD + c * CELL} y2={PAD + 4 * CELL} />);
      lines.push(
        <line key={`vb${c}`} x1={PAD + c * CELL} y1={PAD + 5 * CELL} x2={PAD + c * CELL} y2={H - PAD} />,
      );
    }
  }
  // Cung tướng
  for (const top of [0, 7]) {
    lines.push(
      <line key={`p1${top}`} x1={PAD + 3 * CELL} y1={PAD + top * CELL} x2={PAD + 5 * CELL} y2={PAD + (top + 2) * CELL} />,
      <line key={`p2${top}`} x1={PAD + 5 * CELL} y1={PAD + top * CELL} x2={PAD + 3 * CELL} y2={PAD + (top + 2) * CELL} />,
    );
  }

  const topSide: Side = flipped ? 'r' : 'b';
  const bottomSide: Side = flipped ? 'b' : 'r';
  const checkedKing = checkSide ? findKing(board, checkSide) : null;

  // Toạ độ trên màn hình -> toạ độ trong SVG -> ô cờ.
  function toSvg(e: { clientX: number; clientY: number }): { x: number; y: number } | null {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }
  function squareAt(px: number, py: number): Square | null {
    const vc = Math.round((px - PAD) / CELL);
    const vr = Math.round((py - PAD) / CELL);
    if (vc < 0 || vc >= COLS || vr < 0 || vr >= ROWS) return null;
    return flipped ? { r: ROWS - 1 - vr, c: COLS - 1 - vc } : { r: vr, c: vc };
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (!interactive || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const p = toSvg(e);
    const sq = p && squareAt(p.x, p.y);
    if (!p || !sq) return;
    const draggable = !!canDrag?.(sq);
    // Chỉ giữ con trỏ khi bấm vào quân kéo được; ô khác vẫn cuộn trang bình thường trên điện thoại.
    if (draggable) e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: sq, draggable, pointerId: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, active: false });
  }
  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (!drag || !drag.draggable || e.pointerId !== drag.pointerId) return;
    const p = toSvg(e);
    if (!p) return;
    const active = drag.active || Math.hypot(p.x - drag.x0, p.y - drag.y0) > DRAG_THRESHOLD;
    if (active && !drag.active) onSelect?.(drag.from);
    setDrag({ ...drag, x: p.x, y: p.y, active });
  }
  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    setDrag(null);
    const p = toSvg(e);
    const sq = p && squareAt(p.x, p.y);
    if (!drag.active) {
      // Một cú bấm bình thường (bấm chọn quân, bấm ô đến).
      if (sq && sameSquare(sq, drag.from)) onSquareClick(sq);
      return;
    }
    if (sq && !sameSquare(sq, drag.from)) onDrop?.(drag.from, sq);
  }

  const dragging = drag?.active ? drag : null;
  // Quân đang kéo vẽ sau cùng để nằm trên các quân khác.
  const order = dragging ? [...placed].sort((a, b) => Number(a.r === dragging.from.r && a.c === dragging.from.c) - Number(b.r === dragging.from.r && b.c === dragging.from.c)) : placed;
  const pieces: JSX.Element[] = order.map(({ id, piece: p, r, c }) => {
    const isSel = selected && selected.r === r && selected.c === c;
    const inCheck = checkedKing && checkedKing.r === r && checkedKing.c === c;
    const isDragged = dragging && dragging.from.r === r && dragging.from.c === c;
    const tx = isDragged ? dragging.x : x(c);
    const ty = isDragged ? dragging.y : y(r);
    return (
      <g
        key={id}
        className={`piece side-${p.side}${isSel ? ' selected' : ''}${inCheck ? ' in-check' : ''}${isDragged ? ' dragging' : ''}`}
        style={{ transform: `translate(${tx}px, ${ty}px)` }}
      >
        <circle r={R} className="piece-outer" />
        <circle r={R - 4} className="piece-inner" />
        <text dy="0.36em" className="label-han">
          {pieceLabel(p)}
        </text>
      </g>
    );
  });

  const hit: JSX.Element[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const draggable = !!canDrag?.({ r, c });
      hit.push(
        <rect
          key={`hit${r}-${c}`}
          x={x(c) - CELL / 2}
          y={y(r) - CELL / 2}
          width={CELL}
          height={CELL}
          className={`hit${draggable ? ' draggable' : ''}`}
          data-sq={`${r}${c}`}
        />,
      );
    }

  const hoverSq = dragging ? squareAt(dragging.x, dragging.y) : null;

  return (
    <svg
      ref={svgRef}
      className={`board${interactive ? '' : ' readonly'}${dragging ? ' is-dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Bàn cờ tướng"
    >
      <rect x={0} y={0} width={W} height={H} rx={14} className="board-bg" />
      <rect x={PAD - 6} y={PAD - 6} width={W - 2 * PAD + 12} height={H - 2 * PAD + 12} className="board-frame" />
      <g className="grid">{lines}</g>
      <text x={PAD + 2 * CELL} y={PAD + 4.5 * CELL} dy="0.36em" className="river">
        {flipped ? 'Hán giới' : 'Sở hà'}
      </text>
      <text x={PAD + 6 * CELL} y={PAD + 4.5 * CELL} dy="0.36em" className="river">
        {flipped ? 'Sở hà' : 'Hán giới'}
      </text>

      {Array.from({ length: COLS }, (_, c) => (
        <g key={`f${c}`} className="file-label">
          <text x={x(c)} y={16} dy="0.36em">
            {fileNumber(topSide, c)}
          </text>
          <text x={x(c)} y={H - 16} dy="0.36em">
            {fileNumber(bottomSide, c)}
          </text>
        </g>
      ))}

      {lastMove &&
        [lastMove.from, lastMove.to].map((s, i) => (
          <rect
            key={`lm${i}`}
            x={x(s.c) - R - 4}
            y={y(s.r) - R - 4}
            width={2 * R + 8}
            height={2 * R + 8}
            rx={8}
            className={i === 0 ? 'last-from' : 'last-to'}
          />
        ))}

      {hoverSq && isTarget(targets, hoverSq) && (
        <rect x={x(hoverSq.c) - CELL / 2} y={y(hoverSq.r) - CELL / 2} width={CELL} height={CELL} rx={10} className="drop-hover" />
      )}

      {pieces}

      {targets.map((t) => {
        const capture = !!board[t.r][t.c];
        return capture ? (
          <circle key={`t${t.r}-${t.c}`} cx={x(t.c)} cy={y(t.r)} r={R + 3} className="target-capture" />
        ) : (
          <circle key={`t${t.r}-${t.c}`} cx={x(t.c)} cy={y(t.r)} r={8} className="target-dot" />
        );
      })}

      {interactive && hit}
    </svg>
  );
}

export function isTarget(targets: Square[], s: Square) {
  return targets.some((t) => sameSquare(t, s));
}
