import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
const mocks = vi.hoisted(() => ({
  selectSession: vi.fn(),
  events: vi.fn(),
  user: vi.fn(),
  department: vi.fn(),
  materials: vi.fn(),
  material: vi.fn(),
  list: vi.fn(),
  count: vi.fn(),
  group: vi.fn(),
  find: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  final: vi.fn(),
  updateMaterial: vi.fn(),
  updateItem: vi.fn(),
  movement: vi.fn(),
  audit: vi.fn(),
  lock: vi.fn(),
  lotUpdate: vi.fn(),
  lotFind: vi.fn(),
  lotAggregate: vi.fn(),
  allocation: vi.fn(),
  lotById: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock('../src/repositories/db.js', () => ({
  db: {
    materialRequestEvent: { findMany: mocks.events },
    user: { findUnique: mocks.user },
    department: { findMany: mocks.department },
    materialRequest: {
      findMany: mocks.list,
      count: mocks.count,
      groupBy: mocks.group,
      findFirst: mocks.find,
    },
    $transaction: mocks.transaction,
  },
}));
import { materialRequests } from '../src/routes/material-requests.js';
import { errorHandler } from '../src/middlewares/errors.js';
const id = '11111111-1111-4111-8111-111111111111';
const departmentId = '22222222-2222-4222-8222-222222222222';
const materialId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const item = { id: otherId, materialId, name: 'Papel', code: 'PAP-1', quantity: 3, unit: 'Un' };
const order = {
  id,
  number: 12,
  status: 'PENDING',
  requesterId: 'actor',
  departmentId,
  purpose: 'Uso da coordenação',
  items: [item],
};
const payload = {
  departmentId,
  purpose: 'Uso da coordenação',
  items: [{ materialId, quantity: 3 }],
};
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.session = {
    id: 'actor',
    role: (req.headers['x-test-role'] || 'ADMIN') as 'ADMIN',
    portalDepartmentId: req.header('x-test-department') || null,
    portalSessionId: req.header('x-test-session') || undefined,
  };
  next();
});
app.use(materialRequests);
app.use(errorHandler);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.selectSession.mockResolvedValue({ count: 1 });
  mocks.events.mockResolvedValue([]);
  mocks.user.mockResolvedValue({ departmentId });
  mocks.department.mockResolvedValue([{ id: departmentId, active: true }]);
  mocks.materials.mockResolvedValue([
    { id: materialId, code: 'PAP-1', name: 'Papel', unit: 'Un', active: true, quantity: 10 },
  ]);
  mocks.material.mockResolvedValue({
    id: materialId,
    name: 'Papel',
    quantity: 10,
    unit: 'Un',
    unitPrice: 2,
    active: true,
    deletedAt: null,
  });
  mocks.find.mockResolvedValue(structuredClone(order));
  mocks.create.mockResolvedValue(order);
  mocks.final.mockResolvedValue({ ...order, status: 'AUTHORIZED' });
  mocks.movement.mockResolvedValue({ id: 'movement' });
  mocks.lotFind.mockResolvedValue([{ id: 'lot', availableQuantity: 10, expiryDate: null, receivedAt: new Date() }]);
  mocks.lotUpdate.mockResolvedValue({});
  mocks.lotAggregate.mockResolvedValue({ _sum: { availableQuantity: 0 } });
  mocks.allocation.mockResolvedValue({});
  mocks.lotById.mockResolvedValue(null);
  mocks.list.mockResolvedValue([]);
  mocks.count.mockResolvedValue(0);
  mocks.group.mockResolvedValue([]);
  mocks.transaction.mockImplementation((fn) =>
    Array.isArray(fn)
      ? Promise.all(fn)
      : fn({
          $queryRaw: mocks.lock,
          portalSession: { updateMany: mocks.selectSession },
          user: {
            findUniqueOrThrow: vi.fn().mockResolvedValue({
              id: 'actor',
              sharedPortalAccess: true,
              departmentId: null,
              role: { name: 'VIEWER' },
            }),
          },
          department: { findUnique: vi.fn().mockResolvedValue({ active: true }) },
          material: {
            findMany: mocks.materials,
            findUnique: mocks.material,
            update: mocks.updateMaterial,
          },
          materialRequest: {
            create: mocks.create,
            findFirst: mocks.find,
            update: mocks.update,
            findUniqueOrThrow: mocks.final,
          },
          materialRequestItem: { update: mocks.updateItem },
          stockMovement: { create: mocks.movement },
          stockLot: { findMany: mocks.lotFind, findFirst: vi.fn().mockResolvedValue(null), update: mocks.lotUpdate, aggregate: mocks.lotAggregate, findUnique: mocks.lotById },
          stockLotAllocation: { create: mocks.allocation },
          auditLog: { create: mocks.audit },
        }),
  );
});
const act = (action: string, role = 'ADMIN', note = '') =>
  request(app)
    .post(`/material-requests/${id}/actions`)
    .set('x-test-role', role)
    .send({ action, note });
