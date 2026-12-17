import { useState } from 'react';
import { Piece } from '../engine';
import { pieceLabel } from './pieces';
import { Modal } from './shared';

const PIECES: { p: Piece; name: string; how: string }[] = [
  { p: { side: 'r', type: 'K' }, name: 'Tướng', how: 'Đi 1 ô ngang hoặc dọc, chỉ trong cung (ô 3×3 có đường chéo). Hai Tướng không được đối mặt nhau trên cùng một cột mà không có quân nào chắn giữa.' },
  { p: { side: 'r', type: 'A' }, name: 'Sĩ', how: 'Đi 1 ô chéo, chỉ trong cung.' },
  { p: { side: 'r', type: 'E' }, name: 'Tượng', how: 'Đi chéo đúng 2 ô (hình chữ điền), không được qua sông. Nếu ô ở giữa có quân thì bị chặn ("chặn mắt tượng").' },
  { p: { side: 'r', type: 'R' }, name: 'Xe', how: 'Đi ngang hoặc dọc bao nhiêu ô cũng được, miễn không có quân chắn đường.' },
  { p: { side: 'r', type: 'H' }, name: 'Mã', how: 'Đi 1 ô thẳng rồi 1 ô chéo (hình chữ nhật). Nếu ô ngay cạnh theo hướng đi có quân thì bị chặn ("cản chân mã").' },
  { p: { side: 'r', type: 'C' }, name: 'Pháo', how: 'Đi như Xe khi không ăn quân. Muốn ăn thì phải nhảy qua đúng 1 quân (gọi là "ngòi"), quân nào cũng được.' },
  { p: { side: 'r', type: 'P' }, name: 'Tốt', how: 'Chưa qua sông: chỉ tiến 1 ô. Qua sông rồi: tiến hoặc sang ngang 1 ô. Tốt không bao giờ đi lùi.' },
];

/** Nút "Luật chơi" mở hộp hướng dẫn ngắn cho người mới. */
export function GuideButton({ className, label = 'Luật chơi' }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <Guide onClose={() => setOpen(false)} />}
    </>
  );
}

export function Guide({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Hướng dẫn chơi cờ tướng" onClose={onClose} wide>
      <div className="guide">
        <h3>Mục tiêu</h3>
        <p>
          Đỏ đi trước, hai bên lần lượt đi mỗi lượt một nước. Bên nào chiếu bí Tướng đối phương (Tướng bị ăn ở nước sau mà
          không cách nào tránh) thì thắng. Bên đến lượt mà không còn nước đi hợp lệ nào cũng bị xử thua.
        </p>

        <h3>Cách đi từng quân</h3>
        <ul className="guide-pieces">
          {PIECES.map(({ p, name, how }) => (
            <li key={p.type}>
              <span className="mini side-r">{pieceLabel(p)}</span>
              <span className="mini side-b">{pieceLabel({ ...p, side: 'b' })}</span>
              <span>
                <b>{name}:</b> {how}
              </span>
            </li>
          ))}
        </ul>

        <h3>Thao tác trên trang</h3>
        <ul>
          <li>Bấm vào quân rồi bấm vào ô muốn đến, hoặc kéo thả quân. Các chấm xanh là những ô đi được.</li>
          <li>Không được đi nước làm Tướng mình bị chiếu, trang sẽ không cho đi.</li>
        </ul>

        <h3>Khi nào hòa</h3>
        <ul>
          <li>Hai bên đồng ý hòa (nút Cầu hòa).</li>
          <li>Cùng một thế cờ lặp lại 3 lần mà không bên nào chiếu dai hay đuổi dai. Trang sẽ cảnh báo từ lần lặp thứ 2.</li>
          <li>60 nước mỗi bên liên tiếp không có quân nào bị ăn.</li>
          <li>Cả hai bên đều hết Xe, Mã, Pháo, Tốt (không ai chiếu bí được nữa).</li>
        </ul>

        <h3>Khi nào bị xử thua</h3>
        <ul>
          <li>Bị chiếu bí, hoặc đến lượt mà không còn nước đi nào.</li>
          <li>
            <b>Chiếu dai:</b> thế cờ lặp lại 3 lần mà một bên nước nào cũng chiếu Tướng thì bên đó thua. Muốn tránh, hãy đổi
            nước khi thấy cảnh báo lặp lần 2.
          </li>
          <li>
            <b>Đuổi dai:</b> thế cờ lặp lại 3 lần mà một bên nước nào cũng chiếu hoặc đuổi bắt một quân không được bảo vệ
            của đối phương (Xe bị Mã, Pháo đuổi thì có bảo vệ vẫn tính) thì bên đó thua. Tướng và Tốt đuổi thì không tính,
            Tốt chưa qua sông bị đuổi cũng không tính. Nếu một bên chiếu dai, bên kia đuổi dai thì bên chiếu dai thua; hai
            bên cùng phạm như nhau thì hòa.
          </li>
          <li>Xin thua.</li>
          <li>Chơi online: hết giờ (tổng thời gian hoặc thời gian mỗi nước), hoặc mất kết nối quá 60 giây.</li>
        </ul>
      </div>
    </Modal>
  );
}
