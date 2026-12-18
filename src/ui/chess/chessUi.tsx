/** Phần giao diện dùng chung của cờ vua: tên quân, kết quả, hàng quân bị ăn, chọn quân phong cấp. */
import { ChessBoard, ChessGame, ChessPiece, ChessPieceType, ChessReason, Color, PromoType, Sq, legalMovesFrom } from '../../chess/engine';
import { Modal } from '../shared';

export const COLOR_NAME: Record<Color, string> = { w: 'Trắng', b: 'Đen' };
/** Tên hai ghế của phòng online ('r' = bên đi trước). */
export const CHESS_SEAT_NAME = { r: 'Trắng', b: 'Đen' } as const;

export const PIECE_NAME: Record<ChessPieceType, string> = { K: 'Vua', Q: 'Hậu', R: 'Xe', B: 'Tượng', N: 'Mã', P: 'Tốt' };

/** Dùng hình quân đặc cho cả hai màu rồi tô màu bằng CSS; U+FE0E để điện thoại không biến thành emoji. */
const GLYPH: Record<ChessPieceType, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
export function glyph(t: ChessPieceType): string {
  return GLYPH[t] + '\uFE0E';
}

export const CHESS_VALUE: Record<ChessPieceType, number> = { K: 0, Q: 9, R: 5, B: 3, N: 3, P: 1 };
const ORDER: Record<ChessPieceType, number> = { K: 0, Q: 1, R: 2, B: 3, N: 4, P: 5 };

/** Chênh lệch quân của bên `color`, đếm theo quân đang có trên bàn (nên tính cả quân phong cấp). */
export function chessLead(board: ChessBoard, color: Color): number {
  let n = 0;
  for (const row of board) for (const p of row) if (p) n += (p.color === color ? 1 : -1) * CHESS_VALUE[p.type];
  return n;
}

export function chessResultText(winner: Color | null, reason: ChessReason | string, names?: Partial<Record<Color, string>>): string {
  const label = (c: Color) => (names?.[c] ? `${COLOR_NAME[c]} (${names[c]})` : COLOR_NAME[c]);
  if (winner === null) {
    const why: Record<string, string> = {
      stalemate: 'hết nước đi mà không bị chiếu',
      repetition: 'thế cờ lặp lại 3 lần',
      'fifty-move': '50 nước không ăn quân, không đi Tốt',
      insufficient: 'không đủ quân để chiếu hết',
      agreement: 'hai bên đồng ý',
      abandon: 'cả hai bên mất kết nối',
    };
    return `Hòa (${why[reason] ?? reason})`;
  }
  const loser = COLOR_NAME[winner === 'w' ? 'b' : 'w'];
  const why: Record<string, string> = {
    checkmate: 'chiếu hết',
    resign: `${loser} xin thua`,
    timeout: `${loser} hết giờ`,
    abandon: `${loser} mất kết nối quá 60 giây`,
  };
  return `${label(winner)} thắng (${why[reason] ?? reason})`;
}

export function ChessCapturedRow({ color, pieces, lead }: { color: Color; pieces: ChessPiece[]; lead: number }) {
  const sorted = [...pieces].sort((a, b) => ORDER[a.type] - ORDER[b.type]);
  return (
    <div className="captured">
      <span className="captured-title">{COLOR_NAME[color]} mất:</span>
      {sorted.length === 0 ? (
        <span className="captured-none">chưa mất quân nào</span>
      ) : (
        sorted.map((p, i) => (
          <span key={i} className={`chess-mini c-${p.color}`} title={PIECE_NAME[p.type]}>
            {glyph(p.type)}
          </span>
        ))
      )}
      {lead > 0 && (
        <span className="lead" title={`${COLOR_NAME[color]} đang hơn ${lead} điểm quân (Hậu 9, Xe 5, Tượng 3, Mã 3, Tốt 1)`}>
          {COLOR_NAME[color]} +{lead}
        </span>
      )}
    </div>
  );
}

/** Hộp chọn quân khi Tốt lên hàng cuối. */
export function PromotionPicker({ color, onPick, onCancel }: { color: Color; onPick: (t: PromoType) => void; onCancel: () => void }) {
  return (
    <Modal title="Phong cấp cho Tốt" onClose={onCancel}>
      <p className="muted small">Chọn quân mà Tốt sẽ trở thành:</p>
      <div className="promo-choices">
        {(['Q', 'R', 'B', 'N'] as PromoType[]).map((t) => (
          <button key={t} className={`promo c-${color}`} onClick={() => onPick(t)} autoFocus={t === 'Q'}>
            <span className="promo-glyph">{glyph(t)}</span>
            <span>{PIECE_NAME[t]}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Dòng cảnh báo thế cờ đã lặp 2 lần. */
export function ChessRepetitionNote({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="warn">Thế cờ này đã lặp lại 2 lần. Nếu lặp thêm lần nữa, ván sẽ được xử hòa.</p>;
}

export function chessSoundInfo(g: ChessGame | null) {
  if (!g) return null;
  const last = g.history[g.history.length - 1];
  return { plies: g.history.length, over: !!g.result, lastCheck: !!last?.check, lastCapture: !!last?.captured };
}

/** Các ô đi được của quân ở `from` (mỗi ô một lần, kể cả khi phong cấp có 4 lựa chọn). */
export function chessTargets(g: ChessGame, from: Sq | null): Sq[] {
  if (!from) return [];
  const seen = new Set<string>();
  return legalMovesFrom(g.pos, from)
    .map((m) => m.to)
    .filter((t) => {
      const k = `${t.r}${t.c}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

