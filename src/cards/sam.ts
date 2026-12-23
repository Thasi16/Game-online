/**
 * Sâm lốc: 2–5 người, mỗi người 10 lá, ai đánh hết bài trước thì thắng. Không tính chất.
 *
 * Thứ tự: 3 < 4 < … < K < A < 2. Bộ được đánh: lá lẻ, đôi, sám (3 lá), tứ quý (4 lá),
 * sảnh từ 3 lá liên tiếp (A đứng đầu hoặc cuối: A-2-3, Q-K-A; không vòng K-A-2).
 * Chặn bằng bộ cùng kiểu, cùng số lá và lớn hơn; tứ quý chặt được một lá 2 (bị chặt phạt 5 lá).
 * Bỏ lượt thì không được đánh tiếp ở vòng đó. Báo 1: người sắp tới chỉ còn 1 lá thì
 * nếu đánh lá lẻ phải đánh lá lớn nhất. Báo sâm: tuyên bố đánh hết bài không ai chặn được.
 *
 * Tính tiền (1 lá = 10 chip): thua đền số lá còn lại; cóng (chưa đánh lá nào) đền 20 lá;
 * mỗi lá 2 còn trên tay (thối 2) đền thêm 5 lá; báo sâm thành công / tới trắng: mỗi người đền 20 lá;
 * báo sâm bị chặn: người báo đền mỗi người 20 lá.
 */
import { Card, CardError, Rng, cardLabel, isRed, newDeck, rankOf, shuffle } from './cards';
import type { CardGameDef, HandPlayerIn, HandSummary } from './types';
import { fmtDelta } from './blackjack';

export const SAM_UNIT = 10;
export const SAM_HAND = 10;
const SAM_PAY = 20;
const COONG_PAY = 20;
const TWO_PAY = 5;
const CHOP_PAY = 5;

/** Giá trị so sánh: 3 = 3 … K = 13, A = 14, 2 = 15. */
export function samValue(c: Card): number {
  const r = rankOf(c);
  if (r === '2') return 15;
  return '3456789TJQKA'.indexOf(r) + 3;
}

export type ComboType = 'single' | 'pair' | 'triple' | 'quad' | 'straight';

export interface Combo {
  type: ComboType;
  len: number;
  top: number;
}

export const COMBO_NAME: Record<ComboType, string> = {
  single: 'Lá lẻ',
  pair: 'Đôi',
  triple: 'Sám',
  quad: 'Tứ quý',
  straight: 'Sảnh',
};

/** Vị trí trong sảnh: A có thể là 1 hoặc 14, 2 luôn là 2. Trả về đỉnh sảnh hoặc 0 nếu không phải sảnh. */
function straightTop(cards: Card[]): number {
  if (cards.length < 3) return 0;
  const tryWith = (aceLow: boolean) => {
    const pos = cards.map((c) => {
      const r = rankOf(c);
      if (r === 'A') return aceLow ? 1 : 14;
      if (r === '2') return 2;
      return samValue(c);
    });
    pos.sort((a, b) => a - b);
    for (let i = 1; i < pos.length; i++) if (pos[i] !== pos[i - 1] + 1) return 0;
    return pos[pos.length - 1];
  };
  return tryWith(false) || tryWith(true);
}

export function parseCombo(cards: Card[]): Combo | null {
  const n = cards.length;
  if (n === 0) return null;
  const same = cards.every((c) => rankOf(c) === rankOf(cards[0]));
  if (same && n <= 4) {
    const type: ComboType = (['single', 'pair', 'triple', 'quad'] as const)[n - 1];
    return { type, len: n, top: samValue(cards[0]) };
  }
  const top = straightTop(cards);
  if (top) return { type: 'straight', len: n, top };
  return null;
}

export function beats(a: Combo, b: Combo): boolean {
  if (a.type === b.type && a.len === b.len) return a.top > b.top;
  if (a.type === 'quad' && b.type === 'single' && b.top === 15) return true;
  return false;
}

export interface SamPlayer {
  id: string;
  name: string;
  chips: number;
  startChips: number;
  hand: Card[];
  played: number;
  passed: boolean;
  /** Hành động gần nhất (để hiển thị). */
  last?: string;
}

