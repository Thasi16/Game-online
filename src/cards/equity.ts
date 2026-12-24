/**
 * Tính % thắng poker. Bài chưa biết (bài chung chưa mở, bài úp của đối thủ) được chia ngẫu nhiên nhiều lần
 * rồi đếm; khi mọi tay bài đã ngửa và chỉ còn ít lá chung thì thử hết mọi khả năng nên ra số chính xác.
 * Chạy trong Web Worker (xem equity.worker.ts) để giao diện không bị giật.
 */
import { Card, RANKS, Rng, SUITS, seededRng } from './cards';

export interface EquityInput {
  /** Các tay bài đã biết: chỉ bài của mình, hoặc của mọi người khi đã lật ngửa. */
  hands: Card[][];
  /** Số đối thủ còn trong ván mà bài còn úp. */
  unknown: number;
  board: Card[];
}

/** Tỉ lệ 0..1 của một tay bài: thắng một mình, và hòa (chia pot). */
export interface Odds {
  win: number;
  tie: number;
}

/** Số lần chia thử: sai số khoảng ±0,3 điểm phần trăm. */
export const SAMPLES = 60_000;

/** Lá bài thành số 0..51: chất * 13 + hạng. */
const code = (c: Card) => SUITS.indexOf(c[1]) * 13 + RANKS.indexOf(c[0]);

const top = (mask: number) => 31 - Math.clz32(mask);

/** Hạng cao nhất của sảnh trong tập hạng (bit 0 = lá 2), -1 nếu không có. */
function straightTop(mask: number): number {
  const m = (mask << 1) | (mask >> 12); // bit 0 = A làm lá 1
  const run = m & (m >> 1) & (m >> 2) & (m >> 3) & (m >> 4);
  return run ? top(run) + 3 : -1;
}

/** Ghép loại bộ và các hạng quyết định thành một điểm, cùng cách với `evaluate`. */
function pack(cat: number, picks: number[]): number {
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 16 + (i < picks.length ? picks[i] + 2 : 0);
  return v;
}

/** `n` hạng cao nhất trong tập. */
function tops(mask: number, n: number): number[] {
  const out: number[] = [];
  for (; n > 0 && mask; n--) {
    const t = top(mask);
    out.push(t);
    mask &= ~(1 << t);
  }
  return out;
}

const suits = new Int32Array(4);

/** Điểm của bộ 5 lá mạnh nhất trong 7 lá, bằng đúng `evaluate(...).score` nhưng nhanh hơn nhiều. */
function rank7(cs: ArrayLike<number>): number {
  suits.fill(0);
  // mk = các hạng có ít nhất k lá.
  let m1 = 0;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (let i = 0; i < cs.length; i++) {
    const b = 1 << cs[i] % 13;
    suits[(cs[i] / 13) | 0] |= b;
    m4 |= m3 & b;
    m3 |= m2 & b;
    m2 |= m1 & b;
    m1 |= b;
  }
  let flush = 0;
  for (let s = 0; s < 4; s++) {
    let n = 0;
    for (let m = suits[s]; m; m &= m - 1) n++;
    if (n >= 5) flush = suits[s];
  }
  if (flush) {
    const sf = straightTop(flush);
    if (sf >= 0) return pack(8, [sf]);
  }
  if (m4) {
    const q = top(m4);
    return pack(7, [q, ...tops(m1 & ~(1 << q), 1)]);
  }
  if (m3) {
    const t = top(m3);
    const pair = m2 & ~(1 << t);
    if (pair) return pack(6, [t, top(pair)]);
  }
  if (flush) return pack(5, tops(flush, 5));
  const st = straightTop(m1);
  if (st >= 0) return pack(4, [st]);
  if (m3) {
    const t = top(m3);
    return pack(3, [t, ...tops(m1 & ~(1 << t), 2)]);
  }
  if (m2) {
    const [a, b] = tops(m2, 2);
    if (b !== undefined) return pack(2, [a, b, ...tops(m1 & ~(1 << a) & ~(1 << b), 1)]);
    return pack(1, [a, ...tops(m1 & ~(1 << a), 3)]);
  }
  return pack(0, tops(m1, 5));
}

/** Như `rank7`, nhận lá dạng chuỗi (cho kiểm thử so với `evaluate`). */
export const fastScore = (cards: Card[]) => rank7(cards.map(code));

/** % thắng của từng tay bài trong `hands`. Cùng dữ liệu vào thì luôn ra cùng kết quả. */
export function equity({ hands, unknown, board }: EquityInput, samples = SAMPLES, rng: Rng = seededRng(20261224)): Odds[] {
  const known = hands.map((h) => h.map(code));
  const used = new Set([...known.flat(), ...board.map(code)]);
  const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !used.has(c));
  const missing = 5 - board.length;
  const total = known.length + unknown;
  const wins = known.map(() => 0);
  const ties = known.map(() => 0);
  // Mỗi tay là 7 ô: 2 lá riêng rồi 5 lá chung.
  const seven = Array.from({ length: total }, (_, i) => [...(known[i] ?? [0, 0]), ...board.map(code), ...Array<number>(missing).fill(0)]);
  const scores = new Array<number>(total);
  let runs = 0;

  const count = () => {
    runs++;
    let best = -1;
    let n = 0;
    for (let i = 0; i < total; i++) {
      const s = (scores[i] = rank7(seven[i]));
      if (s > best) {
        best = s;
        n = 1;
      } else if (s === best) n++;
    }
    for (let i = 0; i < known.length; i++) if (scores[i] === best) (n === 1 ? wins : ties)[i]++;
  };
  const setBoard = (k: number, c: number) => {
    for (const s of seven) s[7 - missing + k] = c;
  };

  if (unknown === 0 && missing <= 2) {
    const go = (k: number, from: number) => {
      if (k === missing) return count();
      for (let i = from; i < deck.length; i++) {
        setBoard(k, deck[i]);
        go(k + 1, i + 1);
      }
    };
    go(0, 0);
  } else {
    const need = missing + unknown * 2;
    for (let it = 0; it < samples; it++) {
      // Chỉ xào đủ số lá cần chia.
      for (let k = 0; k < need; k++) {
        const j = k + Math.floor(rng() * (deck.length - k));
        const c = deck[j];
        deck[j] = deck[k];
        deck[k] = c;
        if (k < missing) setBoard(k, c);
        else seven[known.length + ((k - missing) >> 1)][(k - missing) & 1] = c;
      }
      count();
    }
  }
  return known.map((_, i) => ({ win: wins[i] / runs, tie: ties[i] / runs }));
}

/** Chữ hiển thị: chỉ ghi 0% hoặc 100% khi chắc chắn. */
export function percent(p: number): string {
  if (p > 0 && p < 0.01) return '<1%';
  if (p < 1 && p > 0.99) return '>99%';
  return `${Math.round(p * 100)}%`;
}
