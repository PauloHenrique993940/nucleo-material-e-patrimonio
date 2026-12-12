import { Router } from 'express';
import { z } from 'zod';
import { db } from '../repositories/db.js';
import { allow } from '../middlewares/auth.js';
import { AppError } from '../utils/stock.js';

export const travelCautions = Router();
const writers = allow(['ADMIN', 'MANAGER']);
const text = (max = 2000) => z.string().trim().max(max).default('');
const itemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  quantity: z.string().regex(/^\d+$/).max(10),
  unit: z.string().trim().min(1).max(20).default('UN'),
  condition: text(500),
  notes: text(1000),
  returned: z.string().regex(/^\d+$/).max(10).default('0'),
  returnCondition: text(500),
  justification: text(1000),
}).refine((item) => Number(item.returned) <= Number(item.quantity), {
  message: 'A quantidade devolvida não pode ultrapassar a quantidade entregue.',
});
const cautionSchema = z.object({
  id: z.string().uuid().optional(),
  number: z.string().trim().min(1).max(40),
  date: z.string().trim().max(30),
  institution: text(200),
  agency: text(200),
  coordination: text(200),
  address: text(500),
  logo: z.string().max(60_000, 'A imagem do logotipo precisa ter até 45 KB.'),
  logoWidth: z.string().regex(/^\d{1,3}$/).default('120'),
  person: text(200),
  registration: text(60),
  position: text(200),
  department: text(200),
  destination: text(300),
  departure: text(30),
  expectedReturn: text(30),
  purpose: text(4000),
  notes: text(4000),
  statement: text(6000),
  items: z.array(itemSchema).min(1).max(100),
  pickupName: text(200),
  pickupDate: text(30),
  pickupTime: text(20),
  stockDeliverer: text(200),
  deliveryDate: text(30),
  authorizer: text(200),
  authorizerRole: text(200),
  returner: text(200),
  returnDate: text(30),
  returnTime: text(20),
  stockReceiver: text(200),
  receiveDate: text(30),
  returnNotes: text(4000),
  status: z.string().max(40).optional(),
}).strict();
type CautionInput = z.infer<typeof cautionSchema>;

function statusOf(caution: CautionInput) {
  if (!caution.pickupDate) return 'Em elaboração';
  if (!caution.returnDate) return 'Aguardando devolução';
  return caution.items.some((item) => Number(item.returned) < Number(item.quantity))
    ? 'Devolução parcial'
    : 'Finalizado';
}

function cautionData(caution: CautionInput) {
  const { id: _id, items, status: _status, ...fields } = caution;
  return {
    ...fields,
    status: statusOf(caution),
    items: {
      create: items.map((item, position) => ({ ...item, position })),
    },
  };
}

travelCautions.get('/travel-cautions/next-number', async (_req, res) => {
  const sequence = await db.travelCautionSequence.findUniqueOrThrow({ where: { id: 1 } });
  res.json({ number: String(sequence.value + 1n).padStart(6, '0') });
});

