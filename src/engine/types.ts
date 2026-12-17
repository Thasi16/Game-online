/**
 * Kiểu dữ liệu cốt lõi của bộ máy cờ tướng.
 *
 * Toạ độ: hàng 0..9 tính từ trên xuống (phía Đen ở trên, hàng 0..4),
 * cột 0..8 tính từ trái sang phải theo góc nhìn bên Đỏ (Đỏ ở dưới, hàng 5..9).
 * Mọi thứ ở đây là dữ liệu thuần (plain JSON) để sau này lưu lên Firebase được.
 */

export type Side = 'r' | 'b'; // r = Đỏ (đi trước), b = Đen

/** K Tướng, A Sĩ, E Tượng, H Mã, R Xe, C Pháo, P Tốt */
export type PieceType = 'K' | 'A' | 'E' | 'H' | 'R' | 'C' | 'P';

export interface Piece {
  side: Side;
  type: PieceType;
}

export type Cell = Piece | null;

/** board[row][col] */
export type Board = Cell[][];

export interface Square {
  r: number;
  c: number;
}

export interface Move {
  from: Square;
  to: Square;
}

export const ROWS = 10;
export const COLS = 9;

export function opposite(side: Side): Side {
  return side === 'r' ? 'b' : 'r';
}

export function sameSquare(a: Square, b: Square): boolean {
  return a.r === b.r && a.c === b.c;
}

export function inBoard(r: number, c: number): boolean {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}
