import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { GamePicker, Home } from './ui/Home';
import { Route, currentRoute, isCardGame } from './ui/nav';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/800.css';
import './ui/styles.css';

// Phần online (Firebase) chỉ tải khi vào phòng; cờ vua chỉ tải khi chọn cờ vua.
const OnlineRoom = lazy(() => import('./ui/OnlineRoom'));
const CardLocal = lazy(() => import('./ui/cards/CardLocal'));
const CardHome = lazy(() => import('./ui/cards/CardHome'));
const ChessApp = lazy(() => import('./ui/chess/ChessApp').then((m) => ({ default: m.ChessApp })));

const TITLE = { xiangqi: 'Cờ Tướng Online', chess: 'Cờ Vua Online', poker: 'Poker Online', blackjack: 'Blackjack Online', sam: 'Sâm Lốc Online' };

function Root() {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const on = () => setRoute(currentRoute());
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  useEffect(() => {
    if (route.page === 'room') return; // phòng tự đặt tiêu đề (có mã phòng)
    document.title = route.page === 'lobby' || route.page === 'local' ? TITLE[route.game] : 'Chơi cờ và bài online';
  }, [route]);
  const loading = <div className="app loading">Đang tải…</div>;
  if ((route.page === 'local' || route.page === 'lobby') && isCardGame(route.game))
    return (
      <Suspense fallback={loading}>
        {route.page === 'local' ? <CardLocal key={route.game} kind={route.game} /> : <CardHome key={route.game} kind={route.game} />}
      </Suspense>
    );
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
  if (route.page === 'lobby') return <Home key={route.game} game={route.game as 'xiangqi' | 'chess'} />;
  return <GamePicker />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
