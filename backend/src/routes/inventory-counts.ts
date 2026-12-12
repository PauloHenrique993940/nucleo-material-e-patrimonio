import { Router } from 'express';
import { z } from 'zod';
import { db } from '../repositories/db.js';
import { allow, writers } from '../middlewares/auth.js';
import { AppError } from '../utils/stock.js';
import { allocateStockLots, receiveStockLot, refreshMaterialExpiry } from '../services/lots.js';

export const inventoryCounts = Router();
const manager = allow(['ADMIN', 'MANAGER']);
const canCount = allow(writers);
const idSchema = z.string().uuid();
const linesSchema = z.array(z.object({
  materialId: idSchema,
  countedQuantity: z.number().int().min(0).max(2_147_483_647),
  countedAt: z.string().datetime().optional(),
})).max(5000).refine((lines) => new Set(lines.map((line) => line.materialId)).size === lines.length, {
  message: 'Cada material pode aparecer apenas uma vez na contagem.',
});

inventoryCounts.get('/inventory-counts', async (req, res) => {
  const page = z.coerce.number().int().min(1).default(1).parse(req.query.page);
  const pageSize = z.coerce.number().int().min(1).max(100).default(20).parse(req.query.pageSize);
  const status = req.query.status
    ? z.enum(['DRAFT', 'APPROVED', 'APPLIED', 'CANCELLED']).parse(req.query.status)
    : undefined;
  const where = status ? { status } : {};
  const [rows, total] = await Promise.all([
    db.inventoryCount.findMany({
      where,
      include: {
        createdBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        _count: { select: { lines: true } },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.inventoryCount.count({ where }),
  ]);
  res.json({ rows, total, page, pageSize });
});

inventoryCounts.get('/inventory-counts/:id', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const row = await db.inventoryCount.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      lines: {
        include: { material: { select: { code: true, name: true, unit: true, location: true, shelf: true, quantity: true } }, appliedMovement: true },
        orderBy: [{ material: { name: 'asc' } }, { id: 'asc' }],
      },
      events: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!row) throw new AppError(404, 'Contagem não encontrada.');
  res.json(row);
});

inventoryCounts.post('/inventory-counts', canCount, async (req, res) => {
  const data = z.object({ title: z.string().trim().max(200).default('') }).strict().parse(req.body);
  const row = await db.$transaction(async (tx) => {
    const count = await tx.inventoryCount.create({ data: { title: data.title, createdById: req.session.id } });
    await tx.inventoryCountEvent.create({ data: { countId: count.id, userId: req.session.id, operation: 'RASCUNHO CRIADO' } });
    await tx.auditLog.create({ data: { userId: req.session.id, operation: 'INÍCIO CONTAGEM', recordId: count.id, ip: req.ip } });
    return count;
  });
  res.status(201).json(row);
});

inventoryCounts.put('/inventory-counts/:id', canCount, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const data = z.object({ title: z.string().trim().max(200), lines: linesSchema }).strict().parse(req.body);
  const row = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "InventoryCount" WHERE id = ${id} FOR UPDATE`;
    const current = await tx.inventoryCount.findUnique({ where: { id }, include: { lines: true } });
    if (!current) throw new AppError(404, 'Contagem não encontrada.');
    if (current.status !== 'DRAFT') throw new AppError(409, 'Somente rascunhos podem ser alterados.');
    const prior = new Map(current.lines.map((line) => [line.materialId, line]));
    const existingIds = data.lines.map((line) => line.materialId);
    const materials = existingIds.length
      ? await tx.material.findMany({ where: { id: { in: existingIds }, deletedAt: null }, select: { id: true, quantity: true, active: true } })
      : [];
    if (materials.length !== existingIds.length) throw new AppError(400, 'A contagem contém material inexistente ou removido.');
    const materialMap = new Map(materials.map((material) => [material.id, material]));
    await tx.inventoryCountLine.deleteMany({
      where: { countId: id, ...(existingIds.length ? { materialId: { notIn: existingIds } } : {}) },
    });
    for (const line of data.lines) {
      const old = prior.get(line.materialId);
      const material = materialMap.get(line.materialId)!;
      await tx.inventoryCountLine.upsert({
        where: { countId_materialId: { countId: id, materialId: line.materialId } },
        create: { countId: id, materialId: line.materialId, expectedQuantity: material.quantity, countedQuantity: line.countedQuantity, ...(line.countedAt ? { countedAt: new Date(line.countedAt) } : {}) },
        update: { countedQuantity: line.countedQuantity, countedAt: line.countedAt ? new Date(line.countedAt) : new Date(), ...(old ? {} : { expectedQuantity: material.quantity }) },
      });
    }
    const updated = await tx.inventoryCount.update({
      where: { id },
      data: { title: data.title, updatedAt: new Date() },
      include: { lines: { include: { material: { select: { code: true, name: true, unit: true, quantity: true } } } } },
    });
    await tx.inventoryCountEvent.create({ data: { countId: id, userId: req.session.id, operation: 'RASCUNHO ATUALIZADO' } });
    return updated;
  });
  res.json(row);
});

inventoryCounts.post('/inventory-counts/:id/approve', manager, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const row = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "InventoryCount" WHERE id = ${id} FOR UPDATE`;
    const count = await tx.inventoryCount.findUnique({ where: { id }, include: { lines: { include: { material: true } } } });
    if (!count) throw new AppError(404, 'Contagem não encontrada.');
    if (count.status !== 'DRAFT') throw new AppError(409, 'A contagem não está mais em rascunho.');
    if (!count.lines.length) throw new AppError(400, 'Registre ao menos um material antes de aprovar.');
    for (const line of count.lines) {
      await tx.$queryRaw`SELECT id FROM "Material" WHERE id = ${line.materialId} FOR UPDATE`;
      const current = await tx.material.findUnique({ where: { id: line.materialId } });
      if (!current || current.deletedAt || !current.active) throw new AppError(409, `O material ${line.material.code} não está ativo.`);
      if (current.quantity !== line.expectedQuantity)
        throw new AppError(409, `O saldo de ${line.material.code} mudou após a contagem. Reconfira esse material.`);
    }
    const approved = await tx.inventoryCount.update({ where: { id }, data: { status: 'APPROVED', approvedById: req.session.id, approvedAt: new Date() } });
    await tx.inventoryCountEvent.create({ data: { countId: id, userId: req.session.id, operation: 'APROVADA' } });
    await tx.auditLog.create({ data: { userId: req.session.id, operation: 'APROVAÇÃO INVENTÁRIO', recordId: id, ip: req.ip } });
    return approved;
  });
  res.json(row);
});

