require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');

if (!process.env.JWT_SECRET) {
  console.error('[jobjob-api] FATAL: JWT_SECRET is not set. Copy .env.example to .env.');
  process.exit(1);
}

const { pool } = require('./src/db');
const { rateLimitKey } = require('./src/middleware/auth');
const { isBusy, sendBusy, turnAwayWhenFull } = require('./src/utils/busy');
const { saveViews } = require('./src/utils/views');

const authRoutes = require('./src/routes/auth');
const socialRoutes = require('./src/routes/social');
const passwordRoutes = require('./src/routes/passwords');
const messageRoutes = require('./src/routes/messages');
const inviteRoutes = require('./src/routes/invites');
const interviewRoutes = require('./src/routes/interviews');
const blockRoutes = require('./src/routes/blocks');
const reportRoutes = require('./src/routes/reports');
const pushRoutes = require('./src/routes/push');
const adsRoutes = require('./src/routes/ads');
const adminRoutes = require('./src/routes/admin');
const placeRoutes = require('./src/routes/places');
const categoryRoutes = require('./src/routes/categories');
const cvRoutes = require('./src/routes/cvs');
const { router: jobRoutes } = require('./src/routes/jobs');
const employerRoutes = require('./src/routes/employer');

const app = express();
app.set('trust proxy', 1);

// Images are served cross-origin to the mobile app, so CORP must stay permissive.
app.use(helmet({ crossOriginResourcePolicy: false }));

const origins = (process.env.CORS_ORIGIN || '*').split(',').map((o) => o.trim());
app.use(cors({ origin: origins.includes('*') ? true : origins }));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// ---------- static: banner creatives + admin console ----------
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express.static(uploadDir, { maxAge: '7d' }));

// Admin back office (static SPA, hash-routed)
app.use('/admin', express.static(path.join(__dirname, 'public', 'admin')));
app.get('/admin', (_req, res) =>
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'))
);

// ---------- rate limits ----------
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in a few minutes.' },
});
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in a few minutes.' },
});
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  keyGenerator: rateLimitKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'That was a lot at once. Wait a minute, then try again.' },
});

app.use('/api', apiLimiter);
app.use('/api', turnAwayWhenFull(pool));
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', resetLimiter);
app.use('/api/auth/reset-password', resetLimiter);

// ---------- health ----------
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'jobjob-api', db: 'up', time: new Date().toISOString() });
  } catch {
    res.status(503).json({ ok: false, db: 'down' });
  }
});

// ---------- routes ----------
app.use('/api/auth', authRoutes);
app.use('/api/auth', socialRoutes); // google / apple sign-in
app.use('/api/auth', passwordRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/invites', inviteRoutes);
app.use('/api/interviews', interviewRoutes);
app.use('/api/blocks', blockRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/push-tokens', pushRoutes);
app.use('/api/ads', adsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/places', placeRoutes);
app.use('/api/cv', cvRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/employer', employerRoutes);

// ---------- 404 + error handler ----------
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Banner image must be under 4 MB.' });
  }
  if (err?.message?.startsWith('Banner must be')) {
    return res.status(415).json({ error: err.message });
  }
  if (isBusy(err)) {
    console.error('[jobjob-api] busy:', err.message);
    return sendBusy(res);
  }
  console.error('[jobjob-api]', err);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const PORT = process.env.PORT || 4000;
const server = app.listen(PORT, () => console.log(`JOBJOB API listening on :${PORT}`));

const shutdown = (signal) => () => {
  console.log(`[jobjob-api] ${signal} received, shutting down.`);
  server.close(() => saveViews().then(() => pool.end()).then(() => process.exit(0)));
};
process.on('SIGTERM', shutdown('SIGTERM'));
process.on('SIGINT', shutdown('SIGINT'));

module.exports = app;
