import { Board, COLS, Piece, PieceType, ROWS, Side } from './types';

const FEN_TO_TYPE: Record<string, PieceType> = {
  k: 'K',
  a: 'A',
  e: 'E',
  b: 'E',
  h: 'H',
  n: 'H',
  r: 'R',
  c: 'C',
  p: 'P',
};

const TYPE_TO_FEN: Record<PieceType, string> = {
  K: 'k',
  A: 'a',
  E: 'b',
  H: 'n',
  R: 'r',
  C: 'c',
  P: 'p',
};

/** Thế cờ ban đầu, dạng FEN phần bàn cờ (chữ hoa = Đỏ, chữ thường = Đen). */
export const START_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';

export function emptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Piece | null>(COLS).fill(null));
}

/** Đọc phần bàn cờ của chuỗi FEN (hàng đầu tiên là hàng 0, phía Đen). */
export function boardFromFen(fen: string): Board {
  const board = emptyBoard();
  const rows = fen.trim().split(' ')[0].split('/');
  if (rows.length !== ROWS) throw new Error(`FEN không hợp lệ: cần ${ROWS} hàng`);
  rows.forEach((rowStr, r) => {
    let c = 0;
    for (const ch of rowStr) {
      if (/\d/.test(ch)) {
        c += Number(ch);
        continue;
      }
      const type = FEN_TO_TYPE[ch.toLowerCase()];
      if (!type) throw new Error(`FEN không hợp lệ: ký tự "${ch}"`);
      const side: Side = ch === ch.toUpperCase() ? 'r' : 'b';
      board[r][c] = { side, type };
      c++;
    }
    if (c !== COLS) throw new Error(`FEN không hợp lệ: hàng ${r} có ${c} cột`);
  });
  return board;
}

export function boardToFen(board: Board): string {
  return board
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
          continue;
        }
        if (empty) {
          out += empty;
          empty = 0;
        }
        const ch = TYPE_TO_FEN[cell.type];
        out += cell.side === 'r' ? ch.toUpperCase() : ch;
      }
      if (empty) out += empty;
      return out;
    })
    .join('/');
}

export function initialBoard(): Board {
  return boardFromFen(START_FEN);
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}
