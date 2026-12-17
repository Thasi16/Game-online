import { START_FEN, boardFromFen, boardToFen } from './board';
import { chasedBy } from './chase';
import { applyMove, isInCheck, isLegalMove, legalMoves } from './moves';
import { moveToVietnamese } from './notation';
import { Board, Move, Piece, Side, opposite } from './types';

export type ResultReason =
  | 'checkmate' // chiếu bí
  | 'stalemate' // hết nước đi (bị vây) -> thua
  | 'perpetual-check' // chiếu dai -> bên chiếu dai thua
  | 'perpetual-chase' // đuổi dai -> bên đuổi dai thua
  | 'resign' // xin thua
  | 'repetition' // lặp lại thế cờ 3 lần -> hòa
  | 'move-limit' // 60 nước mỗi bên không ăn quân -> hòa
  | 'insufficient' // cả hai bên hết quân tấn công -> hòa
  | 'agreement' // hai bên đồng ý hòa
  | 'timeout' // hết giờ (chơi online)
  | 'abandon'; // mất kết nối quá lâu (chơi online)

export interface GameResult {
  /** null = hòa */
  winner: Side | null;
  reason: ResultReason;
}

/** Số nửa nước (mỗi bên đi một lần = 2) không ăn quân thì xử hòa: 60 nước mỗi bên. */
export const MOVE_LIMIT_PLIES = 120;
/** Thế cờ lặp lại bao nhiêu lần thì xét hòa / chiếu dai. */
export const REPETITION_COUNT = 3;

export interface HistoryEntry {
  move: Move;
  side: Side;
  piece: Piece;
  captured: Piece | null;
  /** Ký hiệu tiếng Việt, vd "Pháo 2 bình 5". */
  notation: string;
  /** Thế cờ sau nước đi này (FEN phần bàn cờ). */
  fenAfter: string;
  /** Nước này có chiếu Tướng đối phương không. */
  check: boolean;
}

/**
 * Trạng thái ván cờ. Chỉ gồm dữ liệu thuần nên có thể đồng bộ qua mạng;
 * thực ra chỉ cần `startFen` + danh sách nước đi là dựng lại được toàn bộ (xem `replay`).
 */
export interface GameState {
  startFen: string;
  startTurn: Side;
  board: Board;
  turn: Side;
  history: HistoryEntry[];
  result: GameResult | null;
}

export function newGame(startFen: string = START_FEN, turn: Side = 'r'): GameState {
  const game: GameState = {
    startFen,
    startTurn: turn,
    board: boardFromFen(startFen),
    turn,
    history: [],
    result: null,
  };
  game.result = computeResult(game);
  return game;
}

/** Khoá so sánh thế cờ: bàn cờ + bên đến lượt. */
function positionKey(fen: string, turn: Side): string {
  return `${fen} ${turn}`;
}

interface RepetitionInfo {
  /** Thế cờ hiện tại đã xuất hiện bao nhiêu lần (tính cả lần này). */
  count: number;
  /** Bên phạm luật (chiếu dai / đuổi dai) trong vòng lặp gần nhất, hoặc null nếu không ai phạm hay cả hai cùng phạm. */
  violator: { side: Side; reason: 'perpetual-check' | 'perpetual-chase' } | null;
}

/**
 * Mức "phạm luật" của một bên trong vòng lặp:
 * 2 = nước nào cũng chiếu (chiếu dai), 1 = nước nào cũng chiếu hoặc đuổi (đuổi dai),
 * 0 = có nước "bình thường" (không chiếu, không đuổi).
 */
function violationLevel(cycle: HistoryEntry[], side: Side): number {
  const own = cycle.filter((h) => h.side === side);
  if (own.length === 0) return 0;
  if (own.every((h) => h.check)) return 2;
  const chases = (h: HistoryEntry) => chasedBy(boardFromFen(h.fenAfter), h.move.to).length > 0;
  return own.every((h) => h.check || chases(h)) ? 1 : 0;
}

