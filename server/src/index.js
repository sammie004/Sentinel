import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import passport from './oauth.js';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './routes/auth.js';
import orgRoutes from './routes/orgs.js';
import vaultRoutes from './routes/vault.js';
import inviteRoutes from './routes/invites.js';
import notificationRoutes from './routes/notifications.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const port = process.env.PORT || 4000;
const origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const allowedOrigins = new Set([origin, 'http://localhost:5173', 'http://127.0.0.1:5173']);

app.use(cors({
  origin(originHeader, cb) {
    // allow requests with no origin (curl/server-side) and browser extensions
    if (!originHeader) return cb(null, true);
    if (allowedOrigins.has(originHeader)) return cb(null, true);
    if (originHeader.startsWith('chrome-extension://') || originHeader.startsWith('moz-extension://')) return cb(null, true);
    return cb(null, false);
  },
  credentials: true,
}));
app.use(express.json());
app.use(passport.initialize());

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'Sentinel Vault API' }));

app.use('/api/auth', authRoutes);
app.use('/api/orgs', orgRoutes);
app.use('/api/vault', vaultRoutes);
app.use('/api/invites', inviteRoutes);
app.use('/api/orgs', notificationRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(port, () => {
  console.log(`Sentinel Vault API listening on http://localhost:${port}`);
});
