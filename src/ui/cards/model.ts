/**
 * Chuyển trạng thái bàn bài thành những gì cần vẽ (dùng chung cho bản 2D và 3D),
 * chỉ lộ đúng những lá người xem được phép thấy.
 */
import type { Card } from '../../cards/cards';
import { BjState, handValue, isBlackjack } from '../../cards/blackjack';
import { PkState } from '../../cards/poker';
import { describeHand, evaluate } from '../../cards/pokerEval';
import { COMBO_NAME, SamState, sortSam } from '../../cards/sam';
import { CARD_GAMES, CardTable, inHand, seatOf } from '../../cards/table';
import type { CardKind } from '../../cards/types';

export type Tone = '' | 'hot' | 'win' | 'lose';

export interface HandModel {
  /** null = lá úp. */
  cards: (Card | null)[];
  note: string;
  tone: Tone;
  /** Tay đang chơi (blackjack đã tách bài). */
  active: boolean;
}

export interface SeatModel {
  /** Số ghế thật trên bàn. */
  seat: number;
  uid: string;
  name: string;
  bot: boolean;
  me: boolean;
  chips: number;
  turn: boolean;
  folded: boolean;
  dealer: boolean;
  hands: HandModel[];
  /** Chip đặt trước mặt. */
  bet: number;
  /** Hành động / trạng thái gần nhất. */
  note: string;
  tone: Tone;
  /** `note` là của vòng cược trước: hiện mờ. */
  stale: boolean;
  delta: number | null;
}

export interface TableModel {
  kind: CardKind;
  /** Chỉ những ghế có người, theo chiều đánh, bắt đầu từ mình (hoặc ghế đầu nếu đang xem). */
  seats: SeatModel[];
  /** Nhà cái (blackjack). */
  dealer: { cards: (Card | null)[]; note: string } | null;
  center: (Card | null)[];
  /** Sâm: các bộ đánh trước đó trong vòng, cũ trước mới sau. */
  older: Card[][];
  /** Vị trí trong `seats` của người vừa đánh bộ giữa bàn. */
  centerFrom: number | null;
  /** Đổi khi bộ giữa bàn là bộ mới. */
  centerKey: string;
  centerLabel: string;
  pot: number;
  /** Các lá tạo nên bài thắng (poker, lúc so bài). */
  win: Set<Card>;
}

/** Góc của ghế thứ k quanh bàn (radian; π/2 = phía người xem, tăng dần sang trái). */
export function seatAngle(kind: CardKind, k: number, n: number): number {
  if (kind !== 'blackjack') return Math.PI / 2 + (2 * Math.PI * k) / n;
  // Bàn bán nguyệt: người chơi ngồi dọc cung tròn, nhà cái ở cạnh thẳng.
  const off = k <= Math.floor(n / 2) ? k : k - n;
  return Math.PI / 2 + off * 0.61;
}

const RESULT = { win: 'Thắng', lose: 'Thua', push: 'Hòa', blackjack: 'Ăn 3:2' } as const;

