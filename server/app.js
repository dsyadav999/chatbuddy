import express from 'express';
import notFound from './middleware/notFound.js';

// Build Express 5 application for health checks and SPA hosting
export function createApp() {
  const app = express();

  app.use(express.json({ limit: '1mb' }));

  // Public health check endpoint without exposing environment variables or secrets
  app.get('/api/health', (req, res) => {
    res.status(200).json({
      success: true,
      status: 'ok',
      backend: 'firebase',
    });
  });

  // Return JSON 404 for unknown API endpoints before SPA fallback
  app.use('/api', notFound);

  return app;
}
