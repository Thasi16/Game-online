/**
 * Blackjack (xì dách kiểu quốc tế) chơi với nhà cái là máy.
 * Luật: 6 bộ bài xào mới mỗi ván; nhà cái dằn ở 17 (kể cả 17 mềm); blackjack ăn 3:2;
 * nhà cái có A hoặc 10 thì xem lá úp trước, có blackjack thì lật luôn;
 * được gấp đôi với 2 lá đầu, tách một lần với 2 lá cùng điểm (tách đôi A thì mỗi tay chỉ được 1 lá).
 */
import { Card, CardError, Rng, newDeck, rankOf, shuffle } from './cards';
import type { CardGameDef, HandPlayerIn, HandSummary } from './types';

export const BJ_MIN_BET = 10;
export const BJ_MAX_BET = 500;

export type BjResult = 'win' | 'lose' | 'push' | 'blackjack';

export interface BjHand {
  cards: Card[];
  bet: number;
  done: boolean;
  doubled?: boolean;
  split?: boolean;
  result?: BjResult;
}

export interface BjPlayer {
  id: string;
  name: string;
  chips: number;
  startChips: number;
  /** 0 = chưa đặt cược. */
  bet: number;
  hands: BjHand[];
  /** Tay đang chơi (khi đã tách bài). */
  active: number;
}

export interface BjState {
  kind: 'blackjack';
  phase: 'bet' | 'play' | 'done';
  players: BjPlayer[];
  dealer: Card[];
  /** Nhà cái đã lật lá úp chưa. */
  reveal: boolean;
  shoe: Card[];
  /** Người đang chơi (giai đoạn 'play'). */
  turn: number;
}

export type BjAction = { t: 'bet'; amount: number } | { t: 'hit' } | { t: 'stand' } | { t: 'double' } | { t: 'split' };

export function cardValue(c: Card): number {
  const r = rankOf(c);
  if (r === 'A') return 11;
  if ('TJQK'.includes(r)) return 10;
  return Number(r);
}

/** Điểm của tay bài và có phải "mềm" (một lá A đang tính 11) không. */
export function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (rankOf(c) === 'A') aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export function isBlackjack(h: { cards: Card[]; split?: boolean }): boolean {
  return !h.split && h.cards.length === 2 && handValue(h.cards).total === 21;
}

function draw(s: BjState): Card {
  const c = s.shoe.pop();
  if (!c) throw new CardError('Hết bài');
  return c;
}

function clone(s: BjState): BjState {
  return JSON.parse(JSON.stringify(s));
}

function newHand(players: HandPlayerIn[], _prev: BjState | null, rng: Rng): BjState {
  return {
    kind: 'blackjack',
    phase: 'bet',
    players: players.map((p) => ({ id: p.id, name: p.name, chips: p.chips, startChips: p.chips, bet: 0, hands: [], active: 0 })),
    dealer: [],
    reveal: false,
    shoe: shuffle(newDeck(6), rng),
    turn: 0,
  };
}

/** Đặt cược xong hết: chia bài. */
function deal(s: BjState): void {
  for (const p of s.players) p.hands = [{ cards: [], bet: p.bet, done: false }];
  for (let round = 0; round < 2; round++) {
    for (const p of s.players) p.hands[0].cards.push(draw(s));
    s.dealer.push(draw(s));
  }
  s.phase = 'play';
  for (const p of s.players) if (isBlackjack(p.hands[0])) p.hands[0].done = true;
  const up = s.dealer[0];
  if ((rankOf(up) === 'A' || cardValue(up) === 10) && isBlackjack({ cards: s.dealer })) {
    for (const p of s.players) p.hands[0].done = true;
    finishDealer(s, false);
    return;
  }
  s.turn = -1;
  advance(s);
}

/** Chuyển sang tay / người tiếp theo còn phải chơi; hết người thì nhà cái chơi. */
function advance(s: BjState): void {
  for (let i = Math.max(0, s.turn); i < s.players.length; i++) {
    const p = s.players[i];
    const k = p.hands.findIndex((h) => !h.done);
    if (k >= 0) {
      s.turn = i;
      p.active = k;
      return;
    }
  }
  finishDealer(s, true);
}

function finishDealer(s: BjState, play: boolean): void {
  s.reveal = true;
  const live = s.players.some((p) => p.hands.some((h) => handValue(h.cards).total <= 21 && !isBlackjack(h)));
  if (play && live) {
    while (handValue(s.dealer).total < 17) s.dealer.push(draw(s));
  }
  const d = handValue(s.dealer).total;
  const dealerBj = isBlackjack({ cards: s.dealer });
  for (const p of s.players) {
    for (const h of p.hands) {
      const v = handValue(h.cards).total;
      let r: BjResult;
      if (isBlackjack(h)) r = dealerBj ? 'push' : 'blackjack';
      else if (dealerBj) r = 'lose';
      else if (v > 21) r = 'lose';
      else if (d > 21 || v > d) r = 'win';
      else if (v === d) r = 'push';
      else r = 'lose';
      h.result = r;
      h.done = true;
      const pay = r === 'blackjack' ? h.bet * 2.5 : r === 'win' ? h.bet * 2 : r === 'push' ? h.bet : 0;
      p.chips += Math.floor(pay);
    }
  }
  s.phase = 'done';
  s.turn = -1;
}

function canSplit(p: BjPlayer): boolean {
  const h = p.hands[p.active];
  return p.hands.length === 1 && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]) && p.chips >= h.bet;
}

function canDouble(p: BjPlayer): boolean {
  const h = p.hands[p.active];
  return h.cards.length === 2 && p.chips >= h.bet && !(h.split && rankOf(h.cards[0]) === 'A');
}

