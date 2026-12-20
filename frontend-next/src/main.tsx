import '@fontsource-variable/noto-sans-sc';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { adoptQueryApiBase } from './lib/api';
import { router } from './router';
import './styles/index.css';

adoptQueryApiBase();

const container = document.getElementById('root');
if (!container) throw new Error('Root container missing');

createRoot(container).render(
  <PreferencesProvider>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </PreferencesProvider>,
);
