import { Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';

const LEGACY_PANEL_ROUTES: Record<string, string> = {
  panel_term: '/rules',
  panel_skill: '/skills',
  panel_card: '/cards',
  panel_character: '/roster',
  panel_draft: '/draft',
  panel_permissions: '/permissions',
};

export function LegacyEntryRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const panel = params.get('openPanel');
  const mapped = panel ? LEGACY_PANEL_ROUTES[panel] : '/roster';
  const destination = !mapped ? '/index.html?' + params : null;

  useEffect(() => {
    if (destination) window.location.replace(destination);
  }, [destination]);

  if (destination) return null;
  params.delete('openPanel');
  return <Navigate to={{ pathname: mapped, search: panel === 'panel_permissions' ? params.toString() : '' }} replace />;
}
