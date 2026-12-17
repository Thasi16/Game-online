import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { Home } from './ui/Home';
import { Route, currentRoute } from './ui/nav';
import './ui/styles.css';

// Phần online (Firebase) chỉ tải khi vào phòng.
const OnlineRoom = lazy(() => import('./ui/OnlineRoom'));

function Root() {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const on = () => setRoute(currentRoute());
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  if (route.page === 'local') return <App />;
  if (route.page === 'room')
    return (
      <Suspense fallback={<div className="app">Đang tải…</div>}>
        <OnlineRoom key={route.code} code={route.code} />
      </Suspense>
    );
  return <Home />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
