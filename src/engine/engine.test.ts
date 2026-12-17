import { describe, expect, it } from 'vitest';
import {
  Board,
  IllegalMoveError,
  Side,
  START_FEN,
  applyMove,
  boardFromFen,
  boardToFen,
  capturedUntil,
  initialBoard,
  legalMoves,
  legalTargets,
  moveToVietnamese,
  newGame,
  opposite,
  playMove,
  replay,
} from './index';

const sq = (r: number, c: number) => ({ r, c });
const sortSquares = (s: { r: number; c: number }[]) =>
  [...s].sort((a, b) => a.r - b.r || a.c - b.c);

function perft(board: Board, side: Side, depth: number): number {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of legalMoves(board, side)) n += perft(applyMove(board, m), opposite(side), depth - 1);
  return n;
}

describe('bàn cờ', () => {
  it('FEN đọc/ghi khứ hồi', () => {
    expect(boardToFen(initialBoard())).toBe(START_FEN);
  });
});

describe('sinh nước đi (perft, đối chiếu số liệu chuẩn)', () => {
  it('độ sâu 1 = 44', () => expect(perft(initialBoard(), 'r', 1)).toBe(44));
  it('độ sâu 2 = 1920', () => expect(perft(initialBoard(), 'r', 2)).toBe(1920));
  it('độ sâu 3 = 79666', () => expect(perft(initialBoard(), 'r', 3)).toBe(79666));
});

describe('luật từng quân', () => {
  it('Mã bị cản chân', () => {
    // Mã đỏ ở (9,1), chân (8,1) trống, chân (9,2) có Tượng -> không nhảy ngang sang phải.
    const b = initialBoard();
    expect(sortSquares(legalTargets(b, sq(9, 1)))).toEqual([sq(7, 0), sq(7, 2)]);
  });

  it('Tượng không qua sông và bị chặn mắt', () => {
    const b = boardFromFen('3k5/9/9/9/9/9/2P6/9/2B6/4K4');
    // Tượng ở (8,2): mắt (7,3) trống -> đi (6,4); mắt (7,1) trống -> (6,0); (10,..) ngoài bàn.
    expect(sortSquares(legalTargets(b, sq(8, 2)))).toEqual([sq(6, 0), sq(6, 4)]);
    const b2 = boardFromFen('3k5/9/9/9/9/2B6/9/9/9/4K4');
    // Tượng ở (5,2) không được sang (3,0)/(3,4) bên kia sông.
    expect(sortSquares(legalTargets(b2, sq(5, 2)))).toEqual([sq(7, 0), sq(7, 4)]);
  });

  it('Pháo ăn phải có ngòi', () => {
    const b = initialBoard();
    const t = legalTargets(b, sq(7, 1));
    expect(t).toContainEqual(sq(0, 1)); // ăn Mã đen, Pháo đen ở (2,1) làm ngòi
    expect(t).not.toContainEqual(sq(2, 1)); // không ăn trực tiếp khi không có ngòi
  });

  it('Tốt chỉ đi ngang sau khi qua sông', () => {
    const b = initialBoard();
    expect(legalTargets(b, sq(6, 0))).toEqual([sq(5, 0)]);
    const b2 = boardFromFen('3k5/9/9/9/P8/9/9/9/9/4K4');
    expect(sortSquares(legalTargets(b2, sq(4, 0)))).toEqual([sq(3, 0), sq(4, 1)]);
  });

  it('Tướng không được đối mặt (lộ mặt tướng)', () => {
    const b = boardFromFen('3k5/9/9/9/9/9/9/9/9/4K4');
    expect(sortSquares(legalTargets(b, sq(9, 4)))).toEqual([sq(8, 4), sq(9, 5)]);
  });

  it('Quân đứng giữa hai Tướng không được rời cột', () => {
    const b = boardFromFen('4k4/9/9/9/4R4/9/9/9/9/4K4');
    expect(legalTargets(b, sq(4, 4)).every((s) => s.c === 4)).toBe(true);
  });

  it('Không được để Tướng mình bị chiếu', () => {
    // Xe đen chiếu dọc cột 4, Sĩ đỏ chỉ được đi để chặn.
    const b = boardFromFen('3k5/9/9/9/4r4/9/9/9/3A5/4K4');
    expect(legalTargets(b, sq(8, 3))).toEqual([sq(7, 4)]);
  });
});

