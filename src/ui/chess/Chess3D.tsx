import { ChessPiece, findKing } from '../../chess/engine';
import { useTrackedPieces } from '../boardCommon';
import { createChessScene } from '../three/chessScene';
import { usePieceScene } from '../usePieceScene';
import type { ChessBoardProps } from './ChessBoardView';

/** Bàn cờ vua 3D: cùng đầu vào như bản 2D (ChessBoardView). */
export default function Chess3D(props: ChessBoardProps) {
  const { board, flipped, selected, targets, lastMove, checkColor, interactive, onSquareClick, canDrag, onSelect, onDrop } = props;
  const placed = useTrackedPieces<ChessPiece>(board, (p) => p.color + p.type);
  const host = usePieceScene(
    createChessScene,
    { placed, board, flipped, selected: interactive ? selected : null, targets, lastMove, checkKing: checkColor ? findKing(board, checkColor) : null, interactive, canDrag },
    onSquareClick,
    { onSelect, onDrop },
  );
  return <div ref={host} className="board3d chess3d" role="img" aria-label="Bàn cờ vua 3D" />;
}
