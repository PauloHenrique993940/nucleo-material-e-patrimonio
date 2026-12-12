import { db } from '../repositories/db.js';
import { nextBalance, AppError } from '../utils/stock.js';
import { movementSchema } from '../schemas/index.js';
import { z } from 'zod';
import { allocateSpecificLots, allocateStockLots, receiveStockLot, refreshMaterialExpiry } from './lots.js';
export async function move(
  data: z.infer<typeof movementSchema>,
  userId: string,
  ip?: string,
  reversalOfId?: string,
) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Material" WHERE id = ${data.materialId} FOR UPDATE`;
    const m = await tx.material.findUnique({ where: { id: data.materialId } });
    if (!m || m.deletedAt || (!m.active && !reversalOfId))
      throw new AppError(404, 'Material não disponível.');
    if (!reversalOfId && data.departmentId) {
      const department = await tx.department.findUnique({ where: { id: data.departmentId } });
      if (!department?.active) throw new AppError(400, 'Setor não disponível.');
    }
    if (!reversalOfId && data.supplierId) {
      const supplier = await tx.supplier.findUnique({ where: { id: data.supplierId } });
      if (!supplier?.active) throw new AppError(400, 'Fornecedor não disponível.');
    }
    const balance = nextBalance(m.quantity, data.quantity, data.type);
    await tx.material.update({ where: { id: m.id }, data: { quantity: balance } });
    const movement = await tx.stockMovement.create({
      data: {
        ...data,
        unitPrice: data.type === 'OUT' && !reversalOfId ? m.unitPrice : data.unitPrice,
        date: data.date ? new Date(data.date) : new Date(),
        previousBalance: m.quantity,
        currentBalance: balance,
        userId,
        reversalOfId,
      },
    });
    if (reversalOfId) {
      const original = await tx.stockMovement.findUnique({ where: { id: reversalOfId }, include: { lotAllocations: true } });
      if (original?.lotAllocations.length) {
        await allocateSpecificLots(tx, movement.id, original.lotAllocations.map((a) => ({ lotId: a.lotId, quantity: a.quantity })), data.type);
      } else if (data.type === 'IN') {
        await receiveStockLot(tx, { materialId: m.id, lotNumber: `ESTORNO-${movement.id}`, quantity: data.quantity, unitPrice: movement.unitPrice });
      } else {
        await allocateStockLots(tx, movement.id, m.id, data.quantity);
      }
    } else if (data.type === 'IN') {
      if (!data.lotNumber) throw new AppError(400, 'Informe o número do lote para registrar a entrada.');
      await receiveStockLot(tx, {
        materialId: m.id,
        lotNumber: data.lotNumber,
        manufacturedAt: data.manufacturedAt,
        expiryDate: data.lotExpiryDate,
        quantity: data.quantity,
        supplierId: data.supplierId,
        unitPrice: data.unitPrice,
        receivedAt: data.date ? new Date(data.date) : new Date(),
      });
    } else {
      await allocateStockLots(tx, movement.id, m.id, data.quantity);
    }
    await refreshMaterialExpiry(tx, m.id);
    await tx.auditLog.create({
      data: {
        userId,
        operation: reversalOfId ? 'ESTORNO' : data.type === 'IN' ? 'ENTRADA' : 'SAÍDA',
        recordId: movement.id,
        ip,
      },
    });
    return movement;
  });
}
