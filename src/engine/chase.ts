/**
 * Luật "đuổi dai" (đuổi bắt một quân liên tục), bản đơn giản hoá của luật Á châu.
 *
 * Một nước được coi là "đuổi" khi quân vừa đi (không phải Tướng hay Tốt) đe doạ
 * ăn được một quân của đối phương mà:
 * - quân đó không phải Tướng, cũng không phải Tốt chưa qua sông;
 * - quân đó không được bảo vệ (ăn xong đối phương không ăn lại được),
 *   hoặc quân đó là Xe và bên đuổi là Mã / Pháo (Xe bị quân nhẹ hơn đuổi thì vẫn tính);
 * - quân đó không ăn ngược lại được quân đang đuổi (hai bên cùng doạ nhau là đổi quân, không tính).
 *
 * Chỉ xét quân vừa đi, chưa xét đe doạ do mở đường cho quân khác (đuổi "lộ").
 */
import { applyMove, isLegalMove, legalMoves, legalTargets } from './moves';
import { Board, Side, Square, opposite, sameSquare } from './types';

function crossedRiver(side: Side, r: number): boolean {
  return side === 'r' ? r <= 4 : r >= 5;
}

/** Các quân bị quân vừa đến ô `at` đuổi (thế cờ `board` là sau nước đi). */
export function chasedBy(board: Board, at: Square): Square[] {
  const attacker = board[at.r][at.c];
  if (!attacker || attacker.type === 'K' || attacker.type === 'P') return [];
  const side = attacker.side;
  const enemy = opposite(side);
  const out: Square[] = [];
  for (const t of legalTargets(board, at)) {
    const target = board[t.r][t.c];
    if (!target || target.side !== enemy || target.type === 'K') continue;
    if (target.type === 'P' && !crossedRiver(enemy, t.r)) continue;
    // Doạ nhau hai chiều: đổi quân, không phải đuổi.
    if (isLegalMove(board, enemy, { from: t, to: at })) continue;
    const lighterOnRook = target.type === 'R' && (attacker.type === 'H' || attacker.type === 'C');
    if (!lighterOnRook) {
      const after = applyMove(board, { from: at, to: t });
      const protectedPiece = legalMoves(after, enemy).some((m) => sameSquare(m.to, t));
      if (protectedPiece) continue;
    }
    out.push(t);
  }
  return out;
}
