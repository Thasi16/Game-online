import { useEffect, useRef } from 'react';
import { BjState, handValue, isBlackjack } from '../../cards/blackjack';
import { PkState } from '../../cards/poker';
import { COMBO_NAME, SamState, sortSam } from '../../cards/sam';
import { CARD_GAMES, CardTable, inHand, seatOf } from '../../cards/table';
import { CardScene, HandModel, SeatModel, TableModel } from '../three/cardScene';
import { useQuality } from '../view3d';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPlayer = { id: string; name: string; chips: number; [k: string]: any };

/** Chuyển trạng thái bàn thành những gì cần vẽ, chỉ lộ đúng những lá người xem được phép thấy. */
export function tableModel(table: CardTable, me: string, hand3d: HandModel | null = null): TableModel {
  const hand = table.hand;
  const playing = inHand(table);
  const n = table.seats.length;
  const mySeat = seatOf(table, me);
  const base = mySeat >= 0 ? mySeat : 0;
  const order = Array.from({ length: n }, (_, k) => (base + k) % n);
  const waiting: number[] = playing ? CARD_GAMES[table.kind].waiting(hand) : [];
  const players: AnyPlayer[] = hand?.players ?? [];
  const kOfPlayer = (idx: number) => {
    const id = players[idx]?.id;
    const seat = table.seats.findIndex((s) => s?.uid === id);
    return seat >= 0 ? order.indexOf(seat) : null;
  };

  const seats: SeatModel[] = order.map((seat) => {
    const s = table.seats[seat];
    const idx = s ? players.findIndex((p) => p.id === s.uid) : -1;
    const p = idx >= 0 ? players[idx] : null;
    const m: SeatModel = {
      empty: !s,
      name: s ? `${s.bot ? '🤖 ' : ''}${s.name}` : '',
      chips: s ? (p && playing ? p.chips : (table.chips[s.uid] ?? 0)) : null,
      me: !!s && s.uid === me,
      turn: idx >= 0 && waiting.includes(idx) && waiting.length === 1,
      folded: !!p?.folded,
      dealer: false,
      hands: [],
      bet: 0,
      note: '',
    };
    if (!p) return m;
    const mine = s!.uid === me;
    if (table.kind === 'poker') {
      const st = hand as PkState;
      m.dealer = st.button === idx;
      if (!p.folded || mine) m.hands = [mine || p.shown ? p.hole : p.hole.map(() => null)];
      m.bet = playing ? p.bet : 0;
      m.note = p.folded ? 'Bỏ bài' : p.allIn ? 'Tất tay' : (p.last ?? '');
    } else if (table.kind === 'blackjack') {
      const st = hand as BjState;
      if (st.phase === 'bet') m.bet = p.bet;
      else {
        m.hands = (p.hands as BjState['players'][number]['hands']).map((h) => h.cards);
        m.bet = playing ? p.hands.reduce((a: number, h: { bet: number }) => a + h.bet, 0) : 0;
        const h0 = p.hands[p.active ?? 0] ?? p.hands[0];
        if (h0) {
          const v = handValue(h0.cards).total;
          m.note = h0.result ? { win: 'Thắng', lose: 'Thua', push: 'Hòa', blackjack: 'Ăn 3:2' }[h0.result as string]! : isBlackjack(h0) ? 'Blackjack' : v > 21 ? `${v} quắc` : `${v} điểm`;
        }
      }
    } else {
      const st = hand as SamState;
      const cards = p.hand as string[];
      if (st.phase === 'done' || mine) m.hands = [sortSam(cards)];
      else m.hands = [cards.slice(0, 10).map(() => null)];
      m.note = cards.length === 1 && st.phase === 'play' ? 'Báo 1!' : st.declarer === idx ? 'Báo sâm' : (p.last ?? '');
    }
    return m;
  });

  let center: (string | null)[] = [];
  let centerFrom: number | null = null;
  let centerKey = String(table.handNo);
  let centerLabel = '';
  let pot = 0;
  if (hand && table.kind === 'poker') {
    const st = hand as PkState;
    center = st.board;
    pot = playing ? st.players.reduce((a, p) => a + p.total - p.bet, 0) : 0;
  } else if (hand && table.kind === 'blackjack') {
    const st = hand as BjState;
    if (st.phase !== 'bet') {
      center = st.reveal ? st.dealer : [st.dealer[0], ...st.dealer.slice(1).map(() => null)];
      const v = handValue(st.reveal ? st.dealer : st.dealer.slice(0, 1)).total;
      centerLabel = `Nhà cái: ${st.reveal ? (isBlackjack({ cards: st.dealer }) ? 'Blackjack' : v > 21 ? `${v} quắc` : v) : `${v} + ?`}`;
    } else centerLabel = 'Chờ đặt cược';
  } else if (hand && table.kind === 'sam') {
    const st = hand as SamState;
    if (st.current) {
      center = st.current.cards;
      centerFrom = kOfPlayer(st.current.by);
      centerKey = `${table.handNo}:${st.current.by}:${st.current.cards.join('')}`;
      centerLabel = `${COMBO_NAME[st.current.combo.type]} của ${st.players[st.current.by].name}`;
    } else if (st.phase === 'declare') centerLabel = 'Ai muốn báo sâm?';
  }
  if (!hand) centerLabel = 'Chưa chia bài';
  return { seats, center, centerFrom, centerKey, centerLabel, pot, hand: hand3d };
}

/** Thao tác với bài trên tay trong 3D (sâm: bấm chọn lá, kéo lá lên bàn để đánh). */
export interface Hand3D extends HandModel {
  onToggle: (card: string) => void;
  onPlay: (cards: string[]) => void;
}

/** Bàn bài 3D: phần vẽ; các nút, giờ, tên vẫn nằm ở giao diện thường, nổi phía trên cảnh. */
export default function CardTable3D({ table, me, hand }: { table: CardTable; me: string; hand?: Hand3D | null }) {
  const [quality] = useQuality();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<CardScene | null>(null);
  const latest = useRef({ table, me, hand });
  latest.current = { table, me, hand };
  const model = () => {
    const h = latest.current.hand;
    return tableModel(latest.current.table, latest.current.me, h ? { selectable: h.selectable, playable: h.playable, selected: h.selected } : null);
  };
  useEffect(() => {
    const s = new CardScene(host.current!, quality);
    s.onToggle = (c) => latest.current.hand?.onToggle(c);
    s.onPlay = (cs) => latest.current.hand?.onPlay(cs);
    scene.current = s;
    s.update(model());
    return () => {
      s.dispose();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);
  useEffect(() => {
    scene.current?.update(model());
  });
  return <div ref={host} className="board3d cards3d" role="img" aria-label="Bàn bài 3D" />;
}
