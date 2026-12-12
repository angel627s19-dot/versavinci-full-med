import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { initDb } from './db/index.js';
import { UPLOADS_DIR } from './middleware/upload.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import catalogRoutes from './routes/catalog.js';
import partiesRoutes from './routes/parties.js';
import inventoryRoutes from './routes/inventory.js';
import purchasesRoutes from './routes/purchases.js';
import salesRoutes from './routes/sales.js';
import financeRoutes from './routes/finance.js';
import hrRoutes from './routes/hr.js';
import reportsRoutes from './routes/reports.js';
import systemRoutes from './routes/system.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function createApp() {
  await initDb();
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'medical-store-api', db: process.env.TURSO_DATABASE_URL ? 'turso' : 'sqlite' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/catalog', catalogRoutes);
  app.use('/api/parties', partiesRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/purchases', purchasesRoutes);
  app.use('/api/sales', salesRoutes);
  app.use('/api/finance', financeRoutes);
  app.use('/api/hr', hrRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/system', systemRoutes);

  // Serve built React frontend in production when dist exists
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.PORT || 5000);
  const app = await createApp();
  app.listen(PORT, () => {
    console.log(`Medical Store API listening on http://localhost:${PORT}`);
  });
}
