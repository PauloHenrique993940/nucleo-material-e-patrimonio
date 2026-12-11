import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
const mocks = vi.hoisted(() => ({ revoke: vi.fn(), user: vi.fn() }));
vi.mock('../src/repositories/db.js', () => ({
  db: { portalSession: { updateMany: mocks.revoke }, user: { update: mocks.user } },
}));
import { administration } from '../src/routes/administration.js';
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.session = {
    id: 'shared-account',
    role: 'VIEWER',
    area: 'portal',
    portalSessionId: 'current-session',
  };
  next();
});
app.use(administration);
describe('saída do acesso compartilhado', () => {
  it('revoga somente a sessão atual sem desconectar as demais coordenações', async () => {
    expect((await request(app).post('/auth/logout')).status).toBe(204);
    expect(mocks.revoke).toHaveBeenCalledWith({
      where: { id: 'current-session', userId: 'shared-account' },
      data: { revokedAt: expect.any(Date) },
    });
    expect(mocks.user).not.toHaveBeenCalled();
  });
});
