import { START_FEN, boardFromFen, boardToFen } from './board';
import { applyMove, isInCheck, isLegalMove, legalMoves } from './moves';
import { moveToVietnamese } from './notation';
import { Board, Move, Piece, Side, opposite } from './types';

export type ResultReason = 'checkmate' | 'stalemate';

export interface GameResult {
  winner: Side;
  reason: ResultReason;
}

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
  board: Board;
  turn: Side;
  history: HistoryEntry[];
  result: GameResult | null;
}

export function newGame(startFen: string = START_FEN, turn: Side = 'r'): GameState {
  const game: GameState = {
    startFen,
    board: boardFromFen(startFen),
    turn,
    history: [],
    result: null,
  };
  game.result = computeResult(game.board, turn);
  return game;
}

/**
 * Trong cờ tướng, bên đến lượt mà không còn nước đi hợp lệ thì THUA,
 * dù đang bị chiếu (chiếu bí) hay không (hết nước / bị vây).
 */
function computeResult(board: Board, turn: Side): GameResult | null {
  if (legalMoves(board, turn).length > 0) return null;
  return {
    winner: opposite(turn),
    reason: isInCheck(board, turn) ? 'checkmate' : 'stalemate',
  };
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

  return {
    startFen: game.startFen,
    board,
    turn,
    history: [...game.history, entry],
    result: computeResult(board, turn),
  };
}

/** Dựng lại ván cờ từ danh sách nước đi (dùng khi nhận dữ liệu từ server). */
export function replay(moves: Move[], startFen: string = START_FEN, turn: Side = 'r'): GameState {
  return moves.reduce(playMove, newGame(startFen, turn));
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
