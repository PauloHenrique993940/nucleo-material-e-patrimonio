import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { FileDown, Plus, Trash2 } from 'lucide-react';
import { escapeHTML } from '../utils/documentEditor';
import { localDocumentDate } from '../utils/documents';
import { useApp } from '../contexts/AppContext';

type Item = { name: string; quantity: string; unit: string; condition: string; notes: string; returned: string; returnCondition: string; justification: string };
type Caution = { id: string; number: string; date: string; institution: string; agency: string; coordination: string; address: string; logo: string; logoWidth: string; person: string; registration: string; position: string; department: string; destination: string; departure: string; expectedReturn: string; purpose: string; notes: string; statement: string; items: Item[]; pickupName: string; pickupDate: string; pickupTime: string; stockDeliverer: string; deliveryDate: string; authorizer: string; authorizerRole: string; returner: string; returnDate: string; returnTime: string; stockReceiver: string; receiveDate: string; returnNotes: string; status: string };
const key = 'travel-cautions-v1';
const blankItem = (): Item => ({ name: '', quantity: '1', unit: 'UN', condition: '', notes: '', returned: '0', returnCondition: '', justification: '' });
const createCaution = (number: string, userName: string): Caution => ({ id: crypto.randomUUID(), number, date: localDocumentDate(), institution: 'Secretaria da Segurança Pública', agency: '', coordination: '', address: '', logo: '', logoWidth: '120', person: '', registration: '', position: '', department: '', destination: '', departure: '', expectedReturn: '', purpose: '', notes: '', statement: 'Declaro que recebi os materiais relacionados neste documento, comprometendo-me a utilizá-los exclusivamente para a finalidade informada, zelar pela sua conservação e guarda durante o período da viagem, bem como realizar a devolução dos itens ao Núcleo de Material após o retorno, responsabilizando-me pela sua utilização e conservação conforme as normas institucionais aplicáveis.', items: [blankItem()], pickupName: '', pickupDate: '', pickupTime: '', stockDeliverer: userName, deliveryDate: '', authorizer: '', authorizerRole: '', returner: '', returnDate: '', returnTime: '', stockReceiver: '', receiveDate: '', returnNotes: '', status: 'Em elaboração' });
function readAll(): Caution[] { try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } }
function cautionPayload(caution: Caution) {
  return {
    number: caution.number, date: caution.date, institution: caution.institution, agency: caution.agency,
    coordination: caution.coordination, address: caution.address, logo: caution.logo, logoWidth: caution.logoWidth,
    person: caution.person, registration: caution.registration, position: caution.position,
    department: caution.department, destination: caution.destination, departure: caution.departure,
    expectedReturn: caution.expectedReturn, purpose: caution.purpose, notes: caution.notes,
    statement: caution.statement,
    items: caution.items.map(({ name, quantity, unit, condition, notes: itemNotes, returned, returnCondition, justification }) =>
      ({ name, quantity, unit, condition, notes: itemNotes, returned, returnCondition, justification })),
    pickupName: caution.pickupName, pickupDate: caution.pickupDate, pickupTime: caution.pickupTime,
    stockDeliverer: caution.stockDeliverer, deliveryDate: caution.deliveryDate,
    authorizer: caution.authorizer, authorizerRole: caution.authorizerRole, returner: caution.returner,
    returnDate: caution.returnDate, returnTime: caution.returnTime, stockReceiver: caution.stockReceiver,
    receiveDate: caution.receiveDate, returnNotes: caution.returnNotes, status: caution.status,
  };
}
function printCaution(c: Caution) {
  const t = escapeHTML;
  const logo = c.logo ? `<img src="${c.logo}" style="width:${Number(c.logoWidth) || 120}px;max-height:100px;object-fit:contain;filter:grayscale(1)">` : '';
  const itemRows = c.items.map((i, n) => `<tr><td>${n + 1}</td><td>${t(i.name)}</td><td>${t(i.quantity)} ${t(i.unit)}</td><td>${t(i.condition)}</td><td>${t(i.notes)}</td><td>${t(i.returned)} ${t(i.unit)}</td><td>${Math.max(0, Number(i.quantity || 0) - Number(i.returned || 0))} ${t(i.unit)}</td><td>${t(i.returnCondition)}</td><td>${t(i.justification)}</td></tr>`).join('');
  const sig = (title: string, name: string, date = '', time = '') => `<div class="sig"><div class="line"></div><b>${t(title)}</b><p>${t(name)}</p><small>${date ? `Data: ${t(date.split('-').reverse().join('/'))}` : ''} ${time ? `Hora: ${t(time)}` : ''}</small></div>`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Cautela ${t(c.number)}</title><style>@page{size:A4;margin:14mm}body{font:12px Arial;color:#000}header{display:flex;align-items:center;gap:18px;border-bottom:2px solid #000;padding-bottom:12px}header div{flex:1;text-align:center}h1{font-size:18px;margin:4px}h2{font-size:14px;margin:20px 0 8px;color:#000}p{margin:5px 0}.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px}.box{border:1px solid #000;padding:7px;min-height:18px}table{border-collapse:collapse;width:100%;font-size:9px}td,th{border:1px solid #000;padding:5px;text-align:left}th{background:#000;color:#fff}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:36px 28px;margin-top:22px}.sig{text-align:center;min-height:72px}.line{border-bottom:1px solid #000;margin-top:35px}.sig p{margin:4px}.muted{color:#000}@media print{thead{display:table-header-group}tr{break-inside:avoid}}</style></head><body><header>${logo}<div><b>${t(c.institution)}</b><p>${t(c.agency)} ${t(c.coordination)}</p><p>NÚCLEO DE MATERIAL</p><h1>CAUTELA DE MATERIAL PARA VIAGEM Nº ${t(c.number)}</h1><small>Emissão: ${t(c.date.split('-').reverse().join('/'))} ${c.address ? `· ${t(c.address)}` : ''}</small></div></header><h2>Solicitante e viagem</h2><div class="meta">${[['Nome',c.person],['Matrícula',c.registration],['Cargo/função',c.position],['Coordenação',c.coordination],['Setor de origem',c.department],['Destino',c.destination],['Saída',c.departure],['Retorno previsto',c.expectedReturn]].map(([a,b])=>`<div class="box"><b>${a}:</b> ${t(b)}</div>`).join('')}</div><h2>Finalidade</h2><div class="box">${t(c.purpose).replace(/\n/g,'<br>')}</div><h2>Materiais entregues e conferência da devolução</h2><table><thead><tr><th>#</th><th>Material</th><th>Entregue</th><th>Estado na entrega</th><th>Obs. entrega</th><th>Devolvido</th><th>Pendente</th><th>Estado na devolução</th><th>Justificativa</th></tr></thead><tbody>${itemRows}</tbody></table>${c.notes ? `<p><b>Observações:</b> ${t(c.notes)}</p>` : ''}<h2>Termo de responsabilidade</h2><div class="box">${t(c.statement)}</div><div class="signatures">${sig('Responsável pela retirada',c.pickupName || c.person,c.pickupDate,c.pickupTime)}${sig('Núcleo de Material — entrega',c.stockDeliverer,c.deliveryDate)}${c.authorizer ? sig(`Autorização · ${c.authorizerRole}`,c.authorizer) : ''}</div><h2>Registro da devolução</h2><div class="meta"><div class="box"><b>Responsável:</b> ${t(c.returner)}</div><div class="box"><b>Data e horário:</b> ${t(c.returnDate)} ${t(c.returnTime)}</div><div class="box"><b>Recebimento — Núcleo:</b> ${t(c.stockReceiver)}</div><div class="box"><b>Data do recebimento:</b> ${t(c.receiveDate)}</div></div><div class="box"><b>Observações do recebimento:</b> ${t(c.returnNotes)}</div><div class="signatures">${sig('Responsável pela devolução',c.returner,c.returnDate,c.returnTime)}${sig('Núcleo de Material — recebimento',c.stockReceiver,c.receiveDate)}</div><p class="muted">Situação: ${t(c.status)} · Cautela ${t(c.number)}</p><script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`;
  const win = window.open('', '_blank'); if (!win) throw new Error('Permita a abertura de janela para imprimir ou salvar em PDF.'); win.document.write(html); win.document.close();
}
const importedKey = 'travel-cautions-central-v1';
const pageSize = 20;

type CautionPage = { rows: Caution[]; total: number; page: number; pageSize: number; nextNumber: string };

async function resizeLogo(source: string): Promise<string> {
  if (!source) return '';
  const image = new Image();
  image.src = source;
  await image.decode();
  const scale = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível processar o logotipo.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.72, 0.58, 0.44, 0.3]) {
    const result = canvas.toDataURL('image/jpeg', quality);
    if (result.length <= 60_000) return result;
  }
  throw new Error('O logotipo não pôde ser reduzido ao tamanho permitido.');
}

