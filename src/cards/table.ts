/**
 * "Bàn bài" dùng chung cho Poker, Blackjack, Sâm: ghế ngồi (người hoặc máy), tiền chip,
 * ván đang chơi, đồng hồ mỗi lượt, máy tự đánh, xử lý người mất kết nối.
 * Hàm thuần, dùng cho cả chơi một mình (lưu trong trình duyệt) lẫn online (chạy trong transaction Firebase).
 */
import { CardError, Rng } from './cards';
import { blackjack } from './blackjack';
import { poker } from './poker';
import { sam } from './sam';
import { LOG_MAX, LogEntry, describeAction, describeEnd, describeStart, describeStep } from './log';
import type { CardGameDef, CardKind } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CARD_GAMES: Record<CardKind, CardGameDef<any, any>> = { poker, blackjack, sam };

export const START_CHIPS = 1000;
/** Còn ít hơn mức này khi bắt đầu ván thì được nạp lại 1000 chip (chip ảo). */
export const RELOAD_BELOW: Record<CardKind, number> = { poker: 40, blackjack: 10, sam: 100 };
/** Máy nghĩ bao lâu trước khi đánh. */
export const BOT_DELAY_MS = 900;
/** Hết ván, chờ bao lâu thì tự chia ván mới. */
export const NEXT_HAND_MS = 9000;
export const RECONNECT_MS = 60_000;
const GRACE_MS = 1500;

export interface CardSeat {
  uid: string;
  name: string;
  bot?: boolean;
}

export interface CardTable {
  kind: CardKind;
  seats: (CardSeat | null)[];
  chips: Record<string, number>;
  /** Ván hiện tại (hoặc ván vừa xong), trạng thái riêng của từng loại bài. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  hand: any | null;
  handNo: number;
  /** Lúc bắt đầu lượt hiện tại (hoặc lúc ván kết thúc). */
  turnAt: number;
  /** Thời gian mỗi lượt của người (ms), 0 = không giới hạn. */
  turnMs: number;
  /** Số máy đã thêm (để đặt tên). */
  botNo: number;
  /** Ván tự chia tiếp sau khi xong (tắt khi chơi một mình và đang xem kết quả). */
  autoNext: boolean;
  /** Nhật ký các ván gần đây (bàn lưu từ bản cũ chưa có). */
  log?: LogEntry[];
}

export interface Presence {
  online: boolean;
  lastSeen: number;
}

export function newCardTable(kind: CardKind, turnMs: number, autoNext = true): CardTable {
  return { kind, seats: Array(CARD_GAMES[kind].maxPlayers).fill(null), chips: {}, hand: null, handNo: 0, turnAt: 0, turnMs, botNo: 0, autoNext };
}

export function inHand(t: CardTable): boolean {
  return !!t.hand && !CARD_GAMES[t.kind].done(t.hand);
}

export function seatOf(t: CardTable, uid: string): number {
  return t.seats.findIndex((s) => s?.uid === uid);
}

/** Vị trí của người `uid` trong ván hiện tại (-1 nếu không chơi ván này). */
export function handIdx(t: CardTable, uid: string): number {
  if (!t.hand) return -1;
  return (t.hand.players as { id: string }[]).findIndex((p) => p.id === uid);
}

function copy(t: CardTable): CardTable {
  return JSON.parse(JSON.stringify(t));
}

export function sitDown(t: CardTable, seat: number, who: CardSeat): CardTable {
  if (seatOf(t, who.uid) >= 0) throw new CardError('Bạn đã ngồi rồi');
  if (seat < 0 || seat >= t.seats.length) throw new CardError('Không có ghế này');
  if (t.seats[seat]) throw new CardError('Ghế này đã có người');
  const n = copy(t);
  n.seats[seat] = who;
  if (n.chips[who.uid] === undefined) n.chips[who.uid] = START_CHIPS;
  return n;
}

export function standUp(t: CardTable, uid: string): CardTable {
  const i = seatOf(t, uid);
  if (i < 0) return t;
  if (inHand(t) && handIdx(t, uid) >= 0) throw new CardError('Đang trong ván, chờ hết ván mới đứng dậy được');
  const n = copy(t);
  n.seats[i] = null;
  return n;
}

export function addBot(t: CardTable, seat?: number): CardTable {
  const free = seat ?? t.seats.findIndex((s) => !s);
  if (free < 0 || t.seats[free]) throw new CardError('Bàn đã đủ người');
  const n = copy(t);
  n.botNo += 1;
  const uid = `may-${n.botNo}`;
  n.seats[free] = { uid, name: `Máy ${n.botNo}`, bot: true };
  n.chips[uid] = START_CHIPS;
  return n;
}

export function removeBot(t: CardTable, seat: number): CardTable {
  const s = t.seats[seat];
  if (!s?.bot) return t;
  if (inHand(t) && handIdx(t, s.uid) >= 0) throw new CardError('Máy đang trong ván, chờ hết ván');
  const n = copy(t);
  n.seats[seat] = null;
  return n;
}

export function canStart(t: CardTable): string | null {
  if (inHand(t)) return 'Ván đang diễn ra';
  const def = CARD_GAMES[t.kind];
  const seated = t.seats.filter(Boolean) as CardSeat[];
  if (seated.length < def.minPlayers) return `Cần ít nhất ${def.minPlayers} người ngồi vào bàn`;
  if (!seated.some((s) => !s.bot)) return 'Cần ít nhất một người chơi';
  return null;
}

