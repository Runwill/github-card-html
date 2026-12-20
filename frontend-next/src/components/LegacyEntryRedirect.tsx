import { Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';

const LEGACY_PANEL_ROUTES: Record<string, string> = {
  panel_term: '/rules',
  panel_character: '/roster',
  panel_tokens: '/tokens',
};

export function LegacyEntryRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const openPanel = params.get('openPanel');
  const mapped = openPanel ? LEGACY_PANEL_ROUTES[openPanel] : '/roster';
  const isKnown = !openPanel || Boolean(LEGACY_PANEL_ROUTES[openPanel]);

  useEffect(() => {
    if (isKnown) return;
    window.location.replace(`/index.html${location.search}`);
  }, [isKnown, location.search]);

  if (!isKnown) return null;
  return <Navigate to={mapped} replace />;
}
