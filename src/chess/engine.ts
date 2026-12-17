/**
 * Bộ máy luật cờ vua (luật FIDE), không phụ thuộc giao diện hay mạng.
 *
 * Toạ độ: board[r][c], hàng 0 = hàng 8 (phía Đen ở trên), cột 0 = cột a.
 * Trạng thái là dữ liệu thuần; cả ván dựng lại được từ thế ban đầu + danh sách nước đi.
 */

export type Color = 'w' | 'b';
/** K Vua, Q Hậu, R Xe, B Tượng, N Mã, P Tốt */
export type ChessPieceType = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
export type PromoType = 'Q' | 'R' | 'B' | 'N';

export interface ChessPiece {
  color: Color;
  type: ChessPieceType;
}

export type ChessBoard = (ChessPiece | null)[][];

export interface Sq {
  r: number;
  c: number;
}

export interface ChessMove {
  from: Sq;
  to: Sq;
  /** Quân phong cấp khi Tốt lên hàng cuối. */
  promo?: PromoType;
}

export interface Castling {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface Position {
  board: ChessBoard;
  turn: Color;
  castling: Castling;
  /** Ô mà Tốt có thể bắt qua đường (ô Tốt vừa đi ngang qua), hoặc null. */
  ep: Sq | null;
  /** Số nửa nước kể từ lần cuối ăn quân hoặc đi Tốt (luật 50 nước). */
  halfmove: number;
  fullmove: number;
}

export const CHESS_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const inside = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const same = (a: Sq, b: Sq) => a.r === b.r && a.c === b.c;

export function squareName(s: Sq): string {
  return 'abcdefgh'[s.c] + String(8 - s.r);
}

function parseSquare(s: string): Sq | null {
  if (!/^[a-h][1-8]$/.test(s)) return null;
  return { r: 8 - Number(s[1]), c: s.charCodeAt(0) - 97 };
}

export function parseFen(fen: string): Position {
  const [placement, turn = 'w', cast = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
  const rows = placement.split('/');
  if (rows.length !== 8) throw new Error('FEN không hợp lệ');
  const board: ChessBoard = rows.map((row) => {
    const out: (ChessPiece | null)[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null);
      else {
        const type = ch.toUpperCase() as ChessPieceType;
        if (!'KQRBNP'.includes(type)) throw new Error('FEN không hợp lệ');
        out.push({ color: ch === type ? 'w' : 'b', type });
      }
    }
    if (out.length !== 8) throw new Error('FEN không hợp lệ');
    return out;
  });
  return {
    board,
    turn: turn === 'b' ? 'b' : 'w',
    castling: { wK: cast.includes('K'), wQ: cast.includes('Q'), bK: cast.includes('k'), bQ: cast.includes('q') },
    ep: parseSquare(ep),
    halfmove: Number(half) || 0,
    fullmove: Number(full) || 1,
  };
}

function placementFen(board: ChessBoard): string {
  return board
    .map((row) => {
      let s = '';
      let empty = 0;
      for (const p of row) {
        if (!p) {
          empty++;
          continue;
        }
        if (empty) s += empty;
        empty = 0;
        s += p.color === 'w' ? p.type : p.type.toLowerCase();
      }
      return empty ? s + empty : s;
    })
    .join('/');
}

function castlingFen(c: Castling): string {
  return (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '') || '-';
}

export function toFen(p: Position): string {
  return `${placementFen(p.board)} ${p.turn} ${castlingFen(p.castling)} ${p.ep ? squareName(p.ep) : '-'} ${p.halfmove} ${p.fullmove}`;
}

export function findKing(board: ChessBoard, color: Color): Sq | null {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = board[r][c];
    if (p && p.type === 'K' && p.color === color) return { r, c };
  }
  return null;
}

const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