export function startHand(t: CardTable, now: number, rng: Rng): CardTable {
  const why = canStart(t);
  if (why) throw new CardError(why);
  const def = CARD_GAMES[t.kind];
  const n = copy(t);
  const seated = n.seats.filter(Boolean) as CardSeat[];
  for (const s of seated) if ((n.chips[s.uid] ?? 0) < RELOAD_BELOW[t.kind]) n.chips[s.uid] = START_CHIPS;
  n.hand = def.newHand(
    seated.map((s) => ({ id: s.uid, name: s.name, chips: n.chips[s.uid] })),
    n.hand,
    rng,
  );
  n.handNo += 1;
  n.turnAt = now;
  syncChips(n);
  addLog(n, describeStart(t.kind, n.hand));
  logEnd(n);
  return n;
}

function addLog(t: CardTable, lines: Omit<LogEntry, 'h'>[]): void {
  t.log = [...(t.log ?? []), ...lines.map((l) => ({ h: t.handNo, ...l }))].slice(-LOG_MAX);
}

/** Ván vừa xong (kể cả tới trắng ngay lúc chia): ghi dòng kết quả. */
function logEnd(t: CardTable): void {
  const sum = CARD_GAMES[t.kind].done(t.hand) ? CARD_GAMES[t.kind].summary(t.hand) : null;
  if (sum) addLog(t, describeEnd(t.kind, t.hand, sum.delta));
}

function syncChips(t: CardTable): void {
  if (t.hand && CARD_GAMES[t.kind].done(t.hand)) Object.assign(t.chips, CARD_GAMES[t.kind].chips(t.hand));
}

function applyIdx(t: CardTable, idx: number, action: unknown, now: number, rng: Rng): CardTable {
  const def = CARD_GAMES[t.kind];
  const n = copy(t);
  n.hand = def.apply(t.hand, idx, action, rng);
  n.turnAt = now;
  syncChips(n);
  addLog(n, describeAction(t.kind, t.hand, idx, action, n.hand));
  logEnd(n);
  return n;
}

/** Ván tự đi tiếp một bước, không do ai bấm. */
function advance(t: CardTable, hand: unknown, now: number): CardTable {
  const n = copy(t);
  n.hand = hand;
  n.turnAt = now;
  syncChips(n);
  addLog(n, describeStep(t.kind, t.hand, hand));
  logEnd(n);
  return n;
}

/** Người chơi hành động. */
export function act(t: CardTable, uid: string, action: unknown, now: number, rng: Rng): CardTable {
  if (!inHand(t)) throw new CardError('Chưa có ván nào đang chơi');
  const idx = handIdx(t, uid);
  if (idx < 0) throw new CardError('Bạn không chơi ván này');
  if (!CARD_GAMES[t.kind].waiting(t.hand).includes(idx)) throw new CardError('Chưa đến lượt bạn');
  return applyIdx(t, idx, action, now, rng);
}

function gone(p: Presence | undefined, now: number): boolean {
  return !p || (!p.online && now - p.lastSeen > RECONNECT_MS);
}

/**
 * Việc đến hạn: máy đánh, người hết giờ (đánh mặc định), người mất kết nối quá 60 giây,
 * tự chia ván mới. `members` = null khi chơi một mình (không xét mất kết nối).
 * Trả về null nếu chưa có gì cần làm.
 */
export function due(t: CardTable, members: Record<string, Presence> | null, now: number, rng: Rng): CardTable | null {
  const def = CARD_GAMES[t.kind];
  if (inHand(t)) {
    const step = def.auto?.(t.hand);
    if (step) return now - t.turnAt >= step.ms ? advance(t, step.next(), now) : null;
    const waiting = def.waiting(t.hand);
    const players = t.hand.players as { id: string }[];
    const isBot = (i: number) => players[i].id.startsWith('may-');
    const elapsed = now - t.turnAt;
    for (const i of waiting) {
      const id = players[i].id;
      if (isBot(i)) {
        if (elapsed >= BOT_DELAY_MS) return applyIdx(t, i, def.bot(t.hand, i, rng), now, rng);
        continue;
      }
      const timedOut = t.turnMs > 0 && elapsed > t.turnMs + GRACE_MS;
      const away = members !== null && gone(members[id], now) && elapsed > 3000;
      if (timedOut || away) return applyIdx(t, i, def.timeoutAction(t.hand, i), now, rng);
    }
    return null;
  }
  // Ngoài ván: người mất kết nối quá lâu thì mất ghế.
  if (members) {
    const lost = t.seats.map((s, i) => (s && !s.bot && gone(members[s.uid], now) ? i : -1)).filter((i) => i >= 0);
    if (lost.length) {
      const n = copy(t);
      for (const i of lost) n.seats[i] = null;
      return n;
    }
  }
  if (t.hand && t.autoNext && now - t.turnAt > NEXT_HAND_MS && !canStart(t)) return startHand(t, now, rng);
  return null;
}

/** Lúc việc kế tiếp đến hạn (để hiển thị đếm ngược), null nếu không có. */
export function turnDeadline(t: CardTable): number | null {
  if (inHand(t)) return t.turnMs > 0 ? t.turnAt + t.turnMs : null;
  if (t.hand && t.autoNext && !canStart(t)) return t.turnAt + NEXT_HAND_MS;
  return null;
}
