import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  compare: vi.fn(),
  audit: vi.fn(),
  session: vi.fn(),
}));
vi.mock('../src/repositories/db.js', () => ({
  db: {
    user: { findFirst: mocks.find },
    auditLog: { create: mocks.audit },
    portalSession: { create: mocks.session },
  },
}));
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare, hashSync: () => 'dummy-hash' } }));
vi.mock('../src/utils/environment.js', () => ({
  jwtSecret: 'test-secret-at-least-thirty-two-characters',
}));
import { login, portalLogin } from '../src/controllers/auth.js';
import { errorHandler } from '../src/middlewares/errors.js';
const app = express();
app.use(express.json());
app.post('/auth/login', login);
app.post('/auth/portal/login', portalLogin);
app.use(errorHandler);
const user = {
  id: 'user',
  active: true,
  deletedAt: null,
  sessionVersion: 1,
  passwordHash: 'hash',
  role: { name: 'VIEWER' },
  name: 'Coordenação',
  email: 'coord@example.com',
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ id: 'portal-session' });
  mocks.find.mockResolvedValue(user);
  mocks.compare.mockResolvedValue(true);
});
const signIn = (path: string) =>
  request(app)
    .post(path)
    .send({ login: 'coord@example.com', password: 'senha-propria-coordenacao' });
describe('credenciais distintas por área', () => {
  it('emite sessão exclusiva do portal para conta da coordenação', async () => {
    const response = await signIn('/auth/portal/login');
    expect(response.status).toBe(200);
    expect(jwt.decode(response.body.token)).toMatchObject({ sub: 'user', area: 'portal' });
  });
  it('não permite entrar na gestão com a conta de pedidos', async () => {
    expect((await signIn('/auth/login')).status).toBe(403);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it.each(['ADMIN', 'MANAGER', 'OPERATOR'])(
    'não permite entrar nos pedidos com conta de gestão %s',
    async (role) => {
      mocks.find.mockResolvedValue({ ...user, role: { name: role } });
      expect((await signIn('/auth/portal/login')).status).toBe(403);
      expect(mocks.audit).not.toHaveBeenCalled();
    },
  );
  it('preserva o login de gestão com sessão própria', async () => {
    mocks.find.mockResolvedValue({ ...user, role: { name: 'ADMIN' } });
    const response = await signIn('/auth/login');
    expect(response.status).toBe(200);
    expect(jwt.decode(response.body.token)).toMatchObject({ area: 'management' });
  });
  it('continua exigindo a senha correta nas duas áreas', async () => {
    mocks.compare.mockResolvedValue(false);
    expect((await signIn('/auth/login')).status).toBe(401);
    expect((await signIn('/auth/portal/login')).status).toBe(401);
  });
});
