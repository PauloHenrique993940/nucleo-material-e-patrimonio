import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
const mocks = vi.hoisted(() => ({ update: vi.fn(), audit: vi.fn(), department: vi.fn() }));
vi.mock('../src/repositories/db.js', () => ({
  db: {
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        user: { update: mocks.update },
        auditLog: { create: mocks.audit },
        department: { findUnique: mocks.department },
      }),
  },
}));
import { administration } from '../src/routes/administration.js';
import { errorHandler } from '../src/middlewares/errors.js';
import { photoSchema } from '../src/schemas/index.js';
const profile = {
  name: 'Pessoa Teste',
  email: 'pessoa@example.com',
  registration: '000123',
  phone: '71999999999',
  position: 'Analista',
  departmentId: null,
  photo: '',
  notes: 'Turno A',
};
describe('cadastro do próprio perfil', () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { id: 'own-user', role: 'VIEWER' };
    next();
  });
  app.use(administration);
  app.use(errorHandler);
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue({
      id: 'own-user',
      ...profile,
      active: true,
      role: { name: 'VIEWER' },
      passwordHash: 'secret',
      sessionVersion: 4,
    });
  });
  it('salva o perfil do usuário autenticado com auditoria e sem alterar permissões ou sessão', async () => {
    const result = await request(app).put('/auth/profile').send(profile);
    expect(result.status).toBe(200);
    expect(result.body.registration).toBe('000123');
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'own-user' },
      data: profile,
      include: { role: true },
    });
    expect(mocks.audit).toHaveBeenCalledOnce();
    expect(result.body).not.toHaveProperty('passwordHash');
    expect(result.body).not.toHaveProperty('sessionVersion');
  });
  it.each([
    { role: 'ADMIN' },
    { id: 'other-user' },
    { active: false },
    { password: 'another-password' },
  ])('rejeita propriedades administrativas: %j', async (extra) => {
    expect(
      (
        await request(app)
          .put('/auth/profile')
          .send({ ...profile, ...extra })
      ).status,
    ).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('rejeita setor inativo antes de alterar o perfil', async () => {
    mocks.department.mockResolvedValue({ active: false });
    expect(
      (
        await request(app)
          .put('/auth/profile')
          .send({ ...profile, departmentId: '11111111-1111-4111-8111-111111111111' })
      ).status,
    ).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('permite remover foto e rejeita links, SVG e imagens acima do limite', () => {
    expect(photoSchema.parse('')).toBe('');
    for (const image of [
      'https://example.com/photo.jpg',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/jpeg;base64,' + 'A'.repeat(60000),
    ])
      expect(photoSchema.safeParse(image).success).toBe(false);
  });
});
