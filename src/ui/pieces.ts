import { Piece, PieceType } from '../engine';

const HAN_RED: Record<PieceType, string> = { K: '帥', A: '仕', E: '相', H: '傌', R: '俥', C: '炮', P: '兵' };
const HAN_BLACK: Record<PieceType, string> = { K: '將', A: '士', E: '象', H: '馬', R: '車', C: '砲', P: '卒' };

export function pieceLabel(p: Piece): string {
  return p.side === 'r' ? HAN_RED[p.type] : HAN_BLACK[p.type];
}

/** Thứ tự sắp xếp quân bị ăn: quân mạnh trước. */
export const PIECE_ORDER: Record<PieceType, number> = { K: 0, R: 1, C: 2, H: 3, E: 4, A: 5, P: 6 };

/** Điểm quân thường dùng để ước lượng thế quân (Tướng không tính). */
export const PIECE_VALUE: Record<PieceType, number> = { K: 0, R: 9, C: 4.5, H: 4, E: 2, A: 2, P: 1 };

/** Chênh lệch quân của bên `side`: điểm quân đã ăn được trừ điểm quân đã mất. */
export function materialLead(lost: Record<'r' | 'b', Piece[]>, side: 'r' | 'b'): number {
  const sum = (ps: Piece[]) => ps.reduce((t, p) => t + PIECE_VALUE[p.type], 0);
  const other = side === 'r' ? 'b' : 'r';
  return sum(lost[other]) - sum(lost[side]);
}
