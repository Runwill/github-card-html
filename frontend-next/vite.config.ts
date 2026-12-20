import { fileURLToPath } from 'node:url';
import { defineConfig, type Connect } from 'vite';
import sirv from 'sirv';
import react from '@vitejs/plugin-react';

// Match the deployed /next/ and production URLs on the same origin, including shared session storage.
function mountProduction({ middlewares }: { middlewares: Connect.Server }) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const serve = sirv(root, { dev: true, extensions: [] });
  middlewares.use((req, res, next) => {
    const path = req.url?.split('?')[0] ?? '';
    if (!/^\/(?:index\.html$|login\.html$|token_detail\.html$|(?:base|editor|Foundation-Sites-CSS|function|game|i18n|pages|partials|source|style)\/)/.test(path)) return next();
    if (/\.\.|\\|%(?:2e|2f|5c|25)/i.test(path)) return next();
    serve(req, res, next);
  });
}

export default defineConfig({
  base: '/next/',
  plugins: [react(), {
    name: 'production-pages',
    configureServer: mountProduction,
    configurePreviewServer: mountProduction,
  }],
  publicDir: false,
  server: {
    host: '127.0.0.1',
    port: 5500,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 5500,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
