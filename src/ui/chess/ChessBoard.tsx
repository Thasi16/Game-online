import { Suspense, lazy } from 'react';
import { ViewToggle, use3D, useImmersive } from '../view3d';
import { ChessBoardProps, ChessBoardView } from './ChessBoardView';

const Chess3D = lazy(() => import('./Chess3D'));

/** Bàn cờ vua có nút chuyển 2D / 3D (dùng chung lựa chọn với cờ tướng). */
export function ChessBoard(props: ChessBoardProps) {
  const [is3D, set3D] = use3D();
  useImmersive(is3D);
  return (
    <div className={`board board-holder${is3D ? ' is-3d' : ''}`}>
      {is3D ? (
        <Suspense fallback={<ChessBoardView {...props} interactive={false} />}>
          <Chess3D {...props} />
        </Suspense>
      ) : (
        <ChessBoardView {...props} />
      )}
      <ViewToggle is3D={is3D} onChange={set3D} />
    </div>
  );
}
