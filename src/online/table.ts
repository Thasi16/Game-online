/**
 * Luật của "bàn chơi" online: ai ngồi ghế nào, đi quân, đồng hồ, cầu hòa, xin đi lại,
 * hết giờ, mất kết nối. Chỉ là hàm thuần (không gọi Firebase) để kiểm thử được;
 * lớp Firebase chỉ việc chạy các hàm này bên trong transaction.
 *
 * Không có máy chủ riêng: mọi người trong phòng cùng sửa nút `table`, và hàm ở đây
 * kiểm tra nước đi bằng bộ máy luật trước khi ghi.
 */
import type { CardKind } from '../cards/types';
import {
  GameResult,
  GameState,
  IllegalMoveError,
  Move,
  ResultReason,
  START_FEN,
  Side,
  opposite,
  playMove,
  replay,
} from '../engine';
import {
  CHESS_START_FEN,
  ChessGame,
  ChessReason,
  IllegalChessMove,
  decodeChessMove,
  encodeChessMove,
  playChessMove,
  replayChess,
} from '../chess/engine';

/** Thời gian chờ người chơi mất kết nối quay lại trước khi xử thua. */
export const RECONNECT_MS = 60_000;
/** Cho phép trễ mạng khi xét hết giờ. */
export const CLOCK_GRACE_MS = 1_500;

/** Loại cờ của phòng. */
export type GameKind = 'xiangqi' | 'chess';

export interface RoomSettings {
  /** Loại cờ / bài (phòng cũ không có trường này là cờ tướng). */
  game?: GameKind | CardKind;
  /** Tổng thời gian mỗi bên (ms). */
  totalMs: number;
  /** Giới hạn mỗi nước (ms), 0 = không giới hạn. */
  perMoveMs: number;
  /** Cộng thêm sau mỗi nước (ms). */
  incMs: number;
}

export interface Seat {
  uid: string;
  name: string;
}

export interface Clock {
  /** Thời gian còn lại của mỗi bên, tính tới lúc `turnStart`. */
  r: number;
  b: number;
  /** Lúc bên đến lượt bắt đầu nghĩ (giờ máy chủ, ms). */
  turnStart: number;
}

export interface Offer {
  kind: 'draw' | 'takeback';
  by: Side;
}

/** Chế độ chơi. Cờ úp ('jieqi') sẽ thêm ở bước 3. */
export type Variant = 'standard';

/**
 * Kết quả ván online. Hai bên luôn gọi là 'r' (bên đi trước: Đỏ / Trắng) và 'b' (Đen),
 * để phần ghế, đồng hồ, đề nghị dùng chung cho mọi loại cờ.
 */
export interface OnlineResult {
  winner: Side | null;
  reason: ResultReason | ChessReason;
}

export interface OnlineGame {
  /** Loại cờ (ván cũ không có trường này là cờ tướng). */
  kind: GameKind;
  variant: Variant;
  startFen: string;
  startTurn: Side;
  /** Nước đi dạng chuỗi "hàng cột hàng cột", vd "7774" (cờ vua có thể thêm quân phong cấp, vd "1000Q"). */
  moves: string[];
  players: Record<Side, string>;
  clock: Clock;
  offer: Offer | null;
  result: OnlineResult | null;
}

export interface Table {
  seats: Partial<Record<Side, Seat>>;
  /** Ván hiện tại, hoặc ván vừa kết thúc (để mọi người còn xem kết quả). */
  game: OnlineGame | null;
  /** Số thứ tự ván trong phòng. */
  gameNo: number;
}

export interface MemberInfo {
  online: boolean;
  lastSeen: number;
}

export class ActionError extends Error {}

export function encodeMove(m: Move): string {
  return `${m.from.r}${m.from.c}${m.to.r}${m.to.c}`;
}

export function decodeMove(s: string): Move {
  if (!/^\d{4}$/.test(s)) throw new ActionError('Dữ liệu nước đi hỏng');
  const d = s.split('').map(Number);
  return { from: { r: d[0], c: d[1] }, to: { r: d[2], c: d[3] } };
}

/**
 * Firebase bỏ các giá trị null / mảng rỗng và có thể trả mảng thành object,
 * nên dữ liệu đọc về cần chuẩn hóa lại.
 */
