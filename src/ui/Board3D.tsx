import { useEffect, useRef } from 'react';
import { Piece, findKing } from '../engine';
import { useTrackedPieces } from './boardCommon';
import type { BoardProps } from './BoardView';
import { XiangqiScene } from './three/xiangqiScene';

/** Bàn cờ tướng 3D: cùng đầu vào như bản 2D (BoardView), chỉ khác cách vẽ. */
export default function Board3D(props: BoardProps) {
  const { board, flipped, selected, targets, lastMove, checkSide, interactive, onSquareClick, canDrag } = props;
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<XiangqiScene | null>(null);
  const placed = useTrackedPieces<Piece>(board, (p) => p.side + p.type);
  const click = useRef(onSquareClick);
  click.current = onSquareClick;

  useEffect(() => {
    const s = new XiangqiScene(host.current!);
    s.onSquare = (sq) => click.current(sq);
    scene.current = s;
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.update({
      placed,
      board,
      flipped,
      selected: interactive ? selected : null,
      targets,
      lastMove,
      checkKing: checkSide ? findKing(board, checkSide) : null,
      interactive,
      canDrag,
    });
  });

  return <div ref={host} className="board3d" role="img" aria-label="Bàn cờ tướng 3D" />;
}
