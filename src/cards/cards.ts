/**
 * Lá bài dạng chuỗi 2 ký tự: hạng + chất, vd "AS" (Át bích), "TD" (10 rô), "2H" (2 cơ).
 * Hạng: 2 3 4 5 6 7 8 9 T J Q K A. Chất: S bích ♠, C chuồn (tép) ♣, D rô ♦, H cơ ♥.
 * Dùng chuỗi để lưu thẳng lên Firebase mà không cần chuyển đổi.
 */
export type Card = string;

export const RANKS = '23456789TJQKA';
export const SUITS = 'SCDH';

export const SUIT_SYMBOL: Record<string, string> = { S: '♠', C: '♣', D: '♦', H: '♥' };
export const SUIT_NAME: Record<string, string> = { S: 'bích', C: 'chuồn', D: 'rô', H: 'cơ' };

export function rankOf(c: Card): string {
  return c[0];
}
export function suitOf(c: Card): string {
  return c[1];
}
export function isRed(c: Card): boolean {
  return c[1] === 'D' || c[1] === 'H';
}
/** Chữ hiển thị của hạng ("10" thay vì "T"). */
export function rankLabel(c: Card): string {
  return c[0] === 'T' ? '10' : c[0];
}
export function cardLabel(c: Card): string {
  return rankLabel(c) + SUIT_SYMBOL[c[1]];
}

/** Bộ bài 52 lá (nhân `decks` lần). */
export function newDeck(decks = 1): Card[] {
  const out: Card[] = [];
  for (let d = 0; d < decks; d++) for (const s of SUITS) for (const r of RANKS) out.push(r + s);
  return out;
}

export type Rng = () => number;

/** Số ngẫu nhiên an toàn (dùng khi xào bài). */
export const cryptoRng: Rng = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
};

/** Rng có hạt giống, dùng cho kiểm thử. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 2 ** 32;
  };
}

export function shuffle<T>(arr: T[], rng: Rng = cryptoRng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class CardError extends Error {}
