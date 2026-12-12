import { Router } from 'express';
import { z } from 'zod';
import { db } from '../repositories/db.js';
import { allow } from '../middlewares/auth.js';
import { photoSchema } from '../schemas/index.js';
import { AppError } from '../utils/stock.js';
export const team = Router();
export const teamMemberSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe o nome completo.').max(200),
    position: z.string().trim().min(2, 'Informe o cargo ou função.').max(200),
    registration: z
      .string()
      .trim()
      .max(60)
      .default('')
      .transform((value) => value || null),
    unit: z.string().trim().max(200).default(''),
    phone: z.string().trim().max(60).default(''),
    email: z
      .union([z.string().trim().email('E-mail inválido.').max(200), z.literal('')])
      .default(''),
    bio: z.string().trim().max(2000).default(''),
    photo: photoSchema,
  })
  .strict();
team.get('/team', async (req, res) => {
  const page = z.coerce.number().int().min(1).default(1).parse(req.query.page);
  const pageSize = z.coerce.number().int().min(1).max(100).default(20).parse(req.query.pageSize);
  const q = z.string().trim().max(200).default('').parse(req.query.q);
  const where = q ? {
    OR: [
      { name: { contains: q, mode: 'insensitive' as const } },
      { position: { contains: q, mode: 'insensitive' as const } },
      { unit: { contains: q, mode: 'insensitive' as const } },
    ],
  } : {};
  const [rows, total] = await Promise.all([
    db.teamMember.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
    db.teamMember.count({ where }),
  ]);
  res.json({ rows, total, page, pageSize });
});
team.post('/team', allow(['ADMIN', 'MANAGER']), async (req, res) => {
  const data = teamMemberSchema.parse(req.body);
  const row = await db.$transaction(async (tx) => {
    const row = await tx.teamMember.create({ data });
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: 'CADASTRO SERVIDOR EQUIPE',
        recordId: row.id,
        ip: req.ip,
      },
    });
    return row;
  });
  res.status(201).json(row);
});
team.put('/team/:id', allow(['ADMIN', 'MANAGER']), async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const data = teamMemberSchema.parse(req.body);
  const row = await db.$transaction(async (tx) => {
    const existing = await tx.teamMember.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Servidor não encontrado.');
    const row = await tx.teamMember.update({ where: { id }, data });
    await tx.auditLog.create({
      data: {
        userId: req.session.id,
        operation: 'ALTERAÇÃO SERVIDOR EQUIPE',
        recordId: row.id,
        ip: req.ip,
      },
    });
    return row;
  });
  res.json(row);
});