travelCautions.get('/travel-cautions', async (req, res) => {
  const page = z.coerce.number().int().min(1).default(1).parse(req.query.page);
  const pageSize = z.coerce.number().int().min(1).max(100).default(20).parse(req.query.pageSize);
  const q = z.string().trim().max(200).default('').parse(req.query.q);
  const status = z.string().trim().max(40).optional().parse(req.query.status);
  const where = {
    deletedAt: null,
    ...(status ? { status } : {}),
    ...(q ? { OR: [
      { number: { contains: q, mode: 'insensitive' as const } },
      { person: { contains: q, mode: 'insensitive' as const } },
      { destination: { contains: q, mode: 'insensitive' as const } },
    ] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.travelCaution.findMany({
      where,
      include: { items: { orderBy: { position: 'asc' } }, createdBy: { select: { name: true } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.travelCaution.count({ where }),
  ]);
  const sequence = await db.travelCautionSequence.findUniqueOrThrow({ where: { id: 1 } });
  res.json({ rows, total, page, pageSize, nextNumber: String(sequence.value + 1n).padStart(6, '0') });
});

travelCautions.post('/travel-cautions/import-local', writers, async (req, res) => {
  const data = z.object({ items: z.array(cautionSchema.extend({ id: z.string().uuid() })).max(100) }).strict().parse(req.body);
  const imported = await db.$transaction(async (tx) => {
    let count = 0;
    let maxNumber = 0n;
    for (const caution of data.items) {
      if (/^\d+$/.test(caution.number)) maxNumber = BigInt(caution.number) > maxNumber ? BigInt(caution.number) : maxNumber;
      const existing = await tx.travelCaution.findUnique({ where: { sourceId: caution.id } });
      if (existing) continue;
      const row = await tx.travelCaution.create({
        data: { ...cautionData(caution), sourceId: caution.id, createdById: req.session.id },
      });
      await tx.travelCautionEvent.create({ data: { cautionId: row.id, userId: req.session.id, operation: 'IMPORTAÇÃO LOCAL' } });
      await tx.auditLog.create({ data: { userId: req.session.id, operation: 'IMPORTAÇÃO CAUTELAS', recordId: row.id, ip: req.ip } });
      count += 1;
    }
    if (maxNumber > 0n) {
      const sequence = await tx.travelCautionSequence.findUniqueOrThrow({ where: { id: 1 } });
      if (sequence.value < maxNumber)
        await tx.travelCautionSequence.update({ where: { id: 1 }, data: { value: maxNumber } });
    }
    return count;
  });
  res.json({ imported });
});

travelCautions.post('/travel-cautions', writers, async (req, res) => {
  const caution = cautionSchema.omit({ id: true }).parse(req.body);
  if (!caution.person.trim() || !caution.destination.trim() || !caution.purpose.trim())
    throw new AppError(400, 'Informe solicitante, destino e finalidade.');
  const row = await db.$transaction(async (tx) => {
    const sequence = await tx.travelCautionSequence.update({ where: { id: 1 }, data: { value: { increment: 1n } } });
    const number = String(sequence.value).padStart(6, '0');
    const created = await tx.travelCaution.create({ data: { ...cautionData({ ...caution, number }), createdById: req.session.id } });
    await tx.travelCautionEvent.create({ data: { cautionId: created.id, userId: req.session.id, operation: 'CRIAÇÃO' } });
    await tx.auditLog.create({ data: { userId: req.session.id, operation: 'CADASTRO CAUTELA', recordId: created.id, ip: req.ip } });
    return created;
  });
  res.status(201).json(row);
});

travelCautions.put('/travel-cautions/:id', writers, async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const caution = cautionSchema.omit({ id: true }).parse(req.body);
  if (!caution.person.trim() || !caution.destination.trim() || !caution.purpose.trim())
    throw new AppError(400, 'Informe solicitante, destino e finalidade.');
  const row = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "TravelCaution" WHERE id = ${id} FOR UPDATE`;
    const current = await tx.travelCaution.findFirst({ where: { id, deletedAt: null } });
    if (!current) throw new AppError(404, 'Cautela não encontrada.');
    const { items, ...fields } = cautionData(caution);
    const updated = await tx.travelCaution.update({
      where: { id },
      data: { ...fields, items: { deleteMany: {}, create: items.create.map((item, position) => ({ ...item, position })) } },
      include: { items: { orderBy: { position: 'asc' } } },
    });
    await tx.travelCautionEvent.create({ data: { cautionId: id, userId: req.session.id, operation: 'ALTERAÇÃO' } });
    await tx.auditLog.create({ data: { userId: req.session.id, operation: 'ALTERAÇÃO CAUTELA', recordId: id, ip: req.ip } });
    return updated;
  });
  res.json(row);
});

travelCautions.delete('/travel-cautions/:id', writers, async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  await db.$transaction(async (tx) => {
    const result = await tx.travelCaution.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
    if (!result.count) throw new AppError(404, 'Cautela não encontrada.');
    await tx.travelCautionEvent.create({ data: { cautionId: id, userId: req.session.id, operation: 'EXCLUSÃO' } });
    await tx.auditLog.create({ data: { userId: req.session.id, operation: 'EXCLUSÃO CAUTELA', recordId: id, ip: req.ip } });
  });
  res.status(204).end();
});