export function normalizeTable(raw: unknown): Table {
  const t = (raw ?? {}) as Partial<Table> & { game?: Partial<OnlineGame> | null };
  const seats: Partial<Record<Side, Seat>> = {};
  for (const side of ['r', 'b'] as Side[]) {
    const s = t.seats?.[side];
    if (s && s.uid) seats[side] = { uid: s.uid, name: s.name ?? '' };
  }
  let game: OnlineGame | null = null;
  if (t.game && t.game.clock) {
    const g = t.game;
    const moves = Array.isArray(g.moves) ? g.moves : g.moves ? Object.values(g.moves as object) : [];
    const kind: GameKind = g.kind === 'chess' ? 'chess' : 'xiangqi';
    game = {
      kind,
      variant: g.variant ?? 'standard',
      startFen: g.startFen ?? (kind === 'chess' ? CHESS_START_FEN : START_FEN),
      startTurn: g.startTurn ?? 'r',
      moves: moves as string[],
      players: { r: g.players?.r ?? '', b: g.players?.b ?? '' },
      clock: { r: g.clock.r ?? 0, b: g.clock.b ?? 0, turnStart: g.clock.turnStart ?? 0 },
      offer: g.offer ?? null,
      result: g.result ? { winner: g.result.winner ?? null, reason: g.result.reason } : null,
    };
  }
  return { seats, game, gameNo: t.gameNo ?? 0 };
}

export function emptyTable(): Table {
  return { seats: {}, game: null, gameNo: 0 };
}

/** Dựng trạng thái bộ máy luật cờ tướng từ dữ liệu ván online. */
export function gameState(g: OnlineGame): GameState {
  const state = replay(g.moves.map(decodeMove), g.startFen, g.startTurn);
  if (g.result) return { ...state, result: g.result as GameResult };
  return state;
}

/** Dựng ván cờ vua từ dữ liệu ván online (không gắn kết quả do người chơi quyết định). */
export function chessState(g: OnlineGame): ChessGame {
  return replayChess(g.moves.map(decodeChessMove), g.startFen);
}

/**
 * Trọng tài: kiểm tra và áp dụng nước `m` (dạng chuỗi) theo luật của loại cờ.
 * Trả về nước đã chuẩn hoá để lưu và kết quả ván (nếu nước này kết thúc ván).
 */
function referee(g: OnlineGame, m: Move | string): { encoded: string; result: OnlineResult | null } {
  if (g.kind === 'chess') {
    if (typeof m !== 'string') throw new ActionError('Dữ liệu nước đi hỏng');
    try {
      const next = playChessMove(chessState(g), decodeChessMove(m));
      const r = next.result;
      const encoded = encodeChessMove(next.history[next.history.length - 1].move);
      return { encoded, result: r ? { winner: r.winner === null ? null : r.winner === 'w' ? 'r' : 'b', reason: r.reason } : null };
    } catch (e) {
      if (e instanceof IllegalChessMove) throw new ActionError(e.message);
      throw e;
    }
  }
  const mv = typeof m === 'string' ? decodeMove(m) : m;
  try {
    const state = playMove(gameState({ ...g, result: null }), mv);
    return { encoded: encodeMove(mv), result: state.result };
  } catch (e) {
    if (e instanceof IllegalMoveError) throw new ActionError(e.message);
    throw e;
  }
}

export function isPlaying(t: Table): boolean {
  return t.game !== null && t.game.result === null;
}

export function sideOf(t: Table, uid: string): Side | null {
  if (t.seats.r?.uid === uid) return 'r';
  if (t.seats.b?.uid === uid) return 'b';
  return null;
}

function currentTurn(g: OnlineGame): Side {
  return g.moves.length % 2 === 0 ? g.startTurn : opposite(g.startTurn);
}

/** Thời gian cho nước hiện tại: phần nhỏ hơn giữa tổng thời gian còn lại và giới hạn mỗi nước. */
function turnBudget(g: OnlineGame, settings: RoomSettings): number {
  const side = currentTurn(g);
  const left = g.clock[side];
  return settings.perMoveMs > 0 ? Math.min(left, settings.perMoveMs) : left;
}

/** Lúc bên đến lượt hết giờ (giờ máy chủ). */
export function deadline(g: OnlineGame, settings: RoomSettings): number {
  return g.clock.turnStart + turnBudget(g, settings);
}

export interface ClockView {
  /** Tổng thời gian còn lại mỗi bên. */
  total: Record<Side, number>;
  /** Thời gian còn lại cho nước hiện tại (chỉ bên đến lượt), null nếu không giới hạn mỗi nước. */
  perMove: number | null;
  running: Side | null;
}