export function TravelCaution() {
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<Caution | null>(null);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [isNewDraft, setIsNewDraft] = useState(false);
  const importing = useRef(false);
  const canManage = ['ADMIN', 'MANAGER'].includes(user?.role || '');
  const query = useQuery<CautionPage>({
    queryKey: ['travel-cautions', page, filter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), q: filter });
      return api(`/travel-cautions?${params}`);
    },
    enabled: !!user,
  });
  const rows = query.data?.rows || [];
  const total = query.data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!canManage || importing.current) return;
    try {
      if (localStorage.getItem(importedKey) === 'true') return;
    } catch {
      return;
    }
    importing.current = true;
    void (async () => {
      const legacy = readAll();
      for (const record of legacy) {
        const item = {
          ...cautionPayload(record),
          id: record.id,
          logo: await resizeLogo(record.logo).catch(() => {
            throw new Error(`Não foi possível migrar o logotipo da cautela ${record.number}. O registro local foi mantido.`);
          }),
        };
        await api('/travel-cautions/import-local', 'POST', { items: [item] });
      }
      localStorage.setItem(importedKey, 'true');
      localStorage.removeItem(key);
      await cache.invalidateQueries({ queryKey: ['travel-cautions'] });
      if (legacy.length) toast(`${legacy.length} cautela(s) locais foram sincronizadas com o sistema.`);
    })().catch((error) => toast((error as Error).message, true)).finally(() => {
      importing.current = false;
    });
  }, [cache, canManage, toast]);

  const nextNumber = query.data?.nextNumber || '000001';
  const update = (field: keyof Caution, value: string) =>
    setDraft((current) => current ? { ...current, [field]: value } : current);
  const start = (record?: Caution) => {
    if (!canManage) {
      if (record) { setDraft(structuredClone(record)); setIsNewDraft(false); }
      return;
    }
    setDraft(record ? structuredClone(record) : createCaution(nextNumber, user?.name || ''));
    setIsNewDraft(!record);
  };
  const save = async (): Promise<Caution | null> => {
    if (!draft) return null;
    if (!draft.person.trim() || !draft.destination.trim() || !draft.purpose.trim() || draft.items.some((item) =>
      !item.name.trim() || !Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) < 1 ||
      !Number.isSafeInteger(Number(item.returned)) || Number(item.returned) < 0 || Number(item.returned) > Number(item.quantity))) {
      toast('Preencha solicitante, destino e finalidade; confira materiais e quantidades devolvidas.', true);
      return null;
    }
    setBusy(true);
    try {
      const payload = { ...cautionPayload(draft), logo: await resizeLogo(draft.logo) };
      const saved = await api<Caution>(isNewDraft ? '/travel-cautions' : `/travel-cautions/${draft.id}`, isNewDraft ? 'POST' : 'PUT', payload);
      const result = { ...draft, ...saved, items: saved.items || draft.items };
      setDraft(result);
      setIsNewDraft(false);
      await cache.invalidateQueries({ queryKey: ['travel-cautions'] });
      toast('Cautela salva no sistema.');
      return result;
    } catch (error) {
      toast((error as Error).message, true);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const remove = async (record: Caution) => {
    setBusy(true);
    try {
      await api(`/travel-cautions/${record.id}`, 'DELETE');
      await cache.invalidateQueries({ queryKey: ['travel-cautions'] });
      toast('Cautela removida da lista.');
    } catch (error) {
      toast((error as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const chooseLogo = async (file?: File) => {
    if (!file || !draft) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('A imagem deve ter até 5 MB.', true);
      return;
    }
    const source = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Não foi possível abrir a imagem.'));
      reader.readAsDataURL(file);
    });
    try {
      update('logo', await resizeLogo(source));
    } catch (error) {
      toast((error as Error).message, true);
    }
  };

  return <section className="card travel-cautions">
    <div className="document-library-heading"><div><span className="eyebrow">RETIRADA E DEVOLUÇÃO</span><h2>Cautelas de material para viagem</h2><p>Registros compartilhados entre usuários autorizados. A cautela não altera o saldo do estoque.</p></div></div>
    <div className="form-actions">
      {canManage && <button className="primary" disabled={busy} onClick={() => start()}><Plus size={17}/> Nova cautela</button>}
      <input aria-label="Buscar cautela" placeholder="Buscar por número, responsável ou destino" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}/>
    </div>
    {query.isPending ? <p role="status" className="empty">Carregando cautelas…</p> : query.isError ? <p role="alert" className="error-box">{query.error.message}</p> : <>
      <div className="table-wrap"><table><thead><tr><th>Nº cautela</th><th>Responsável</th><th>Destino</th><th>Emissão</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
        {rows.map((record) => <tr key={record.id}><td>{record.number}</td><td>{record.person || '—'}</td><td>{record.destination || '—'}</td><td>{record.date.split('-').reverse().join('/')}</td><td>{record.status}</td><td><div className="row-actions"><button onClick={() => start(record)}>Abrir</button>{canManage && <button aria-label={`Excluir cautela ${record.number}`} disabled={busy} onClick={() => void remove(record)}><Trash2 size={16}/></button>}</div></td></tr>)}
      </tbody></table>{!rows.length && <p className="empty">Nenhuma cautela encontrada.</p>}</div>
      <div className="pagination"><span>{total} registros · Página {Math.min(page, pages)} de {pages}</span><button disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Anterior</button><button disabled={page >= pages} onClick={() => setPage((current) => current + 1)}>Próxima</button></div>
    </>}
    {draft && <div className="caution-form">
      <div className="form-actions"><h3>Cautela nº {draft.number}</h3><button type="button" onClick={() => setDraft(null)}>Fechar</button></div>
      <div className="form-grid">{([['institution','Instituição'],['agency','Secretaria / órgão'],['coordination','Coordenação'],['address','Endereço institucional'],['person','Nome do solicitante *'],['registration','Matrícula'],['position','Cargo / função'],['department','Setor de origem'],['destination','Destino da viagem *'],['departure','Data de saída'],['expectedReturn','Retorno previsto'],['date','Data de emissão']] as [keyof Caution,string][]).map(([field,label])=><label key={field}>{label}<input disabled={!canManage || busy} type={['departure','expectedReturn','date'].includes(field) ? 'date' : 'text'} value={String(draft[field])} onChange={(event)=>update(field,event.target.value)}/></label>)}
        {canManage && <label>Logotipo institucional<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event)=>void chooseLogo(event.target.files?.[0])}/></label>}
        <label>Largura do logotipo (px)<input disabled={!canManage || busy} type="number" min="40" max="300" value={draft.logoWidth} onChange={(event)=>update('logoWidth',event.target.value)}/></label></div>
      <label>Motivação / finalidade da viagem *<textarea disabled={!canManage || busy} rows={4} value={draft.purpose} onChange={(event)=>update('purpose',event.target.value)}/></label>
      <label>Observações gerais<textarea disabled={!canManage || busy} rows={2} value={draft.notes} onChange={(event)=>update('notes',event.target.value)}/></label>
      <div className="document-items-heading"><h3>Materiais — entrega e devolução</h3>{canManage && <button disabled={busy} onClick={()=>setDraft({...draft,items:[...draft.items,blankItem()]})}><Plus size={16}/>Adicionar material</button>}</div>
      {draft.items.map((item,index)=><div className="document-item caution-item" key={index}><strong className="document-item-number">Item {index+1}</strong>{([['name','Descrição *'],['quantity','Quantidade entregue'],['unit','Unidade'],['condition','Estado na entrega'],['notes','Observação da entrega'],['returned','Quantidade devolvida'],['returnCondition','Estado na devolução'],['justification','Justificativa de pendência/dano']] as [keyof Item,string][]).map(([field,label])=><label key={field}>{label}<input disabled={!canManage || busy} type={['quantity','returned'].includes(field)?'number':'text'} min="0" max={field==='returned'?item.quantity:undefined} step={['quantity','returned'].includes(field)?'1':undefined} value={item[field]} onChange={(event)=>setDraft({...draft,items:draft.items.map((current,index)=>current===item?{...current,[field]:event.target.value}:current)})}/></label>)}<p>Pendente: {Math.max(0,Number(item.quantity||0)-Number(item.returned||0))} {item.unit}</p>{canManage && <button className="document-remove-item" onClick={()=>setDraft({...draft,items:draft.items.filter((_,position)=>position!==index)})} disabled={busy || draft.items.length===1}><Trash2 size={17}/> Remover</button>}</div>)}
      <label>Termo editável<textarea disabled={!canManage || busy} rows={4} value={draft.statement} onChange={(event)=>update('statement',event.target.value)}/></label>
      <h3>Retirada / entrega</h3><div className="form-grid">{([['pickupName','Responsável pela retirada'],['pickupDate','Data da retirada'],['pickupTime','Horário'],['stockDeliverer','Servidor do Núcleo — entrega'],['deliveryDate','Data da entrega'],['authorizer','Responsável pela autorização'],['authorizerRole','Cargo / função do autorizador']] as [keyof Caution,string][]).map(([field,label])=><label key={field}>{label}<input disabled={!canManage || busy} type={field.toLowerCase().includes('date')?'date':'text'} value={String(draft[field])} onChange={(event)=>update(field,event.target.value)}/></label>)}</div>
      <h3>Devolução — preencher no retorno</h3><div className="form-grid">{([['returner','Responsável pela devolução'],['returnDate','Data da devolução'],['returnTime','Horário'],['stockReceiver','Servidor do Núcleo — recebimento'],['receiveDate','Data do recebimento']] as [keyof Caution,string][]).map(([field,label])=><label key={field}>{label}<input disabled={!canManage || busy} type={field.toLowerCase().includes('date')?'date':'text'} value={String(draft[field])} onChange={(event)=>update(field,event.target.value)}/></label>)}</div>
      <label>Observações do recebimento<textarea disabled={!canManage || busy} rows={3} value={draft.returnNotes} onChange={(event)=>update('returnNotes',event.target.value)}/></label>
      <p className="hint">O PDF inclui áreas independentes para assinatura manuscrita na retirada, na entrega e na devolução.</p>
      <div className="form-actions">{canManage && <button disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar cautela'}</button>}<button className="primary" disabled={busy} onClick={async()=>{const saved=canManage?await save():draft;if(!saved)return;try{printCaution(saved);}catch(error){toast((error as Error).message,true);}}}><FileDown size={17}/> Salvar e gerar PDF / imprimir</button></div>
    </div>}
  </section>;
}
