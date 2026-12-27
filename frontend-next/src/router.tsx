import { createBrowserRouter } from 'react-router-dom';
import { LegacyEntryRedirect } from './components/LegacyEntryRedirect';
import { RequireAuth } from './components/RequireAuth';
import { DataProvider } from './context/DataContext';
import { RootLayout } from './RootLayout';
import { CardsPage } from './pages/CardsPage';
import { AccessPage } from './pages/AccessPage';
import { TokensPage } from './pages/TokensPage';
import { ManualPage } from './pages/ManualPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { Shell } from './pages/Shell';
import { SubjectsPage } from './pages/SubjectsPage';

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

// Start the shared camera as soon as navigation commits, before React mounts the long article.
function followManualRoute(page: HTMLDivElement) {
  return router.subscribe(({ location }) => {
    const path = location.pathname.replace(/\/$/, '').split('/').pop();
    if (path === 'skills' || path === 'rules') page.dataset.camera = path;
  });
}

const workspace = (
  <RequireAuth>
    <DataProvider>
      <Shell />
    </DataProvider>
  </RequireAuth>
);

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <LegacyEntryRedirect /> },
      { path: 'login', element: <AccessPage /> },
      {
        element: workspace,
        children: [
          { path: 'roster', element: <SubjectsPage /> },
          { path: 'tokens', element: <TokensPage /> },
          { path: 'tokens/:collection/:id', lazy: () => import('./pages/TokenDetailPage') },
          { path: 'rules', element: <ManualPage ref={followManualRoute} /> },
          { path: 'skills', element: <ManualPage ref={followManualRoute} skills /> },
          { path: 'cards', element: <CardsPage /> },
          { path: 'draft', lazy: () => import('./pages/DraftPage') },
          { path: 'permissions', lazy: () => import('./pages/PermissionsPage') },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
], { basename });