/** Đồng hồ để hiển thị tại thời điểm `now`. */
export function clockView(g: OnlineGame, settings: RoomSettings, now: number): ClockView {
  const total = { r: g.clock.r, b: g.clock.b };
  if (g.result) return { total, perMove: null, running: null };
  const side = currentTurn(g);
  const elapsed = Math.max(0, now - g.clock.turnStart);
  total[side] = Math.max(0, total[side] - elapsed);
  const perMove = settings.perMoveMs > 0 ? Math.max(0, Math.min(total[side], settings.perMoveMs - elapsed)) : null;
  return { total, perMove, running: side };
}

function requirePlaying(t: Table): OnlineGame {
  if (!t.game || t.game.result) throw new ActionError('Ván cờ chưa bắt đầu hoặc đã kết thúc');
  return t.game;
}

function requireSide(t: Table, uid: string): Side {
  const side = sideOf(t, uid);
  if (!side) throw new ActionError('Bạn không phải người chơi');
  return side;
}

/** Kết thúc ván: dừng đồng hồ, giải phóng hai ghế để mọi người chọn chơi / xem ván sau. */
function finish(t: Table, result: OnlineResult, now: number, settings: RoomSettings): Table {
  const g = t.game!;
  const view = clockView(g, settings, now);
  return {
    ...t,
    seats: {},
    game: {
      ...g,
      offer: null,
      result,
      clock: { r: view.total.r, b: view.total.b, turnStart: now },
    },
  };
}

function startGame(t: Table, seats: Record<Side, Seat>, settings: RoomSettings, now: number): Table {
  const kind: GameKind = settings.game === 'chess' ? 'chess' : 'xiangqi';
  return {
    seats,
    gameNo: t.gameNo + 1,
    game: {
      kind,
      variant: 'standard',
      startFen: kind === 'chess' ? CHESS_START_FEN : START_FEN,
      startTurn: 'r',
      moves: [],
      players: { r: seats.r.name, b: seats.b.name },
      clock: { r: settings.totalMs, b: settings.totalMs, turnStart: now },
      offer: null,
      result: null,
    },
  };
}

/**
 * Ngồi vào ghế. `want` = 'r' | 'b' hoặc 'random'. Đủ hai người thì ván mới bắt đầu ngay.
 * Chỉ ngồi được khi không có ván đang chơi.
 */
export function sit(
  t: Table,
  seat: Seat,
  want: Side | 'random',
  settings: RoomSettings,
  now: number,
  rand: () => number = Math.random,
): Table {
  if (isPlaying(t)) throw new ActionError('Ván đang diễn ra, chỉ có thể xem');
  if (sideOf(t, seat.uid)) throw new ActionError('Bạn đã ngồi rồi');
  const free = (['r', 'b'] as Side[]).filter((s) => !t.seats[s]);
  if (free.length === 0) throw new ActionError('Đã đủ hai người chơi');
  let side: Side;
  if (want === 'random') side = free.length === 2 ? (rand() < 0.5 ? 'r' : 'b') : free[0];
  else if (!free.includes(want)) throw new ActionError(`Ghế bên ${want === 'r' ? 'Đỏ' : 'Đen'} đã có người`);
  else side = want;

  const seats = { ...t.seats, [side]: seat };
  if (seats.r && seats.b) return startGame(t, seats as Record<Side, Seat>, settings, now);
  return { ...t, seats };
}

/** Rời ghế khi chưa vào ván. */
export function standUp(t: Table, uid: string): Table {
  if (isPlaying(t)) throw new ActionError('Đang trong ván, muốn rời thì hãy xin thua');
  const side = sideOf(t, uid);
  if (!side) return t;
  const seats = { ...t.seats };
  delete seats[side];
  return { ...t, seats };
}

/** Đi một nước (cờ tướng: Move hoặc chuỗi; cờ vua: chuỗi, xem `encodeChessMove`). Kiểm tra lượt, luật, đồng hồ. */
export function move(t: Table, uid: string, m: Move | string, settings: RoomSettings, now: number): Table {
  const g = requirePlaying(t);
  const side = requireSide(t, uid);
  if (currentTurn(g) !== side) throw new ActionError('Chưa đến lượt bạn');

  const elapsed = Math.max(0, now - g.clock.turnStart);
  if (elapsed > turnBudget(g, settings) + CLOCK_GRACE_MS) {
    return finish(t, { winner: opposite(side), reason: 'timeout' }, now, settings);
  }

  const { encoded, result } = referee(g, m);

  const left = Math.max(0, g.clock[side] - elapsed) + settings.incMs;
  const next: Table = {
    ...t,
    game: {
      ...g,
      moves: [...g.moves, encoded],
      offer: null,
      clock: { ...g.clock, [side]: left, turnStart: now },
    },
  };
  if (result) return finish(next, result, now, settings);
  return next;
}

