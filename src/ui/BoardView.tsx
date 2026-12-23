import { JSX, useRef } from 'react';
import { draggedLast, useBoardDrag, useTrackedPieces } from './boardCommon';
import { Board, COLS, Move, ROWS, Side, Square, fileNumber, findKing, sameSquare } from '../engine';
import { pieceLabel } from './pieces';
import { keyProps } from './boardCommon';

const PIECE_NAME = { K: 'Tướng', A: 'Sĩ', E: 'Tượng', H: 'Mã', R: 'Xe', C: 'Pháo', P: 'Tốt' } as const;

const CELL = 60;
const PAD = 60;
const W = PAD * 2 + CELL * (COLS - 1);
const H = PAD * 2 + CELL * (ROWS - 1);
const R = 26;

export interface BoardProps {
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
}: BoardProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const placed = useTrackedPieces(board, (p) => p.side + p.type);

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

  // Dấu góc ở vị trí ban đầu của Pháo và Tốt
  const marks = [[2, 1], [2, 7], [7, 1], [7, 7], ...[3, 6].flatMap((r) => [0, 2, 4, 6, 8].map((c) => [r, c]))]
    .flatMap(([r, c]) =>
      [-1, 1].flatMap((sx) =>
        (c === 0 && sx < 0) || (c === COLS - 1 && sx > 0)
          ? []
          : [-1, 1].map((sy) => `M${PAD + c * CELL + sx * 5} ${PAD + r * CELL + sy * 14}v${-sy * 9}h${sx * 9}`),
      ),
    )
    .join('');

  const topSide: Side = flipped ? 'r' : 'b';
  const bottomSide: Side = flipped ? 'b' : 'r';
  const checkedKing = checkSide ? findKing(board, checkSide) : null;

  function squareAt(px: number, py: number): Square | null {
    const vc = Math.round((px - PAD) / CELL);
    const vr = Math.round((py - PAD) / CELL);
    if (vc < 0 || vc >= COLS || vr < 0 || vr >= ROWS) return null;
    return flipped ? { r: ROWS - 1 - vr, c: COLS - 1 - vc } : { r: vr, c: vc };
  }

  const { dragging, handlers } = useBoardDrag({ svgRef, squareAt, interactive, onSquareClick, canDrag, onSelect, onDrop });

  const order = draggedLast(placed, dragging);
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
      const focusable = draggable || isTarget(targets, { r, c });
      const p = board[r][c];
      hit.push(
        <rect
          {...(focusable ? keyProps(() => onSquareClick({ r, c }), `${p ? `${PIECE_NAME[p.type]} ${p.side === 'r' ? 'Đỏ' : 'Đen'}` : 'Ô trống'}, cột ${fileNumber(bottomSide, c)}, hàng ${bottomSide === 'r' ? ROWS - r : r + 1}`) : {})}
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
      {...handlers}
      viewBox={`0 0 ${W} ${H}`}
      role={interactive ? 'group' : 'img'}
      aria-label="Bàn cờ tướng"
    >
      <rect x={0} y={0} width={W} height={H} rx={14} className="board-bg" />
      <rect x={PAD - 6} y={PAD - 6} width={W - 2 * PAD + 12} height={H - 2 * PAD + 12} className="board-frame" />
      <g className="grid">
        {lines}
        <path d={marks} />
      </g>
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