/** Ô `s` có bị bên `by` khống chế không. */
export function isAttacked(board: ChessBoard, s: Sq, by: Color): boolean {
  const at = (r: number, c: number) => (inside(r, c) ? board[r][c] : null);
  const is = (r: number, c: number, types: string) => {
    const p = at(r, c);
    return !!p && p.color === by && types.includes(p.type);
  };
  // Tốt trắng ăn chéo lên (r - 1), nên tốt trắng khống chế s nếu đứng ở r + 1.
  const pr = by === 'w' ? s.r + 1 : s.r - 1;
  if (is(pr, s.c - 1, 'P') || is(pr, s.c + 1, 'P')) return true;
  if (KNIGHT.some(([dr, dc]) => is(s.r + dr, s.c + dc, 'N'))) return true;
  if (KING.some(([dr, dc]) => is(s.r + dr, s.c + dc, 'K'))) return true;
  const ray = (dirs: number[][], types: string) =>
    dirs.some(([dr, dc]) => {
      let r = s.r + dr;
      let c = s.c + dc;
      while (inside(r, c)) {
        const p = board[r][c];
        if (p) return p.color === by && types.includes(p.type);
        r += dr;
        c += dc;
      }
      return false;
    });
  return ray(ROOK_DIRS, 'RQ') || ray(BISHOP_DIRS, 'BQ');
}

export function inCheck(pos: Pick<Position, 'board'>, color: Color): boolean {
  const k = findKing(pos.board, color);
  return !!k && isAttacked(pos.board, k, other(color));
}

const PROMOS: PromoType[] = ['Q', 'R', 'B', 'N'];

/** Nước đi theo cách quân di chuyển (chưa xét Vua có bị chiếu sau đó không). */
function pseudoMoves(pos: Position, from: Sq): ChessMove[] {
  const { board, turn } = pos;
  const p = board[from.r][from.c];
  if (!p || p.color !== turn) return [];
  const out: ChessMove[] = [];
  const add = (r: number, c: number) => out.push({ from, to: { r, c } });
  const free = (r: number, c: number) => inside(r, c) && !board[r][c];
  const enemy = (r: number, c: number) => inside(r, c) && !!board[r][c] && board[r][c]!.color !== turn;

  switch (p.type) {
    case 'P': {
      const dir = turn === 'w' ? -1 : 1;
      const startRow = turn === 'w' ? 6 : 1;
      const lastRow = turn === 'w' ? 0 : 7;
      const pawnAdd = (r: number, c: number) => {
        if (r === lastRow) for (const promo of PROMOS) out.push({ from, to: { r, c }, promo });
        else add(r, c);
      };
      const r1 = from.r + dir;
      if (free(r1, from.c)) {
        pawnAdd(r1, from.c);
        if (from.r === startRow && free(r1 + dir, from.c)) add(r1 + dir, from.c);
      }
      for (const dc of [-1, 1]) {
        const c = from.c + dc;
        if (enemy(r1, c)) pawnAdd(r1, c);
        else if (pos.ep && pos.ep.r === r1 && pos.ep.c === c) add(r1, c);
      }
      break;
    }
    case 'N':
      for (const [dr, dc] of KNIGHT) {
        const r = from.r + dr;
        const c = from.c + dc;
        if (free(r, c) || enemy(r, c)) add(r, c);
      }
      break;
    case 'K': {
      for (const [dr, dc] of KING) {
        const r = from.r + dr;
        const c = from.c + dc;
        if (free(r, c) || enemy(r, c)) add(r, c);
      }
      // Nhập thành: Vua và Xe chưa đi, giữa trống, Vua không đang bị chiếu và không đi qua ô bị khống chế.
      const row = turn === 'w' ? 7 : 0;
      if (from.r === row && from.c === 4 && !isAttacked(board, from, other(turn))) {
        const rook = (c: number) => board[row][c]?.type === 'R' && board[row][c]?.color === turn;
        const safe = (c: number) => !isAttacked(board, { r: row, c }, other(turn));
        const kRight = turn === 'w' ? pos.castling.wK : pos.castling.bK;
        const qRight = turn === 'w' ? pos.castling.wQ : pos.castling.bQ;
        if (kRight && rook(7) && free(row, 5) && free(row, 6) && safe(5) && safe(6)) add(row, 6);
        if (qRight && rook(0) && free(row, 1) && free(row, 2) && free(row, 3) && safe(3) && safe(2)) add(row, 2);
      }
      break;
    }
    default: {
      const dirs = p.type === 'R' ? ROOK_DIRS : p.type === 'B' ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
      for (const [dr, dc] of dirs) {
        let r = from.r + dr;
        let c = from.c + dc;
        while (free(r, c)) {
          add(r, c);
          r += dr;
          c += dc;
        }
        if (enemy(r, c)) add(r, c);
      }
    }
  }
  return out;
}