describe('pedidos por coordenação', () => {
  it('permite enviar pedido sem baixar estoque, inclusive pelo perfil de consulta', async () => {
    const response = await request(app)
      .post('/material-requests')
      .set('x-test-role', 'VIEWER')
      .send(payload);
    expect(response.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          departmentId,
          requesterId: 'actor',
          events: { create: expect.objectContaining({ status: 'PENDING' }) },
        }),
      }),
    );
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
    expect(mocks.movement).not.toHaveBeenCalled();
  });
  it('impede solicitar para outra coordenação', async () => {
    const response = await request(app)
      .post('/material-requests')
      .set('x-test-role', 'VIEWER')
      .send({ ...payload, departmentId: otherId });
    expect(response.status).toBe(403);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each([0, -1, 1.5, 2147483648])('rejeita quantidade inválida %s', async (quantity) => {
    expect(
      (
        await request(app)
          .post('/material-requests')
          .send({ ...payload, items: [{ materialId, quantity }] })
      ).status,
    ).toBe(400);
  });
  it('rejeita materiais repetidos', async () => {
    expect(
      (
        await request(app)
          .post('/material-requests')
          .send({ ...payload, items: [...payload.items, ...payload.items] })
      ).status,
    ).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('restringe a consulta à própria coordenação ou aos próprios pedidos', async () => {
    expect((await request(app).get('/material-requests').set('x-test-role', 'VIEWER')).status).toBe(
      200,
    );
    expect(mocks.list).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null, OR: [{ requesterId: 'actor' }, { departmentId }] },
      }),
    );
  });
  it('aplica o mesmo isolamento aos detalhes', async () => {
    mocks.find.mockResolvedValue(null);
    expect(
      (await request(app).get(`/material-requests/${id}`).set('x-test-role', 'VIEWER')).status,
    ).toBe(404);
    expect(mocks.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id, deletedAt: null, OR: [{ requesterId: 'actor' }, { departmentId }] },
      }),
    );
  });
  it.each(['VIEWER', 'OPERATOR'])('impede autorização e envio pelo perfil %s', async (role) => {
    for (const action of ['authorize', 'reject', 'ship'])
      expect((await act(action, role, 'Motivo')).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('autoriza e registra a baixa, a saída vinculada e o histórico na mesma transação', async () => {
    expect((await act('authorize')).status).toBe(200);
    expect(mocks.lock).toHaveBeenCalledTimes(2);
    expect(mocks.updateMaterial).toHaveBeenCalledWith({
      where: { id: materialId },
      data: { quantity: 7 },
    });
    expect(mocks.movement).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'OUT',
        quantity: 3,
        previousBalance: 10,
        currentBalance: 7,
        departmentId,
        requestNumber: 'PED-12',
      }),
    });
    expect(mocks.updateItem).toHaveBeenCalledWith({
      where: { id: item.id },
      data: { movementId: 'movement', approvedQuantity: 3 },
    });
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id },
      data: {
        status: 'AUTHORIZED',
        events: { create: expect.objectContaining({ userId: 'actor', status: 'AUTHORIZED' }) },
      },
    });
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });
  it('bloqueia nova autorização sem repetir a baixa', async () => {
    mocks.find.mockResolvedValue({ ...order, status: 'AUTHORIZED' });
    expect((await act('authorize')).status).toBe(409);
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
    expect(mocks.movement).not.toHaveBeenCalled();
  });
  it('mantém pendente quando não há saldo', async () => {
    mocks.material.mockResolvedValue({ active: true, quantity: 2, unit: 'Un' });
    expect((await act('authorize')).status).toBe(409);
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('bloqueia autorização de material removido', async () => {
    mocks.material.mockResolvedValue({ active: false, quantity: 10 });
    expect((await act('authorize')).status).toBe(409);
    expect(mocks.movement).not.toHaveBeenCalled();
  });
  it('exige motivo para recusar', async () => {
    expect((await act('reject')).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('recusa sem alterar o saldo', async () => {
    expect((await act('reject', 'MANAGER', 'Material indisponível')).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'REJECTED' }) }),
    );
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
  });
  it('registra envio sem dar uma segunda baixa', async () => {
    mocks.find.mockResolvedValue({ ...order, status: 'AUTHORIZED' });
    expect((await act('ship')).status).toBe(200);
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
    expect(mocks.movement).not.toHaveBeenCalled();
  });
  it('permite à coordenação confirmar o recebimento de um pedido enviado', async () => {
    mocks.find.mockResolvedValue({ ...order, status: 'SHIPPED' });
    expect((await act('receive', 'VIEWER')).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'RECEIVED' }) }),
    );
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
  });
  it('impede recebimento antes do envio', async () => {
    expect((await act('receive', 'VIEWER')).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('impede cancelar após a baixa', async () => {
    mocks.find.mockResolvedValue({ ...order, status: 'AUTHORIZED' });
    expect((await act('cancel')).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe('alertas automáticos de pedidos', () => {
  it('limita alertas de autorização à própria coordenação ou aos próprios pedidos', async () => {
    expect(
      (await request(app).get('/material-requests/updates').set('x-test-role', 'VIEWER')).status,
    ).toBe(200);
    expect(mocks.events).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          request: { deletedAt: null, OR: [{ requesterId: 'actor' }, { departmentId }] },
          status: { in: ['AUTHORIZED', 'SHIPPED', 'REJECTED'] },
        }),
        take: 100,
      }),
    );
  });
  it('avisa à gestão sobre novos pedidos e confirmações de recebimento', async () => {
    expect((await request(app).get('/material-requests/updates')).status).toBe(200);
    expect(mocks.events).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          request: { deletedAt: null },
          status: { in: ['PENDING', 'RECEIVED'] },
        }),
      }),
    );
  });
});

