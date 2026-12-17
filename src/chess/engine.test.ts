import { describe, expect, it } from 'vitest';
import {
  CHESS_START_FEN,
  ChessMove,
  Position,
  allLegalMoves,
  applyMove,
  chessFromRecord,
  chessRepetitionWarning,
  chessToRecord,
  decodeChessMove,
  encodeChessMove,
  newChessGame,
  parseFen,
  playChessMove,
  replayChess,
  toFen,
  undoChess,
} from './engine';

function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = allLegalMoves(pos);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(applyMove(pos, m).pos, depth - 1);
  return n;
}

/** Nước đi dạng "e2e4", "e7e8q". */
function mv(s: string): ChessMove {
  const sq = (t: string) => ({ r: 8 - Number(t[1]), c: t.charCodeAt(0) - 97 });
  const m: ChessMove = { from: sq(s.slice(0, 2)), to: sq(s.slice(2, 4)) };
  if (s[4]) m.promo = s[4].toUpperCase() as ChessMove['promo'];
  return m;
}
const play = (list: string, fen?: string) => replayChess(list.split(' ').filter(Boolean).map(mv), fen);

describe('sinh nước đi (perft, so với kết quả chuẩn)', () => {
  it('thế ban đầu', () => {
    const p = parseFen(CHESS_START_FEN);
    expect([1, 2, 3].map((d) => perft(p, d))).toEqual([20, 400, 8902]);
  });
  it('Kiwipete (nhập thành, bắt qua đường, phong cấp)', () => {
    const p = parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    expect([1, 2, 3].map((d) => perft(p, d))).toEqual([48, 2039, 97862]);
  });
  it('thế 3 (bắt qua đường bị ghim)', () => {
    const p = parseFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
    expect([1, 2, 3, 4].map((d) => perft(p, d))).toEqual([14, 191, 2812, 43238]);
  });
  it('thế 4', () => {
    const p = parseFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
    expect([1, 2, 3].map((d) => perft(p, d))).toEqual([6, 264, 9467]);
  });
  it('thế 5', () => {
    const p = parseFen('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8');
    expect([1, 2, 3].map((d) => perft(p, d))).toEqual([44, 1486, 62379]);
  });
});

describe('ván cờ', () => {
  it('chiếu hết nhanh (Fool’s mate)', () => {
    const g = play('f2f3 e7e5 g2g4 d8h4');
    expect(g.result).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(() => playChessMove(g, mv('a2a3'))).toThrow();
  });

  it('hết nước mà không bị chiếu là hòa', () => {
    // Hậu trắng b6, Vua đen a8: Vua trắng đi một nước, Đen hết nước đi mà không bị chiếu.
    const s = replayChess([mv('h1g1')], 'k7/8/1Q6/8/8/8/8/7K w - - 0 1');
    expect(s.result).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('nhập thành hai cánh, Xe đi theo', () => {
    const g = play('e1g1', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(toFen(g.pos).split(' ').slice(0, 3).join(' ')).toBe('r3k2r/8/8/8/8/8/8/R4RK1 b kq');
    const h = playChessMove(g, mv('e8c8'));
    expect(toFen(h.pos).split(' ')[0]).toBe('2kr3r/8/8/8/8/8/8/R4RK1');
  });

  it('không nhập thành qua ô bị khống chế hoặc khi đang bị chiếu', () => {
    const g = newChessGame('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');
    const kingMoves = allLegalMoves(g.pos).filter((m) => m.from.r === 7 && m.from.c === 4).map((m) => m.to.c);
    expect(kingMoves).not.toContain(6); // f1 bị Xe f2 khống chế
    const checked = newChessGame('r3k2r/8/8/8/8/8/4r3/R3K2R w KQkq - 0 1');
    const km = allLegalMoves(checked.pos).filter((m) => m.from.r === 7 && m.from.c === 4).map((m) => m.to.c);
    expect(km).not.toContain(6);
    expect(km).not.toContain(2);
  });

  it('Xe đã đi thì mất quyền nhập thành bên đó', () => {
    const g = play('h1h2 a7a6 h2h1 a6a5', 'r3k2r/p7/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(g.pos.castling).toEqual({ wK: false, wQ: true, bK: true, bQ: true });
  });

  it('bắt Tốt qua đường', () => {
    const g = play('e2e4 a7a6 e4e5 d7d5 e5d6');
    expect(g.pos.board[3][3]).toBeNull(); // Tốt đen d5 bị ăn
    expect(g.history[4].captured).toEqual({ color: 'b', type: 'P' });
    // Để lỡ một nước thì không bắt được nữa.
    expect(() => play('e2e4 a7a6 e4e5 d7d5 h2h3 h7h6 e5d6')).toThrow();
  });

  it('phong cấp theo lựa chọn, mặc định là Hậu', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 1';
    expect(play('a7a8n', fen).pos.board[0][0]).toEqual({ color: 'w', type: 'N' });
    expect(play('a7a8', fen).pos.board[0][0]).toEqual({ color: 'w', type: 'Q' });
  });

  it('lặp lại 3 lần thì hòa, lặp 2 lần thì cảnh báo', () => {
    const two = play('g1f3 g8f6 f3g1 f6g8');
    expect(chessRepetitionWarning(two)).toBe(true);
    const g = play('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
    expect(g.result).toEqual({ winner: null, reason: 'repetition' });
  });

  it('50 nước không ăn quân, không đi Tốt thì hòa', () => {
    const g = play('a1a2', 'k7/8/8/8/8/8/8/R6K w - - 99 80');
    expect(g.result).toEqual({ winner: null, reason: 'fifty-move' });
  });

  it('không đủ quân chiếu hết thì hòa', () => {
    expect(play('a1b2', 'k7/8/8/8/8/8/1q6/K7 w - - 0 1').result).toEqual({ winner: null, reason: 'insufficient' });
    expect(newChessGame('k7/8/8/8/8/8/8/KB3b2 w - - 0 1').result?.reason).toBe('insufficient'); // hai Tượng cùng màu ô
    expect(newChessGame('k7/8/8/8/8/8/8/KB4b1 w - - 0 1').result).toBeNull(); // khác màu ô
  });

  it('đi lại, lưu và dựng lại ván', () => {
    const g = play('e2e4 e7e5 g1f3');
    expect(undoChess(g, 2).history.length).toBe(1);
    const rec = chessToRecord(g);
    expect(rec.moves).toEqual(['6444', '1434', '7655']);
    expect(chessFromRecord(rec).pos).toEqual(g.pos);
    expect(decodeChessMove(encodeChessMove(mv('a7a8n')))).toEqual(mv('a7a8n'));
    expect(() => decodeChessMove('9999')).toThrow();
  });
});
