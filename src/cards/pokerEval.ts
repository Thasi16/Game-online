/** Chấm điểm tay bài poker: 5 lá tốt nhất trong 5–7 lá. Điểm càng lớn càng mạnh. */
import { Card, RANKS } from './cards';

export const HAND_NAMES = [
  'Mậu thầu',
  'Một đôi',
  'Thú (hai đôi)',
  'Sám cô',
  'Sảnh',
  'Thùng',
  'Cù lũ',
  'Tứ quý',
  'Thùng phá sảnh',
];

const rv = (c: Card) => RANKS.indexOf(c[0]) + 2; // 2..14

function score5(cards: Card[]): number {
  const ranks = cards.map(rv).sort((a, b) => b - a);
  const flush = cards.every((c) => c[1] === cards[0][1]);
  const uniq = [...new Set(ranks)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
    else if (ranks[0] === 14 && ranks[1] === 5) straightHigh = 5; // A-2-3-4-5
  }
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  // Sắp theo (số lá, hạng) giảm dần: phần so sánh khi cùng loại.
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const kickers = groups.map((g) => g[0]);
  let cat: number;
  if (straightHigh && flush) cat = 8;
  else if (groups[0][1] === 4) cat = 7;
  else if (groups[0][1] === 3 && groups[1][1] === 2) cat = 6;
  else if (flush) cat = 5;
  else if (straightHigh) cat = 4;
  else if (groups[0][1] === 3) cat = 3;
  else if (groups[0][1] === 2 && groups[1][1] === 2) cat = 2;
  else if (groups[0][1] === 2) cat = 1;
  else cat = 0;
  const tb = straightHigh ? [straightHigh] : kickers;
  let n = cat;
  for (let i = 0; i < 5; i++) n = n * 16 + (tb[i] ?? 0);
  return n;
}

export interface Eval {
  score: number;
  category: number;
  best: Card[];
}

export function evaluate(cards: Card[]): Eval {
  let best: Eval = { score: -1, category: 0, best: [] };
  const pick: Card[] = [];
  const go = (start: number) => {
    if (pick.length === 5 || (cards.length < 5 && start === cards.length)) {
      const score = score5(pick);
      if (score > best.score) best = { score, category: Math.floor(score / 16 ** 5), best: [...pick] };
      return;
    }
    for (let i = start; i < cards.length; i++) {
      if (cards.length - i < 5 - pick.length && cards.length >= 5) break;
      pick.push(cards[i]);
      go(i + 1);
      pick.pop();
    }
  };
  go(0);
  return best;
}

const RANK_TEXT = (v: number) => (v === 14 ? 'A' : v === 13 ? 'K' : v === 12 ? 'Q' : v === 11 ? 'J' : String(v));

/** Tên tay bài kèm lá quyết định, vd "Một đôi K", "Thú (hai đôi) J và 4", "Sảnh đến 9". */
export function describeHand(e: Eval): string {
  const name = HAND_NAMES[e.category];
  const tb: number[] = [];
  let n = e.score;
  for (let i = 0; i < 5; i++) {
    tb.unshift(n % 16);
    n = Math.floor(n / 16);
  }
  const [a, b] = tb.map(RANK_TEXT);
  switch (e.category) {
    case 0:
      return `${name} (${a} cao nhất)`;
    case 1:
    case 3:
    case 7:
      return `${name} ${a}`;
    case 2:
      return `${name} ${a} và ${b}`;
    case 4:
      return `${name} đến ${a}`;
    case 5:
      return `${name} (${a} cao nhất)`;
    case 6:
      return `${name} ${a} đè ${b}`;
    case 8:
      return a === 'A' ? 'Thùng phá sảnh lớn nhất (đến A)' : `${name} đến ${a}`;
  }
  return name;
}