/** Thực hiện nước đi (không kiểm tra hợp lệ). Trả về thế mới và quân bị ăn. */
export function applyMove(pos: Position, m: ChessMove): { pos: Position; captured: ChessPiece | null } {
  const board = pos.board.map((row) => row.slice());
  const piece = board[m.from.r][m.from.c]!;
  let captured = board[m.to.r][m.to.c];
  const castling = { ...pos.castling };
  let ep: Sq | null = null;

  board[m.from.r][m.from.c] = null;
  if (piece.type === 'P') {
    // Bắt Tốt qua đường: quân bị ăn nằm cạnh, không phải ở ô đến.
    if (pos.ep && same(m.to, pos.ep) && !captured) {
      const capRow = m.from.r;
      captured = board[capRow][m.to.c];
      board[capRow][m.to.c] = null;
    }
    if (Math.abs(m.to.r - m.from.r) === 2) ep = { r: (m.from.r + m.to.r) / 2, c: m.from.c };
  }
  board[m.to.r][m.to.c] = piece.type === 'P' && (m.to.r === 0 || m.to.r === 7) ? { color: piece.color, type: m.promo ?? 'Q' } : piece;

  if (piece.type === 'K') {
    if (piece.color === 'w') castling.wK = castling.wQ = false;
    else castling.bK = castling.bQ = false;
    if (Math.abs(m.to.c - m.from.c) === 2) {
      const row = m.from.r;
      const [rf, rt] = m.to.c === 6 ? [7, 5] : [0, 3];
      board[row][rt] = board[row][rf];
      board[row][rf] = null;
    }
  }
  // Xe rời góc hoặc bị ăn ở góc thì mất quyền nhập thành bên đó.
  for (const s of [m.from, m.to]) {
    if (s.r === 7 && s.c === 0) castling.wQ = false;
    if (s.r === 7 && s.c === 7) castling.wK = false;
    if (s.r === 0 && s.c === 0) castling.bQ = false;
    if (s.r === 0 && s.c === 7) castling.bK = false;
  }

  return {
    pos: {
      board,
      turn: other(pos.turn),
      castling,
      ep,
      halfmove: piece.type === 'P' || captured ? 0 : pos.halfmove + 1,
      fullmove: pos.fullmove + (pos.turn === 'b' ? 1 : 0),
    },
    captured,
  };
}

export function legalMovesFrom(pos: Position, from: Sq): ChessMove[] {
  return pseudoMoves(pos, from).filter((m) => !inCheck(applyMove(pos, m).pos, pos.turn));
}

export function allLegalMoves(pos: Position): ChessMove[] {
  const out: ChessMove[] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if (pos.board[r][c]?.color === pos.turn) out.push(...legalMovesFrom(pos, { r, c }));
  }
  return out;
}

function sameMove(a: ChessMove, b: ChessMove): boolean {
  return same(a.from, b.from) && same(a.to, b.to) && (a.promo ?? null) === (b.promo ?? null);
}

