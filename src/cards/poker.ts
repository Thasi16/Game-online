/**
 * Poker Texas Hold'em không giới hạn (No-Limit), 2–6 người, mù nhỏ 10 / mù lớn 20.
 * Có chia pot phụ khi có người tất tay (all-in).
 */
import { Card, CardError, Rng, newDeck, shuffle } from './cards';
import { equity } from './equity';
import { HAND_NAMES, describeHand, evaluate } from './pokerEval';
import type { CardGameDef, HandPlayerIn, HandSummary } from './types';
import { fmtDelta } from './blackjack';

export const SMALL_BLIND = 10;
export const BIG_BLIND = 20;

/** Mọi người đã tất tay: chờ bao lâu giữa hai lần mở bài chung, để kịp xem % thắng đổi. */
export const RUNOUT_MS = 2200;

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'done';

export interface PkPlayer {
  id: string;
  name: string;
  chips: number;
  startChips: number;
  hole: Card[];
  /** Tiền đã đặt ở vòng cược hiện tại. */
  bet: number;
  /** Tổng tiền đã bỏ vào pot cả ván. */
  total: number;
  folded: boolean;
  allIn: boolean;
  acted: boolean;
  /** Hành động gần nhất (để hiển thị). */
  last?: string;
  /** `last` là của vòng cược trước (hiện mờ đi, tới khi người đó hành động lại). */
  stale?: boolean;
  /** Đã lật ngửa cho cả bàn xem (tất tay hết hoặc so bài). */
  shown?: boolean;
}

export interface PkState {
  kind: 'poker';
  street: Street;
  players: PkPlayer[];
  button: number;
  board: Card[];
  deck: Card[];
  turn: number;
  currentBet: number;
  minRaise: number;
  /** Không ai còn cược được nữa: bài đã lật ngửa, bài chung tự mở dần (xem `nextRunout`). */
  runout?: boolean;
  result: { lines: string[]; winners: number[] } | null;
}

export type PkAction = { t: 'fold' } | { t: 'check' } | { t: 'call' } | { t: 'raise'; to: number };

function clone(s: PkState): PkState {
  return JSON.parse(JSON.stringify(s));
}

function put(p: PkPlayer, amount: number): void {
  const a = Math.min(amount, p.chips);
  p.chips -= a;
  p.bet += a;
  p.total += a;
  if (p.chips === 0) p.allIn = true;
}

const canAct = (p: PkPlayer) => !p.folded && !p.allIn;

function nextIdx(s: PkState, from: number, ok: (p: PkPlayer) => boolean): number {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (ok(s.players[i])) return i;
  }
  return -1;
}

function newHand(players: HandPlayerIn[], prev: PkState | null, rng: Rng): PkState {
  const n = players.length;
  let button = 0;
  if (prev) {
    const prevId = prev.players[prev.button]?.id;
    const at = players.findIndex((p) => p.id === prevId);
    button = at >= 0 ? (at + 1) % n : 0;
  } else button = Math.floor(rng() * n);
  const s: PkState = {
    kind: 'poker',
    street: 'preflop',
    players: players.map((p) => ({ id: p.id, name: p.name, chips: p.chips, startChips: p.chips, hole: [], bet: 0, total: 0, folded: false, allIn: false, acted: false })),
    button,
    board: [],
    deck: shuffle(newDeck(), rng),
    turn: 0,
    currentBet: BIG_BLIND,
    minRaise: BIG_BLIND,
    result: null,
  };
  const sbIdx = n === 2 ? button : (button + 1) % n;
  const bbIdx = (sbIdx + 1) % n;
  put(s.players[sbIdx], SMALL_BLIND);
  s.players[sbIdx].last = 'Mù nhỏ';
  put(s.players[bbIdx], BIG_BLIND);
  s.players[bbIdx].last = 'Mù lớn';
  for (let r = 0; r < 2; r++) for (let k = 1; k <= n; k++) s.players[(button + k) % n].hole.push(s.deck.pop()!);
  s.turn = bbIdx;
  moveOn(s);
  return s;
}

function roundOver(s: PkState): boolean {
  return s.players.every((p) => !canAct(p) || (p.acted && p.bet === s.currentBet));
}