export function resign(t: Table, uid: string, settings: RoomSettings, now: number): Table {
  requirePlaying(t);
  const side = requireSide(t, uid);
  return finish(t, { winner: opposite(side), reason: 'resign' }, now, settings);
}

/** Cầu hòa hoặc xin đi lại. */
export function makeOffer(t: Table, uid: string, kind: Offer['kind']): Table {
  const g = requirePlaying(t);
  const side = requireSide(t, uid);
  if (g.offer) throw new ActionError('Đang có một đề nghị chờ trả lời');
  if (kind === 'takeback' && takebackCount(g, side) === 0) throw new ActionError('Bạn chưa đi nước nào để xin đi lại');
  return { ...t, game: { ...g, offer: { kind, by: side } } };
}

/** Rút lại đề nghị của chính mình. */
export function cancelOffer(t: Table, uid: string): Table {
  const g = requirePlaying(t);
  const side = requireSide(t, uid);
  if (!g.offer || g.offer.by !== side) return t;
  return { ...t, game: { ...g, offer: null } };
}

/**
 * Số nửa nước cần lùi để người xin đi lại được đi lại nước của mình:
 * nếu đối thủ chưa đáp lại thì lùi 1, nếu đối thủ đã đi rồi thì lùi 2.
 */
export function takebackCount(g: OnlineGame, by: Side): number {
  const n = g.moves.length;
  if (n === 0) return 0;
  const lastMover = currentTurn(g) === 'r' ? 'b' : 'r';
  if (lastMover === by) return 1;
  return n >= 2 ? 2 : 0;
}

/** Đối thủ trả lời đề nghị. */
export function answerOffer(t: Table, uid: string, accept: boolean, settings: RoomSettings, now: number): Table {
  const g = requirePlaying(t);
  const side = requireSide(t, uid);
  if (!g.offer) throw new ActionError('Không có đề nghị nào');
  if (g.offer.by === side) throw new ActionError('Không thể tự trả lời đề nghị của mình');
  if (!accept) return { ...t, game: { ...g, offer: null } };

  if (g.offer.kind === 'draw') return finish(t, { winner: null, reason: 'agreement' }, now, settings);

  const count = takebackCount(g, g.offer.by);
  if (count === 0) return { ...t, game: { ...g, offer: null } };
  // Thời gian đã dùng không được trả lại; bên đến lượt bắt đầu nghĩ lại từ bây giờ.
  const view = clockView(g, settings, now);
  return {
    ...t,
    game: {
      ...g,
      moves: g.moves.slice(0, g.moves.length - count),
      offer: null,
      clock: { r: view.total.r, b: view.total.b, turnStart: now },
    },
  };
}

/** Bất kỳ ai trong phòng cũng có thể báo bên đến lượt đã hết giờ. Trả về null nếu chưa hết. */
export function claimTimeout(t: Table, settings: RoomSettings, now: number): Table | null {
  if (!isPlaying(t)) return null;
  const g = t.game!;
  if (now <= deadline(g, settings) + CLOCK_GRACE_MS) return null;
  return finish(t, { winner: opposite(currentTurn(g)), reason: 'timeout' }, now, settings);
}

/**
 * Người chơi mất kết nối quá 60 giây: đang trong ván thì xử thua, chưa vào ván thì mất ghế.
 * Trả về null nếu không có gì thay đổi.
 */
export function claimAbandon(
  t: Table,
  members: Record<string, MemberInfo | undefined>,
  settings: RoomSettings,
  now: number,
): Table | null {
  const gone = (['r', 'b'] as Side[]).filter((s) => {
    const seat = t.seats[s];
    if (!seat) return false;
    const m = members[seat.uid];
    if (!m) return true;
    return !m.online && now - m.lastSeen > RECONNECT_MS;
  });
  if (gone.length === 0) return null;
  if (isPlaying(t)) {
    const winner = gone.length === 2 ? null : opposite(gone[0]);
    return finish(t, { winner, reason: 'abandon' }, now, settings);
  }
  const seats = { ...t.seats };
  for (const s of gone) delete seats[s];
  return { ...t, seats };
}

/** Người chơi đang mất kết nối: còn bao nhiêu ms trước khi bị xử thua. */
export function reconnectLeft(seat: Seat | undefined, members: Record<string, MemberInfo | undefined>, now: number): number | null {
  if (!seat) return null;
  const m = members[seat.uid];
  if (!m) return 0;
  if (m.online) return null;
  return Math.max(0, RECONNECT_MS - (now - m.lastSeen));
}
