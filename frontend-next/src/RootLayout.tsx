import { useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ReliefOrigin, type Pose } from './components/Relief';
import { ScrollKeeper } from './components/ScrollKeeper';

export function RootLayout() {
  const origin = useRef<Pose | null>(null);
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    if (pathname !== '/roster') origin.current = null;
  }, [pathname]);
  return (
    <div className="app-root">
      <ScrollKeeper>
        <ReliefOrigin.Provider value={origin}><Outlet /></ReliefOrigin.Provider>
      </ScrollKeeper>
    </div>
  );
}
