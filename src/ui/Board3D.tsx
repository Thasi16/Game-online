import { Piece, findKing } from '../engine';
import { useTrackedPieces } from './boardCommon';
import type { BoardProps } from './BoardView';
import { createXiangqiScene } from './three/xiangqiScene';
import { usePieceScene } from './usePieceScene';

/** Bàn cờ tướng 3D: cùng đầu vào như bản 2D (BoardView), chỉ khác cách vẽ. */
export default function Board3D(props: BoardProps) {
  const { board, flipped, selected, targets, lastMove, checkSide, interactive, onSquareClick, canDrag, onSelect, onDrop } = props;
  const placed = useTrackedPieces<Piece>(board, (p) => p.side + p.type);
  const host = usePieceScene(
    createXiangqiScene,
    { placed, board, flipped, selected: interactive ? selected : null, targets, lastMove, checkKing: checkSide ? findKing(board, checkSide) : null, interactive, canDrag },
    onSquareClick,
    { onSelect, onDrop },
  );
  return <div ref={host} className="board3d" role="img" aria-label="Bàn cờ tướng 3D" />;
}
