import { Piece, PieceType } from '../engine';

const HAN_RED: Record<PieceType, string> = { K: '帥', A: '仕', E: '相', H: '傌', R: '俥', C: '炮', P: '兵' };
const HAN_BLACK: Record<PieceType, string> = { K: '將', A: '士', E: '象', H: '馬', R: '車', C: '砲', P: '卒' };

export function pieceLabel(p: Piece): string {
  return p.side === 'r' ? HAN_RED[p.type] : HAN_BLACK[p.type];
}

/** Thứ tự sắp xếp quân bị ăn: quân mạnh trước. */
export const PIECE_ORDER: Record<PieceType, number> = { K: 0, R: 1, C: 2, H: 3, E: 4, A: 5, P: 6 };
