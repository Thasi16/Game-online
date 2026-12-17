import { Board, Move, PieceType, Side } from './types';

export const PIECE_NAME_VI: Record<PieceType, string> = {
  K: 'Tướng',
  A: 'Sĩ',
  E: 'Tượng',
  H: 'Mã',
  R: 'Xe',
  C: 'Pháo',
  P: 'Tốt',
};

/** Cột theo cách đọc của từng bên: mỗi bên đánh số 1..9 từ phải sang trái của mình. */
export function fileNumber(side: Side, col: number): number {
  return side === 'r' ? 9 - col : col + 1;
}

/** Quân đi theo đường chéo / chữ L: số cuối là cột đích. Các quân còn lại: số ô tiến/lùi. */
const DIAGONAL_MOVERS: PieceType[] = ['A', 'E', 'H'];

function positionQualifier(index: number, count: number): string {
  if (index === 0) return 'trước';
  if (index === count - 1) return 'sau';
  if (count === 3) return 'giữa';
  return `thứ ${index + 1}`;
}

/**
 * Ký hiệu nước đi kiểu Việt Nam, ví dụ "Pháo 2 bình 5", "Mã 8 tấn 7", "Xe trước thoái 2".
 * `board` là thế cờ TRƯỚC khi đi.
 */
export function moveToVietnamese(board: Board, move: Move): string {
  const piece = board[move.from.r][move.from.c];
  if (!piece) throw new Error('Không có quân ở ô xuất phát');
  const { side, type } = piece;
  const name = PIECE_NAME_VI[type];
  const fromFile = fileNumber(side, move.from.c);
  const toFile = fileNumber(side, move.to.c);

  // Các quân cùng loại, cùng bên, cùng cột -> phân biệt bằng trước/sau.
  const sameFile: number[] = [];
  for (let r = 0; r < board.length; r++) {
    const p = board[r][move.from.c];
    if (p && p.side === side && p.type === type) sameFile.push(r);
  }
  // "trước" = gần phía đối phương hơn.
  sameFile.sort((a, b) => (side === 'r' ? a - b : b - a));

  let subject: string;
  if (sameFile.length > 1) {
    const q = positionQualifier(sameFile.indexOf(move.from.r), sameFile.length);
    subject = `${name} ${q}`;
    // Trường hợp hiếm: có nhiều cột cùng chứa >= 2 tốt -> ghi thêm cột.
    if (type === 'P') {
      let filesWithMany = 0;
      for (let c = 0; c < board[0].length; c++) {
        let n = 0;
        for (let r = 0; r < board.length; r++) {
          const p = board[r][c];
          if (p && p.side === side && p.type === 'P') n++;
        }
        if (n > 1) filesWithMany++;
      }
      if (filesWithMany > 1) subject += ` ${fromFile}`;
    }
  } else {
    subject = `${name} ${fromFile}`;
  }

  const dr = move.to.r - move.from.r;
  if (dr === 0) return `${subject} bình ${toFile}`;

  const isForward = side === 'r' ? dr < 0 : dr > 0;
  const action = isForward ? 'tấn' : 'thoái';
  const amount = DIAGONAL_MOVERS.includes(type) ? toFile : Math.abs(dr);
  return `${subject} ${action} ${amount}`;
}