export interface SamState {
  kind: 'sam';
  phase: 'declare' | 'play' | 'done';
  players: SamPlayer[];
  /** Ai đã trả lời câu hỏi báo sâm. */
  answered: boolean[];
  declarer: number;
  turn: number;
  /** Bộ đang nằm trên bàn (người khác phải chặn), null = người đi được đánh tự do. */
  current: { cards: Card[]; by: number; combo: Combo } | null;
  /** Các bộ đã đánh trong vòng này, cũ trước mới sau (ván lưu từ bản cũ chưa có). */
  pile?: { cards: Card[]; by: number }[];
  winner: number;
  result: { lines: string[] } | null;
  log: string[];
}

export type SamAction = { t: 'declare'; yes: boolean } | { t: 'play'; cards: Card[] } | { t: 'pass' };

function clone(s: SamState): SamState {
  return JSON.parse(JSON.stringify(s));
}

export function sortSam(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => samValue(a) - samValue(b) || a[1].localeCompare(b[1]));
}

/** Tên ngắn của một bộ đã đánh, vd "7♠", "Đôi 7♠ 7♥", "Sảnh 3♠ 4♥ 5♦". */
export function comboText(cards: Card[]): string {
  const combo = parseCombo(cards);
  const list = sortSam(cards).map(cardLabel).join(' ');
  return combo && combo.type !== 'single' ? `${COMBO_NAME[combo.type]} ${list}` : list;
}

/** Tới trắng (thắng ngay khi chia bài). */
export function instantWin(hand: Card[]): string | null {
  const counts = new Map<string, number>();
  for (const c of hand) counts.set(rankOf(c), (counts.get(rankOf(c)) ?? 0) + 1);
  if (counts.get('2') === 4) return 'Tứ quý 2';
  if (parseCombo(hand)?.type === 'straight') return 'Sảnh rồng';
  if (hand.every(isRed) || hand.every((c) => !isRed(c))) return 'Đồng màu';
  if ([...counts.values()].every((v) => v % 2 === 0)) return '5 đôi';
  if ([...counts.values()].filter((v) => v >= 3).length >= 3) return '3 sám';
  return null;
}

function newHand(players: HandPlayerIn[], prev: SamState | null, rng: Rng): SamState {
  const n = players.length;
  const deck = shuffle(newDeck(), rng);
  const ps: SamPlayer[] = players.map((p, i) => ({
    id: p.id,
    name: p.name,
    chips: p.chips,
    startChips: p.chips,
    hand: sortSam(deck.slice(i * SAM_HAND, (i + 1) * SAM_HAND)),
    played: 0,
    passed: false,
  }));
  let first = Math.floor(rng() * n);
  if (prev && prev.winner >= 0) {
    const at = players.findIndex((p) => p.id === prev.players[prev.winner]?.id);
    if (at >= 0) first = at;
  }
  const s: SamState = {
    kind: 'sam',
    phase: 'declare',
    players: ps,
    answered: ps.map(() => false),
    declarer: -1,
    turn: first,
    current: null,
    pile: [],
    winner: -1,
    result: null,
    log: [],
  };
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n;
    const why = instantWin(ps[i].hand);
    if (why) {
      settle(s, i, why, 'white');
      return s;
    }
  }
  return s;
}

function pay(s: SamState, from: number, to: number, units: number): number {
  const amount = Math.min(s.players[from].chips, units * SAM_UNIT);
  s.players[from].chips -= amount;
  s.players[to].chips += amount;
  return amount;
}

/** Kết thúc ván và tính tiền. */
function settle(s: SamState, winner: number, why: string, mode: 'normal' | 'white' | 'sam' | 'samFail'): void {
  s.phase = 'done';
  s.winner = winner;
  s.turn = -1;
  const lines: string[] = [];
  const w = s.players[winner];
  if (mode === 'samFail') {
    const d = s.players[s.declarer];
    lines.push(`${d.name} báo sâm nhưng bị ${w.name} chặn: đền mỗi người ${SAM_PAY} lá`);
    s.players.forEach((_, i) => i !== s.declarer && pay(s, s.declarer, i, SAM_PAY));
  } else if (mode === 'white' || mode === 'sam') {
    lines.push(`${w.name} ${mode === 'white' ? `tới trắng (${why})` : 'báo sâm thành công'}: mỗi người đền ${SAM_PAY} lá`);
    s.players.forEach((_, i) => i !== winner && pay(s, i, winner, SAM_PAY));
  } else {
    lines.push(`${w.name} về nhất`);
    s.players.forEach((p, i) => {
      if (i === winner) return;
      const twos = p.hand.filter((c) => rankOf(c) === '2').length;
      const coong = p.played === 0;
      const units = (coong ? COONG_PAY : p.hand.length) + twos * TWO_PAY;
      const parts = [coong ? 'cóng' : `còn ${p.hand.length} lá`];
      if (twos) parts.push(`thối ${twos} lá 2`);
      lines.push(`${p.name}: ${parts.join(', ')}, đền ${units} lá`);
      pay(s, i, winner, units);
    });
  }
  s.result = { lines };
  void why;
}

