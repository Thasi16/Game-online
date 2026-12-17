import type { JSX } from 'react';
import { Board, COLS, Move, ROWS, Side, Square, fileNumber, findKing, sameSquare } from '../engine';
import { LabelStyle, pieceLabel } from './pieces';

const CELL = 60;
const PAD = 60;
const W = PAD * 2 + CELL * (COLS - 1);
const H = PAD * 2 + CELL * (ROWS - 1);
const R = 26;

interface Props {
  board: Board;
  flipped: boolean;
  labelStyle: LabelStyle;
  selected: Square | null;
  targets: Square[];
  lastMove: Move | null;
  checkSide: Side | null;
  interactive: boolean;
  onSquareClick: (sq: Square) => void;
}

export function BoardView({
  board,
  flipped,
  labelStyle,
  selected,
  targets,
  lastMove,
  checkSide,
  interactive,
  onSquareClick,
}: Props) {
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

  const pieces: JSX.Element[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      if (!p) continue;
      const isSel = selected && selected.r === r && selected.c === c;
      const inCheck = checkedKing && checkedKing.r === r && checkedKing.c === c;
      pieces.push(
        <g
          key={`${r}-${c}`}
          className={`piece side-${p.side}${isSel ? ' selected' : ''}${inCheck ? ' in-check' : ''}`}
          transform={`translate(${x(c)} ${y(r)})`}
        >
          <circle r={R} className="piece-outer" />
          <circle r={R - 4} className="piece-inner" />
          <text dy="0.36em" className={labelStyle === 'vi' ? 'label-vi' : 'label-han'}>
            {pieceLabel(p, labelStyle)}
          </text>
        </g>,
      );
    }

  const hit: JSX.Element[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      hit.push(
        <rect
          key={`hit${r}-${c}`}
          x={x(c) - CELL / 2}
          y={y(r) - CELL / 2}
          width={CELL}
          height={CELL}
          className="hit"
          onClick={() => onSquareClick({ r, c })}
        />,
      );

  return (
    <svg
      className={`board${interactive ? '' : ' readonly'}`}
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
