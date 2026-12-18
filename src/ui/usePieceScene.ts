import { useEffect, useRef } from 'react';
import type { PieceScene, PieceView } from './three/pieceScene';

/** Gắn một cảnh 3D có quân vào thẻ div và cập nhật nó sau mỗi lần vẽ React. */
export function usePieceScene<P>(create: (el: HTMLElement) => PieceScene<P>, view: PieceView<P>, onSquare: (sq: { r: number; c: number }) => void) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<PieceScene<P> | null>(null);
  const click = useRef(onSquare);
  click.current = onSquare;

  useEffect(() => {
    const s = create(host.current!);
    s.onSquare = (sq) => click.current(sq);
    scene.current = s;
    return () => {
      s.dispose();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    scene.current?.update(view);
  });
  return host;
}
