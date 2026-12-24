import { ReactNode, useState } from 'react';
import type { CardKind } from '../../cards/types';
import { Modal } from '../shared';
import { CardRow } from './PlayingCard';

export function CardGuideButton({ kind, className, label = 'Luật chơi' }: { kind: CardKind; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <CardGuide kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}

const TITLE: Record<CardKind, string> = { poker: 'Hướng dẫn chơi Poker', blackjack: 'Hướng dẫn chơi Blackjack', sam: 'Hướng dẫn chơi Sâm Lốc' };

export function CardGuide({ kind, onClose }: { kind: CardKind; onClose: () => void }) {
  return (
    <Modal title={TITLE[kind]} onClose={onClose} wide>
      <div className="guide">{kind === 'poker' ? <PokerGuide /> : kind === 'blackjack' ? <BlackjackGuide /> : <SamGuide />}</div>
    </Modal>
  );
}

const Ex = ({ cards, children }: { cards: string; children: ReactNode }) => (
  <li className="guide-hand">
    <CardRow cards={cards.split(' ')} small />
    <span>{children}</span>
  </li>
);

function PokerGuide() {
  return (
    <>
      <h3>Mục tiêu</h3>
      <p>
        Mỗi người được chia 2 lá riêng (úp), giữa bàn lần lượt lật 5 lá chung. Ai ghép được bộ 5 lá mạnh nhất từ 7 lá (2 lá riêng + 5 lá
        chung) khi so bài thì ăn pot. Cũng có thể thắng sớm nếu mọi người khác bỏ bài.
      </p>
      <h3>Một ván diễn ra thế nào</h3>
      <ul>
        <li>Hai người bên trái nút D bỏ tiền mù bắt buộc: mù nhỏ 10, mù lớn 20.</li>
        <li>Chia 2 lá riêng, vòng cược đầu. Sau đó lật 3 lá chung (flop), cược; lật lá thứ 4 (turn), cược; lật lá thứ 5 (river), cược; rồi so bài.</li>
        <li>
          Đến lượt, bạn có thể <b>Bỏ bài</b>, <b>Xem</b> (khi không ai cược thêm), <b>Theo</b> (bỏ bằng mức cược cao nhất), <b>Tố</b> (nâng mức
          cược, ít nhất bằng lần tố trước) hoặc <b>Tất tay</b> (đặt hết tiền).
        </li>
        <li>Người tất tay chỉ ăn được phần pot mà mình đã góp; phần dư thành pot phụ cho những người còn lại.</li>
        <li>Nút D chuyển sang người kế tiếp sau mỗi ván.</li>
      </ul>
      <h3>Các bộ bài, từ mạnh đến yếu</h3>
      <ul className="guide-hands">
        <Ex cards="TH JH QH KH AH">Thùng phá sảnh: 5 lá liên tiếp cùng chất</Ex>
        <Ex cards="9S 9H 9D 9C KS">Tứ quý: 4 lá cùng hạng</Ex>
        <Ex cards="8S 8H 8D 4C 4S">Cù lũ: 1 sám + 1 đôi</Ex>
        <Ex cards="2D 7D 9D JD KD">Thùng: 5 lá cùng chất</Ex>
        <Ex cards="5C 6D 7H 8S 9C">Sảnh: 5 lá liên tiếp (A-2-3-4-5 là sảnh nhỏ nhất)</Ex>
        <Ex cards="QS QH QD 7C 3S">Sám cô: 3 lá cùng hạng</Ex>
        <Ex cards="JS JH 4D 4C AS">Thú: hai đôi</Ex>
        <Ex cards="TS TH 8D 5C 2S">Một đôi</Ex>
        <Ex cards="AS JH 8D 5C 3S">Mậu thầu: không có gì, so lá cao nhất</Ex>
      </ul>
      <p className="muted small">Cùng loại bộ thì so hạng của bộ, rồi đến các lá lẻ. Chất không phân cao thấp; bằng nhau thì chia đôi pot.</p>
      <h3>Tên bộ và % thắng</h3>
      <ul>
        <li>Cạnh bài của bạn luôn ghi bộ mạnh nhất đang có. Lá viền vàng đậm làm nên bộ đó, lá viền mảnh là lá đi kèm cho đủ 5.</li>
        <li>% thắng lúc đang cược chỉ dựa vào bài của bạn và bài chung, coi như đối thủ cầm bài bất kỳ.</li>
        <li>Khi mọi người đã tất tay, bài được lật ngửa, bài chung mở dần từng vòng và % của từng người hiện cùng lúc. Rê chuột hoặc chạm vào bảng tên để xem 5 lá của người đó.</li>
      </ul>
    </>
  );
}

function BlackjackGuide() {
  return (
    <>
      <h3>Mục tiêu</h3>
      <p>Mỗi người đấu riêng với nhà cái (máy). Cố được tổng điểm gần 21 nhất mà không vượt quá 21 (quá 21 là "quắc", thua ngay).</p>
      <h3>Tính điểm</h3>
      <ul>
        <li>Lá 2 đến 10 tính đúng số; J, Q, K tính 10; A tính 11 hoặc 1 (tự chọn cách có lợi).</li>
        <li>
          <b>Blackjack</b>: 2 lá đầu là A và một lá 10 điểm (21 điểm), ăn 1,5 lần tiền cược (3:2).
        </li>
      </ul>
      <ul className="guide-hands">
        <Ex cards="AS KH">Blackjack</Ex>
        <Ex cards="AD 6C">17 "mềm" (A đang tính 11)</Ex>
        <Ex cards="TS 7H 6D">23 điểm: quắc</Ex>
      </ul>
      <h3>Một ván</h3>
      <ul>
        <li>Mọi người đặt cược (10 đến 500 chip). Mỗi người được 2 lá ngửa, nhà cái 1 lá ngửa, 1 lá úp.</li>
        <li>Nhà cái có lá ngửa là A hoặc 10 thì xem trước lá úp; nếu có Blackjack thì lật luôn, ai không có Blackjack thì thua.</li>
        <li>
          Đến lượt, bạn có thể <b>Rút thêm</b>, <b>Dằn</b> (dừng), <b>Gấp đôi</b> (chỉ với 2 lá đầu: nhân đôi tiền cược, rút đúng 1 lá nữa) hoặc{' '}
          <b>Tách bài</b> (2 lá đầu cùng điểm: tách thành 2 tay, mỗi tay cược bằng tiền cũ; tách đôi A thì mỗi tay chỉ được thêm 1 lá).
        </li>
        <li>Cuối cùng nhà cái lật lá úp, rút đến khi đủ 17 điểm trở lên thì dừng.</li>
        <li>Hơn điểm nhà cái hoặc nhà cái quắc: ăn bằng tiền cược. Bằng điểm: hòa, lấy lại tiền. Kém điểm: mất tiền cược.</li>
      </ul>
    </>
  );
}

function SamGuide() {
  return (
    <>
      <h3>Mục tiêu</h3>
      <p>
        Mỗi người 10 lá, đánh lần lượt theo vòng. Ai đánh hết bài trước thì thắng, những người còn lại phải đền. Sâm lốc không xét chất (♠ ♣ ♦ ♥
        ngang nhau).
      </p>
      <h3>Thứ tự lá</h3>
      <p>3 &lt; 4 &lt; 5 &lt; … &lt; 10 &lt; J &lt; Q &lt; K &lt; A &lt; 2 (2 là lá lớn nhất).</p>
      <h3>Các bộ được đánh</h3>
      <ul className="guide-hands">
        <Ex cards="9S">Lá lẻ</Ex>
        <Ex cards="7S 7H">Đôi</Ex>
        <Ex cards="QS QH QD">Sám: 3 lá cùng hạng</Ex>
        <Ex cards="5S 5H 5D 5C">Tứ quý: 4 lá cùng hạng, chặt được một lá 2</Ex>
        <Ex cards="6S 7H 8D 9C">Sảnh: từ 3 lá liên tiếp. A đứng đầu hoặc cuối (A-2-3, Q-K-A), không vòng K-A-2</Ex>
      </ul>
      <h3>Cách đánh</h3>
      <ul>
        <li>Người được đánh tự do ra bộ nào cũng được. Người sau phải chặn bằng bộ cùng kiểu, cùng số lá và lớn hơn, hoặc bỏ lượt.</li>
        <li>Đã bỏ lượt thì không được đánh tiếp ở vòng đó. Khi mọi người đều bỏ, người đánh sau cùng được đánh tự do vòng mới.</li>
        <li>
          <b>Báo 1</b>: người ngồi sau bạn chỉ còn 1 lá thì nếu bạn đánh lá lẻ, phải đánh lá lớn nhất trên tay.
        </li>
        <li>
          <b>Chặt 2</b>: tứ quý chặt được một lá 2; người bị chặt phạt 5 lá ngay.
        </li>
        <li>Ván đầu chọn ngẫu nhiên người đi trước; các ván sau người thắng ván trước đi trước.</li>
      </ul>
      <h3>Báo sâm và tới trắng</h3>
      <ul>
        <li>
          <b>Báo sâm</b>: trước khi đánh, bạn có thể tuyên bố sẽ đánh hết bài mà không ai chặn được. Bạn được đi trước. Thành công: mỗi người
          đền bạn 20 lá. Bị ai chặn dù chỉ một lần: bạn đền mỗi người 20 lá và hết ván.
        </li>
        <li>
          <b>Tới trắng</b> (thắng ngay khi vừa chia, mỗi người đền 20 lá): tứ quý 2, sảnh rồng (10 lá liên tiếp), đồng màu (10 lá cùng đỏ hoặc cùng
          đen), 5 đôi, 3 sám.
        </li>
      </ul>
      <h3>Tính tiền (1 lá = 10 chip)</h3>
      <ul>
        <li>Người thua đền số lá còn trên tay.</li>
        <li>Cóng (chưa đánh được lá nào): đền 20 lá.</li>
        <li>Thối 2 (còn lá 2 trên tay khi thua): mỗi lá 2 đền thêm 5 lá.</li>
      </ul>
    </>
  );
}
