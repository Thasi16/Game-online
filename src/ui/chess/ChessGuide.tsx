import { useState } from 'react';
import { ChessPieceType } from '../../chess/engine';
import { Modal } from '../shared';
import { PIECE_NAME, glyph } from './chessUi';

const PIECES: { t: ChessPieceType; how: string }[] = [
  { t: 'K', how: 'Đi 1 ô theo mọi hướng. Không được đi vào ô đang bị quân đối phương khống chế.' },
  { t: 'Q', how: 'Đi ngang, dọc hoặc chéo bao nhiêu ô cũng được, miễn không có quân chắn.' },
  { t: 'R', how: 'Đi ngang hoặc dọc bao nhiêu ô cũng được.' },
  { t: 'B', how: 'Đi chéo bao nhiêu ô cũng được, nên luôn ở trên ô cùng màu.' },
  { t: 'N', how: 'Đi hình chữ L (2 ô thẳng rồi 1 ô ngang) và được nhảy qua quân khác.' },
  { t: 'P', how: 'Tiến thẳng 1 ô (nước đầu được tiến 2 ô), ăn chéo 1 ô phía trước. Không đi lùi.' },
];

export function ChessGuideButton({ className, label = 'Luật chơi' }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <ChessGuide onClose={() => setOpen(false)} />}
    </>
  );
}

function ChessGuide({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Luật cờ vua" onClose={onClose} wide>
      <div className="guide">
        <h3>Mục tiêu</h3>
        <p>Trắng đi trước. Thắng khi chiếu hết Vua đối phương: Vua đang bị chiếu mà không còn cách nào thoát.</p>
        <h3>Cách đi các quân</h3>
        <ul className="guide-pieces">
          {PIECES.map(({ t, how }) => (
            <li key={t}>
              <span className="chess-mini c-w">{glyph(t)}</span>
              <span>
                <b>{PIECE_NAME[t]}:</b> {how}
              </span>
            </li>
          ))}
        </ul>
        <h3>Nước đi đặc biệt</h3>
        <ul>
          <li>
            <b>Nhập thành:</b> Vua đi 2 ô về phía Xe, Xe nhảy sang ô bên cạnh Vua. Chỉ được khi Vua và Xe đó chưa đi lần nào,
            giữa hai quân không có quân nào, Vua không đang bị chiếu và không đi qua hay đứng vào ô bị khống chế. Trên trang này,
            kéo Vua đi 2 ô để nhập thành.
          </li>
          <li>
            <b>Bắt Tốt qua đường:</b> Tốt đối phương vừa tiến 2 ô và đứng ngay cạnh Tốt của bạn, thì ngay nước sau bạn được ăn nó
            như thể nó chỉ tiến 1 ô.
          </li>
          <li>
            <b>Phong cấp:</b> Tốt đi tới hàng cuối thì được đổi thành Hậu, Xe, Tượng hoặc Mã (bạn chọn).
          </li>
        </ul>
        <h3>Khi nào hòa</h3>
        <ul>
          <li>Bên đến lượt không còn nước đi hợp lệ nhưng không bị chiếu (hết nước).</li>
          <li>Cùng một thế cờ lặp lại 3 lần (trang báo trước khi đã lặp 2 lần).</li>
          <li>50 nước mỗi bên liền không có quân nào bị ăn và không đi Tốt.</li>
          <li>Không bên nào còn đủ quân để chiếu hết (vd chỉ còn Vua, hoặc Vua với một Mã / một Tượng).</li>
          <li>Hai bên đồng ý hòa.</li>
        </ul>
        <p className="muted small">Trên trang này các luật hòa được áp dụng tự động, không cần bấm đòi hòa.</p>
      </div>
    </Modal>
  );
}
