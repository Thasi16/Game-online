import { cloneBoard } from './board';
import { Board, Move, PieceType, Side, Square, inBoard, opposite } from './types';

/** Đỏ ở dưới (hàng 5..9), Đen ở trên (hàng 0..4). */
function forward(side: Side): number {
  return side === 'r' ? -1 : 1;
}

function inPalace(side: Side, r: number, c: number): boolean {
  if (c < 3 || c > 5) return false;
  return side === 'r' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function onOwnHalf(side: Side, r: number): boolean {
  return side === 'r' ? r >= 5 : r <= 4;
}

const ORTHO = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const DIAG = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/**
 * Các nước đi "giả hợp lệ" của quân tại `from` theo cách đi của loại quân `type`
 * (chưa xét việc tự để Tướng bị chiếu).
 *
 * Tham số `type` tách riêng khỏi quân trên bàn để chế độ cờ úp sau này dùng lại:
 * quân úp sẽ đi theo loại quân của ô xuất phát.
 */
export function pseudoMovesAs(board: Board, from: Square, side: Side, type: PieceType): Square[] {
  const out: Square[] = [];
  const { r, c } = from;

  const canLand = (tr: number, tc: number): boolean => {
    if (!inBoard(tr, tc)) return false;
    const t = board[tr][tc];
    return !t || t.side !== side;
  };

  switch (type) {
    case 'K':
      for (const [dr, dc] of ORTHO) {
        const tr = r + dr;
        const tc = c + dc;
        if (inPalace(side, tr, tc) && canLand(tr, tc)) out.push({ r: tr, c: tc });
      }
      break;

    case 'A':
      for (const [dr, dc] of DIAG) {
        const tr = r + dr;
        const tc = c + dc;
        if (inPalace(side, tr, tc) && canLand(tr, tc)) out.push({ r: tr, c: tc });
      }
      break;

    case 'E':
      for (const [dr, dc] of DIAG) {
        const tr = r + 2 * dr;
        const tc = c + 2 * dc;
        if (!inBoard(tr, tc) || !onOwnHalf(side, tr)) continue;
        if (board[r + dr][c + dc]) continue; // bị chặn mắt tượng
        if (canLand(tr, tc)) out.push({ r: tr, c: tc });
      }
      break;

    case 'H':
      for (const [dr, dc] of ORTHO) {
        const lr = r + dr;
        const lc = c + dc;
        if (!inBoard(lr, lc) || board[lr][lc]) continue; // bị cản chân mã
        const targets =
          dr === 0
            ? [
                [r + 1, c + 2 * dc],
                [r - 1, c + 2 * dc],
              ]
            : [
                [r + 2 * dr, c + 1],
                [r + 2 * dr, c - 1],
              ];
        for (const [tr, tc] of targets) if (canLand(tr, tc)) out.push({ r: tr, c: tc });
      }
      break;

    case 'R':
      for (const [dr, dc] of ORTHO) {
        let tr = r + dr;
        let tc = c + dc;
        while (inBoard(tr, tc)) {
          const t = board[tr][tc];
          if (!t) out.push({ r: tr, c: tc });
          else {
            if (t.side !== side) out.push({ r: tr, c: tc });
            break;
          }
          tr += dr;
          tc += dc;
        }
      }
      break;

    case 'C':
      for (const [dr, dc] of ORTHO) {
        let tr = r + dr;
        let tc = c + dc;
        let jumped = false;
        while (inBoard(tr, tc)) {
          const t = board[tr][tc];
          if (!jumped) {
            if (!t) out.push({ r: tr, c: tc });
            else jumped = true; // gặp ngòi
          } else if (t) {
            if (t.side !== side) out.push({ r: tr, c: tc });
            break;
          }
          tr += dr;
          tc += dc;
        }
      }
      break;

    case 'P': {
      const f = forward(side);
      if (canLand(r + f, c)) out.push({ r: r + f, c });
      if (!onOwnHalf(side, r)) {
        if (canLand(r, c - 1)) out.push({ r, c: c - 1 });
        if (canLand(r, c + 1)) out.push({ r, c: c + 1 });
      }
      break;
    }
  }
  return out;
}

export function pseudoMoves(board: Board, from: Square): Square[] {
  const p = board[from.r][from.c];
  if (!p) return [];
  return pseudoMovesAs(board, from, p.side, p.type);
}

export function findKing(board: Board, side: Side): Square | null {
  for (let r = 0; r < board.length; r++)
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (p && p.side === side && p.type === 'K') return { r, c };
    }
  return null;
}

/** Hai Tướng đối mặt trên cùng một cột mà không có quân nào ở giữa. */
export function generalsFacing(board: Board): boolean {
  const rk = findKing(board, 'r');
  const bk = findKing(board, 'b');
  if (!rk || !bk || rk.c !== bk.c) return false;
  for (let r = bk.r + 1; r < rk.r; r++) if (board[r][rk.c]) return false;
  return true;
}

/** Bên `side` có đang bị chiếu không (kể cả luật lộ mặt tướng). */
export function isInCheck(board: Board, side: Side): boolean {
  const king = findKing(board, side);
  if (!king) return true;
  if (generalsFacing(board)) return true;
  const enemy = opposite(side);
  for (let r = 0; r < board.length; r++)
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (!p || p.side !== enemy || p.type === 'K') continue;
      if (pseudoMoves(board, { r, c }).some((s) => s.r === king.r && s.c === king.c)) return true;
    }
  return false;
}

/** Áp dụng nước đi lên bản sao bàn cờ (không kiểm tra hợp lệ). */
export function applyMove(board: Board, move: Move): Board {
  const next = cloneBoard(board);
  next[move.to.r][move.to.c] = next[move.from.r][move.from.c];
  next[move.from.r][move.from.c] = null;
  return next;
}

/** Các ô đích hợp lệ của quân tại `from` (không được để Tướng mình bị chiếu). */
export function legalTargets(board: Board, from: Square): Square[] {
  const p = board[from.r][from.c];
  if (!p) return [];
  return pseudoMoves(board, from).filter((to) => !isInCheck(applyMove(board, { from, to }), p.side));
}

export function legalMoves(board: Board, side: Side): Move[] {
  const out: Move[] = [];
  for (let r = 0; r < board.length; r++)
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (!p || p.side !== side) continue;
      for (const to of legalTargets(board, { r, c })) out.push({ from: { r, c }, to });
    }
  return out;
}

export function isLegalMove(board: Board, side: Side, move: Move): boolean {
  const p = board[move.from.r]?.[move.from.c];
  if (!p || p.side !== side) return false;
  return legalTargets(board, move.from).some((s) => s.r === move.to.r && s.c === move.to.c);
}
