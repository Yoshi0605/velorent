import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bootstrapHandler from './api/bootstrap.ts';
import authHandler from './api/auth.ts';
import profileHandler from './api/profile.ts';
import vehiclesHandler from './api/vehicles.ts';
import reservationsHandler from './api/reservations.ts';
import paymentsHandler from './api/payments.ts';
import feedbacksHandler from './api/feedbacks.ts';
import customersHandler from './api/customers.ts';
import notificationsHandler from './api/notifications.ts';
import adminResetHandler from './api/admin-reset.ts';
import veloBotHandler from './api/velobot.ts';
import { isTiDBConfigured, ensureSchema } from './server/db.ts';
import type { UnifiedReq, UnifiedRes } from './server/httpAdapter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function wrapHandler(
  fn: (req: UnifiedReq, res: UnifiedRes) => Promise<void>,
): (req: Request, res: Response) => Promise<void> {
  return async (req: Request, res: Response) => {
    await fn(req as unknown as UnifiedReq, res as unknown as UnifiedRes);
  };
}

async function startServer() {
  await ensureSchema();

  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/bootstrap', wrapHandler(bootstrapHandler));
  app.post('/api/auth', wrapHandler(authHandler));
  app.all('/api/profile', wrapHandler(profileHandler));
  app.all('/api/vehicles', wrapHandler(vehiclesHandler));
  app.all('/api/reservations', wrapHandler(reservationsHandler));
  app.all('/api/payments', wrapHandler(paymentsHandler));
  app.post('/api/feedbacks', wrapHandler(feedbacksHandler));
  app.patch('/api/customers', wrapHandler(customersHandler));
  app.patch('/api/notifications', wrapHandler(notificationsHandler));
  app.post('/api/admin-reset', wrapHandler(adminResetHandler));
  app.post('/api/velobot', async (req, res) => {
    await veloBotHandler(req, res);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    const backendLabel = isTiDBConfigured() ? 'TiDB Cloud' : 'SQLite local store';
    console.log(`VeloRent server listening on http://0.0.0.0:${port} (${backendLabel})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VeloRent server:', err);
  process.exit(1);
});
