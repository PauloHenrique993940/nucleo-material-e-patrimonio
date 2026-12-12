import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  find: vi.fn(),
  audit: vi.fn(),
  transaction: vi.fn(),
  count: vi.fn(),
}));
vi.mock('../src/repositories/db.js', () => ({
  db: { teamMember: { findMany: mocks.list, count: mocks.count }, $transaction: mocks.transaction },
}));
import { team } from '../src/routes/team.js';
import { errorHandler } from '../src/middlewares/errors.js';
const id = '11111111-1111-4111-8111-111111111111';
const member = {
  name: 'Servidor Teste',
  position: 'Analista',
  registration: '123',
  unit: 'Material e Patrimônio',
  phone: '71999999999',
  email: 'teste@example.com',
  bio: 'Gestão de materiais.',
  photo: '',
};
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.session = { id: 'actor', role: (req.headers['x-test-role'] || 'ADMIN') as 'ADMIN' };
  next();
});
app.use(team);
app.use(errorHandler);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.transaction.mockImplementation((fn) =>
    fn({
      teamMember: { create: mocks.create, update: mocks.update, findUnique: mocks.find },
      auditLog: { create: mocks.audit },
    }),
  );
  mocks.list.mockResolvedValue([]);
  mocks.count.mockResolvedValue(0);
  mocks.create.mockResolvedValue({ id, ...member });
  mocks.update.mockResolvedValue({ id, ...member });
  mocks.find.mockResolvedValue({ id, ...member });
  mocks.audit.mockResolvedValue({});
});
describe('servidores da equipe', () => {
  it('permite consultar a equipe ao perfil de leitura', async () => {
    expect((await request(app).get('/team').set('x-test-role', 'VIEWER')).status).toBe(200);
  });
  it('filtra e pagina a equipe no banco', async () => {
    mocks.list.mockResolvedValue([{ id, ...member }]);
    mocks.count.mockResolvedValue(25);
    const response = await request(app).get('/team?page=2&pageSize=12&q=servidor');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ total: 25, page: 2, pageSize: 12, rows: [{ id }] });
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ skip: 12, take: 12, where: expect.objectContaining({ OR: expect.any(Array) }) }));
  });
  it.each(['VIEWER', 'OPERATOR'])('impede cadastro e edicao por %s', async (role) => {
    for (const method of ['post', 'put'] as const)
      expect(
        (
          await request(app)
            [method](method === 'post' ? '/team' : `/team/${id}`)
            .set('x-test-role', role)
            .send(member)
        ).status,
      ).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('cadastra com validacao e auditoria na mesma transacao', async () => {
    const response = await request(app).post('/team').send(member);
    expect(response.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith({ data: member });
    expect(mocks.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'actor',
        recordId: id,
        operation: 'CADASTRO SERVIDOR EQUIPE',
      }),
    });
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });
  it('aceita matricula vazia como null, sem inventar dados opcionais', async () => {
    expect(
      (await request(app).post('/team').send({ name: 'Servidor Teste', position: 'Analista' }))
        .status,
    ).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith({
      data: {
        name: 'Servidor Teste',
        position: 'Analista',
        registration: null,
        unit: '',
        phone: '',
        email: '',
        bio: '',
        photo: '',
      },
    });
  });
  it.each([
    { name: '' },
    { position: '' },
    { email: 'invalido' },
    { photo: 'https://example.com/photo.png' },
    { role: 'ADMIN' },
    { id: 'outro' },
  ])('rejeita campos invalidos antes de gravar: %j', async (extra) => {
    expect(
      (
        await request(app)
          .post('/team')
          .send({ ...member, ...extra })
      ).status,
    ).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('edita o cadastro sem criar outro servidor e registra auditoria', async () => {
    const response = await request(app)
      .put(`/team/${id}`)
      .set('x-test-role', 'MANAGER')
      .send(member);
    expect(response.status).toBe(200);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith({ where: { id }, data: member });
    expect(mocks.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({ operation: 'ALTERAÇÃO SERVIDOR EQUIPE' }),
    });
  });
  it('retorna 404 para servidor inexistente', async () => {
    mocks.find.mockResolvedValue(null);
    expect((await request(app).put(`/team/${id}`).send(member)).status).toBe(404);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