function nextActive(s: SamState, from: number): number {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (!s.players[i].passed) return i;
  }
  return from;
}

/** Người ngồi sau `idx` (theo thứ tự đánh) chỉ còn 1 lá: "báo 1". */
export function nextHasOne(s: SamState, idx: number): boolean {
  const n = s.players.length;
  const nx = s.players[(idx + 1) % n];
  return n > 1 && nx.hand.length === 1;
}

/** Kiểm tra bộ bài định đánh; trả về lý do nếu không hợp lệ. */
export function checkPlay(s: SamState, idx: number, cards: Card[]): string | null {
  const p = s.players[idx];
  if (cards.length === 0) return 'Chọn bài để đánh';
  if (new Set(cards).size !== cards.length || !cards.every((c) => p.hand.includes(c))) return 'Bài không có trên tay';
  const combo = parseCombo(cards);
  if (!combo) return 'Bộ bài không hợp lệ';
  if (s.current && !beats(combo, s.current.combo)) return 'Không chặn được bộ trên bàn';
  if (combo.type === 'single' && nextHasOne(s, idx)) {
    const max = Math.max(...p.hand.map(samValue));
    if (combo.top < max) return 'Người sau báo 1: phải đánh lá lớn nhất';
  }
  return null;
}

function apply(s0: SamState, idx: number, a: SamAction): SamState {
  const s = clone(s0);
  const p = s.players[idx];
  if (!p) throw new CardError('Không có người chơi này');
  if (a.t === 'declare') {
    if (s.phase !== 'declare') throw new CardError('Đã hết lúc báo sâm');
    if (s.answered[idx]) return s0;
    s.answered[idx] = true;
    if (a.yes && s.declarer < 0) {
      s.declarer = idx;
      p.last = 'Báo sâm!';
      s.log.push(`${p.name} báo sâm`);
    }
    if (s.answered.every(Boolean)) {
      s.phase = 'play';
      if (s.declarer >= 0) s.turn = s.declarer;
    }
    return s;
  }
  if (s.phase !== 'play' || s.turn !== idx) throw new CardError('Chưa đến lượt bạn');
  if (a.t === 'pass') {
    if (!s.current) throw new CardError('Bạn đang được đánh tự do, không bỏ lượt được');
    p.passed = true;
    p.last = 'Bỏ lượt';
    const nx = nextActive(s, idx);
    if (nx === s.current.by) {
      // Mọi người đều bỏ: người đánh sau cùng được đánh tự do.
      s.current = null;
      s.pile = [];
      for (const q of s.players) {
        q.passed = false;
        q.last = undefined;
      }
    }
    s.turn = nx;
    return s;
  }
  const why = checkPlay(s, idx, a.cards);
  if (why) throw new CardError(why);
  const combo = parseCombo(a.cards)!;
  const prev = s.current;
  if (s.declarer >= 0 && idx !== s.declarer && prev) {
    p.hand = p.hand.filter((c) => !a.cards.includes(c));
    s.current = { cards: sortSam(a.cards), by: idx, combo };
    s.pile = [...(s.pile ?? []), { cards: s.current.cards, by: idx }];
    settle(s, idx, '', 'samFail');
    return s;
  }
  let note = '';
  if (prev && combo.type === 'quad' && prev.combo.type === 'single' && prev.combo.top === 15) {
    const amount = pay(s, prev.by, idx, CHOP_PAY);
    note = ` (chặt 2, ${s.players[prev.by].name} phạt ${amount})`;
  }
  p.hand = p.hand.filter((c) => !a.cards.includes(c));
  p.played += a.cards.length;
  p.last = `${comboText(a.cards)}${note ? ' (chặt 2)' : ''}`;
  s.current = { cards: sortSam(a.cards), by: idx, combo };
  s.pile = [...(s.pile ?? []), { cards: s.current.cards, by: idx }];
  if (note) s.log.push(`${p.name} chặt 2${note}`);
  if (p.hand.length === 0) {
    settle(s, idx, '', s.declarer === idx ? 'sam' : 'normal');
    return s;
  }
  const nx = nextActive(s, idx);
  if (nx === idx) {
    s.current = null;
    s.pile = [];
    for (const q of s.players) q.passed = false;
  }
  s.turn = nx;
  return s;
}

