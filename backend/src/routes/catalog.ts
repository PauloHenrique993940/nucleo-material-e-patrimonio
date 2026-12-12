import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../repositories/db.js';
import { AppError } from '../utils/stock.js';
import { move } from '../services/stock.js';
import { receiveStockLot, refreshMaterialExpiry } from '../services/lots.js';
import { allow, writers } from '../middlewares/auth.js';
import { publicUser } from '../utils/session.js';
import {
  materialSchema,
  initialBalanceSchema,
  movementSchema,
  categorySchema,
  departmentSchema,
  supplierSchema,
  assetSchema,
  userSchema,
} from '../schemas/index.js';
export const catalog = Router();
const app = catalog;
app.get('/auth/me', async (req, res) =>
  res.json(
    publicUser(
      await db.user.findUniqueOrThrow({ where: { id: req.session.id }, include: { role: true } }),
      req.session.portalDepartmentId,
    ),
  ),
);
app.post('/materials', allow(writers), async (req, res) => {
  const data = materialSchema.parse(req.body);
  const initialBalance = initialBalanceSchema.parse(req.body.initialBalance);
  const row = await db.$transaction(async (tx) => {
    const categoryId =
      data.categoryId ||
      (
        await tx.category.upsert({
          where: { name: 'Sem categoria' },
          update: {},
          create: { name: 'Sem categoria' },
        })
      ).id;
    const code = data.code || `MAT-${randomUUID()}`;
    const row = await tx.material.create({
      data: {
        ...data,
        categoryId,
        code,
        name: data.name || `Material ${code}`,
        unit: data.unit || 'UN',
        quantity: initialBalance,
      },
    });
    if (initialBalance > 0) {
      const movement = await tx.stockMovement.create({
        data: {
          materialId: row.id,
          type: 'IN',
          quantity: initialBalance,
          previousBalance: 0,
          currentBalance: initialBalance,
          userId: req.session.id,
          unitPrice: data.unitPrice,
          notes: 'Saldo inicial',
        },
      });
      const initialLot = await receiveStockLot(tx, {
        materialId: row.id,
        lotNumber: `INICIAL-${code}`,
        expiryDate: data.expiryDate,
        quantity: initialBalance,
        supplierId: data.supplierId || undefined,
        unitPrice: data.unitPrice,
      });
      await tx.stockLotAllocation.create({ data: { movementId: movement.id, lotId: initialLot.id, quantity: initialBalance } });
      await refreshMaterialExpiry(tx, row.id);
      await tx.auditLog.create({
        data: {
          userId: req.session.id,
          operation: 'ENTRADA',
          recordId: movement.id,
          ip: req.ip,
        },
      });
    }
    await tx.auditLog.create({
      data: { userId: req.session.id, operation: 'CADASTRO', recordId: row.id, ip: req.ip },
    });
    return row;
  });
  res.status(201).json(row);
});
app.put('/materials/:id', allow(writers), async (req, res) => {
  const data = materialSchema.parse(req.body);
  const row = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Material" WHERE id = ${String(req.params.id)} FOR UPDATE`;
    const existing = await tx.material.findUnique({ where: { id: String(req.params.id) } });
    if (!existing || existing.deletedAt) throw new AppError(404, 'Material não disponível.');
    const row = await tx.material.update({
      where: { id: String(req.params.id) },
      data: {
        ...data,
        code: data.code || existing.code,
        name: data.name || existing.name,
        categoryId: data.categoryId || existing.categoryId,
        unit: data.unit || 'UN',
      },
    });
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: data.active ? 'ALTERAÇÃO' : 'INATIVAÇÃO',
        recordId: row.id,
        ip: req.ip,
      },
    });
    return row;
  });
  res.json(row);
});
app.delete('/materials/:id', allow(['ADMIN']), async (req, res) => {
  const { mode, confirmation } = z
    .object({
      mode: z.enum(['preserve', 'permanent']).default('preserve'),
      confirmation: z.string().optional(),
    })
    .parse(req.body || {});
  await db.$transaction(async (tx) => {
    const id = String(req.params.id);
    await tx.$queryRaw`SELECT id FROM "Material" WHERE id = ${id} FOR UPDATE`;
    const material = await tx.material.findUnique({ where: { id } });
    if (!material) throw new AppError(404, 'Material não encontrado.');
    if (mode === 'permanent') {
      if (confirmation !== material.code)
        throw new AppError(
          400,
          'Digite o código do material para confirmar a exclusão definitiva.',
        );
      await tx.$queryRaw`SELECT set_config('app.purge_material_id', ${id}, true)`;
      // Delete reversals first so their originals do not trigger FK updates.
      await tx.stockMovement.deleteMany({ where: { materialId: id, reversalOfId: { not: null } } });
      await tx.stockMovement.deleteMany({ where: { materialId: id } });
      await tx.material.delete({ where: { id } });
    } else {
      await tx.material.update({ where: { id }, data: { active: false, deletedAt: new Date() } });
    }
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: mode === 'permanent' ? 'EXCLUSÃO DEFINITIVA' : 'REMOÇÃO DO CADASTRO',
        recordId: id,
        ip: req.ip,
      },
    });
  });
  res.status(204).end();
});
app.delete('/categories/:id', allow(['ADMIN']), async (req, res) => {
  const categoryId = z.string().uuid().parse(req.params.id);
  const { replacementId } = z
    .object({ replacementId: z.string().uuid().optional() })
    .parse(req.body || {});
  if (replacementId === categoryId) throw new AppError(400, 'Escolha outra categoria de destino.');
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Category" WHERE id = ${categoryId} FOR UPDATE`;
    const category = await tx.category.findUnique({ where: { id: categoryId } });
    if (!category) throw new AppError(404, 'Categoria não encontrada.');
    const linked =
      (await tx.material.count({ where: { categoryId } })) +
      (await tx.patrimony.count({ where: { categoryId } }));
    if (linked && !replacementId)
      throw new AppError(
        409,
        'Esta categoria possui materiais ou bens. Selecione uma categoria de destino.',
      );
    if (replacementId) {
      const replacement = await tx.category.findUnique({ where: { id: replacementId } });
      if (!replacement?.active) throw new AppError(400, 'Categoria de destino indisponível.');
      await tx.material.updateMany({ where: { categoryId }, data: { categoryId: replacementId } });
      await tx.patrimony.updateMany({ where: { categoryId }, data: { categoryId: replacementId } });
    }
    await tx.category.delete({ where: { id: categoryId } });
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: 'EXCLUSÃO CATEGORIA',
        recordId: categoryId,
        ip: req.ip,
      },
    });
  });
  res.status(204).end();
});
app.post('/movements', allow(writers), async (req, res) =>
  res.status(201).json(await move(movementSchema.parse(req.body), req.session.id, req.ip)),
);
app.post('/movements/:id/reverse', allow(['ADMIN', 'MANAGER']), async (req, res) => {
  const notes = z.string().min(5).parse(req.body.notes);
  const row = await db.stockMovement.findUnique({ where: { id: String(req.params.id) } });
  if (!row || row.reversalOfId) throw new AppError(409, 'Movimentação não pode ser estornada.');
  res.json(
    await move(
      {
        materialId: row.materialId,
        type: row.type === 'IN' ? 'OUT' : 'IN',
        quantity: row.quantity,
        departmentId: row.departmentId || undefined,
        supplierId: row.supplierId || undefined,
        receiver: 'Estorno',
        deliverer: '',
        invoice: '',
        process: '',
        requestNumber: '',
        purpose: 'Correção',
        notes,
        unitPrice: Number(row.unitPrice),
      },
      req.session.id,
      req.ip,
      row.id,
    ),
  );
});
for (const [path, model, schema] of [
  ['categories', 'category', categorySchema],
  ['suppliers', 'supplier', supplierSchema],
  ['departments', 'department', departmentSchema],
  ['assets', 'patrimony', assetSchema],
] as const) {
  app.get('/' + path, async (req, res) => {
    const page = req.query.page ? z.coerce.number().int().min(1).parse(req.query.page) : null;
    const pageSize = z.coerce.number().int().min(1).max(100).default(25).parse(req.query.pageSize);
    const q = z.string().trim().max(200).default('').parse(req.query.q);
    const fields = path === 'assets'
      ? ['name', 'number', 'serialNumber', 'location', 'responsible']
      : path === 'suppliers'
        ? ['name', 'tradeName', 'cnpj', 'email']
        : path === 'departments'
          ? ['name', 'acronym', 'responsible']
          : ['name', 'description'];
    const where: Record<string, unknown> = {
      ...(q ? { OR: fields.map((field) => ({ [field]: { contains: q, mode: 'insensitive' } })) } : {}),
      ...(req.query.active && path !== 'assets'
        ? { active: z.enum(['true', 'false']).parse(req.query.active) === 'true' }
        : {}),
      ...(req.query.categoryId && path === 'assets'
        ? { categoryId: z.string().uuid().parse(req.query.categoryId) }
        : {}),
    };
    const allowedSort = path === 'assets'
      ? ['name', 'number', 'acquisitionDate', 'value', 'status', 'brand', 'location', 'responsible']
      : path === 'suppliers'
        ? ['name', 'tradeName', 'cnpj', 'phone', 'responsible', 'active', 'createdAt']
        : path === 'departments'
          ? ['name', 'acronym', 'responsible', 'phone', 'active', 'createdAt']
          : ['name', 'description', 'active', 'createdAt'];
    const sort = z.enum(allowedSort as [string, ...string[]]).default(path === 'assets' ? 'number' : 'name').parse(req.query.sort);
    const order = z.enum(['asc', 'desc']).default('asc').parse(req.query.order);
    const delegate = (db[model] as any);
    const [rows, total] = page
      ? await Promise.all([
          delegate.findMany({ where, include: path === 'assets' ? { category: true, department: true } : undefined, orderBy: [{ [sort]: order }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
          delegate.count({ where }),
        ])
      : [await delegate.findMany({ orderBy: { name: 'asc' } }), 0];
    res.json(page ? { rows, total, page, pageSize } : rows);
  });
  const roles =
    path === 'assets' ? ['ADMIN', 'MANAGER'] : path === 'categories' ? writers : ['ADMIN'];
  for (const method of ['post', 'put'] as const)
    app[method]('/' + path + (method === 'put' ? '/:id' : ''), allow(roles), async (req, res) => {
      const data = schema.parse(req.body);
      const row = await db.$transaction(async (tx) => {
        if (path === 'assets' && method === 'put') {
          const id = String(req.params.id);
          await tx.$queryRaw`SELECT id FROM "Patrimony" WHERE id = ${id} FOR UPDATE`;
          const old = await tx.patrimony.findUniqueOrThrow({ where: { id } });
          if (old.departmentId !== (data as any).departmentId)
            throw new AppError(400, 'Utilize a transferência para alterar o setor.');
        }
        const row = await (tx[model] as any)[method === 'post' ? 'create' : 'update']({
          ...(method === 'put' ? { where: { id: String(req.params.id) } } : {}),
          data,
        });
        await tx.auditLog.create({
          data: {
            userId: req.session.id,
            operation:
              method === 'post'
                ? 'CADASTRO'
                : 'active' in data && !data.active
                  ? 'INATIVAÇÃO'
                  : 'ALTERAÇÃO',
            recordId: row.id,
            ip: req.ip,
          },
        });
        return row;
      });
      res.status(method === 'post' ? 201 : 200).json(row);
    });
}
app.get('/transfers', async (_req, res) =>
  res.json(
    await db.patrimonyTransfer.findMany({
      include: { patrimony: true, from: true, to: true, user: { select: { name: true } } },
      orderBy: { date: 'desc' },
    }),
  ),
);
app.post('/assets/:id/transfer', allow(['ADMIN', 'MANAGER']), async (req, res) => {
  const data = z
    .object({
      departmentId: z.string().uuid(),
      responsible: z.string().min(2),
      responsibleRegistration: z.string().trim().max(60).default(''),
      responsiblePhone: z.string().trim().max(60).default(''),
      notes: z.string().default(''),
    })
    .parse(req.body);
  res.json(
    await db.$transaction(async (tx) => {
      const id = String(req.params.id);
      await tx.$queryRaw`SELECT id FROM "Patrimony" WHERE id = ${id} FOR UPDATE`;
      const asset = await tx.patrimony.findUniqueOrThrow({ where: { id } });
      if (asset.status === 'DISPOSED' || asset.departmentId === data.departmentId)
        throw new AppError(409, 'Transferência não permitida.');
      const destination = await tx.department.findUnique({ where: { id: data.departmentId } });
      if (!destination?.active) throw new AppError(400, 'Setor de destino não disponível.');
      const row = await tx.patrimonyTransfer.create({
        data: {
          patrimonyId: id,
          fromId: asset.departmentId,
          toId: data.departmentId,
          responsible: data.responsible,
          notes: data.notes,
          userId: req.session.id,
        },
      });
      await tx.patrimony.update({
        where: { id },
        data: {
          departmentId: data.departmentId,
          responsible: data.responsible,
          status: 'TRANSFERRED',
          responsibleRegistration: data.responsibleRegistration,
          responsiblePhone: data.responsiblePhone,
          responsiblePhoto: '',
        },
      });
      await tx.auditLog.create({
        data: { userId: req.session.id, operation: 'TRANSFERÊNCIA', recordId: row.id, ip: req.ip },
      });
      return row;
    }),
  );
});
app.get('/users', allow(['ADMIN']), async (req, res) => {
  const page = req.query.page ? z.coerce.number().int().min(1).parse(req.query.page) : null;
  const pageSize = z.coerce.number().int().min(1).max(100).default(25).parse(req.query.pageSize);
  const q = z.string().trim().max(200).default('').parse(req.query.q);
  const active = req.query.active ? z.enum(['true', 'false']).parse(req.query.active) === 'true' : undefined;
  const allowedSort = ['name', 'email', 'registration', 'departmentId', 'position', 'active', 'role', 'createdAt'];
  const sort = z.enum(allowedSort as [string, ...string[]]).default('name').parse(req.query.sort);
  const order = z.enum(['asc', 'desc']).default('asc').parse(req.query.order);
  const where = { deletedAt: null, ...(active === undefined ? {} : { active }), ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { email: { contains: q, mode: 'insensitive' as const } }, { registration: { contains: q, mode: 'insensitive' as const } }] } : {}) };
  const [users, total] = page
    ? await Promise.all([
        db.user.findMany({ where, include: { role: true }, orderBy: [sort === 'role' ? { role: { name: order } } : { [sort]: order } as Prisma.UserOrderByWithRelationInput, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
        db.user.count({ where }),
      ])
    : ([await db.user.findMany({ where, include: { role: true }, orderBy: { name: 'asc' } }), 0] as const);
  const rows = users.map((user) => publicUser(user));
  res.json(page ? { rows, total, page, pageSize } : rows);
});
app.post('/users', allow(['ADMIN']), async (req, res) => {
  const data = userSchema.parse(req.body);
  const role = await db.role.findUniqueOrThrow({ where: { name: data.role } });
  const row = await db.$transaction(async (tx) => {
    const row = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        registration: data.registration,
        phone: data.phone,
        position: data.position,
        photo: data.photo,
        notes: data.notes,
        departmentId: data.departmentId,
        passwordHash: await bcrypt.hash(data.password, 12),
        roleId: role.id,
        active: data.active,
      },
      include: { role: true },
    });
    await tx.auditLog.create({
      data: { userId: req.session.id, operation: 'CADASTRO USUÁRIO', recordId: row.id, ip: req.ip },
    });
    return row;
  });
  res.status(201).json(publicUser(row));
});
app.get('/audit', allow(['ADMIN']), async (req, res) => {
  const page = z.coerce.number().int().min(1).default(1).parse(req.query.page);
  const pageSize = z.coerce.number().int().min(1).max(100).default(25).parse(req.query.pageSize);
  const q = z.string().trim().max(200).default('').parse(req.query.q);
  const where: Prisma.AuditLogWhereInput = q
    ? {
        OR: [
          { operation: { contains: q, mode: 'insensitive' } },
          { recordId: { contains: q, mode: 'insensitive' } },
          { ip: { contains: q, mode: 'insensitive' } },
          { user: { name: { contains: q, mode: 'insensitive' } } },
        ],
      }
    : {};
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: { user: { select: { name: true } } },
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.auditLog.count({ where }),
  ]);
  res.json({ rows, total, page, pageSize });
});
app.post('/reports/log', allow(['ADMIN', 'MANAGER', 'VIEWER']), async (req, res) => {
  const report = z.string().min(1).max(100).parse(req.body.report);
  await db.auditLog.create({
    data: { userId: req.session.id, operation: 'RELATÓRIO', recordId: report, ip: req.ip },
  });
  res.json({ ok: true });
});