/** Sau mỗi hành động: tìm người đi tiếp, hoặc sang vòng mới, hoặc so bài. */
function moveOn(s: PkState): void {
  const live = s.players.filter((p) => !p.folded);
  if (live.length === 1) return finish(s);
  if (!roundOver(s)) {
    s.turn = nextIdx(s, s.turn, (p) => canAct(p) && (!p.acted || p.bet < s.currentBet));
    return;
  }
  // Hết vòng cược.
  s.turn = -1;
  for (const p of s.players) {
    p.bet = 0;
    p.acted = false;
  }
  s.currentBet = 0;
  s.minRaise = BIG_BLIND;
  if (s.street === 'river') return finish(s);
  if (s.players.filter(canAct).length < 2) {
    // Không ai còn cược được nữa: lật bài, rồi mở dần bài chung tới cuối.
    s.runout = true;
    for (const p of live) p.shown = true;
    return;
  }
  dealStreet(s);
  for (const p of s.players) if (!p.folded && !p.allIn) p.stale = true;
  s.turn = nextIdx(s, s.button, canAct);
}

/** Mở bài chung của vòng kế tiếp. */
function dealStreet(s: PkState): void {
  const deal = (k: number) => {
    s.deck.pop(); // bỏ một lá (burn)
    for (let i = 0; i < k; i++) s.board.push(s.deck.pop()!);
  };
  if (s.street === 'preflop') {
    s.street = 'flop';
    deal(3);
  } else if (s.street === 'flop') {
    s.street = 'turn';
    deal(1);
  } else {
    s.street = 'river';
    deal(1);
  }
}

function nextRunout(s0: PkState): PkState {
  const s = clone(s0);
  dealStreet(s);
  if (s.street === 'river') finish(s);
  return s;
}

function finish(s: PkState): void {
  s.street = 'done';
  s.runout = false;
  s.turn = -1;
  const live = s.players.map((p, i) => (p.folded ? -1 : i)).filter((i) => i >= 0);
  const lines: string[] = [];
  const winners = new Set<number>();
  if (live.length === 1) {
    const w = live[0];
    const pot = s.players.reduce((a, p) => a + p.total, 0);
    s.players[w].chips += pot;
    winners.add(w);
    lines.push(`${s.players[w].name} ăn ${pot} (mọi người khác bỏ bài)`);
  } else {
    // So bài, chia từng pot theo mức tiền đã bỏ vào.
    const evals = s.players.map((p) => (p.folded ? null : evaluate([...p.hole, ...s.board])));
    for (const i of live) s.players[i].shown = true;
    const levels = [...new Set(s.players.map((p) => p.total).filter((t) => t > 0))].sort((a, b) => a - b);
    // Các pot theo mức tiền; gộp các mức có cùng nhóm người được ăn (tiền của người bỏ bài không tạo pot riêng).
    const pots: { amount: number; eligible: number[] }[] = [];
    let prev = 0;
    for (const lv of levels) {
      const amount = s.players.reduce((a, p) => a + Math.max(0, Math.min(p.total, lv) - prev), 0);
      const eligible = live.filter((i) => s.players[i].total >= lv);
      prev = lv;
      if (amount === 0 || eligible.length === 0) continue;
      const last = pots[pots.length - 1];
      if (last && last.eligible.join() === eligible.join()) last.amount += amount;
      else pots.push({ amount, eligible });
    }
    let potNo = 0;
    for (const { amount, eligible } of pots) {
      const best = Math.max(...eligible.map((i) => evals[i]!.score));
      const ws = eligible.filter((i) => evals[i]!.score === best);
      const share = Math.floor(amount / ws.length);
      let rest = amount - share * ws.length;
      // Phần lẻ cho người ngồi gần bên trái người chia nhất.
      const n = s.players.length;
      const order = [...ws].sort((a, b) => ((a - s.button + n) % n) - ((b - s.button + n) % n));
      for (const i of order) {
        s.players[i].chips += share + (rest > 0 ? 1 : 0);
        if (rest > 0) rest--;
        winners.add(i);
      }
      if (eligible.length === 1) {
        lines.push(`Trả lại ${amount} cho ${s.players[ws[0]].name}`);
        continue;
      }
      potNo++;
      const label = pots.length === 1 ? 'Pot' : potNo === 1 ? 'Pot chính' : `Pot phụ ${potNo - 1}`;
      const how = ws.length > 1 ? `chia đều cho ${ws.map((i) => s.players[i].name).join(', ')}` : `${s.players[ws[0]].name} ăn`;
      lines.push(`${label} ${amount}: ${how} (${describeHand(evals[ws[0]]!)})`);
    }
    for (const i of live) lines.push(`${s.players[i].name}: ${describeHand(evals[i]!)}`);
  }
  s.result = { lines, winners: [...winners] };
}

export function pkOptions(s: PkState, idx: number) {
  const p = s.players[idx];
  const mine = s.street !== 'done' && s.turn === idx;
  const toCall = p ? Math.min(s.currentBet - p.bet, p.chips) : 0;
  const maxTo = p ? p.bet + p.chips : 0;
  const minTo = Math.min(maxTo, s.currentBet + s.minRaise);
  return {
    mine,
    toCall,
    canCheck: mine && toCall === 0,
    canCall: mine && toCall > 0,
    canRaise: mine && maxTo > s.currentBet,
    minTo,
    maxTo,
    pot: s.players.reduce((a, q) => a + q.total, 0),
  };
}