/** Đếm số lần thế cờ hiện tại đã xuất hiện và xét chiếu dai / đuổi dai trong vòng lặp gần nhất. */
function repetitionInfo(game: Pick<GameState, 'history' | 'startFen' | 'startTurn'>): RepetitionInfo | null {
  const { history, startTurn } = game;
  if (history.length === 0) return null;
  // Vị trí thứ i (0 = ban đầu) và bên đến lượt ở vị trí đó.
  const keyAt = (i: number) => {
    const fen = i === 0 ? boardToFen(boardFromFen(game.startFen)) : history[i - 1].fenAfter;
    return positionKey(fen, i % 2 === 0 ? startTurn : opposite(startTurn));
  };
  const last = history.length;
  const current = keyAt(last);
  const occurrences: number[] = [];
  for (let i = 0; i <= last; i++) if (keyAt(i) === current) occurrences.push(i);
  if (occurrences.length < 2) return { count: occurrences.length, violator: null };

  // Các nước trong vòng lặp: từ lần xuất hiện đầu (trong tối đa 3 lần gần nhất) tới giờ.
  const from = occurrences[Math.max(0, occurrences.length - REPETITION_COUNT)];
  const cycle = history.slice(from, last);
  const r = violationLevel(cycle, 'r');
  const b = violationLevel(cycle, 'b');
  // Bên phạm nặng hơn thua (chiếu dai nặng hơn đuổi dai); bằng nhau thì hòa.
  if (r === b) return { count: occurrences.length, violator: null };
  const side: Side = r > b ? 'r' : 'b';
  const level = Math.max(r, b);
  return { count: occurrences.length, violator: { side, reason: level === 2 ? 'perpetual-check' : 'perpetual-chase' } };
}

export interface RepetitionWarning {
  /** Nếu lặp thêm lần nữa: bên này bị xử thua; null = xử hòa. */
  loser: Side | null;
  /** Lý do bị xử thua (khi có `loser`). */
  reason?: 'perpetual-check' | 'perpetual-chase';
}

/**
 * Cảnh báo khi thế cờ hiện tại đã lặp lại 2 lần: lặp thêm một lần nữa thì ván sẽ
 * bị xử (hòa, hoặc bên chiếu dai thua). Trả về null nếu chưa cần cảnh báo.
 */
export function repetitionWarning(game: GameState): RepetitionWarning | null {
  if (game.result) return null;
  const rep = repetitionInfo(game);
  if (!rep || rep.count !== REPETITION_COUNT - 1) return null;
  return rep.violator ? { loser: rep.violator.side, reason: rep.violator.reason } : { loser: null };
}

/** Có quân tấn công được (Xe, Mã, Pháo, Tốt) hay không. */
function hasAttackers(board: Board): boolean {
  return board.some((row) => row.some((p) => p !== null && 'RHCP'.includes(p.type)));
}

/**
 * Tính kết quả ván cờ sau nước vừa đi (hoặc ở thế ban đầu).
 *
 * Thứ tự ưu tiên:
 * 1. Bên đến lượt không còn nước hợp lệ -> THUA (chiếu bí hoặc bị vây hết nước).
 * 2. Thế cờ lặp lại 3 lần: bên nước nào cũng chiếu thì thua (chiếu dai); bên nước nào
 *    cũng chiếu hoặc đuổi bắt quân không được bảo vệ thì thua (đuổi dai, xem chase.ts).
 *    Hai bên cùng phạm như nhau hoặc không ai phạm thì xử hòa.
 * 3. 60 nước mỗi bên không có quân nào bị ăn -> hòa.
 * 4. Cả hai bên không còn Xe, Mã, Pháo, Tốt -> hòa (không bên nào chiếu bí được).
 */
function computeResult(game: Pick<GameState, 'board' | 'turn' | 'history' | 'startFen' | 'startTurn'>): GameResult | null {
  const { board, turn, history } = game;

  if (legalMoves(board, turn).length === 0) {
    return { winner: opposite(turn), reason: isInCheck(board, turn) ? 'checkmate' : 'stalemate' };
  }

  const rep = repetitionInfo(game);
  if (rep && rep.count >= REPETITION_COUNT) {
    if (rep.violator) return { winner: opposite(rep.violator.side), reason: rep.violator.reason };
    return { winner: null, reason: 'repetition' };
  }

  let quiet = 0;
  for (let i = history.length - 1; i >= 0 && !history[i].captured; i--) quiet++;
  if (quiet >= MOVE_LIMIT_PLIES) return { winner: null, reason: 'move-limit' };

  if (!hasAttackers(board)) return { winner: null, reason: 'insufficient' };

  return null;
}

