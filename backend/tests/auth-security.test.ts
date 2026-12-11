import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';

const { findUnique, portalSession } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  portalSession: vi.fn(),
}));
vi.mock('../src/repositories/db.js', () => ({
  db: { user: { findUnique }, portalSession: { findUnique: portalSession } },
}));
vi.mock('../src/utils/environment.js', () => ({
  jwtSecret: 'test-secret-at-least-thirty-two-characters',
}));
import { authenticate } from '../src/middlewares/auth.js';
beforeEach(() =>
  portalSession.mockResolvedValue({
    id: 'portal-session',
    userId: 'user',
    departmentId: null,
    expiresAt: new Date(Date.now() + 60000),
    revokedAt: null,
  }),
);

describe('Validação de sessões', () => {
  const secret = 'test-secret-at-least-thirty-two-characters';
  const app = express();
  app.get(['/protected', '/auth/me'], authenticate, (_req, res) => res.json({ ok: true }));
  app.use(
    (
      error: { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(error.status || 500).json({ message: 'Acesso negado' });
    },
  );
  beforeEach(() => {
    findUnique.mockReset();
    findUnique.mockResolvedValue({
      id: 'user',
      active: true,
      deletedAt: null,
      sessionVersion: 2,
      role: { name: 'ADMIN' },
    });
  });
  const access = (payload: object, signingSecret = secret) =>
    request(app)
      .get('/protected')
      .auth(jwt.sign(payload, signingSecret, { algorithm: 'HS256' }), { type: 'bearer' });

  it('aceita somente uma sessão válida e ativa', async () => {
    expect(
      (await access({ sub: 'user', version: 2, exp: Math.floor(Date.now() / 1000) + 60 })).status,
    ).toBe(200);
  });
  it('rejeita tokens sem expiração ou identificação antes de consultar o banco', async () => {
    for (const payload of [
      { sub: 'user', version: 2 },
      { version: 2, exp: 9999999999 },
      { sub: 'user', version: '2', exp: 9999999999 },
    ]) {
      expect((await access(payload)).status).toBe(401);
    }
    expect(findUnique).not.toHaveBeenCalled();
  });
  it('rejeita assinatura falsificada e token expirado', async () => {
    expect(
      (await access({ sub: 'user', version: 2, exp: 9999999999 }, 'attacker-secret')).status,
    ).toBe(401);
    expect((await access({ sub: 'user', version: 2, exp: 1 })).status).toBe(401);
    expect(findUnique).not.toHaveBeenCalled();
  });
  it('rejeita sessões revogadas e contas excluídas ou inativas', async () => {
    expect((await access({ sub: 'user', version: 1, exp: 9999999999 })).status).toBe(401);
    for (const state of [{ active: false }, { active: true, deletedAt: new Date() }]) {
      findUnique.mockResolvedValue({ ...state, sessionVersion: 2, role: { name: 'ADMIN' } });
      expect((await access({ sub: 'user', version: 2, exp: 9999999999 })).status).toBe(401);
    }
  });
});

describe('isolamento entre gestão e pedidos', () => {
  const secret = 'test-secret-at-least-thirty-two-characters';
  const app = express();
  app.get(['/auth/me', '/users'], authenticate, (_req, res) => res.json({ ok: true }));
  app.use(
    (
      error: { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => res.status(error.status || 500).json({ message: 'Acesso negado' }),
  );
  beforeEach(() =>
    findUnique.mockResolvedValue({
      id: 'user',
      active: true,
      deletedAt: null,
      sessionVersion: 2,
      role: { name: 'VIEWER' },
    }),
  );
  const access = (area: string | undefined, header: string, path = '/auth/me') =>
    request(app)
      .get(path)
      .set('X-Access-Area', header)
      .auth(
        jwt.sign(
          {
            sub: 'user',
            version: 2,
            exp: 9999999999,
            sid: 'portal-session',
            ...(area ? { area } : {}),
          },
          secret,
        ),
        { type: 'bearer' },
      );
  it('aceita a conta de coordenação somente na sessão do portal', async () =>
    expect((await access('portal', 'portal')).status).toBe(200));
  it('rejeita o token do portal na gestão', async () =>
    expect((await access('portal', 'management')).status).toBe(401));
  it('bloqueia rotas administrativas mesmo com um token válido do portal', async () =>
    expect((await access('portal', 'portal', '/users')).status).toBe(403));
  it('rejeita a conta de gestão no portal', async () => {
    findUnique.mockResolvedValue({
      id: 'user',
      active: true,
      sessionVersion: 2,
      role: { name: 'ADMIN' },
    });
    expect((await access('management', 'portal')).status).toBe(401);
    expect((await access('portal', 'portal')).status).toBe(401);
  });
  it('não reutiliza sessões antigas de Consulta como sessões de gestão', async () =>
    expect((await access(undefined, 'management')).status).toBe(401));
});

describe('revogação individual do portal', () => {
  const app = express();
  app.get('/auth/me', authenticate, (_req, res) => res.json({ ok: true }));
  app.use(
    (
      error: { status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => res.status(error.status || 500).json({ message: 'Acesso negado' }),
  );
  beforeEach(() =>
    findUnique.mockResolvedValue({
      id: 'user',
      active: true,
      sessionVersion: 2,
      role: { name: 'VIEWER' },
      sharedPortalAccess: true,
    }),
  );
  it.each([{ revokedAt: new Date() }, { expiresAt: new Date(0) }, { userId: 'other' }])(
    'bloqueia a sessão revogada, vencida ou de outra conta',
    async (override) => {
      portalSession.mockResolvedValue({
        id: 'portal-session',
        userId: 'user',
        expiresAt: new Date(Date.now() + 60000),
        revokedAt: null,
        ...override,
      });
      const token = jwt.sign(
        { sub: 'user', version: 2, area: 'portal', sid: 'portal-session', exp: 9999999999 },
        'test-secret-at-least-thirty-two-characters',
      );
      expect(
        (
          await request(app)
            .get('/auth/me')
            .set('X-Access-Area', 'portal')
            .auth(token, { type: 'bearer' })
        ).status,
      ).toBe(401);
    },
  );
});
