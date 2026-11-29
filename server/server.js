import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import env from './config/env.js';
import { createApp } from './app.js';
import errorHandler from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

async function startServer() {
  const app = createApp();
  const httpServer = http.createServer(app);

  if (env.NODE_ENV === 'production') {
    const distDir = path.join(rootDir, 'dist');
    app.use(express.static(distDir));

    // Express 5 compatible catch-all route for client-side React Router paths
    app.get('/{*splat}', (req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.join(rootDir, 'vite.config.js'),
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Central error middleware must be registered last
  app.use(errorHandler);

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      `ChatBuddy server running in ${env.NODE_ENV} mode on http://localhost:${env.PORT}`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start ChatBuddy server:', err.message);
  process.exit(1);
});
