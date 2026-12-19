import { useEffect, useRef } from 'react';
import type { PieceScene, PieceView } from './three/pieceScene';
import { Quality, useQuality } from './view3d';

/** Gắn một cảnh 3D có quân vào thẻ div và cập nhật nó sau mỗi lần vẽ React; đổi mức đồ họa thì dựng lại. */
export function usePieceScene<P>(
  create: (el: HTMLElement, q: Quality) => PieceScene<P>,
  view: PieceView<P>,
  onSquare: (sq: { r: number; c: number }) => void,
  drag: { onSelect?: (sq: { r: number; c: number }) => void; onDrop?: (from: { r: number; c: number }, to: { r: number; c: number }) => void } = {},
) {
  const [quality] = useQuality();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<PieceScene<P> | null>(null);
  const click = useRef(onSquare);
  click.current = onSquare;
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const latest = useRef(view);
  latest.current = view;

  useEffect(() => {
    const s = create(host.current!, quality);
    s.onSquare = (sq) => click.current(sq);
    s.onSelect = (sq) => dragRef.current.onSelect?.(sq);
    s.onDrop = (from, to) => dragRef.current.onDrop?.(from, to);
    scene.current = s;
    s.update(latest.current);
    return () => {
      s.dispose();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

  useEffect(() => {
    scene.current?.update(view);
  });
  return host;
}