describe('kết thúc ván', () => {
  it('chiếu bí', () => {
    const g = newGame('R2k5/R8/9/9/9/9/9/9/9/4K4', 'b');
    expect(g.result).toEqual({ winner: 'r', reason: 'checkmate' });
  });

  it('hết nước đi (bị vây) cũng là thua', () => {
    const g = newGame('3k5/R8/9/9/9/9/9/9/9/4K4', 'b');
    expect(g.result).toEqual({ winner: 'r', reason: 'stalemate' });
  });

  it('chiếu bí sau một nước đi', () => {
    let g = newGame('3k5/R8/9/9/9/9/9/9/8R/4K4', 'r');
    g = playMove(g, { from: sq(8, 8), to: sq(0, 8) });
    expect(g.history[0].check).toBe(true);
    expect(g.result).toEqual({ winner: 'r', reason: 'checkmate' });
    expect(() => playMove(g, { from: sq(0, 3), to: sq(0, 2) })).toThrow(IllegalMoveError);
  });
});

describe('ký hiệu tiếng Việt', () => {
  it('các nước khai cuộc thường gặp', () => {
    const b = initialBoard();
    expect(moveToVietnamese(b, { from: sq(7, 7), to: sq(7, 4) })).toBe('Pháo 2 bình 5');
    expect(moveToVietnamese(b, { from: sq(9, 7), to: sq(7, 6) })).toBe('Mã 2 tấn 3');
    expect(moveToVietnamese(b, { from: sq(9, 8), to: sq(8, 8) })).toBe('Xe 1 tấn 1');
    expect(moveToVietnamese(b, { from: sq(6, 2), to: sq(5, 2) })).toBe('Tốt 7 tấn 1');
    expect(moveToVietnamese(b, { from: sq(9, 6), to: sq(7, 4) })).toBe('Tượng 3 tấn 5');
    expect(moveToVietnamese(b, { from: sq(9, 5), to: sq(8, 4) })).toBe('Sĩ 4 tấn 5');
    // Bên Đen đánh số từ phải sang trái của Đen.
    expect(moveToVietnamese(b, { from: sq(2, 7), to: sq(2, 4) })).toBe('Pháo 8 bình 5');
    expect(moveToVietnamese(b, { from: sq(0, 1), to: sq(2, 2) })).toBe('Mã 2 tấn 3');
    expect(moveToVietnamese(b, { from: sq(0, 0), to: sq(1, 0) })).toBe('Xe 1 tấn 1');
  });

  it('thoái và trước/sau khi hai quân cùng cột', () => {
    const b = boardFromFen('4k4/9/9/9/9/9/9/7R1/7R1/4K4');
    expect(moveToVietnamese(b, { from: sq(7, 7), to: sq(3, 7) })).toBe('Xe trước tấn 4');
    expect(moveToVietnamese(b, { from: sq(8, 7), to: sq(9, 7) })).toBe('Xe sau thoái 1');
    expect(moveToVietnamese(b, { from: sq(8, 7), to: sq(8, 2) })).toBe('Xe sau bình 7');
  });
});

describe('ván cờ', () => {
  it('ghi lịch sử, quân bị ăn và dựng lại từ danh sách nước', () => {
    const moves = [
      { from: sq(7, 7), to: sq(7, 4) }, // Pháo 2 bình 5
      { from: sq(0, 7), to: sq(2, 6) }, // Mã 8 tấn 7
      { from: sq(7, 4), to: sq(3, 4) }, // Pháo 5 tấn 4 (ăn Tốt)
    ];
    const g = replay(moves);
    expect(g.history.map((h) => h.notation)).toEqual(['Pháo 2 bình 5', 'Mã 8 tấn 7', 'Pháo 5 tấn 4']);
    expect(capturedUntil(g).b).toEqual([{ side: 'b', type: 'P' }]);
    expect(capturedUntil(g, 2).b).toEqual([]);
    expect(g.turn).toBe('b');
  });

  it('từ chối nước sai lượt', () => {
    expect(() => playMove(newGame(), { from: sq(3, 0), to: sq(4, 0) })).toThrow(IllegalMoveError);
  });
});