/** Bên `side` xin thua. */
export function resign(game: GameState, side: Side): GameState {
  if (game.result) throw new IllegalMoveError('Ván cờ đã kết thúc');
  return { ...game, result: { winner: opposite(side), reason: 'resign' } };
}

/** Hai bên đồng ý hòa. */
export function agreeDraw(game: GameState): GameState {
  if (game.result) throw new IllegalMoveError('Ván cờ đã kết thúc');
  return { ...game, result: { winner: null, reason: 'agreement' } };
}

export class IllegalMoveError extends Error {}

/** Đi một nước. Trả về trạng thái mới, không sửa trạng thái cũ. */
export function playMove(game: GameState, move: Move): GameState {
  if (game.result) throw new IllegalMoveError('Ván cờ đã kết thúc');
  if (!isLegalMove(game.board, game.turn, move)) throw new IllegalMoveError('Nước đi không hợp lệ');

  const piece = game.board[move.from.r][move.from.c]!;
  const captured = game.board[move.to.r][move.to.c];
  const notation = moveToVietnamese(game.board, move);
  const board = applyMove(game.board, move);
  const turn = opposite(game.turn);

  const entry: HistoryEntry = {
    move,
    side: game.turn,
    piece: { ...piece },
    captured: captured ? { ...captured } : null,
    notation,
    fenAfter: boardToFen(board),
    check: isInCheck(board, turn),
  };

  const next: GameState = {
    startFen: game.startFen,
    startTurn: game.startTurn,
    board,
    turn,
    history: [...game.history, entry],
    result: null,
  };
  next.result = computeResult(next);
  return next;
}

/** Dựng lại ván cờ từ danh sách nước đi (dùng khi nhận dữ liệu từ server). */
export function replay(moves: Move[], startFen: string = START_FEN, turn: Side = 'r'): GameState {
  return moves.reduce(playMove, newGame(startFen, turn));
}

/** Bỏ `count` nước cuối (đi lại). */
export function undoMoves(game: GameState, count: number): GameState {
  const moves = game.history.map((h) => h.move);
  return replay(moves.slice(0, Math.max(0, moves.length - count)), game.startFen, game.startTurn);
}

/** Thế cờ sau `ply` nước (0 = thế ban đầu). */
export function boardAtPly(game: GameState, ply: number): Board {
  if (ply <= 0) return boardFromFen(game.startFen);
  const entry = game.history[Math.min(ply, game.history.length) - 1];
  return boardFromFen(entry.fenAfter);
}

/** Các quân đã bị ăn cho tới nước `ply`, chia theo bên bị mất quân. */
export function capturedUntil(game: GameState, ply: number = game.history.length): Record<Side, Piece[]> {
  const out: Record<Side, Piece[]> = { r: [], b: [] };
  for (const h of game.history.slice(0, ply)) if (h.captured) out[h.captured.side].push(h.captured);
  return out;
}

/**
 * Bản ghi gọn của ván cờ để lưu (trình duyệt, Firebase): chỉ gồm thế ban đầu,
 * danh sách nước đi và kết quả do người chơi quyết định (xin thua / hòa).
 * Các kết quả còn lại được tính lại khi dựng ván.
 */
export interface GameRecord {
  startFen: string;
  startTurn: Side;
  moves: Move[];
  manualResult: GameResult | null;
}

const MANUAL_REASONS: ResultReason[] = ['resign', 'agreement', 'timeout', 'abandon'];

export function toRecord(game: GameState): GameRecord {
  return {
    startFen: game.startFen,
    startTurn: game.startTurn,
    moves: game.history.map((h) => h.move),
    manualResult: game.result && MANUAL_REASONS.includes(game.result.reason) ? game.result : null,
  };
}

/** Dựng lại ván từ bản ghi. Ném lỗi nếu bản ghi có nước đi không hợp lệ. */
export function fromRecord(rec: GameRecord): GameState {
  const game = replay(rec.moves, rec.startFen, rec.startTurn);
  if (rec.manualResult && !game.result) return { ...game, result: rec.manualResult };
  return game;
}