describe('confirmação exclusiva da coordenação solicitante', () => {
  it.each(['ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER'])(
    'permite ao setor solicitante confirmar, independentemente do perfil %s',
    async (role) => {
      mocks.find.mockResolvedValue({ ...order, status: 'SHIPPED' });
      expect((await act('receive', role)).status).toBe(200);
      expect(mocks.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'RECEIVED' }) }),
      );
      expect(mocks.updateMaterial).not.toHaveBeenCalled();
    },
  );

  it.each(['ADMIN', 'MANAGER'])(
    'impede confirmação pela gestão de outro setor: %s',
    async (role) => {
      mocks.user.mockResolvedValue({ departmentId: otherId });
      mocks.find.mockResolvedValue({ ...order, status: 'SHIPPED' });
      expect((await act('receive', role)).status).toBe(403);
      expect(mocks.update).not.toHaveBeenCalled();
    },
  );
  it('impede confirmar por outra coordenação mesmo sendo o criador original do pedido', async () => {
    mocks.user.mockResolvedValue({ departmentId: otherId });
    mocks.find.mockResolvedValue({ ...order, status: 'SHIPPED' });
    expect((await act('receive', 'VIEWER')).status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('impede confirmar sem vínculo de coordenação', async () => {
    mocks.user.mockResolvedValue({ departmentId: null });
    mocks.find.mockResolvedValue({ ...order, status: 'SHIPPED' });
    expect((await act('receive', 'VIEWER')).status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe('exclusão lógica de pedidos', () => {
  const remove = (role = 'VIEWER', confirmation = 'PED-00012') =>
    request(app).delete(`/material-requests/${id}`).set('x-test-role', role).send({ confirmation });
  it('cancela e exclui um pendente sem alterar o estoque', async () => {
    expect((await remove()).status).toBe(204);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id },
      data: expect.objectContaining({ deletedAt: expect.any(Date), status: 'CANCELLED' }),
    });
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
    expect(mocks.movement).not.toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalled();
  });
  it.each(['AUTHORIZED', 'SHIPPED'])('impede exclusão em situação %s', async (status) => {
    mocks.find.mockResolvedValue({ ...order, status });
    expect((await remove('ADMIN')).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('exige confirmação do número exato', async () => {
    expect((await remove('VIEWER', 'outro')).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('impede excluir em nome de outra coordenação', async () => {
    mocks.user.mockResolvedValue({ departmentId: otherId });
    expect((await remove()).status).toBe(403);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('permite arquivar um recebido mantendo o status e o histórico', async () => {
    mocks.find.mockResolvedValue({ ...order, status: 'RECEIVED' });
    expect((await remove()).status).toBe(204);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id },
      data: { deletedAt: expect.any(Date) },
    });
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
  });
});

describe('seleção de setor no acesso compartilhado', () => {
  beforeEach(() => mocks.user.mockResolvedValue({ departmentId: null, sharedPortalAccess: true }));
  it('oferece os setores ativos antes da seleção', async () => {
    expect(
      (await request(app).get('/material-requests/options').set('x-test-role', 'VIEWER')).status,
    ).toBe(200);
    expect(mocks.department).toHaveBeenCalledWith(
      expect.objectContaining({ where: { active: true } }),
    );
  });
  it('vincula a sessão compartilhada ao setor escolhido', async () => {
    const response = await request(app)
      .post('/material-requests/select-coordination')
      .set('x-test-role', 'VIEWER')
      .set('x-test-session', 'portal-session')
      .send({ departmentId });
    expect(response.status).toBe(200);
    expect(response.body.departmentId).toBe(departmentId);
    expect(mocks.selectSession).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'portal-session',
          userId: 'actor',
          OR: [{ departmentId: null }, { departmentId }],
        }),
        data: { departmentId },
      }),
    );
  });
  it('consulta somente o setor da sessão, sem incluir todos os pedidos do usuário compartilhado', async () => {
    expect(
      (
        await request(app)
          .get('/material-requests')
          .set('x-test-role', 'VIEWER')
          .set('x-test-department', departmentId)
      ).status,
    ).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: null, departmentId } }),
    );
  });
  it('sem seleção não expõe pedidos de outras sessões', async () => {
    await request(app).get('/material-requests').set('x-test-role', 'VIEWER');
    expect(mocks.list).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: null, departmentId: '' } }),
    );
  });
  it('impede trocar o setor de uma sessão já vinculada', async () => {
    mocks.selectSession.mockResolvedValue({ count: 0 });
    expect(
      (
        await request(app)
          .post('/material-requests/select-coordination')
          .set('x-test-role', 'VIEWER')
          .set('x-test-session', 'portal-session')
          .send({ departmentId })
      ).status,
    ).toBe(409);
  });
  it('bloqueia envio de pedido para setor diferente da sessão', async () => {
    expect(
      (
        await request(app)
          .post('/material-requests')
          .set('x-test-role', 'VIEWER')
          .set('x-test-department', otherId)
          .send(payload)
      ).status,
    ).toBe(403);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe('quantidades aprovadas pelo núcleo', () => {
  const approve = (approvals: { materialId: string; quantity: number }[]) =>
    request(app).post(`/material-requests/${id}/actions`).send({ action: 'authorize', approvals });
  it('baixa somente a quantidade aprovada, mantendo a solicitada', async () => {
    mocks.material.mockResolvedValue({
      id: materialId,
      name: 'Papel',
      quantity: 2,
      unit: 'Un',
      unitPrice: 2,
      active: true,
    });
    expect((await approve([{ materialId, quantity: 2 }])).status).toBe(200);
    expect(mocks.updateMaterial).toHaveBeenCalledWith({
      where: { id: materialId },
      data: { quantity: 0 },
    });
    expect(mocks.movement).toHaveBeenCalledWith({
      data: expect.objectContaining({ quantity: 2, previousBalance: 2, currentBalance: 0 }),
    });
    expect(mocks.updateItem).toHaveBeenCalledWith({
      where: { id: item.id },
      data: { approvedQuantity: 2, movementId: 'movement' },
    });
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          events: {
            create: expect.objectContaining({
              note: expect.stringContaining('solicitado 3, aprovado 2 Un'),
            }),
          },
        }),
      }),
    );
  });
  it.each([-1, 1.5, 4, 2147483648])('rejeita quantidade aprovada inválida %s', async (quantity) => {
    expect((await approve([{ materialId, quantity }])).status).toBe(400);
    expect(mocks.movement).not.toHaveBeenCalled();
  });
  it('não autoriza todos os itens com zero', async () => {
    expect((await approve([{ materialId, quantity: 0 }])).status).toBe(400);
    expect(mocks.updateItem).not.toHaveBeenCalled();
  });
  it('permite não atender um item sem criar saída para ele', async () => {
    mocks.find.mockResolvedValue({
      ...order,
      items: [item, { ...item, id: id, materialId: otherId }],
    });
    expect(
      (
        await approve([
          { materialId, quantity: 2 },
          { materialId: otherId, quantity: 0 },
        ])
      ).status,
    ).toBe(200);
    expect(mocks.movement).toHaveBeenCalledTimes(1);
    expect(mocks.updateItem).toHaveBeenCalledWith({ where: { id }, data: { approvedQuantity: 0 } });
  });
  it('rejeita lista incompleta ou materiais de outro pedido', async () => {
    mocks.find.mockResolvedValue({
      ...order,
      items: [item, { ...item, id: id, materialId: otherId }],
    });
    expect((await approve([{ materialId, quantity: 1 }])).status).toBe(400);
    expect(
      (
        await approve([
          { materialId: departmentId, quantity: 1 },
          { materialId: otherId, quantity: 1 },
        ])
      ).status,
    ).toBe(400);
    expect(mocks.movement).not.toHaveBeenCalled();
  });
  it('rejeita materiais duplicados e quantidades em outras ações', async () => {
    expect(
      (
        await approve([
          { materialId, quantity: 1 },
          { materialId, quantity: 2 },
        ])
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/material-requests/${id}/actions`)
          .send({ action: 'ship', approvals: [{ materialId, quantity: 1 }] })
      ).status,
    ).toBe(400);
  });
  it('continua bloqueando autorização sem saldo da quantidade aprovada', async () => {
    mocks.material.mockResolvedValue({ id: materialId, quantity: 1, active: true });
    expect((await approve([{ materialId, quantity: 2 }])).status).toBe(409);
    expect(mocks.movement).not.toHaveBeenCalled();
  });
});

describe('saldo e nome de quem solicita', () => {
  it.each([0, -1])('impede solicitar material com saldo %s, mesmo pela API', async (quantity) => {
    mocks.materials.mockResolvedValue([{ id: materialId, name: 'Papel', quantity, active: true }]);
    const response = await request(app)
      .post('/material-requests')
      .set('x-test-role', 'VIEWER')
      .send(payload);
    expect(response.status).toBe(409);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.updateMaterial).not.toHaveBeenCalled();
  });
  it('grava o nome informado mantendo a conta responsável pela operação', async () => {
    expect(
      (
        await request(app)
          .post('/material-requests')
          .send({ ...payload, requesterName: '  Maria da Silva  ' })
      ).status,
    ).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ requesterName: 'Maria da Silva', requesterId: 'actor' }),
      }),
    );
  });
  it.each(['', 'A', 'a'.repeat(161)])('rejeita nome inválido', async (requesterName) => {
    expect(
      (
        await request(app)
          .post('/material-requests')
          .send({ ...payload, requesterName })
      ).status,
    ).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