function apply(s0: PkState, idx: number, a: PkAction): PkState {
  if (s0.street === 'done' || s0.turn !== idx) throw new CardError('Chưa đến lượt bạn');
  const s = clone(s0);
  const p = s.players[idx];
  const toCall = s.currentBet - p.bet;
  if (a.t === 'fold') {
    p.folded = true;
    p.last = 'Bỏ bài';
  } else if (a.t === 'check') {
    if (toCall > 0) throw new CardError('Phải theo hoặc bỏ bài');
    p.last = 'Xem';
  } else if (a.t === 'call') {
    if (toCall <= 0) throw new CardError('Không có gì để theo');
    put(p, toCall);
    p.last = p.allIn ? 'Tất tay' : `Theo ${p.bet}`;
  } else {
    const to = Math.floor(a.to);
    const maxTo = p.bet + p.chips;
    if (to <= s.currentBet) throw new CardError('Phải tố cao hơn mức hiện tại');
    if (to > maxTo) throw new CardError('Không đủ tiền');
    const raise = to - s.currentBet;
    if (raise < s.minRaise && to < maxTo) throw new CardError(`Tố ít nhất lên ${s.currentBet + s.minRaise}`);
    put(p, to - p.bet);
    if (raise >= s.minRaise) {
      s.minRaise = raise;
      // Tố đủ mức: mọi người phải hành động lại.
      for (const q of s.players) if (q !== p) q.acted = false;
    }
    s.currentBet = Math.max(s.currentBet, p.bet);
    p.last = p.allIn ? 'Tất tay' : s0.currentBet === 0 ? `Cược ${p.bet}` : `Tố ${p.bet}`;
  }
  p.acted = true;
  p.stale = false;
  moveOn(s);
  return s;
}

/** Phần pot kỳ vọng của người `idx` so với bài ngẫu nhiên của các đối thủ còn lại (hòa tính một nửa). */
function potShare(s: PkState, idx: number, rng: Rng, samples: number): number {
  const unknown = s.players.filter((p, i) => i !== idx && !p.folded).length;
  const [o] = equity({ hands: [s.players[idx].hole], unknown, board: s.board }, samples, rng);
  return o.win + o.tie / 2;
}

function bot(s: PkState, idx: number, rng: Rng): PkAction {
  const o = pkOptions(s, idx);
  const eq = potShare(s, idx, rng, 120);
  const potOdds = o.toCall > 0 ? o.toCall / (o.pot + o.toCall) : 0;
  const bluff = rng() < 0.06;
  if ((eq > 0.72 || bluff) && o.canRaise) {
    const size = Math.max(o.minTo, Math.min(o.maxTo, s.currentBet + Math.round((o.pot * (0.5 + rng() * 0.5)) / 10) * 10));
    return { t: 'raise', to: size };
  }
  if (o.canCheck) {
    if (eq > 0.55 && o.canRaise && rng() < 0.4) return { t: 'raise', to: Math.min(o.maxTo, Math.max(o.minTo, Math.round(o.pot / 20) * 10)) };
    return { t: 'check' };
  }
  if (eq >= potOdds + 0.05 || (o.toCall <= BIG_BLIND && eq > 0.25)) return { t: 'call' };
  return { t: 'fold' };
}

function summary(s: PkState): HandSummary | null {
  if (s.street !== 'done' || !s.result) return null;
  const delta: Record<string, number> = {};
  for (const p of s.players) delta[p.id] = p.chips - p.startChips;
  return { lines: [...s.result.lines, ...s.players.map((p) => `${p.name}: ${fmtDelta(delta[p.id])}`)], delta };
}

export const poker: CardGameDef<PkState, PkAction> = {
  kind: 'poker',
  minPlayers: 2,
  maxPlayers: 6,
  newHand,
  waiting: (s) => (s.street === 'done' || s.runout ? [] : [s.turn]),
  auto: (s) => (s.runout ? { ms: RUNOUT_MS, next: () => nextRunout(s) } : null),
  apply: (s, idx, a) => apply(s, idx, a),
  timeoutAction: (s, idx) => (pkOptions(s, idx).canCheck ? { t: 'check' } : { t: 'fold' }),
  bot,
  done: (s) => s.street === 'done',
  chips: (s) => Object.fromEntries(s.players.map((p) => [p.id, p.chips])),
  summary,
};

export { HAND_NAMES };