/** Hành động hợp lệ của người `idx` lúc này. */
export function bjOptions(s: BjState, idx: number): { hit: boolean; stand: boolean; double: boolean; split: boolean } {
  const no = { hit: false, stand: false, double: false, split: false };
  if (s.phase !== 'play' || s.turn !== idx) return no;
  const p = s.players[idx];
  return { hit: true, stand: true, double: canDouble(p), split: canSplit(p) };
}

function apply(s0: BjState, idx: number, a: BjAction): BjState {
  const s = clone(s0);
  const p = s.players[idx];
  if (!p) throw new CardError('Không có người chơi này');
  if (a.t === 'bet') {
    if (s.phase !== 'bet') throw new CardError('Đã hết lúc đặt cược');
    if (p.bet > 0) throw new CardError('Bạn đã đặt cược rồi');
    const amount = Math.floor(a.amount);
    const max = Math.min(BJ_MAX_BET, p.chips);
    if (!(amount >= BJ_MIN_BET && amount <= max)) throw new CardError(`Tiền cược từ ${BJ_MIN_BET} đến ${max}`);
    p.bet = amount;
    p.chips -= amount;
    if (s.players.every((q) => q.bet > 0)) deal(s);
    return s;
  }
  if (s.phase !== 'play' || s.turn !== idx) throw new CardError('Chưa đến lượt bạn');
  const h = p.hands[p.active];
  const total = () => handValue(h.cards).total;
  if (a.t === 'hit') {
    h.cards.push(draw(s));
    if (total() >= 21) h.done = true;
  } else if (a.t === 'stand') {
    h.done = true;
  } else if (a.t === 'double') {
    if (!canDouble(p)) throw new CardError('Không gấp đôi được');
    p.chips -= h.bet;
    h.bet *= 2;
    h.doubled = true;
    h.cards.push(draw(s));
    h.done = true;
  } else if (a.t === 'split') {
    if (!canSplit(p)) throw new CardError('Không tách bài được');
    p.chips -= h.bet;
    const [c1, c2] = h.cards;
    const aces = rankOf(c1) === 'A';
    p.hands = [
      { cards: [c1, draw(s)], bet: h.bet, done: aces, split: true },
      { cards: [c2, draw(s)], bet: h.bet, done: aces, split: true },
    ];
    for (const x of p.hands) if (handValue(x.cards).total === 21) x.done = true;
    p.active = 0;
  }
  advance(s);
  return s;
}

/** Chiến thuật cơ bản rút gọn cho máy. */
function bot(s: BjState, idx: number, rng: Rng): BjAction {
  const p = s.players[idx];
  if (s.phase === 'bet') {
    const options = [10, 20, 25, 50, 100].filter((b) => b <= Math.min(p.chips, BJ_MAX_BET));
    return { t: 'bet', amount: options[Math.floor(rng() * options.length)] ?? BJ_MIN_BET };
  }
  const h = p.hands[p.active];
  const { total, soft } = handValue(h.cards);
  const up = cardValue(s.dealer[0]);
  const opt = bjOptions(s, idx);
  if (opt.split) {
    const v = cardValue(h.cards[0]);
    if (v === 11 || v === 8 || (v === 9 && ![7, 10, 11].includes(up)) || ([2, 3, 6, 7].includes(v) && up <= 7)) return { t: 'split' };
  }
  if (soft) {
    if (opt.double && total >= 17 && total <= 18 && up >= 3 && up <= 6) return { t: 'double' };
    if (total >= 19 || (total === 18 && up <= 8)) return { t: 'stand' };
    return { t: 'hit' };
  }
  if (opt.double && (total === 11 || (total === 10 && up <= 9) || (total === 9 && up >= 3 && up <= 6))) return { t: 'double' };
  if (total >= 17) return { t: 'stand' };
  if (total >= 13 && up <= 6) return { t: 'stand' };
  if (total === 12 && up >= 4 && up <= 6) return { t: 'stand' };
  return { t: 'hit' };
}

const RESULT_TEXT: Record<BjResult, string> = { win: 'thắng', lose: 'thua', push: 'hòa', blackjack: 'Blackjack!' };

function summary(s: BjState): HandSummary | null {
  if (s.phase !== 'done') return null;
  const d = handValue(s.dealer).total;
  const lines = [`Nhà cái: ${isBlackjack({ cards: s.dealer }) ? 'Blackjack' : d > 21 ? `${d} điểm, quắc` : `${d} điểm`}`];
  const delta: Record<string, number> = {};
  for (const p of s.players) {
    delta[p.id] = p.chips - p.startChips;
    const parts = p.hands.map((h) => {
      const v = handValue(h.cards).total;
      return `${isBlackjack(h) ? 'Blackjack' : v > 21 ? `${v} (quắc)` : v}: ${RESULT_TEXT[h.result!]}`;
    });
    lines.push(`${p.name}: ${parts.join(', ')} (${fmtDelta(delta[p.id])})`);
  }
  return { lines, delta };
}

export function fmtDelta(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `${n}` : '±0';
}

export const blackjack: CardGameDef<BjState, BjAction> = {
  kind: 'blackjack',
  minPlayers: 1,
  maxPlayers: 5,
  newHand,
  waiting: (s) => (s.phase === 'bet' ? s.players.flatMap((p, i) => (p.bet === 0 ? [i] : [])) : s.phase === 'play' ? [s.turn] : []),
  apply: (s, idx, a) => apply(s, idx, a),
  timeoutAction: (s) => (s.phase === 'bet' ? { t: 'bet', amount: BJ_MIN_BET } : { t: 'stand' }),
  bot,
  done: (s) => s.phase === 'done',
  chips: (s) => Object.fromEntries(s.players.map((p) => [p.id, p.chips])),
  summary,
};
