import { Prisma } from '@prisma/client';
import type { Prisma as PrismaTypes } from '@prisma/client';
import { AppError } from '../utils/stock.js';

type Transaction = PrismaTypes.TransactionClient;
type LotReceipt = {
  materialId: string;
  lotNumber: string;
  manufacturedAt?: Date | null;
  expiryDate?: Date | null;
  quantity: number;
  supplierId?: string;
  unitPrice: number | Prisma.Decimal;
  receivedAt?: Date;
};

export function utcToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export async function receiveStockLot(tx: Transaction, data: LotReceipt) {
  const lotNumber = data.lotNumber.trim();
  if (!lotNumber) throw new AppError(400, 'Informe o número do lote recebido.');
  if (data.expiryDate && data.expiryDate < utcToday())
    throw new AppError(400, 'Não é permitido receber um lote vencido.');
  if (data.manufacturedAt && data.expiryDate && data.manufacturedAt > data.expiryDate)
    throw new AppError(400, 'A fabricação não pode ocorrer depois da validade.');
  const prior = await tx.stockLot.findUnique({ where: { materialId_lotNumber: { materialId: data.materialId, lotNumber } } });
  if (prior && prior.expiryDate && data.expiryDate && prior.expiryDate.getTime() !== data.expiryDate.getTime())
    throw new AppError(409, 'A validade informada diverge da validade já registrada para este lote.');
  if (prior && prior.manufacturedAt && data.manufacturedAt && prior.manufacturedAt.getTime() !== data.manufacturedAt.getTime())
    throw new AppError(409, 'A fabricação informada diverge da data já registrada para este lote.');
  if (!prior) {
    return tx.stockLot.create({
      data: {
        materialId: data.materialId,
        lotNumber,
        manufacturedAt: data.manufacturedAt || null,
        expiryDate: data.expiryDate || null,
        receivedQuantity: data.quantity,
        availableQuantity: data.quantity,
        supplierId: data.supplierId || null,
        unitPrice: data.unitPrice,
        ...(data.receivedAt ? { receivedAt: data.receivedAt } : {}),
      },
    });
  }
  const receivedQuantity = prior.receivedQuantity + data.quantity;
  const weightedPrice = new Prisma.Decimal(prior.unitPrice)
    .mul(prior.receivedQuantity)
    .plus(new Prisma.Decimal(data.unitPrice).mul(data.quantity))
    .div(receivedQuantity)
    .toDecimalPlaces(2);
  return tx.stockLot.update({
    where: { id: prior.id },
    data: {
      receivedQuantity,
      availableQuantity: { increment: data.quantity },
      unitPrice: weightedPrice,
      manufacturedAt: prior.manufacturedAt || data.manufacturedAt || null,
      expiryDate: prior.expiryDate || data.expiryDate || null,
      supplierId: prior.supplierId || data.supplierId || null,
    },
  });
}

export async function allocateStockLots(
  tx: Transaction,
  movementId: string,
  materialId: string,
  quantity: number,
  { allowExpired = false }: { allowExpired?: boolean } = {},
) {
  const lots = await tx.stockLot.findMany({
    where: {
      materialId,
      availableQuantity: { gt: 0 },
      ...(!allowExpired ? { OR: [{ expiryDate: null }, { expiryDate: { gte: utcToday() } }] } : {}),
    },
    orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }, { id: 'asc' }],
  });
  let remaining = quantity;
  const allocations = [];
  for (const lot of lots) {
    if (!remaining) break;
    const allocated = Math.min(remaining, lot.availableQuantity);
    if (!allocated) continue;
    await tx.stockLot.update({ where: { id: lot.id }, data: { availableQuantity: { decrement: allocated } } });
    allocations.push(await tx.stockLotAllocation.create({ data: { movementId, lotId: lot.id, quantity: allocated } }));
    remaining -= allocated;
  }
  if (remaining) {
    const expired = await tx.stockLot.aggregate({ where: { materialId, expiryDate: { lt: utcToday() }, availableQuantity: { gt: 0 } }, _sum: { availableQuantity: true } });
    if (!allowExpired && expired._sum.availableQuantity)
      throw new AppError(409, 'O saldo disponível inclui unidades vencidas. A saída foi bloqueada; confira os lotes válidos.');
    throw new AppError(409, 'Os lotes disponíveis não cobrem o saldo informado. Confira o inventário físico antes de continuar.');
  }
  return allocations;
}

export async function allocateSpecificLots(
  tx: Transaction,
  movementId: string,
  allocations: { lotId: string; quantity: number }[],
  direction: 'IN' | 'OUT',
) {
  for (const allocation of allocations) {
    if (direction === 'OUT') {
      const result = await tx.stockLot.updateMany({
        where: { id: allocation.lotId, availableQuantity: { gte: allocation.quantity } },
        data: { availableQuantity: { decrement: allocation.quantity } },
      });
      if (!result.count) throw new AppError(409, 'O lote já não possui saldo suficiente para estornar este lançamento.');
    } else {
      await tx.stockLot.update({ where: { id: allocation.lotId }, data: { availableQuantity: { increment: allocation.quantity } } });
    }
    await tx.stockLotAllocation.create({ data: { movementId, lotId: allocation.lotId, quantity: allocation.quantity } });
  }
}

export async function refreshMaterialExpiry(tx: Transaction, materialId: string) {
  const earliestLot = await tx.stockLot.findFirst({
    where: { materialId, availableQuantity: { gt: 0 }, expiryDate: { not: null } },
    orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }, { id: 'asc' }],
    select: { expiryDate: true },
  });
  await tx.material.update({ where: { id: materialId }, data: { expiryDate: earliestLot?.expiryDate || null } });
}
