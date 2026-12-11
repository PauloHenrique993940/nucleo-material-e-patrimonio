import { Router } from 'express';
import { z } from 'zod';
import { db } from '../repositories/db.js';
import { stockStatus } from '../utils/status.js';
import { AppError } from '../utils/stock.js';
export const insights = Router();
insights.get('/alerts', async (_req, res) => {
  const materials = await db.material.findMany({
    where: { active: true, deletedAt: null },
    select: { id: true, name: true, code: true, quantity: true, minimum: true, unit: true },
    orderBy: [{ quantity: 'asc' }, { name: 'asc' }],
  });
  res.json(materials.filter((m) => m.quantity <= m.minimum).map((m) => ({
    ...m, status: stockStatus(m.quantity, m.minimum),
  })));
});
insights.get('/search', async (req, res) => {
  const q = z.string().trim().min(2).max(100).parse(req.query.q);
  const contains = { contains: q, mode: 'insensitive' as const };
  const [materials, assets, suppliers, departments] = await Promise.all([
    db.material.findMany({
      where: {
        deletedAt: null,
        OR: [{ name: contains }, { code: contains }, { barcode: contains }],
      },
      take: 8,
      select: { id: true, name: true, code: true },
    }),
    db.patrimony.findMany({
      where: { OR: [{ name: contains }, { number: contains }] },
      take: 8,
      select: { id: true, name: true, number: true },
    }),
    db.supplier.findMany({
      where: { OR: [{ name: contains }, { cnpj: contains }] },
      take: 8,
      select: { id: true, name: true },
    }),
    db.department.findMany({
      where: { OR: [{ name: contains }, { acronym: contains }] },
      take: 8,
      select: { id: true, name: true },
    }),
  ]);
  res.json({ materials, assets, suppliers, departments });
});
insights.get('/dashboard', async (_req, res) => {
  const now = new Date();
  const calendar = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const parts = (date: Date) => Object.fromEntries(
    calendar.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  const today = parts(now);
  const month = new Date(today.year + '-' + today.month + '-01T00:00:00-03:00');
  const startMonth = new Date(Date.UTC(Number(today.year), Number(today.month) - 12, 1));
  const start = new Date(startMonth.toISOString().slice(0, 10) + 'T00:00:00-03:00');
  const endOfToday = new Date(new Date(today.year + '-' + today.month + '-' + today.day + 'T00:00:00-03:00').getTime() + 86400000);
  const monthKey = (date: Date) => {
    const p = parts(date);
    return p.year + '-' + p.month;
  };
  const movementWhere = {
    date: { gte: start, lt: endOfToday },
    reversalOfId: null,
    reversal: { is: null },
  } as const;
  const [metrics, categoryGroups, alerts, monthlyMovements, topGroups, latest, assets, currentTotal, ledgerByMonth] = await Promise.all([
    db.$queryRaw<{ materials: number; quantity: number; low: number; empty: number; value: number }[]>`
      SELECT COUNT(*)::int AS materials, COALESCE(SUM(quantity), 0)::int AS quantity,
        COUNT(*) FILTER (WHERE quantity > 0 AND quantity <= minimum)::int AS low,
        COUNT(*) FILTER (WHERE quantity = 0)::int AS empty,
        COALESCE(SUM(quantity * "unitPrice"), 0)::float8 AS value
      FROM "Material" WHERE active = true AND "deletedAt" IS NULL
    `,
    db.material.groupBy({ by: ['categoryId'], where: { active: true, deletedAt: null }, _count: { _all: true } }),
    db.material.findMany({
      where: { active: true, deletedAt: null, quantity: { lte: 0 } },
      select: { id: true, name: true, quantity: true, minimum: true },
      orderBy: [{ quantity: 'asc' }, { name: 'asc' }],
    }).then(async (empty) => {
      const low = await db.material.findMany({
        where: { active: true, deletedAt: null, quantity: { gt: 0 }, minimum: { gt: 0 } },
        select: { id: true, name: true, quantity: true, minimum: true },
        orderBy: [{ quantity: 'asc' }, { name: 'asc' }],
      });
      return [...empty, ...low.filter((m) => m.quantity <= m.minimum)];
    }),
    db.$queryRaw<{ key: string; type: 'IN' | 'OUT'; quantity: number }[]>`
      SELECT TO_CHAR(DATE_TRUNC('month', date AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS key,
        type::text AS type, SUM(quantity)::int AS quantity
      FROM "StockMovement" WHERE date >= ${start} AND date < ${endOfToday}
        AND "reversalOfId" IS NULL AND NOT EXISTS (
          SELECT 1 FROM "StockMovement" reversal WHERE reversal."reversalOfId" = "StockMovement".id
        )
      GROUP BY 1, 2
    `,
    db.stockMovement.groupBy({
      by: ['materialId'], where: movementWhere, _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } }, take: 6,
    }),
    db.stockMovement.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      include: { material: true, department: true, user: { select: { name: true } } },
    }),
    db.patrimony.count(),
    db.material.aggregate({ _sum: { quantity: true } }),
    db.$queryRaw<{ key: string; quantity: number }[]>`
      SELECT TO_CHAR(DATE_TRUNC('month', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS key,
        SUM(CASE WHEN type = 'IN' THEN quantity ELSE -quantity END)::int AS quantity
      FROM "StockMovement" WHERE "createdAt" >= ${start} AND "createdAt" <= ${now}
      GROUP BY 1
    `,
  ]);
  const series = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + i, 1, 12));
    return {
      key: monthKey(d),
      month: d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', month: 'short', year: '2-digit' }),
      entrada: 0,
      saida: 0,
      estoque: 0,
    };
  });
  for (const movement of monthlyMovements) {
    const point = series.find((entry) => entry.key === movement.key);
    if (point) point[movement.type === 'IN' ? 'entrada' : 'saida'] = movement.quantity;
  }
  const currentMonthKey = today.year + '-' + today.month;
  const entryQuantity = monthlyMovements.find((m) => m.key === currentMonthKey && m.type === 'IN')?.quantity || 0;
  const exitQuantity = monthlyMovements.find((m) => m.key === currentMonthKey && m.type === 'OUT')?.quantity || 0;
  const topMaterials = topGroups.length
    ? await db.material.findMany({ where: { id: { in: topGroups.map((m) => m.materialId) } }, select: { id: true, name: true } })
    : [];
  const topNames = new Map(topMaterials.map((m) => [m.id, m.name]));
  const ledger = new Map(ledgerByMonth.map((m) => [m.key, m.quantity]));
  let balance = (currentTotal._sum.quantity || 0) - [...ledger.values()].reduce((sum, value) => sum + value, 0);
  for (const point of series) {
    balance += ledger.get(point.key) || 0;
    point.estoque = balance;
  }
  const categoryRows = categoryGroups.length
    ? await db.category.findMany({ where: { id: { in: categoryGroups.map((c) => c.categoryId) } }, select: { id: true, name: true } })
    : [];
  const categoryNames = new Map(categoryRows.map((c) => [c.id, c.name]));
  res.json({
    cards: {
      ...metrics[0],
      entries: entryQuantity,
      exits: exitQuantity,
      assets,
    },
    series,
    top: topGroups.map((row) => ({ name: topNames.get(row.materialId) || '', quantity: row._sum.quantity || 0 })),
    categories: categoryGroups.map((row) => ({ name: categoryNames.get(row.categoryId) || '', value: row._count._all })),
    latest,
    alerts: alerts.map((m) => ({
        id: m.id,
        name: m.name,
        quantity: m.quantity,
        status: stockStatus(m.quantity, m.minimum),
      })),
  });
});
const kinds = [
  'stock',
  'low',
  'empty',
  'entries',
  'exits',
  'movements',
  'department',
  'period',
  'used',
  'suppliers',
  'assets',
  'transfers',
] as const;
insights.get('/reports/:kind', async (req, res) => {
  if (!['ADMIN', 'MANAGER', 'VIEWER'].includes(req.session.role))
    throw new AppError(403, 'Seu perfil não permite relatórios.');
  const kind = z.enum(kinds).parse(req.params.kind);
  const from = req.query.from ? new Date(z.string().datetime().parse(req.query.from)) : undefined;
  const to = req.query.to ? new Date(z.string().datetime().parse(req.query.to)) : undefined;
  if (from && to && from > to) throw new AppError(400, 'Período inválido.');
  const date = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  const reportLimit = 10_000;
  const countRows = ['stock', 'low', 'empty'].includes(kind)
    ? await db.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM "Material" WHERE "deletedAt" IS NULL AND (${kind} = 'stock' OR (${kind} = 'low' AND quantity <= minimum) OR (${kind} = 'empty' AND quantity = 0))`
    : kind === 'transfers'
      ? await db.patrimonyTransfer.count({ where: { date } }).then((count) => [{ count }])
      : await db.stockMovement.count({
          where: {
            date,
            ...(kind === 'entries' ? { type: 'IN' as const } : kind === 'exits' ? { type: 'OUT' as const } : {}),
            ...(req.query.departmentId ? { departmentId: z.string().uuid().parse(req.query.departmentId) } : {}),
            ...(['department', 'period', 'used'].includes(kind)
              ? { OR: [{ type: 'OUT' as const, reversalOfId: null }, { type: 'IN' as const, reversalOf: { type: 'OUT' as const } }] }
              : {}),
          },
        }).then((count) => [{ count }]);
  if (countRows[0].count > reportLimit)
    throw new AppError(413, "Relatorio acima de 10.000 registros. Informe um periodo menor e tente novamente.");
  let rows: Record<string, unknown>[];
  if (['stock', 'low', 'empty'].includes(kind)) {
    const materials = await db.material.findMany({
      where: { deletedAt: null },
      include: { category: true, supplier: true },
      orderBy: { name: 'asc' },
    });
    rows = materials
      .filter(
        (m) => kind === 'stock' || (kind === 'empty' ? m.quantity === 0 : m.quantity <= m.minimum),
      )
      .map((m) => ({
        Código: m.code,
        Material: m.name,
        Categoria: m.category.name,
        Unidade: m.unit,
        Validade: m.expiryDate
          ? m.expiryDate.toISOString().slice(0, 10).split('-').reverse().join('/')
          : 'Não informada',
        Quantidade: m.quantity,
        Mínimo: m.minimum,
        'Valor unitário': Number(m.unitPrice),
        'Valor total': m.quantity * Number(m.unitPrice),
        Situação: stockStatus(m.quantity, m.minimum),
        Ativo: m.active ? 'Sim' : 'Não',
      }));
  } else if (kind === 'suppliers')
    rows = (await db.supplier.findMany({ orderBy: { name: 'asc' } })).map((s) => ({
      'Razão social': s.name,
      'Nome fantasia': s.tradeName,
      CNPJ: s.cnpj,
      Telefone: s.phone,
      'E-mail': s.email,
      Responsável: s.responsible,
      Ativo: s.active ? 'Sim' : 'Não',
    }));
  else if (kind === 'assets')
    rows = (
      await db.patrimony.findMany({
        include: { category: true, department: true },
        where: { acquisitionDate: date },
      })
    ).map((a) => ({
      Tombamento: a.number,
      Bem: a.name,
      Categoria: a.category.name,
      Setor: a.department.name,
      Responsável: a.responsible,
      Situação: a.status,
      Aquisição: a.acquisitionDate.toISOString(),
      Valor: Number(a.value),
    }));
  else if (kind === 'transfers')
    rows = (
      await db.patrimonyTransfer.findMany({
        where: { date },
        include: { patrimony: true, from: true, to: true, user: true },
      })
    ).map((t) => ({
      Data: t.date.toISOString(),
      Tombamento: t.patrimony.number,
      Origem: t.from.name,
      Destino: t.to.name,
      Responsável: t.responsible,
      Operador: t.user.name,
    }));
  else {
    const movements = await db.stockMovement.findMany({
      where: {
        date,
        ...(kind === 'entries'
          ? { type: 'IN' as const }
          : kind === 'exits'
            ? { type: 'OUT' as const }
            : ['department', 'period', 'used'].includes(kind)
              ? {
                  OR: [
                    { type: 'OUT' as const, reversalOfId: null },
                    { type: 'IN' as const, reversalOf: { type: 'OUT' as const } },
                  ],
                }
              : {}),
        ...(req.query.departmentId
          ? { departmentId: z.string().uuid().parse(req.query.departmentId) }
          : {}),
      },
      include: { material: true, department: true, supplier: true, user: true },
      orderBy: { date: 'asc' },
    });
    if (['department', 'period', 'used'].includes(kind)) {
      const groups = new Map<string, { quantity: number; value: number }>();
      for (const m of movements) {
        const key =
          kind === 'department'
            ? m.department?.name || 'Sem setor'
            : kind === 'period'
              ? m.date.toISOString().slice(0, 7)
              : `${m.material.code} — ${m.material.name}`;
        const row = groups.get(key) || { quantity: 0, value: 0 };
        const signed = m.type === 'OUT' ? m.quantity : -m.quantity;
        row.quantity += signed;
        row.value += signed * Number(m.unitPrice);
        groups.set(key, row);
      }
      rows = [...groups]
        .map(([name, v]) => ({ Grupo: name, Quantidade: v.quantity, 'Valor total': v.value }))
        .sort((a, b) => b.Quantidade - a.Quantidade);
    } else
      rows = movements.map((m) => ({
        Data: m.date.toISOString(),
        Material: m.material.name,
        Código: m.material.code,
        Tipo: m.type === 'IN' ? 'Entrada' : 'Saída',
        Quantidade: m.quantity,
        'Saldo anterior': m.previousBalance,
        'Saldo atual': m.currentBalance,
        Setor: m.department?.name || '',
        Fornecedor: m.supplier?.name || '',
        Responsável: m.user.name,
        'Valor total': m.quantity * Number(m.unitPrice),
        'Estorno de': m.reversalOfId || '',
      }));
  }
  const user = await db.user.findUniqueOrThrow({ where: { id: req.session.id } });
  await db.auditLog.create({
    data: { userId: req.session.id, operation: 'RELATÓRIO', recordId: kind, ip: req.ip },
  });
  res.json({
    title: 'Núcleo de Material e Patrimônio',
    issuedAt: new Date().toISOString(),
    user: user.name,
    from: from?.toISOString(),
    to: to?.toISOString(),
    kind,
    rows,
  });
});
