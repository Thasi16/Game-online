import { ReactNode, useEffect, useState } from 'react';
import { GameResult, Piece, RepetitionWarning, Side, opposite } from '../engine';
import { Icon } from './icons';
import { PIECE_ORDER, pieceLabel } from './pieces';
import { useMuted } from './sounds';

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
    'perpetual-chase': `${loser} đuổi dai`,
    resign: `${loser} xin thua`,
    timeout: `${loser} hết giờ`,
    abandon: `${loser} mất kết nối quá 60 giây`,
  };
  return `${label(winner)} thắng (${why[reason] ?? reason})`;
}

/** Hàng quân bị ăn của bên `side`; `lead` > 0 nghĩa là bên này đang hơn quân. */
export function CapturedRow({ side, pieces, lead = 0, title }: { side: Side; pieces: Piece[]; lead?: number; title?: string }) {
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
      {lead > 0 && (
        <span className={`lead side-${side}`} title={`${SIDE_NAME[side]} đang hơn ${fmtPoints(lead)} điểm quân (Xe 9, Pháo 4,5, Mã 4, Sĩ 2, Tượng 2, Tốt 1)`}>
          {SIDE_NAME[side]} +{fmtPoints(lead)}
        </span>
      )}
    </div>
  );
}

function fmtPoints(n: number): string {
  return String(n).replace('.', ',');
}

/** Dòng cảnh báo thế cờ đã lặp 2 lần. */
export function RepetitionNote({ warning, names }: { warning: RepetitionWarning | null; names?: Partial<Record<Side, string>> }) {
  if (!warning) return null;
  const who = (s: Side) => (names?.[s] ? `${SIDE_NAME[s]} (${names[s]})` : SIDE_NAME[s]);
  return (
    <p className="warn">
      Thế cờ này đã lặp lại 2 lần.{' '}
      {warning.loser
        ? `Nếu lặp thêm lần nữa, ${who(warning.loser)} sẽ bị xử thua vì ${warning.reason === 'perpetual-chase' ? 'đuổi dai' : 'chiếu dai'}.`
        : 'Nếu lặp thêm lần nữa, ván sẽ được xử hòa.'}
    </p>
  );
}

/** Hộp thoại nổi giữa màn hình; bấm ra ngoài hoặc phím Esc để đóng. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Đóng">
          <Icon name="close" />
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Hộp kết thúc ván: kết quả, lý do và các nút do trang truyền vào. */
export function GameOverDialog({
  result,
  text,
  names,
  mySide,
  onClose,
  children,
}: {
  result: { winner: Side | null };
  /** Câu mô tả kết quả; không truyền thì dùng câu của cờ tướng. */
  text?: string;
  names?: Partial<Record<Side, string>>;
  /** Bên của người đang xem (online), để hiện "Bạn thắng/thua". */
  mySide?: Side | null;
  onClose: () => void;
  children: ReactNode;
}) {
  let title = 'Hết ván';
  if (mySide) title = result.winner === null ? 'Hòa cờ' : result.winner === mySide ? 'Bạn thắng!' : 'Bạn thua';
  return (
    <Modal title={title} onClose={onClose}>
      <p className={`result-line${result.winner ? ` side-${result.winner}` : ''}`}>{text ?? resultText(result as GameResult, names)}</p>
      <div className="actions">{children}</div>
    </Modal>
  );
}

export function SoundButton() {
  const [muted, setMuted] = useMuted();
  const text = muted ? 'Bật âm thanh' : 'Tắt âm thanh';
  return (
    <button className="tool" onClick={() => setMuted(!muted)} title={text} aria-label={text}>
      <Icon name={muted ? 'mute' : 'sound'} />
    </button>
  );
}

/** Một công tắc bật/tắt được nhớ trong trình duyệt (vd chế độ tập trung). */
export function useStoredFlag(key: string): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const set = (n: boolean) => {
    setV(n);
    try {
      localStorage.setItem(key, n ? '1' : '0');
    } catch {
      // bỏ qua
    }
  };
  return [v, set];
}

export const FOCUS_KEY = 'co-tuong:tap-trung';
