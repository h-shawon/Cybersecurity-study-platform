import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';

import env from './config/env.js';
import { connectDB } from './config/db.js';
import apiRoutes from './routes/index.js';
import { notFound, errorHandler } from './middleware/error.js';
import ModuleModel from './models/Module.js';
import { ingestAll, CONTENT_MEDIA_PREFIX } from './ingest/ingestAll.js';
import Progress from './models/Progress.js';
import { migrateUsers } from './models/User.js';

const app = express();

app.use(
  cors({
    origin: env.clientOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// Serve module images straight from the READ-ONLY mounted Modules folder.
// e.g. GET /media/Job Role .../AI Red Teamer/01 - Fundamentals of AI/images/module-77-001.png
// Images of extra courses (CONTENT_ROOT, also read-only) live under /media/_content/.
app.use(
  `/media/${CONTENT_MEDIA_PREFIX}`,
  express.static(env.contentRoot, { fallthrough: false, index: false, dotfiles: 'ignore', maxAge: '7d' })
);
app.use(
  '/media',
  express.static(env.modulesRoot, {
    fallthrough: false,
    index: false,
    dotfiles: 'ignore',
    maxAge: '7d',
  })
);

app.use('/api', apiRoutes);

app.use(notFound);
app.use(errorHandler);

async function start() {
  await connectDB();

  try {
    await migrateUsers();
  } catch (err) {
    console.error('[startup] user migration failed (continuing):', err.message);
  }

  // Idempotent first-run ingest: on an empty database, ingest the ENTIRE
  // library (all categories + all learning paths) so the whole site is built
  // in one boot. If content already exists, skip (re-ingest: npm run ingest:all).
  try {
    const moduleCount = await ModuleModel.estimatedDocumentCount();
    if (moduleCount === 0) {
      console.log('[startup] empty database — ingesting the full library (all paths + categories)…');
      await ingestAll();
    } else {
      console.log(`[startup] content present (${moduleCount} module instances) — skipping ingest`);
    }
  } catch (err) {
    console.error('[startup] ingest check failed (continuing to serve):', err.message);
  }

  // Progress is unique per (user, module, scope). Drop the old (user, module)
  // unique index from earlier versions so path-reset copies can be stored.
  try {
    await Progress.syncIndexes();
  } catch (err) {
    console.error('[startup] progress index sync failed:', err.message);
  }

  // Completion means "all sections finished". Upgrade older records that were
  // fully read but not yet marked completed (idempotent).
  try {
    const r = await Progress.updateMany(
      { read: true, completed: { $ne: true } },
      { $set: { completed: true, completedAt: new Date() } }
    );
    if (r.modifiedCount) console.log(`[startup] marked ${r.modifiedCount} fully-read module(s) as completed`);
  } catch (err) {
    console.error('[startup] completion migration failed:', err.message);
  }

  app.listen(env.port, () => {
    console.log(`[api] listening on :${env.port} (origin allowed: ${env.clientOrigin})`);
  });
}

start().catch((err) => {
  console.error('[api] fatal startup error:', err);
  process.exit(1);
});