/** Mọi bộ có thể đánh từ bài trên tay (mỗi hạng lấy đủ lá cần). */
export function allCombos(hand: Card[]): Card[][] {
  const byRank = new Map<string, Card[]>();
  for (const c of sortSam(hand)) {
    const r = rankOf(c);
    byRank.set(r, [...(byRank.get(r) ?? []), c]);
  }
  const out: Card[][] = [];
  for (const cs of byRank.values()) for (let k = 1; k <= cs.length; k++) out.push(cs.slice(0, k));
  // Sảnh: vị trí 1 (A thấp), 2 (2), 3..13, 14 (A cao).
  const at = (pos: number): Card | undefined => {
    const r = pos === 1 || pos === 14 ? 'A' : pos === 2 ? '2' : '3456789TJQK'[pos - 3];
    return byRank.get(r)?.[0];
  };
  for (let start = 1; start <= 12; start++) {
    const run: Card[] = [];
    for (let pos = start; pos <= 14; pos++) {
      const c = at(pos);
      if (!c) break;
      if (pos === 14 && start === 1) break; // A không dùng hai lần
      run.push(c);
      if (run.length >= 3) out.push([...run]);
    }
  }
  return out;
}

function bot(s: SamState, idx: number, rng: Rng): SamAction {
  if (s.phase === 'declare') return { t: 'declare', yes: false };
  const p = s.players[idx];
  const options = allCombos(p.hand).filter((c) => !checkPlay(s, idx, c));
  const minOpp = Math.min(...s.players.filter((_, i) => i !== idx).map((q) => q.hand.length));
  const precious = (c: Card[]) => c.some((x) => rankOf(x) === '2') || parseCombo(c)!.type === 'quad';
  const cost = (c: Card[]) => {
    const cb = parseCombo(c)!;
    // Ưu tiên bỏ được nhiều lá nhỏ; giữ 2 và tứ quý.
    return cb.top * 2 - c.length * 3 + (precious(c) ? 40 : 0);
  };
  if (options.length === 0) return { t: 'pass' };
  // Đánh được hết bài thì đánh luôn.
  const finisher = options.find((c) => c.length === p.hand.length);
  if (finisher) return { t: 'play', cards: finisher };
  let pool = options;
  const urgent = minOpp <= 3 || p.hand.length <= 3;
  if (!urgent) {
    const cheap = options.filter((c) => !precious(c));
    if (cheap.length) pool = cheap;
    else if (s.current) return { t: 'pass' };
  }
  if (s.current && !urgent && rng() < 0.1) return { t: 'pass' };
  pool = [...pool].sort((a, b) => cost(a) - cost(b));
  return { t: 'play', cards: pool[0] };
}

function summary(s: SamState): HandSummary | null {
  if (s.phase !== 'done' || !s.result) return null;
  const delta: Record<string, number> = {};
  for (const p of s.players) delta[p.id] = p.chips - p.startChips;
  return { lines: [...s.log.filter((l) => l.includes('chặt')), ...s.result.lines, ...s.players.map((p) => `${p.name}: ${fmtDelta(delta[p.id])}`)], delta };
}

export const sam: CardGameDef<SamState, SamAction> = {
  kind: 'sam',
  minPlayers: 2,
  maxPlayers: 5,
  newHand,
  waiting: (s) => (s.phase === 'declare' ? s.answered.flatMap((a, i) => (a ? [] : [i])) : s.phase === 'play' ? [s.turn] : []),
  apply: (s, idx, a) => apply(s, idx, a),
  timeoutAction: (s, idx) => {
    if (s.phase === 'declare') return { t: 'declare', yes: false };
    if (s.current) return { t: 'pass' };
    // Đánh tự do mà hết giờ: đánh lá nhỏ nhất hợp lệ.
    const opts = allCombos(s.players[idx].hand).filter((c) => c.length === 1 && !checkPlay(s, idx, c));
    return { t: 'play', cards: opts[opts.length - 1] && nextHasOne(s, idx) ? opts[opts.length - 1] : opts[0] };
  },
  bot,
  done: (s) => s.phase === 'done',
  chips: (s) => Object.fromEntries(s.players.map((p) => [p.id, p.chips])),
  summary,
};