inventoryCounts.post('/inventory-counts/:id/apply', manager, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "InventoryCount" WHERE id = ${id} FOR UPDATE`;
    const count = await tx.inventoryCount.findUnique({ where: { id }, include: { lines: { include: { material: true } } } });
    if (!count) throw new AppError(404, 'Contagem não encontrada.');
    if (count.status !== 'APPROVED') throw new AppError(409, 'A contagem precisa ser aprovada antes de aplicar os ajustes.');
    const adjustments = [];
    for (const line of [...count.lines].sort((a, b) => a.materialId.localeCompare(b.materialId))) {
      await tx.$queryRaw`SELECT id FROM "Material" WHERE id = ${line.materialId} FOR UPDATE`;
      const material = await tx.material.findUnique({ where: { id: line.materialId } });
      if (!material || material.deletedAt || !material.active) throw new AppError(409, `O material ${line.material.code} não está ativo.`);
      if (material.quantity !== line.expectedQuantity)
        throw new AppError(409, `O saldo de ${line.material.code} mudou após a aprovação. Cancele e refaça a contagem.`);
      const delta = line.countedQuantity - material.quantity;
      if (!delta) continue;
      const movementType = delta > 0 ? 'IN' : 'OUT';
      const quantity = Math.abs(delta);
      const currentBalance = line.countedQuantity;
      const movement = await tx.stockMovement.create({
        data: {
          materialId: material.id,
          type: movementType,
          quantity,
          previousBalance: material.quantity,
          currentBalance,
          userId: req.session.id,
          process: `Inventário físico ${count.id}`,
          purpose: 'Ajuste de saldo aprovado em contagem física.',
          notes: count.title,
          unitPrice: material.unitPrice,
        },
      });
      if (delta > 0) {
        const lot = await receiveStockLot(tx, { materialId: material.id, lotNumber: `INV-${count.id.slice(0, 8)}-${line.id.slice(0, 8)}`, quantity, unitPrice: material.unitPrice });
        await tx.stockLotAllocation.create({ data: { movementId: movement.id, lotId: lot.id, quantity } });
      } else {
        await allocateStockLots(tx, movement.id, material.id, quantity, { allowExpired: true });
      }
      await refreshMaterialExpiry(tx, material.id);
      await tx.material.update({ where: { id: material.id }, data: { quantity: currentBalance } });
      await tx.inventoryCountLine.update({ where: { id: line.id }, data: { appliedMovementId: movement.id } });
      adjustments.push({ materialId: material.id, movementId: movement.id, delta });
    }
    const applied = await tx.inventoryCount.update({ where: { id }, data: { status: 'APPLIED', appliedAt: new Date() } });
    await tx.inventoryCountEvent.create({ data: { countId: id, userId: req.session.id, operation: 'AJUSTES APLICADOS', note: `${adjustments.length} ajuste(s)` } });
    await tx.auditLog.create({ data: { userId: req.session.id, operation: 'APLICAÇÃO INVENTÁRIO', recordId: id, ip: req.ip } });
    return { count: applied, adjustments };
  }, { isolationLevel: 'Serializable' });
  res.json(result);
});

inventoryCounts.post('/inventory-counts/:id/cancel', manager, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const row = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "InventoryCount" WHERE id = ${id} FOR UPDATE`;
    const count = await tx.inventoryCount.findUnique({ where: { id } });
    if (!count) throw new AppError(404, 'Contagem não encontrada.');
    if (!['DRAFT', 'APPROVED'].includes(count.status)) throw new AppError(409, 'Esta contagem não pode ser cancelada.');
    const cancelled = await tx.inventoryCount.update({ where: { id }, data: { status: 'CANCELLED' } });
    await tx.inventoryCountEvent.create({ data: { countId: id, userId: req.session.id, operation: 'CANCELADA' } });
    await tx.auditLog.create({ data: { userId: req.session.id, operation: 'CANCELAMENTO INVENTÁRIO', recordId: id, ip: req.ip } });
    return cancelled;
  });
  res.json(row);
});
