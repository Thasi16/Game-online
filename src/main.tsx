import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { GamePicker, Home } from './ui/Home';
import { Route, currentRoute } from './ui/nav';
import './ui/styles.css';

// Phần online (Firebase) chỉ tải khi vào phòng; cờ vua chỉ tải khi chọn cờ vua.
const OnlineRoom = lazy(() => import('./ui/OnlineRoom'));
const ChessApp = lazy(() => import('./ui/chess/ChessApp').then((m) => ({ default: m.ChessApp })));

const TITLE = { xiangqi: 'Cờ Tướng Online', chess: 'Cờ Vua Online' };

function Root() {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const on = () => setRoute(currentRoute());
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  useEffect(() => {
    document.title = route.page === 'lobby' || route.page === 'local' ? TITLE[route.game] : 'Chơi cờ online';
  }, [route]);
  const loading = <div className="app">Đang tải…</div>;
  if (route.page === 'local')
    return route.game === 'chess' ? (
      <Suspense fallback={loading}>
        <ChessApp />
      </Suspense>
    ) : (
      <App />
    );
  if (route.page === 'room')
    return (
      <Suspense fallback={loading}>
        <OnlineRoom key={route.code} code={route.code} />
      </Suspense>
    );
  if (route.page === 'lobby') return <Home key={route.game} game={route.game} />;
  return <GamePicker />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
