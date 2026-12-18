/**
 * Phần dùng chung cho các bàn cờ SVG (cờ tướng, cờ vua): theo dõi quân để có hiệu ứng trượt,
 * và xử lý bấm / kéo thả bằng chuột hoặc ngón tay.
 */
import { PointerEvent as ReactPointerEvent, RefObject, useRef, useState } from 'react';

export interface Sq {
  r: number;
  c: number;
}

const eq = (a: Sq, b: Sq) => a.r === b.r && a.c === b.c;

export interface Placed<P> {
  id: number;
  piece: P;
  r: number;
  c: number;
}

/**
 * Gán cho mỗi quân một số id cố định giữa các lần vẽ, để quân di chuyển thì
 * phần tử SVG cũ được dời đi (có hiệu ứng trượt) thay vì vẽ quân mới.
 * Quân ở nguyên ô giữ id; quân mới xuất hiện được ghép với quân cùng loại vừa biến mất.
 */
function trackPieces<P>(prev: Placed<P>[], board: (P | null)[][], kind: (p: P) => string, nextId: { n: number }): Placed<P>[] {
  const cols = board[0]?.length ?? 0;
  const prevAt = new Map(prev.map((p) => [p.r * cols + p.c, p]));
  const out: Placed<P>[] = [];
  const unmatched: Sq[] = [];
  const used = new Set<number>();
  board.forEach((row, r) =>
    row.forEach((piece, c) => {
      if (!piece) return;
      const old = prevAt.get(r * cols + c);
      if (old && kind(old.piece) === kind(piece)) {
        out.push({ id: old.id, piece, r, c });
        used.add(old.id);
      } else unmatched.push({ r, c });
    }),
  );
  const gone = prev.filter((p) => !used.has(p.id));
  for (const { r, c } of unmatched) {
    const piece = board[r][c]!;
    let best = -1;
    let bestDist = Infinity;
    gone.forEach((g, i) => {
      if (kind(g.piece) !== kind(piece)) return;
      const d = Math.abs(g.r - r) + Math.abs(g.c - c);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    const id = best >= 0 ? gone.splice(best, 1)[0].id : nextId.n++;
    out.push({ id, piece, r, c });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** Danh sách quân có id ổn định, tính lại mỗi khi bàn cờ đổi. */
export function useTrackedPieces<P>(board: (P | null)[][], kind: (p: P) => string): Placed<P>[] {
  const tracked = useRef<{ board: unknown; placed: Placed<P>[]; next: { n: number } }>({ board: null, placed: [], next: { n: 1 } });
  if (tracked.current.board !== board) {
    tracked.current.placed = trackPieces(tracked.current.placed, board, kind, tracked.current.next);
    tracked.current.board = board;
  }
  return tracked.current.placed;
}

/** Kéo quá bao nhiêu đơn vị (toạ độ bàn cờ) thì tính là kéo thả chứ không phải bấm. */
const DRAG_THRESHOLD = 8;

export interface Drag {
  from: Sq;
  /** Bấm vào quân kéo được; false = chỉ là bấm vào ô. */
  draggable: boolean;
  pointerId: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  active: boolean;
}

export interface DragOptions {
  svgRef: RefObject<SVGSVGElement | null>;
  /** Toạ độ trong SVG -> ô cờ (null nếu ngoài bàn). */
  squareAt: (x: number, y: number) => Sq | null;
  interactive: boolean;
  onSquareClick: (sq: Sq) => void;
  canDrag?: (sq: Sq) => boolean;
  onSelect?: (sq: Sq) => void;
  onDrop?: (from: Sq, to: Sq) => void;
}

/** Bấm chọn / kéo thả quân trên bàn cờ SVG. Trả về quân đang kéo (nếu có) và các hàm xử lý sự kiện. */
export function useBoardDrag(o: DragOptions) {
  const [drag, setDrag] = useState<Drag | null>(null);

  function toSvg(e: { clientX: number; clientY: number }): { x: number; y: number } | null {
    const svg = o.svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }

  const handlers = {
    onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
      if (!o.interactive || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const p = toSvg(e);
      const sq = p && o.squareAt(p.x, p.y);
      if (!p || !sq) return;
      const draggable = !!o.canDrag?.(sq);
      // Chỉ giữ con trỏ khi bấm vào quân kéo được; ô khác vẫn cuộn trang bình thường trên điện thoại.
      if (draggable) e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ from: sq, draggable, pointerId: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, active: false });
    },
    onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
      if (!drag || !drag.draggable || e.pointerId !== drag.pointerId) return;
      const p = toSvg(e);
      if (!p) return;
      const active = drag.active || Math.hypot(p.x - drag.x0, p.y - drag.y0) > DRAG_THRESHOLD;
      if (active && !drag.active) o.onSelect?.(drag.from);
      setDrag({ ...drag, x: p.x, y: p.y, active });
    },
    onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      setDrag(null);
      const p = toSvg(e);
      const sq = p && o.squareAt(p.x, p.y);
      if (!drag.active) {
        // Một cú bấm bình thường (bấm chọn quân, bấm ô đến).
        if (sq && eq(sq, drag.from)) o.onSquareClick(sq);
        return;
      }
      if (sq && !eq(sq, drag.from)) o.onDrop?.(drag.from, sq);
    },
    onPointerCancel() {
      setDrag(null);
    },
  };

  const dragging = drag?.active ? drag : null;
  return { dragging, handlers };
}

/** Sắp quân đang kéo xuống cuối để được vẽ nằm trên các quân khác. */
export function draggedLast<P>(placed: Placed<P>[], dragging: Drag | null): Placed<P>[] {
  if (!dragging) return placed;
  const isD = (p: Placed<P>) => Number(p.r === dragging.from.r && p.c === dragging.from.c);
  return [...placed].sort((a, b) => isD(a) - isD(b));
}

/** Cho một ô bàn cờ nhận phím Tab, Enter/Space (dùng bàn phím hoặc trình đọc màn hình). */
export function keyProps(activate: () => void, label: string) {
  return {
    tabIndex: 0,
    role: 'button',
    'aria-label': label,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    },
  };
}
