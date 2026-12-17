import { GameResult, Piece, Side, opposite } from '../engine';
import { PIECE_ORDER, pieceLabel } from './pieces';

export const SIDE_NAME: Record<Side, string> = { r: 'Đỏ', b: 'Đen' };

/** Câu mô tả kết quả ván. `names` (nếu có) là tên người chơi mỗi bên. */
export function resultText(result: GameResult, names?: Partial<Record<Side, string>>): string {
  const label = (s: Side) => (names?.[s] ? `${SIDE_NAME[s]} (${names[s]})` : SIDE_NAME[s]);
  const { winner, reason } = result;
  if (winner === null) {
    const why: Record<string, string> = {
      repetition: 'thế cờ lặp lại 3 lần',
      'move-limit': '60 nước mỗi bên không ăn quân',
      insufficient: 'cả hai bên hết quân tấn công',
      agreement: 'hai bên đồng ý',
      abandon: 'cả hai bên mất kết nối',
    };
    return `Hòa (${why[reason] ?? reason})`;
  }
  const loser = SIDE_NAME[opposite(winner)];
  const why: Record<string, string> = {
    checkmate: 'chiếu bí',
    stalemate: `${loser} hết nước đi`,
    'perpetual-check': `${loser} chiếu dai`,
    resign: `${loser} xin thua`,
    timeout: `${loser} hết giờ`,
    abandon: `${loser} mất kết nối quá 60 giây`,
  };
  return `${label(winner)} thắng (${why[reason] ?? reason})`;
}

export function CapturedRow({ side, pieces, title }: { side: Side; pieces: Piece[]; title?: string }) {
  const sorted = [...pieces].sort((a, b) => PIECE_ORDER[a.type] - PIECE_ORDER[b.type]);
  return (
    <div className="captured">
      <span className="captured-title">{title ?? `${SIDE_NAME[side]} mất:`}</span>
      {sorted.length === 0 ? (
        <span className="captured-none">chưa mất quân nào</span>
      ) : (
        sorted.map((p, i) => (
          <span key={i} className={`mini side-${p.side}`}>
            {pieceLabel(p)}
          </span>
        ))
      )}
    </div>
  );
}
