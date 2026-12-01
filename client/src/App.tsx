import { lazy, Suspense, useEffect, useState } from 'react';
import PlayerApp from './PlayerApp';

const BoardScreen = lazy(() => import('./BoardScreen'));
const HostScreen = lazy(() => import('./HostScreen'));

type Route = 'player' | 'board' | 'host';

/**
 * /board and /host are real paths on the server. The single-file demo (GitHub Pages) cannot
 * serve extra paths, so #/board, #/host and ?view=board also work.
 */
function currentRoute(): Route {
  const path = location.pathname.replace(/\/+$/, '');
  const hash = location.hash.replace(/^#\/?/, '');
  const view = new URLSearchParams(location.search).get('view');
  const pick = (s: string): Route | null => (s === 'board' || s.endsWith('/board') ? 'board' : s === 'host' || s.endsWith('/host') ? 'host' : null);
  return pick(hash) ?? pick(view ?? '') ?? pick(path) ?? 'player';
}

export default function App() {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const on = () => setRoute(currentRoute());
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  if (route === 'board')
    return (
      <Suspense fallback={null}>
        <BoardScreen />
      </Suspense>
    );
  if (route === 'host')
    return (
      <Suspense fallback={null}>
        <HostScreen />
      </Suspense>
    );
  return <PlayerApp />;
}
