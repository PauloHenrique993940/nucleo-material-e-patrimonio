/** Importa somente saldos positivos; por padrao apenas simula. Nunca altera saldos existentes. */
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';

dotenv.config({ path: 'backend/.env', quiet: true });
const apply = process.argv.includes('--apply');
const inputIndex = process.argv.indexOf('--input');
const input = inputIndex < 0 ? '.artifacts/import-simpas/products.json' : process.argv[inputIndex + 1];
const source = JSON.parse(readFileSync(input, 'utf8'));
const sourceDir = path.dirname(input);
const hash = createHash('sha256').update(readFileSync(path.join(sourceDir, 'original.pdf'))).digest('hex');
if (hash !== source.sha256) throw new Error('Hash do PDF diverge da extracao.');
const pages = JSON.parse(readFileSync(path.join(sourceDir, 'pages.json'), 'utf8'));
const totalLine = pages.pages.flatMap(p => p.lines).find(l => l.items.some(i => i.text === 'Total de Itens:'));
const declaredTotal = Number(totalLine?.items.at(-1)?.text);
if (source.records.length !== declaredTotal || pages.pages.length !== source.pages || source.unhandled.length) throw new Error('Extracao nao reconciliada com o PDF.');
const canonical = s => s.normalize('NFC').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
const normalize = s => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const positive = source.records.filter(r => r.quantity > 0);
const seen = new Set();
const duplicateSource = [];
const candidates = [];
const reviewSource = [];
for (const r of positive) {
  if (seen.has(canonical(r.code))) { duplicateSource.push(r); continue; }
  seen.add(canonical(r.code));
  if (r.issues.length || !r.category?.name || !r.code.startsWith(`${r.category.code}.`)) { reviewSource.push(r); continue; }
  candidates.push(r);
}
if (source.records.some(r => r.quantity === null)) throw new Error('Saldo desconhecido no PDF.');
const batch = `SIMPAS-20261022-${hash.slice(0, 12)}`;
const output = path.join('backups', 'imports', batch);
mkdirSync(output, { recursive: true });
for (const name of ['original.pdf', 'products.json', 'pages.json', 'full-text.txt']) {
  const file = path.join(sourceDir, name);
  if (existsSync(file) && !existsSync(path.join(output, name))) copyFileSync(file, path.join(output, name));
}
const integer = z.number().int().min(0).max(2147483647);
const importedSchema = z.object({
  code: z.string().min(1).max(60), name: z.string().min(1).max(200), description: z.string().min(1).max(2000),
  categoryId: z.string().uuid(), unit: z.string().min(1).max(20), minimum: integer, maximum: integer,
  location: z.string().max(2000), notes: z.string().max(2000),
}).refine(r => r.maximum >= r.minimum);
const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL || process.env.DATABASE_URL });
const json = (name, data) => writeFileSync(path.join(output, name), JSON.stringify(data, null, 2));
function makeNotes(r, previous = '') {
  const marker = `Importacao ${batch}`;
  if (previous.includes(marker)) return previous;
  const provenance = { arquivo: 'REL_estoque simpas.pdf', sha256: hash, emissao: '22/10/2026', paginas: r.pages,
    codigoOriginal: r.code, familia: r.category, unidadeOriginal: r.raw.unit, saldoDocumento: r.raw.balance,
    estoqueMinimo: r.raw.minimum, estoqueMaximo: r.raw.maximum, pontoRessuprimento: r.raw.reorder,
    curva: r.raw.curve, situacao: r.raw.status, localOriginal: r.raw.location,
    valorUnitario: 'Nao informado no PDF; valor existente preservado ou padrao tecnico zero no novo cadastro.' };
  return [previous, `${marker}\n${JSON.stringify(provenance)}`].filter(Boolean).join('\n\n');
}
function categoryMatch(existing, r) {
  const full = `${r.category.code} — ${normalize(r.category.name)}`;
  return existing.filter(c => canonical(c.name) === canonical(full) || canonical(c.name) === canonical(r.category.name));
}
try {
 const outcome = await db.$transaction(async tx => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261022)`;
  if (apply) {
    const completed = await tx.auditLog.findFirst({ where: { recordId: batch, operation: 'IMPORTACAO SIMPAS CONCLUIDA' }, select: { id: true } });
    if (completed) return { alreadyApplied: true, batch, report: path.resolve(output, 'relatorio.md') };
    await tx.$executeRawUnsafe('LOCK TABLE "Material" IN SHARE ROW EXCLUSIVE MODE');
  }
  const [materials, categories, actor] = await Promise.all([
    tx.material.findMany(), tx.category.findMany(),
    tx.user.findFirst({ where: { active: true, deletedAt: null, role: { name: 'ADMIN' } }, select: { id: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  if (!actor) throw new Error('Administrador ativo ausente; nenhuma gravacao realizada.');
  if (apply) json('database-before-apply.json', { capturedAt: new Date().toISOString(), materials, categories });
  const report = { batch, sourceHash: hash, sourceFile: 'REL_estoque simpas.pdf', sourceDate: '2026-10-22',
    startedAt: new Date().toISOString(), applied: apply, pages: source.pages, analyzed: source.records.length,
    positive: positive.length, ignoredZero: source.records.filter(r => r.quantity === 0).length,
    ignoredNegative: source.records.filter(r => r.quantity < 0).length, duplicatedInPdf: duplicateSource.length,
    duplicatedInSystem: 0, imported: 0, updated: 0, unchanged: 0, createdCategories: 0,
    review: reviewSource.map(r => ({ code: r.code, pages: r.pages, reasons: r.issues })),
    balanceConflicts: [], items: [], categories: [], categoryNotices: [], beforeCount: materials.length };
  const newMaterials = [], newMovements = [], audits = [];
  const groupCounts = new Map();
  const categoryIds = new Map();
  for (const r of candidates) {
    const group = groupCounts.get(r.category.code) || { code: r.category.code, name: r.category.name, positive: 0, imported: 0, updated: 0, unchanged: 0, review: 0 };
    group.positive++; groupCounts.set(r.category.code, group);
    const matches = materials.filter(m => canonical(m.code) === canonical(r.code));
    if (matches.length) report.duplicatedInSystem++;
    if (matches.length > 1) { report.review.push({ code: r.code, pages: r.pages, reason: 'Mais de um cadastro existente corresponde ao codigo', ids: matches.map(m => m.id) }); group.review++; continue; }
    const existing = matches[0];
    if (existing && existing.quantity !== r.quantity) report.balanceConflicts.push({ code: r.code, name: r.description, pages: r.pages, existingCode: existing.code, currentQuantity: existing.quantity, pdfQuantity: r.quantity, deleted: !!existing.deletedAt, active: existing.active });
    if (existing && (existing.deletedAt || !existing.active)) {
      report.review.push({ code: r.code, pages: r.pages, reason: 'Cadastro removido ou inativo; nao recriado nem reativado', existingId: existing.id, currentQuantity: existing.quantity, pdfQuantity: r.quantity });
      report.items.push({ code: r.code, status: 'revisao', category: r.category, pages: r.pages }); group.review++; continue;
    }
    let categoryId = categoryIds.get(r.category.code);
    if (!categoryId) {
      const found = categoryMatch(categories, r);
      if (found.length > 1 || found.some(c => !c.active)) {
        report.review.push({ code: r.code, pages: r.pages, reason: 'Categoria existente ambigua ou inativa', category: r.category }); group.review++; continue;
      }
      if (found.length) categoryId = found[0].id;
      else {
        const data = { name: `${r.category.code} — ${normalize(r.category.name)}`, description: `Familia ${r.category.code} do SIMPAS; denominacao exatamente como impressa no PDF. Importacao ${batch}.` };
        categoryId = apply ? (await tx.category.create({ data })).id : randomUUID();
        categories.push({ id: categoryId, ...data, active: true }); report.createdCategories++;
      }
      categoryIds.set(r.category.code, categoryId);
    }
    const data = importedSchema.parse({ code: existing?.code || r.code,
      name: normalize(r.descriptionParts[0]), description: r.description, categoryId, unit: r.raw.unit,
      minimum: r.minimum, maximum: r.maximum, location: r.raw.location, notes: makeNotes(r, existing?.notes) });
    if (existing) {
      const changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => existing[key] !== value));
      if (Object.keys(changes).length) {
        if (apply) await tx.material.update({ where: { id: existing.id }, data: changes });
        report.updated++; group.updated++;
        report.items.push({ code: r.code, existingCode: existing.code, id: existing.id, status: 'atualizado_sem_alterar_saldo', pages: r.pages, category: r.category, preservedQuantity: existing.quantity, pdfQuantity: r.quantity, before: Object.fromEntries(Object.keys(changes).map(key => [key, existing[key]])), changes });
        audits.push({ userId: actor.id, operation: `IMPORTACAO SIMPAS ATUALIZACAO ${batch}`, recordId: existing.id });
      } else { report.unchanged++; group.unchanged++; report.items.push({ code: r.code, id: existing.id, status: 'ja_cadastrado_sem_alteracao', category: r.category, pages: r.pages }); }
    } else {
      const id = randomUUID();
      newMaterials.push({ id, ...data, quantity: r.quantity, unitPrice: 0 });
      newMovements.push({ id: randomUUID(), materialId: id, type: 'IN', quantity: r.quantity, previousBalance: 0, currentBalance: r.quantity, userId: actor.id, notes: `Saldo inicial conforme PDF SIMPAS de 22/10/2026. ${batch}; paginas ${r.pages.join(', ')}; SHA256 ${hash}. Preco nao informado no documento.`, unitPrice: 0 });
      audits.push({ userId: actor.id, operation: `IMPORTACAO SIMPAS CADASTRO ${batch}`, recordId: id });
      report.imported++; group.imported++;
      report.items.push({ code: r.code, id, status: 'importado', category: r.category, pages: r.pages, quantity: r.quantity });
    }
  }
  for (const movement of newMovements) audits.push({ userId: actor.id, operation: `IMPORTACAO SIMPAS ENTRADA ${batch}`, recordId: movement.id });
  if (apply) {
    if (newMaterials.length) await tx.material.createMany({ data: newMaterials });
    if (newMovements.length) await tx.stockMovement.createMany({ data: newMovements });
    if (audits.length) await tx.auditLog.createMany({ data: audits });
    const after = await tx.material.findMany({ select: { id: true, code: true, quantity: true, deletedAt: true, active: true, unit: true, categoryId: true } });
    for (const before of materials) {
      const row = after.find(m => m.id === before.id);
      if (!row || row.quantity !== before.quantity || String(row.deletedAt) !== String(before.deletedAt) || row.active !== before.active) throw new Error(`Registro ou saldo existente alterado: ${before.code}`);
    }
    for (const item of newMaterials) {
      const row = after.find(m => m.id === item.id);
      if (!row || row.quantity !== item.quantity || row.unit !== item.unit || row.categoryId !== item.categoryId) throw new Error(`Importacao divergente: ${item.code}`);
    }
    const movementCount = await tx.stockMovement.count({ where: { id: { in: newMovements.map(m => m.id) } } });
    if (after.length !== materials.length + newMaterials.length || movementCount !== newMaterials.length) throw new Error('Totais finais nao reconciliados.');
    report.afterCount = after.length;
    report.initialMovements = movementCount;
    await tx.auditLog.create({ data: { userId: actor.id, operation: 'IMPORTACAO SIMPAS CONCLUIDA', recordId: batch } });
  }
  report.categories = [...groupCounts.values()].sort((a,b) => a.code.localeCompare(b.code));
  report.existingBalancesPreserved = true;
  report.pendingBalances = report.balanceConflicts.length;
  report.finishedAt = new Date().toISOString();
  if (report.imported + report.updated + report.unchanged + report.review.length + report.duplicatedInPdf !== positive.length) throw new Error('Classificacao final incompleta.');
  return report;
 }, { maxWait: 30000, timeout: 240000, isolationLevel: 'Serializable' });
 if (outcome.alreadyApplied) { console.log(JSON.stringify(outcome)); }
 else {
  const filename = apply ? 'relatorio.json' : 'simulacao.json'; json(filename, outcome);
  const escaped = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const columns = ['codigo','descricao','familia','categoria','unidade','saldo_pdf','minimo','maximo','ponto_ressuprimento','curva','situacao','local','paginas','resultado'];
  const csvRows = source.records.map(r => [r.code,r.description,r.category?.code,r.category?.name,r.raw.unit,r.raw.balance,r.raw.minimum,r.raw.maximum,r.raw.reorder,r.raw.curve,r.raw.status,r.raw.location,r.pages.join(', '),r.quantity<=0?'ignorado_saldo_nao_positivo':outcome.items.find(i=>i.code===r.code)?.status||'revisao']);
  writeFileSync(path.join(output, apply?'produtos-conferidos.csv':'simulacao-produtos.csv'), '\uFEFF'+[columns,...csvRows].map(row=>row.map(escaped).join(';')).join('\r\n'));
  const markdown = [`# Importacao SIMPAS — ${apply?'executada':'simulacao'}`, '', `Lote: ${batch}`, `PDF: REL_estoque simpas.pdf; emissao 22/10/2026; ${source.pages} paginas.`, `SHA256: ${hash}`, '', '| Indicador | Quantidade |', '|---|---:|', ...Object.entries({Analisados:outcome.analyzed,'Com saldo positivo':outcome.positive,'Novos importados':outcome.imported,'Cadastros atualizados (sem alterar saldo)':outcome.updated,'Ja cadastrados sem alteracao':outcome.unchanged,'Ignorados com saldo zero':outcome.ignoredZero,'Ignorados com saldo negativo':outcome.ignoredNegative,'Duplicados no PDF':outcome.duplicatedInPdf,'Codigos ja existentes no sistema':outcome.duplicatedInSystem,'Categorias criadas':outcome.createdCategories,'Cadastros para revisao':outcome.review.length,'Saldos aguardando confirmacao':outcome.balanceConflicts.length}).map(([key,n])=>`| ${key} | ${n} |`), '', 'Os codigos existentes foram comparados tambem sem pontuacao. Duplicados no sistema sao uma contagem informativa e ja estao incluidos entre atualizados/inalterados/revisao.', 'Nenhum produto foi excluido. Saldos, situacao de exclusao/inativacao, precos, fornecedores e historico existentes foram preservados.', 'Os nomes usam a primeira linha descritiva do PDF; a descricao completa, incluindo continuacoes entre paginas, permanece no campo descricao.', 'Familias preservam codigo e denominacao do documento, inclusive abreviacoes e trechos truncados na propria impressao; nao foram completados por suposicao.', 'O PDF nao informa precos nem fornecedores. Novos registros usam o padrao tecnico de valor zero, explicitamente identificado como nao informado nas observacoes.', 'Originais, extracao integral e retrato anterior ao banco estao neste diretorio. Observacoes e auditoria do banco identificam o lote e a origem.', '', '## Saldos que exigem confirmacao', '', '| Codigo | Saldo atual | Saldo PDF | Paginas | Situacao |', '|---|---:|---:|---|---|', ...outcome.balanceConflicts.map(c=>`| ${c.code} | ${c.currentQuantity} | ${c.pdfQuantity} | ${c.pages.join(', ')} | ${c.deleted?'Cadastro removido; nao reativado':'Saldo atual preservado'} |`), '', '## Cadastros para revisao', '', ...outcome.review.map(r=>`- ${r.code} — ${r.reason||r.reasons?.join('; ')}; paginas ${r.pages.join(', ')}.`), ...(outcome.review.length?[]:['Nenhum.']), '', '## Organizacao por familia', '', '| Familia | Categoria original | Positivos | Novos | Atualizados | Sem alteracao | Revisao |','|---|---|---:|---:|---:|---:|---:|', ...outcome.categories.map(c=>`| ${c.code} | ${c.name} | ${c.positive} | ${c.imported} | ${c.updated} | ${c.unchanged} | ${c.review} |`)];
  writeFileSync(path.join(output, apply?'relatorio.md':'simulacao.md'),markdown.join('\n'));
  console.log(JSON.stringify({applied:apply,batch,analyzed:outcome.analyzed,positive:outcome.positive,imported:outcome.imported,updated:outcome.updated,ignoredZero:outcome.ignoredZero,duplicatedInSystem:outcome.duplicatedInSystem,createdCategories:outcome.createdCategories,review:outcome.review.length,pendingBalances:outcome.balanceConflicts.length,report:path.resolve(output,apply?'relatorio.md':'simulacao.md')},null,2));
 }
} catch(error) {
 json(`erro-${Date.now()}.json`,{batch,applied:false,message:error.message,at:new Date().toISOString()});
 console.error(error.message); process.exitCode=1;
} finally { await db.$disconnect(); }