/** Khoá so sánh thế cờ khi xét lặp lại: bàn cờ, lượt, quyền nhập thành, và ô bắt qua đường nếu thật sự bắt được. */
function repetitionKey(pos: Position): string {
  let ep = '-';
  if (pos.ep) {
    const canEp = allLegalMoves(pos).some((m) => same(m.to, pos.ep!) && pos.board[m.from.r][m.from.c]?.type === 'P');
    if (canEp) ep = squareName(pos.ep);
  }
  return `${placementFen(pos.board)} ${pos.turn} ${castlingFen(pos.castling)} ${ep}`;
}

/** Không bên nào còn đủ quân để chiếu hết. */
export function insufficientMaterial(board: ChessBoard): boolean {
  const minors: { type: ChessPieceType; dark: boolean }[] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = board[r][c];
    if (!p || p.type === 'K') continue;
    if (p.type === 'P' || p.type === 'R' || p.type === 'Q') return false;
    minors.push({ type: p.type, dark: (r + c) % 2 === 1 });
  }
  if (minors.length <= 1) return true; // Vua đấu Vua, hoặc chỉ thêm một Tượng / một Mã
  // Chỉ còn Tượng và tất cả cùng màu ô.
  return minors.every((m) => m.type === 'B') && minors.every((m) => m.dark === minors[0].dark);
}

export type ChessReason =
  | 'checkmate' // chiếu hết
  | 'stalemate' // hết nước đi mà không bị chiếu -> hòa
  | 'repetition' // lặp lại thế cờ 3 lần -> hòa
  | 'fifty-move' // 50 nước mỗi bên không ăn quân, không đi Tốt -> hòa
  | 'insufficient' // không đủ quân chiếu hết -> hòa
  | 'agreement'
  | 'resign'
  | 'timeout'
  | 'abandon';

export interface ChessResult {
  /** null = hòa */
  winner: Color | null;
  reason: ChessReason;
}

export interface ChessHistoryEntry {
  move: ChessMove;
  color: Color;
  piece: ChessPiece;
  captured: ChessPiece | null;
  check: boolean;
  /** Khoá thế cờ sau nước này (xét lặp lại). */
  key: string;
}

export interface ChessGame {
  startFen: string;
  pos: Position;
  history: ChessHistoryEntry[];
  result: ChessResult | null;
}

export class IllegalChessMove extends Error {}

export function newChessGame(startFen: string = CHESS_START_FEN): ChessGame {
  const pos = parseFen(startFen);
  const g: ChessGame = { startFen, pos, history: [], result: null };
  g.result = computeResult(g);
  return g;
}

function repetitionCount(g: ChessGame): number {
  if (g.history.length === 0) return 1;
  const keys = [repetitionKey(parseFen(g.startFen)), ...g.history.map((h) => h.key)];
  const cur = keys[keys.length - 1];
  return keys.filter((k) => k === cur).length;
}

/**
 * Kết quả sau nước vừa đi. Để chơi online không cần ai "đòi" hòa, các luật hòa
 * được áp dụng tự động: lặp lại 3 lần, 50 nước không ăn quân / không đi Tốt, thiếu quân.
 */
