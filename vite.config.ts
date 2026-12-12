import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';

// The scroll story is the static homepage. Workspace deep links load the React app.
function servePages(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    if (path === '/' && url.searchParams.has('account')) {
      res.writeHead(302, { Location: '/login' + url.search }).end();
      return;
    }
    if (path === '/') req.url = '/index.html';
    if (/^\/login\/?$/.test(path)) req.url = '/login.html';
    if (/^\/(workspace|assistant|team|spending-policy|activity|saved-notes|connections|projects|requests)(\/|$)/.test(path)) {
      req.url = '/app.html';
    }
    next();
  });
}

export default defineConfig({
  plugins: [react(), {
    name: 'koaspend-page-routes',
    configureServer: servePages,
    configurePreviewServer: servePages,
  }],
  server: { host: '127.0.0.1' },
  build: { outDir: 'dist', rolldownOptions: { input: 'app.html' } },
});
