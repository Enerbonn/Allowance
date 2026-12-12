import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';

function serveLandingPage(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, _res, next) => {
    if (req.url?.split('?')[0] === '/') req.url = '/story/index.html';
    next();
  });
}

export default defineConfig({
  plugins: [react(), {
    name: 'koa-landing-page',
    configureServer: serveLandingPage,
    configurePreviewServer: serveLandingPage,
  }],
  server: { host: '127.0.0.1' },
  build: { outDir: 'dist' },
});