function computeResult(g: ChessGame): ChessResult | null {
  const { pos } = g;
  if (allLegalMoves(pos).length === 0) {
    return inCheck(pos, pos.turn) ? { winner: other(pos.turn), reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
  }
  if (insufficientMaterial(pos.board)) return { winner: null, reason: 'insufficient' };
  if (repetitionCount(g) >= 3) return { winner: null, reason: 'repetition' };
  if (pos.halfmove >= 100) return { winner: null, reason: 'fifty-move' };
  return null;
}

/** Thế cờ đã lặp lại 2 lần: lặp thêm lần nữa sẽ hòa. */
export function chessRepetitionWarning(g: ChessGame): boolean {
  return !g.result && repetitionCount(g) === 2;
}

/** Nước `m` có phải là Tốt lên hàng cuối (cần chọn quân phong cấp) không. */
export function needsPromotion(pos: Position, from: Sq, to: Sq): boolean {
  const p = pos.board[from.r][from.c];
  return !!p && p.type === 'P' && (to.r === 0 || to.r === 7);
}

export function playChessMove(g: ChessGame, m: ChessMove): ChessGame {
  if (g.result) throw new IllegalChessMove('Ván cờ đã kết thúc');
  const move: ChessMove = needsPromotion(g.pos, m.from, m.to) ? { ...m, promo: m.promo ?? 'Q' } : { from: m.from, to: m.to };
  if (!legalMovesFrom(g.pos, m.from).some((x) => sameMove(x, move))) throw new IllegalChessMove('Nước đi không hợp lệ');
  const piece = g.pos.board[m.from.r][m.from.c]!;
  const { pos, captured } = applyMove(g.pos, move);
  const entry: ChessHistoryEntry = {
    move,
    color: g.pos.turn,
    piece: { ...piece },
    captured: captured ? { ...captured } : null,
    check: inCheck(pos, pos.turn),
    key: repetitionKey(pos),
  };
  const next: ChessGame = { startFen: g.startFen, pos, history: [...g.history, entry], result: null };
  next.result = computeResult(next);
  return next;
}

export function replayChess(moves: ChessMove[], startFen: string = CHESS_START_FEN): ChessGame {
  return moves.reduce(playChessMove, newChessGame(startFen));
}

export function undoChess(g: ChessGame, count: number): ChessGame {
  const moves = g.history.map((h) => h.move);
  return replayChess(moves.slice(0, Math.max(0, moves.length - count)), g.startFen);
}

export function chessResign(g: ChessGame, color: Color): ChessGame {
  if (g.result) throw new IllegalChessMove('Ván cờ đã kết thúc');
  return { ...g, result: { winner: other(color), reason: 'resign' } };
}

export function chessAgreeDraw(g: ChessGame): ChessGame {
  if (g.result) throw new IllegalChessMove('Ván cờ đã kết thúc');
  return { ...g, result: { winner: null, reason: 'agreement' } };
}

/** Các quân đã bị ăn, chia theo màu của quân bị mất. */
export function chessCaptured(g: ChessGame): Record<Color, ChessPiece[]> {
  const out: Record<Color, ChessPiece[]> = { w: [], b: [] };
  for (const h of g.history) if (h.captured) out[h.captured.color].push(h.captured);
  return out;
}

/** Mã hoá nước đi thành chuỗi gọn để lưu: "hàng cột hàng cột [quân phong cấp]", vd "6444", "1000Q". */
export function encodeChessMove(m: ChessMove): string {
  return `${m.from.r}${m.from.c}${m.to.r}${m.to.c}${m.promo ?? ''}`;
}

export function decodeChessMove(s: string): ChessMove {
  if (!/^[0-7]{4}[QRBN]?$/.test(s)) throw new IllegalChessMove('Dữ liệu nước đi hỏng');
  const d = s.slice(0, 4).split('').map(Number);
  const m: ChessMove = { from: { r: d[0], c: d[1] }, to: { r: d[2], c: d[3] } };
  if (s.length === 5) m.promo = s[4] as PromoType;
  return m;
}

/** Bản ghi gọn để lưu trong trình duyệt. */
export interface ChessRecord {
  startFen: string;
  moves: string[];
  manualResult: ChessResult | null;
}

const MANUAL: ChessReason[] = ['resign', 'agreement', 'timeout', 'abandon'];

export function chessToRecord(g: ChessGame): ChessRecord {
  return {
    startFen: g.startFen,
    moves: g.history.map((h) => encodeChessMove(h.move)),
    manualResult: g.result && MANUAL.includes(g.result.reason) ? g.result : null,
  };
}

export function chessFromRecord(rec: ChessRecord): ChessGame {
  const g = replayChess(rec.moves.map(decodeChessMove), rec.startFen);
  if (rec.manualResult && !g.result) return { ...g, result: rec.manualResult };
  return g;
}
