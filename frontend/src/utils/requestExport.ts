export type PortableRequest = {
  id: string;
  number: number;
  status: string;
  createdAt: string;
  purpose: string;
  department: { id: string; name: string };
  requester: { id: string; name: string };
  requesterName?: string;
  items: {
    code: string;
    name: string;
    unit: string;
    quantity: number;
    approvedQuantity?: number | null;
  }[];
  events: { status: string; createdAt: string; note: string; user: { name: string } }[];
};
const statuses: Record<string, string> = {
  PENDING: 'Pendente',
  AUTHORIZED: 'Autorizado',
  SHIPPED: 'Enviado',
  RECEIVED: 'Recebido',
  REJECTED: 'Recusado',
  CANCELLED: 'Cancelado',
};
const timestamp = (value: string) => new Date(value).toLocaleString('pt-BR');
export type RequestDirectory = {
  getFileHandle(
    name: string,
    options: { create: boolean },
  ): Promise<{
    createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
  }>;
};
export const canChooseRequestFolder = () => 'showDirectoryPicker' in window;
async function saveBlob(name: string, blob: Blob, directory?: RequestDirectory) {
  if (directory) {
    const handle = await directory.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function saveRequestFolder(order: PortableRequest) {
  const picker = (
    window as unknown as {
      showDirectoryPicker: (options: { mode: string }) => Promise<RequestDirectory>;
    }
  ).showDirectoryPicker;
  const directory = await picker.call(window, { mode: 'readwrite' });
  await saveRequestPDF(order, directory);
  await saveRequestJSON(order, directory);
}
export async function saveRequestPDF(order: PortableRequest, directory?: RequestDirectory) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF();
  const number = `PED-${String(order.number).padStart(5, '0')}`;
  doc.setFontSize(18);
  doc.text(`Pedido de materiais ${number}`, 14, 20);
  doc.setFontSize(10);
  const metadata = [
    ['Coordenação', order.department.name],
    ['Solicitante', order.requesterName || order.requester.name],
    ['Data do pedido', timestamp(order.createdAt)],
    ['Status na exportação', statuses[order.status] || order.status],
    ['Arquivo gerado em', timestamp(new Date().toISOString())],
    ['Finalidade', order.purpose],
  ];
  autoTable(doc, {
    startY: 28,
    body: metadata,
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold' } },
  });
  const getY = () =>
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  autoTable(doc, {
    startY: getY(),
    head: [['Código', 'Material', 'Solicitado', 'Aprovado', 'Unidade']],
    body: order.items.map((item) => [
      item.code,
      item.name,
      String(item.quantity),
      item.approvedQuantity == null ? '—' : String(item.approvedQuantity),
      item.unit,
    ]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [25, 69, 107] },
    columnStyles: {
      0: { cellWidth: 39 },
      2: { cellWidth: 22 },
      3: { cellWidth: 22 },
      4: { cellWidth: 18 },
    },
  });
  autoTable(doc, {
    startY: getY(),
    head: [['Data', 'Situação', 'Responsável', 'Observação']],
    body: order.events.map((event) => [
      timestamp(event.createdAt),
      statuses[event.status] || event.status,
      event.user.name,
      event.note || '—',
    ]),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [25, 69, 107] },
  });
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(90);
    doc.text(
      `Cópia do pedido na data da exportação. Consulte o sistema para o status atualizado. | ${i}/${doc.getNumberOfPages()}`,
      14,
      289,
      { maxWidth: 180 },
    );
  }
  await saveBlob(`${number}.pdf`, doc.output('blob'), directory);
}
export async function saveRequestJSON(order: PortableRequest, directory?: RequestDirectory) {
  const snapshot = {
    format: 'nucleo-material-request',
    version: 1,
    exportedAt: new Date().toISOString(),
    request: order,
  };
  await saveBlob(
    `PED-${String(order.number).padStart(5, '0')}.json`,
    new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' }),
    directory,
  );
}
