import { materialRequests } from './routes/material-requests.js';
import { team } from './routes/team.js';
import 'dotenv/config';
import express from 'express';
import { randomUUID } from 'node:crypto';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { db } from './repositories/db.js';
import { openapi } from './openapi.js';
import { auth } from './routes/auth.js';
import { insights } from './routes/insights.js';
import { administration } from './routes/administration.js';
import { lists } from './routes/lists.js';
import { catalog } from './routes/catalog.js';
import { authenticate } from './middlewares/auth.js';
import { errorHandler } from './middlewares/errors.js';
import { AppError } from './utils/stock.js';
import { persistentRateLimit } from './middlewares/persistent-rate-limit.js';
import { travelCautions } from './routes/travel-cautions.js';
import { inventoryCounts } from './routes/inventory-counts.js';
export const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  const requestId = randomUUID();
  const startedAt = performance.now();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  res.on('finish', () => {
    console.log(JSON.stringify({
      level: res.statusCode >= 500 ? 'error' : 'info',
      event: 'http_request',
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - startedAt),
    }));
  });
  next();
});
// Vercel supplies the client address through its trusted reverse proxy.
if (process.env.VERCEL === '1') app.set('trust proxy', 1);

function getAllowedOrigins() {
  const configuredOrigins = [process.env.FRONTEND_URL, process.env.FRONTEND_URLS]
    .filter(Boolean)
    .flatMap((value) => value!.split(','))
    .map((value) => value.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0)
    throw new Error('Configure FRONTEND_URL ou FRONTEND_URLS com a origem pública do frontend.');

  const origins = configuredOrigins.length ? configuredOrigins : ['http://localhost:5173'];
  return new Set(
    origins.map((origin) => {
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        throw new Error(`Origem de frontend inválida: ${origin}`);
      }
      if (
        parsed.origin !== origin.replace(/\/$/, '') ||
        (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:')
      )
        throw new Error(
          `Configure apenas origens válidas${process.env.NODE_ENV === 'production' ? ' HTTPS' : ''} em FRONTEND_URL(S): ${origin}`,
        );
      return parsed.origin;
    }),
  );
}

const allowedOrigins = getAllowedOrigins();
const isAllowedOrigin = (origin: string) => {
  if (allowedOrigins.has(origin)) return true;
  if (process.env.NODE_ENV === 'production') return false;
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
};
app.use('/api', (req, _res, next) => {
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  const cookieAuth = req.headers.cookie?.split(';').some((part) => part.trim().startsWith('nucleo-'));
  const origin = req.header('Origin');
  if (unsafe && cookieAuth && (!origin || !isAllowedOrigin(origin)))
    return next(new AppError(403, 'Origem da requisiÃ§Ã£o nÃ£o permitida.'));
  next();
});
app.use(
  helmet(),
  cors({
    origin: (origin, callback) => callback(null, !origin || isAllowedOrigin(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Access-Area'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  }),
  express.json({ limit: '100kb' }),
);
app.use(
  '/api',
  (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  },
  persistentRateLimit({
    key: (req) => `api-ip:${req.ip}`,
    windowMs: 60 * 1000,
    limit: 300,
    message: 'Muitas requisicoes. Aguarde um minuto e tente novamente.',
  }),
);
app.get('/api/health', async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ status: 'ok' });
});
app.get('/api/openapi.json', (_req, res) => res.json(openapi));
app.use(
  '/api/docs',
  helmet({
    contentSecurityPolicy: {
      directives: {
        'script-src': ["'self'", "'unsafe-inline'"],
        'style-src': ["'self'", "'unsafe-inline'"],
      },
    },
  }),
  swaggerUi.serve,
  swaggerUi.setup(openapi),
);
app.use('/api/auth', auth);
app.use('/api', authenticate, materialRequests, team, travelCautions, inventoryCounts, insights, administration, lists, catalog);
app.use((_req, _res, next) => next(new AppError(404, 'Rota não encontrada.')));
app.use(errorHandler);