export function points(cards: Card[]): string {
  const v = handValue(cards).total;
  return v > 21 ? `${v} quắc` : `${v} điểm`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPlayer = { id: string; name: string; chips: number; [k: string]: any };

export function tableModel(table: CardTable, me: string): TableModel {
  const { hand, kind } = table;
  const playing = inHand(table);
  const n = table.seats.length;
  const base = Math.max(0, seatOf(table, me));
  const order = Array.from({ length: n }, (_, k) => (base + k) % n).filter((i) => table.seats[i]);
  const def = CARD_GAMES[kind];
  const waiting: number[] = playing ? def.waiting(hand) : [];
  const players: AnyPlayer[] = hand?.players ?? [];
  const delta = hand && !playing ? (def.summary(hand)?.delta ?? {}) : {};
  const win = new Set<Card>();
  if (kind === 'poker' && hand?.result) {
    const st = hand as PkState;
    for (const w of st.result!.winners) if (st.players[w].shown) evaluate([...st.players[w].hole, ...st.board]).best.forEach((c) => win.add(c));
  }

  const seats = order.map((seat): SeatModel => {
    const s = table.seats[seat]!;
    const idx = players.findIndex((p) => p.id === s.uid);
    const p = idx >= 0 ? players[idx] : null;
    const mine = s.uid === me;
    const m: SeatModel = {
      seat,
      uid: s.uid,
      name: s.name,
      bot: !!s.bot,
      me: mine,
      chips: p && playing ? p.chips : (table.chips[s.uid] ?? 0),
      turn: idx >= 0 && waiting.includes(idx) && (waiting.length === 1 || mine),
      folded: !!p?.folded,
      dealer: false,
      hands: [],
      bet: 0,
      note: hand && playing ? 'Chờ ván sau' : '',
      tone: '',
      stale: false,
      delta: delta[s.uid] ?? null,
    };
    if (!p) return m;
    const one = (cards: (Card | null)[]): HandModel => ({ cards, note: '', tone: '', active: false });
    if (kind === 'poker') {
      const st = hand as PkState;
      m.dealer = st.button === idx;
      if (!p.folded || mine) m.hands = [one(mine || p.shown ? p.hole : p.hole.map(() => null))];
      m.bet = playing ? p.bet : 0;
      m.note = p.folded ? 'Bỏ bài' : p.allIn && playing ? 'Tất tay' : (p.last ?? '');
      m.stale = !!p.stale && !p.folded && !p.allIn;
      if (p.allIn && playing) m.tone = 'hot';
      if (!playing) {
        const won = st.result?.winners.includes(idx);
        if (won) m.tone = 'win';
        if (p.shown) m.note = describeHand(evaluate([...p.hole, ...st.board]));
        else if (won) m.note = 'Ăn pot';
        m.stale = false;
      }
    } else if (kind === 'blackjack') {
      const st = hand as BjState;
      if (st.phase === 'bet') {
        m.bet = p.bet;
        m.note = p.bet ? 'Đã đặt cược' : 'Đang đặt cược';
      } else {
        m.hands = (p.hands as BjState['players'][number]['hands']).map((h, i) => ({
          cards: h.cards,
          note: isBlackjack(h) ? 'Blackjack' : points(h.cards),
          tone: h.result ? (h.result === 'lose' ? 'lose' : h.result === 'push' ? '' : 'win') : '',
          active: playing && st.turn === idx && p.active === i && p.hands.length > 1,
        }));
        m.bet = p.hands.reduce((a: number, h: { bet: number }) => a + h.bet, 0);
        const res = m.hands.length === 1 && p.hands[0].result ? RESULT[p.hands[0].result as keyof typeof RESULT] : '';
        m.note = [res, m.hands.map((h) => h.note).join(' và ')].filter(Boolean).join(' · ');
        if (m.hands.length === 1) m.tone = m.hands[0].tone;
      }
    } else {
      const st = hand as SamState;
      const cards = p.hand as Card[];
      m.hands = [one(st.phase === 'done' || mine ? sortSam(cards) : cards.map(() => null))];
      const left = cards.length === 1 && st.phase === 'play' ? 'Báo 1!' : `${cards.length} lá`;
      const last = st.declarer === idx && p.played === 0 ? 'Báo sâm' : (p.last ?? '');
      m.note = st.phase === 'done' ? (idx === st.winner ? 'Về nhất' : `Còn ${cards.length} lá`) : [left, last].filter(Boolean).join(' · ');
      m.tone = st.phase === 'done' ? (idx === st.winner ? 'win' : '') : cards.length === 1 || st.declarer === idx ? 'hot' : '';
    }
    return m;
  });

  const out: TableModel = { kind, seats, dealer: null, center: [], older: [], centerFrom: null, centerKey: String(table.handNo), centerLabel: '', pot: 0, win };
  if (kind === 'blackjack') {
    const st = hand as BjState | null;
    if (!st || st.phase === 'bet') out.dealer = { cards: [], note: st ? 'Chờ đặt cược' : 'Rút tới 17 thì dừng' };
    else {
      const shown = st.reveal ? st.dealer : st.dealer.slice(0, 1);
      out.dealer = {
        cards: st.reveal ? st.dealer : [st.dealer[0], ...st.dealer.slice(1).map(() => null)],
        note: st.reveal ? (isBlackjack({ cards: st.dealer }) ? 'Blackjack' : points(shown)) : `${handValue(shown).total} + ?`,
      };
    }
  } else if (kind === 'poker' && hand) {
    const st = hand as PkState;
    out.center = st.board;
    out.pot = st.players.reduce((a, p) => a + p.total, 0);
    out.centerLabel = `Pot ${out.pot}`;
  } else if (kind === 'sam' && hand) {
    const st = hand as SamState;
    if (st.current) {
      const by = players[st.current.by];
      out.center = st.current.cards;
      out.older = (st.pile ?? []).slice(0, -1).map((x) => x.cards);
      const at = seats.findIndex((s) => s.uid === by.id);
      out.centerFrom = at >= 0 ? at : null;
      out.centerKey = `${table.handNo}:${st.current.by}:${st.current.cards.join('')}`;
      out.centerLabel = `${COMBO_NAME[st.current.combo.type]} của ${by.name}`;
    } else if (st.phase === 'declare') out.centerLabel = 'Ai muốn báo sâm?';
    else if (st.phase === 'play') out.centerLabel = `${players[st.turn].name} đánh trước, bộ nào cũng được`;
  }
  return out;
}
