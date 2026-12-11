import { Router } from 'express';
import { login, portalLogin } from '../controllers/auth.js';
import { recovery } from './recovery.js';
import { persistentRateLimit } from '../middlewares/persistent-rate-limit.js';
export const auth = Router();
auth.post(
  ['/login', '/portal/login'],
  persistentRateLimit({
    key: (req) => `login-ip:${req.ip}`,
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: 'Muitas tentativas de acesso. Aguarde 15 minutos.',
  }),
  persistentRateLimit({
    key: (req) => `login-account:${typeof req.body?.login === 'string' ? req.body.login.trim().toLowerCase() : ''}`,
    windowMs: 15 * 60 * 1000,
    limit: 20,
    message: 'Muitas tentativas para esta conta. Aguarde 15 minutos.',
  }),
  (req, res) => (req.path === '/portal/login' ? portalLogin(req, res) : login(req, res)),
);
auth.use(recovery);
