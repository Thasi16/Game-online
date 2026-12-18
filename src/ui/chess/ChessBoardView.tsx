import { JSX, useRef } from 'react';
import { ChessBoard, ChessMove, Color, Sq, findKing } from '../../chess/engine';
import { draggedLast, keyProps, useBoardDrag, useTrackedPieces } from '../boardCommon';
import { COLOR_NAME, PIECE_NAME, glyph } from './chessUi';

const CELL = 60;
const PAD = 24;
const SIZE = PAD * 2 + CELL * 8;

export interface ChessBoardProps {
  board: ChessBoard;
  flipped: boolean;
  selected: Sq | null;
  targets: Sq[];
  lastMove: ChessMove | null;
  checkColor: Color | null;
  interactive: boolean;
  onSquareClick: (sq: Sq) => void;
  canDrag?: (sq: Sq) => boolean;
  onSelect?: (sq: Sq) => void;
  onDrop?: (from: Sq, to: Sq) => void;
}

export function ChessBoardView(props: ChessBoardProps) {
  const { board, flipped, selected, targets, lastMove, checkColor, interactive, onSquareClick, canDrag, onSelect, onDrop } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const placed = useTrackedPieces(board, (p) => p.color + p.type);

  // Toạ độ góc trên trái của ô (khi lật bàn thì xoay 180°).
  const x = (c: number) => PAD + CELL * (flipped ? 7 - c : c);
  const y = (r: number) => PAD + CELL * (flipped ? 7 - r : r);

  function squareAt(px: number, py: number): Sq | null {
    const vc = Math.floor((px - PAD) / CELL);
    const vr = Math.floor((py - PAD) / CELL);
    if (vc < 0 || vc > 7 || vr < 0 || vr > 7) return null;
    return flipped ? { r: 7 - vr, c: 7 - vc } : { r: vr, c: vc };
  }

  const { dragging, handlers } = useBoardDrag({ svgRef, squareAt, interactive, onSquareClick, canDrag, onSelect, onDrop });
  const is = (s: Sq | null | undefined, r: number, c: number) => !!s && s.r === r && s.c === c;
  const checkedKing = checkColor ? findKing(board, checkColor) : null;

  const squares: JSX.Element[] = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const light = (r + c) % 2 === 0;
      let cls = light ? 'sq light' : 'sq dark';
      if (lastMove && (is(lastMove.from, r, c) || is(lastMove.to, r, c))) cls += ' last';
      if (is(selected, r, c)) cls += ' selected';
      if (is(checkedKing, r, c)) cls += ' in-check';
      squares.push(<rect key={`s${r}${c}`} x={x(c)} y={y(r)} width={CELL} height={CELL} className={cls} />);
    }

  const hoverSq = dragging ? squareAt(dragging.x, dragging.y) : null;
  const isTarget = (s: Sq) => targets.some((t) => t.r === s.r && t.c === s.c);

  const pieces = draggedLast(placed, dragging).map(({ id, piece, r, c }) => {
    const isDragged = !!dragging && is(dragging.from, r, c);
    const tx = isDragged ? dragging!.x : x(c) + CELL / 2;
    const ty = isDragged ? dragging!.y : y(r) + CELL / 2;
    return (
      <g key={id} className={`cpiece c-${piece.color}${isDragged ? ' dragging' : ''}`} style={{ transform: `translate(${tx}px, ${ty}px)` }}>
        <text dy="0.35em">{glyph(piece.type)}</text>
      </g>
    );
  });

  const files = 'abcdefgh';
  return (
    <svg
      ref={svgRef}
      className={`board chess-board${interactive ? '' : ' readonly'}${dragging ? ' is-dragging' : ''}`}
      {...handlers}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role={interactive ? 'group' : 'img'}
      aria-label="Bàn cờ vua"
    >
      <rect x={0} y={0} width={SIZE} height={SIZE} rx={12} className="chess-frame" />
      {squares}
      {Array.from({ length: 8 }, (_, i) => (
        <g key={`l${i}`} className="coord">
          <text x={x(i) + CELL / 2} y={SIZE - PAD / 2} dy="0.36em">
            {files[i]}
          </text>
          <text x={PAD / 2} y={y(i) + CELL / 2} dy="0.36em">
            {8 - i}
          </text>
        </g>
      ))}
      {hoverSq && isTarget(hoverSq) && <rect x={x(hoverSq.c)} y={y(hoverSq.r)} width={CELL} height={CELL} className="drop-hover" />}
      {pieces}
      {targets.map((t) =>
        board[t.r][t.c] ? (
          <circle key={`t${t.r}${t.c}`} cx={x(t.c) + CELL / 2} cy={y(t.r) + CELL / 2} r={CELL / 2 - 3} className="target-capture" />
        ) : (
          <circle key={`t${t.r}${t.c}`} cx={x(t.c) + CELL / 2} cy={y(t.r) + CELL / 2} r={9} className="target-dot" />
        ),
      )}
      {interactive &&
        Array.from({ length: 64 }, (_, i) => {
          const r = Math.floor(i / 8);
          const c = i % 8;
          const draggable = !!canDrag?.({ r, c });
          const p = board[r][c];
          const label = `${p ? `${PIECE_NAME[p.type]} ${COLOR_NAME[p.color]}` : 'Ô trống'} ${files[c]}${8 - r}`;
          return (
            <rect
              key={`h${i}`}
              {...(draggable || isTarget({ r, c }) ? keyProps(() => onSquareClick({ r, c }), label) : {})}
              x={x(c)}
              y={y(r)}
              width={CELL}
              height={CELL}
              className={`hit${draggable ? ' draggable' : ''}`}
            />
          );
        })}
    </svg>
  );
}
