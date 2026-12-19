import { Suspense, lazy } from 'react';
import { BoardProps, BoardView } from './BoardView';
import { ViewToggle, use3D, useImmersive } from './view3d';

// Three.js khá nặng nên chỉ tải khi người chơi bật 3D.
const Board3D = lazy(() => import('./Board3D'));

/** Bàn cờ tướng có nút chuyển 2D / 3D (lựa chọn được nhớ trong trình duyệt). */
export function XiangqiBoard(props: BoardProps) {
  const [is3D, set3D] = use3D();
  useImmersive(is3D);
  return (
    <div className={`board board-holder${is3D ? ' is-3d' : ''}`}>
      {is3D ? (
        <Suspense fallback={<BoardView {...props} interactive={false} />}>
          <Board3D {...props} />
        </Suspense>
      ) : (
        <BoardView {...props} />
      )}
      <ViewToggle is3D={is3D} onChange={set3D} />
    </div>
  );
}
