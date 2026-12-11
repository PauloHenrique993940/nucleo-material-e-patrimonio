import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'docs/MANUAL-COMPLETO.md');
const output = path.join(root, 'docs/MANUAL-COMPLETO.pdf');
const lines = fs.readFileSync(source, 'utf8').split(/\r?\n/);
const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
const margin = 19;
const width = 172;
const bottom = 276;
const navy = [22, 42, 68];
const teal = [0, 111, 119];
let y = 25;
const sections = [];
const clean = (text) => text
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/\*\*|`/g, '')
  .replace(/[“”]/g, '"')
  .replace(/[‘’]/g, "'")
  .replace(/[–—]/g, '-')
  .replace(/→/g, '>');
function page() { doc.addPage(); y = 25; }
function room(height) { if (y + height > bottom) page(); }
function text(value, { size = 10, bold = false, color = navy, indent = 0 } = {}) {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  const wrapped = doc.splitTextToSize(clean(value), width - indent);
  const step = size * 0.3528 * 1.45;
  for (const line of wrapped) {
    room(step);
    doc.text(line, margin + indent, y);
    y += step;
  }
  y += 2.1;
}

doc.setProperties({
  title: 'Manual completo - Núcleo de Material e Patrimônio',
  subject: 'Uso, origem, tecnologias, administração e manutenção',
  author: 'Documentação do projeto Núcleo de Material e Patrimônio',
  keywords: 'estoque, patrimônio, manual, operação, tecnologias',
});
doc.setFillColor(...navy);
doc.rect(0, 0, 210, 297, 'F');
doc.setFillColor(...teal);
doc.rect(19, 47, 27, 3, 'F');
y = 72;
text('NÚCLEO DE MATERIAL\nE PATRIMÔNIO', { size: 27, bold: true, color: [255, 255, 255] });
y += 13;
text('Manual completo do sistema', { size: 20, color: [255, 255, 255] });
y += 10;
text('Origem e finalidade\nTecnologias e arquitetura\nUso passo a passo\nAdministração e manutenção', { size: 13, color: [207, 230, 234] });
y = 244;
text('Versão declarada do projeto: 1.0.0\nEdição: 23 de outubro de 2026\nBase: documentação e código locais', { size: 10, color: [207, 230, 234] });
page(); // Sumário preenchido depois, com as páginas efetivas.
page();
for (let i = 0; i < lines.length;) {
  const line = lines[i].trim();
  if (!line || line.startsWith('# ') || line === 'Núcleo de Material e Patrimônio') { i++; continue; }
  if (line.startsWith('## ')) {
    const title = line.slice(3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    const count = doc.splitTextToSize(clean(title), width).length;
    room(count * 7.7 + 22);
    y += 4;
    sections.push({ title, page: doc.getNumberOfPages(), y });
    text(title, { size: 15, bold: true, color: teal });
    y += 1;
    i++;
  } else if (line.startsWith('### ')) {
    room(29);
    y += 2;
    text(line.slice(4), { size: 11.5, bold: true, color: teal });
    i++;
  } else if (line.startsWith('|')) {
    const rows = [];
    while (i < lines.length && lines[i].trim().startsWith('|')) {
      const row = lines[i].trim().split('|').slice(1, -1).map((cell) => clean(cell.trim()));
      if (!row.every((cell) => /^:?-+:?$/.test(cell))) rows.push(row);
      i++;
    }
    room(22);
    autoTable(doc, {
      startY: y, head: [rows[0]], body: rows.slice(1),
      margin: { left: margin, right: margin, top: 24, bottom: 21 },
      tableWidth: width, theme: 'striped',
      styles: { font: 'helvetica', fontSize: 8.4, cellPadding: 2.6, overflow: 'linebreak', textColor: navy },
      headStyles: { fillColor: teal, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [241, 246, 248] },
      rowPageBreak: 'avoid',
    });
    y = doc.lastAutoTable.finalY + 7;
  } else if (line.startsWith('```')) {
    i++;
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.3);
    while (i < lines.length && !lines[i].trim().startsWith('```')) {
      const wrapped = doc.splitTextToSize(clean(lines[i]), width - 6);
      for (const codeLine of wrapped) {
        room(4.5);
        doc.setFillColor(240, 244, 247);
        doc.rect(margin, y - 3.3, width, 4.5, 'F');
        doc.setTextColor(...navy);
        doc.text(codeLine, margin + 3, y);
        y += 4.5;
      }
      i++;
    }
    y += 5;
    i++;
  } else {
    let paragraph = line;
    i++;
    if (!/^\d+\. |^- /.test(line)) {
      while (i < lines.length && lines[i].trim() && !/^(#|\||```|\d+\. |^- )/.test(lines[i].trim())) {
        paragraph += ` ${lines[i].trim()}`;
        i++;
      }
    }
    text(paragraph, { indent: /^\d+\. |^- /.test(line) ? 2 : 0 });
  }
}
doc.setPage(2);
y = 30;
text('Sumário', { size: 22, bold: true, color: teal });
y += 4;
for (const section of sections) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.7);
  const label = clean(section.title);
  const wrapped = doc.splitTextToSize(label, width - 13);
  if (y + wrapped.length * 4.6 > bottom) throw new Error('Sumário excedeu uma página. Ajuste o layout.');
  doc.setTextColor(...navy);
  doc.text(wrapped, margin, y);
  doc.text(String(section.page), 191, y, { align: 'right' });
  doc.link(margin, y - 3.5, width, wrapped.length * 4.6, { pageNumber: section.page, top: section.y });
  y += wrapped.length * 4.6 + 1.2;
}
const total = doc.getNumberOfPages();
for (let p = 2; p <= total; p++) {
  doc.setPage(p);
  doc.setDrawColor(210, 220, 226);
  doc.line(margin, 16, 191, 16);
  doc.line(margin, 282, 191, 282);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(83, 103, 120);
  doc.text('NÚCLEO DE MATERIAL E PATRIMÔNIO  |  MANUAL COMPLETO', margin, 12);
  doc.text('Edição 23/10/2026 - Uso, administração e manutenção', margin, 288);
  doc.text(`${p} / ${total}`, 191, 288, { align: 'right' });
}
doc.save(output);
console.log(JSON.stringify({ output, pages: total, chapters: sections.length, bytes: fs.statSync(output).size }));
