import { publicUser } from '../utils/session.js';
import { Router } from 'express';
import { Prisma, MaterialRequestStatus } from '@prisma/client';
import { z } from 'zod';
import { db } from '../repositories/db.js';
import { AppError, nextBalance } from '../utils/stock.js';
import { allocateStockLots, refreshMaterialExpiry } from '../services/lots.js';

export const materialRequests = Router();
const staffRoles = ['ADMIN', 'MANAGER'];
const include = {
  department: { select: { id: true, name: true, acronym: true } },
  requester: { select: { id: true, name: true } },
  items: { orderBy: { materialId: 'asc' as const } },
  events: {
    include: { user: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.MaterialRequestInclude;
const createSchema = z.object({
  requesterName: z.string().trim().min(2, 'Informe o nome do solicitante.').max(160).optional(),
  departmentId: z.string().uuid(),
  purpose: z.string().trim().min(3, 'Informe a finalidade do pedido.').max(2000),
  items: z
    .array(
      z.object({
        materialId: z.string().uuid(),
        quantity: z.number().int().min(1).max(2147483647),
      }),
    )
    .min(1)
    .max(50)
    .refine(
      (items) => new Set(items.map((item) => item.materialId)).size === items.length,
      'Adicione cada material uma única vez.',
    ),
});
const actionSchema = z
  .object({
    action: z.enum(['authorize', 'reject', 'ship', 'receive', 'cancel']),
    note: z.string().trim().max(2000).default(''),
    approvals: z
      .array(
        z.object({
          materialId: z.string().uuid(),
          quantity: z.number().int().min(0).max(2147483647),
        }),
      )
      .min(1)
      .max(50)
      .refine(
        (items) => new Set(items.map((item) => item.materialId)).size === items.length,
        'Informe cada material uma única vez.',
      )
      .optional(),
  })
  .refine((v) => v.action !== 'reject' || v.note.length >= 3, 'Informe o motivo da recusa.')
  .refine(
    (v) => !v.approvals || v.action === 'authorize',
    'Quantidades aprovadas somente podem ser informadas ao autorizar.',
  );

async function actor(userId: string, role: string, portalDepartmentId?: string | null) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { departmentId: true, sharedPortalAccess: true },
  });
  const shared = role === 'VIEWER' && !!user?.sharedPortalAccess;
  return {
    staff: staffRoles.includes(role),
    shared,
    departmentId: shared ? portalDepartmentId || null : user?.departmentId || null,
  };
}
function scope(
  userId: string,
  access: { staff: boolean; departmentId: string | null; shared?: boolean },
): Prisma.MaterialRequestWhereInput {
  return access.staff
    ? { deletedAt: null }
    : access.shared
      ? { deletedAt: null, departmentId: access.departmentId || '' }
      : {
          deletedAt: null,
          OR: [
            { requesterId: userId },
            ...(access.departmentId ? [{ departmentId: access.departmentId }] : []),
          ],
        };
}
materialRequests.get('/material-requests/options', async (req, res) => {
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  const departments = await db.department.findMany({
    where: {
      active: true,
      ...(access.staff || (access.shared && !access.departmentId)
        ? {}
        : { id: access.departmentId || '' }),
    },
    select: { id: true, name: true, acronym: true },
    orderBy: { name: 'asc' },
  });
  res.json({ departments, canManage: access.staff, actorDepartmentId: access.departmentId });
});
materialRequests.post('/material-requests/select-coordination', async (req, res) => {
  const { departmentId } = z.object({ departmentId: z.string().uuid() }).parse(req.body);
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  if (!access.shared || !req.session.portalSessionId)
    throw new AppError(403, 'Seleção disponível somente para o acesso compartilhado de pedidos.');
  const user = await db.$transaction(async (tx) => {
    const department = await tx.department.findUnique({ where: { id: departmentId } });
    if (!department?.active) throw new AppError(400, 'Coordenação não disponível.');
    const selected = await tx.portalSession.updateMany({
      where: {
        id: req.session.portalSessionId,
        userId: req.session.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        OR: [{ departmentId: null }, { departmentId }],
      },
      data: { departmentId },
    });
    if (!selected.count)
      throw new AppError(
        409,
        'Esta sessão já está vinculada a outro setor. Saia e entre novamente para escolher outra coordenação.',
      );
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: 'SELEÇÃO COORDENAÇÃO PEDIDOS',
        recordId: departmentId,
        ip: req.ip,
      },
    });
    return tx.user.findUniqueOrThrow({ where: { id: req.session.id }, include: { role: true } });
  });
  res.json(publicUser(user, departmentId));
});
materialRequests.get('/material-requests', async (req, res) => {
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  const page = z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);
  const status = req.query.status
    ? z.nativeEnum(MaterialRequestStatus).parse(req.query.status)
    : undefined;
  const visible = scope(req.session.id, access);
  const where = { ...visible, ...(status ? { status } : {}) };
  const [rows, total] = await db.$transaction([
    db.materialRequest.findMany({
      where,
      include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * 25,
      take: 25,
    }),
    db.materialRequest.count({ where }),
  ]);
  const counts = await db.materialRequest.groupBy({
    by: ['status'],
    where: visible,
    _count: { _all: true },
  });
  res.json({
    rows,
    total,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    page,
    pageSize: 25,
  });
});
materialRequests.get('/material-requests/summary', async (req, res) => {
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  const counts = await db.materialRequest.groupBy({
    by: ['status'],
    where: scope(req.session.id, access),
    _count: { _all: true },
  });
  res.json({ counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) });
});
materialRequests.get('/material-requests/updates', async (req, res) => {
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  const visible = scope(req.session.id, access);
  const statuses: MaterialRequestStatus[] = access.staff
    ? ['PENDING', 'RECEIVED']
    : ['AUTHORIZED', 'SHIPPED', 'REJECTED'];
  const events = await db.materialRequestEvent.findMany({
    where: {
      request: visible,
      status: { in: statuses },
      createdAt: { gte: new Date(Date.now() - 7 * 86400000) },
    },
    select: {
      id: true,
      status: true,
      createdAt: true,
      request: { select: { id: true, number: true, department: { select: { name: true } } } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
  });
  const counts = await db.materialRequest.groupBy({
    by: ['status'],
    where: visible,
    _count: { _all: true },
  });
  res.json({ events, counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) });
});
materialRequests.get('/material-requests/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  const order = await db.materialRequest.findFirst({
    where: { id, ...scope(req.session.id, access) },
    include,
  });
  if (!order) throw new AppError(404, 'Pedido não encontrado.');
  res.json(order);
});
materialRequests.post('/material-requests', async (req, res) => {
  const data = createSchema.parse(req.body);
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  if (!access.staff && access.departmentId !== data.departmentId)
    throw new AppError(
      403,
      'Você só pode solicitar para a sua coordenação. Vincule seu usuário a um setor.',
    );
  const result = await db.$transaction(async (tx) => {
    const department = await tx.department.findUnique({ where: { id: data.departmentId } });
    if (!department?.active) throw new AppError(400, 'Coordenação indisponível.');
    // Share locks validate availability until this request is committed; no stock is reserved.
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM "Material" WHERE id IN (${Prisma.join(data.items.map((item) => item.materialId))}) ORDER BY id FOR SHARE`,
    );
    const materials = await tx.material.findMany({
      where: { id: { in: data.items.map((i) => i.materialId) }, active: true, deletedAt: null },
    });
    if (materials.length !== data.items.length)
      throw new AppError(400, 'Um dos materiais não está disponível.');
    const unavailable = materials.find((material) => material.quantity <= 0);
    if (unavailable)
      throw new AppError(409, `Sem estoque para ${unavailable.name}. Remova o material do pedido.`);
    const byId = new Map(materials.map((m) => [m.id, m]));
    const created = await tx.materialRequest.create({
      data: {
        departmentId: data.departmentId,
        requesterId: req.session.id,
        requesterName: data.requesterName || '',
        purpose: data.purpose,
        items: {
          create: data.items.map((item) => {
            const m = byId.get(item.materialId)!;
            return { ...item, code: m.code, name: m.name, unit: m.unit };
          }),
        },
        events: {
          create: {
            userId: req.session.id,
            status: 'PENDING',
            note: 'Pedido enviado à gestão de materiais.',
          },
        },
      },
      include,
    });
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: 'PEDIDO DE MATERIAL CRIADO',
        recordId: created.id,
        ip: req.ip,
      },
    });
    return created;
  });
  res.status(201).json(result);
});
materialRequests.delete('/material-requests/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const { confirmation } = z.object({ confirmation: z.string() }).parse(req.body);
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "MaterialRequest" WHERE id = ${id} FOR UPDATE`;
    const order = await tx.materialRequest.findFirst({
      where: { id, ...scope(req.session.id, access) },
    });
    if (!order) throw new AppError(404, 'Pedido não encontrado.');
    if (!access.staff && access.departmentId !== order.departmentId)
      throw new AppError(
        403,
        'Somente a coordenação solicitante ou a gestão pode excluir este pedido.',
      );
    if (confirmation !== `PED-${String(order.number).padStart(5, '0')}`)
      throw new AppError(400, 'Digite o número do pedido para confirmar a exclusão.');
    if (order.status === 'AUTHORIZED' || order.status === 'SHIPPED')
      throw new AppError(
        409,
        'Pedidos autorizados ou em entrega não podem ser excluídos. Conclua o recebimento antes de arquivar.',
      );
    await tx.materialRequest.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        ...(order.status === 'PENDING'
          ? {
              status: 'CANCELLED',
              events: {
                create: {
                  userId: req.session.id,
                  status: 'CANCELLED',
                  note: 'Pedido cancelado por exclusão do painel.',
                },
              },
            }
          : {}),
      },
    });
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: 'PEDIDO EXCLUÍDO DO PAINEL',
        recordId: id,
        ip: req.ip,
      },
    });
  });
  res.status(204).end();
});
materialRequests.post('/material-requests/:id/actions', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const data = actionSchema.parse(req.body);
  const access = await actor(req.session.id, req.session.role, req.session.portalDepartmentId);
  if (['authorize', 'reject', 'ship'].includes(data.action) && !access.staff)
    throw new AppError(
      403,
      'Somente administradores e gestores podem autorizar, recusar ou enviar pedidos.',
    );
  const result = await db.$transaction(
    async (tx) => {
      // Serializes competing actions on this order, including repeated authorization.
      await tx.$queryRaw`SELECT id FROM "MaterialRequest" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.materialRequest.findFirst({
        where: { id, ...scope(req.session.id, access) },
        include: { items: { orderBy: { materialId: 'asc' } } },
      });
      if (!order) throw new AppError(404, 'Pedido não encontrado.');
      if (
        data.action === 'receive' &&
        (!access.departmentId || access.departmentId !== order.departmentId)
      )
        throw new AppError(
          403,
          'Somente usuários da coordenação solicitante podem confirmar o recebimento.',
        );
      const target: Record<typeof data.action, MaterialRequestStatus> = {
        authorize: 'AUTHORIZED',
        reject: 'REJECTED',
        ship: 'SHIPPED',
        receive: 'RECEIVED',
        cancel: 'CANCELLED',
      };
      const expected: Record<typeof data.action, MaterialRequestStatus> = {
        authorize: 'PENDING',
        reject: 'PENDING',
        ship: 'AUTHORIZED',
        receive: 'SHIPPED',
        cancel: 'PENDING',
      };
      if (order.status !== expected[data.action])
        throw new AppError(409, 'O pedido já foi atualizado. Atualize o painel para continuar.');
      let eventNote = data.note;
      if (data.action === 'authorize') {
        const department = await tx.department.findUnique({ where: { id: order.departmentId } });
        if (!department?.active) throw new AppError(409, 'A coordenação não está ativa.');
        const approvals = new Map(
          (data.approvals || order.items).map((item) => [item.materialId, item.quantity]),
        );
        if (
          approvals.size !== order.items.length ||
          order.items.some((item) => !approvals.has(item.materialId))
        )
          throw new AppError(
            400,
            'Informe a quantidade aprovada de todos os materiais deste pedido.',
          );
        if (order.items.some((item) => approvals.get(item.materialId)! > item.quantity))
          throw new AppError(
            400,
            'A quantidade aprovada não pode superar a quantidade solicitada.',
          );
        if (![...approvals.values()].some((quantity) => quantity > 0))
          throw new AppError(
            400,
            'Aprove ao menos um material. Para não atender nenhum item, recuse o pedido.',
          );
        eventNote = [
          data.note,
          ...order.items.map(
            (item) =>
              `${item.code}: solicitado ${item.quantity}, aprovado ${approvals.get(item.materialId)} ${item.unit}.`,
          ),
        ]
          .filter(Boolean)
          .join('\n');
        // Deterministic lock order also protects concurrent orders sharing materials.
        for (const item of order.items) {
          const approvedQuantity = approvals.get(item.materialId)!;
          if (approvedQuantity === 0) {
            await tx.materialRequestItem.update({
              where: { id: item.id },
              data: { approvedQuantity: 0 },
            });
            continue;
          }
          await tx.$queryRaw`SELECT id FROM "Material" WHERE id = ${item.materialId} FOR UPDATE`;
          const material = await tx.material.findUnique({ where: { id: item.materialId } });
          if (!material?.active || material.deletedAt)
            throw new AppError(409, `Material indisponível: ${item.name}.`);
          if (material.quantity < approvedQuantity)
            throw new AppError(
              409,
              `Saldo insuficiente para ${item.name}. Disponível: ${material.quantity} ${material.unit}.`,
            );
          const balance = nextBalance(material.quantity, approvedQuantity, 'OUT');
          await tx.material.update({ where: { id: material.id }, data: { quantity: balance } });
          const movement = await tx.stockMovement.create({
            data: {
              materialId: material.id,
              type: 'OUT',
              quantity: approvedQuantity,
              previousBalance: material.quantity,
              currentBalance: balance,
              unitPrice: material.unitPrice,
              userId: req.session.id,
              departmentId: order.departmentId,
              requestNumber: `PED-${order.number}`,
              purpose: order.purpose,
              notes: `Baixa automática na autorização do pedido PED-${order.number}.`,
            },
          });
          await allocateStockLots(tx, movement.id, material.id, approvedQuantity);
          await refreshMaterialExpiry(tx, material.id);
          await tx.materialRequestItem.update({
            where: { id: item.id },
            data: { movementId: movement.id, approvedQuantity },
          });
          await tx.auditLog.create({
            data: {
              userId: req.session.id,
              operation: 'SAÍDA POR PEDIDO',
              recordId: movement.id,
              ip: req.ip,
            },
          });
        }
      }
      const status = target[data.action];
      await tx.materialRequest.update({
        where: { id },
        data: {
          status,
          events: { create: { userId: req.session.id, status, note: eventNote } },
        },
      });
      await tx.auditLog.create({
        data: { userId: req.session.id, operation: `PEDIDO ${status}`, recordId: id, ip: req.ip },
      });
      return tx.materialRequest.findUniqueOrThrow({ where: { id }, include });
    },
    { timeout: 20000 },
  );
  res.json(result);
});
