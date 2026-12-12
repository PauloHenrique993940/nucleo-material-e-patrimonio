import { SearchSelect } from '../components/SearchSelect';
import { categoryLabel } from '../utils/format';
import { useEffect, useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Copy,
  Search,
  X,
  QrCode,
  FileSearch,
  SquarePen,
  ArrowLeftRight,
  Tags,
  ScanQrCode,
  Trash2,
  ArrowUpDown,
} from 'lucide-react';
import JsBarcode from 'jsbarcode';
import { api } from '../services/api';
import { entities } from '../schemas/entities';
import { useApp } from '../contexts/AppContext';
import { Modal } from '../components/Modal';
import { EntityForm } from '../components/EntityForm';
import { currency, date, status, roles, assetStatuses } from '../utils/format';
import type { Row } from '../types';
import { expiryInfo } from '../utils/expiry';
import { QrLabelEditor } from '../components/QrLabelEditor';
import { MaterialQrLabel } from '../components/MaterialQrLabel';
function BarcodeLabel({ row }: { row: Row }) {
  const ref = useRef<SVGSVGElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    try {
      JsBarcode(ref.current, row.barcode || row.code, {
        format: 'CODE128',
        width: 2,
        height: 65,
        fontSize: 16,
      });
    } catch {
      setError(
        'Cadastre um código de barras com letras sem acentos e números para gerar a etiqueta.',
      );
    }
  }, [row]);
  return (
    <div className="barcode-label">
      <h3>{row.name}</h3>
      <svg ref={ref} role="img" aria-label={`Código de barras ${row.barcode || row.code}`} />
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      <button disabled={!!error} className="primary" onClick={() => window.print()}>
        Imprimir etiqueta
      </button>
    </div>
  );
}
export function Entities({ kind }: { kind: string }) {
  const config = entities[kind];
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || ''),
    [active, setActive] = useState(''),
    [category, setCategory] = useState(''),
    [stock, setStock] = useState(''),
    [expiry, setExpiry] = useState(''),
    [sort, setSort] = useState(kind === 'assets' ? 'number' : 'name'),
    [desc, setDesc] = useState(false),
    [page, setPage] = useState(1),
    [editor, setEditor] = useState<Row | undefined | null>(null),
    [detail, setDetail] = useState<Row | null>(null),
    [transfer, setTransfer] = useState<Row | null>(null),
    [barcode, setBarcode] = useState<Row | null>(null),
    [qr, setQr] = useState<Row | null>(null),
    [qrEditor, setQrEditor] = useState(false),
    [replacementId, setReplacementId] = useState(''),
    [remove, setRemove] = useState<Row | null>(null),
    [removeMode, setRemoveMode] = useState('preserve'),
    [removeConfirmation, setRemoveConfirmation] = useState(''),
    [removing, setRemoving] = useState(false);
  const writable = !!user && config.writers.includes(user.role);
  const serverPaging = ['materials', 'assets', 'categories', 'suppliers', 'departments', 'users'].includes(kind);
  const pageSize = kind === 'materials' ? 25 : 15;
  const materialParams = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    q,
    sort,
    order: desc ? 'desc' : 'asc',
    ...(active ? { active } : {}),
    ...(category ? { categoryId: category } : {}),
    ...(stock ? { stock } : {}),
    ...(expiry ? { expiry } : {}),
  });
  const query = useQuery<{ rows: Row[]; total: number }>({
    queryKey: serverPaging ? [kind, materialParams.toString()] : [kind],
    queryFn: async () => {
      if (!serverPaging) {
        const rows = await api<Row[]>('/' + kind);
        return { rows, total: rows.length };
      }
      const data = await api<{ rows: Row[]; total: number }>(`/${kind}?${materialParams}`);
      return data;
    },
  });
  const lookups = useQuery<Record<string, Row[]>>({
    queryKey: ['entity-lookups'],
    queryFn: async () => {
      const [categories, suppliers, departments] = await Promise.all(
        ['categories', 'suppliers', 'departments'].map((k) => api<Row[]>('/' + k)),
      );
      return { categories, suppliers, departments };
    },
  });
  const history = useQuery<Row[]>({
    queryKey: [kind, 'history', detail?.id],
    queryFn: () => api(`/${kind}/${detail!.id}/history`),
    enabled: !!detail && ['assets', 'suppliers', 'departments'].includes(kind),
  });
  useEffect(() => {
    setQ(params.get('q') || '');
  }, [params]);
  useEffect(() => {
    setPage(1);
  }, [q, active, category, stock, expiry, kind, sort, desc]);
  const value = (r: Row, key: string): unknown =>
    key.split('.').reduce<unknown>(
      (current, part) =>
        current && typeof current === 'object'
          ? (current as Record<string, unknown>)[part]
          : undefined,
      r,
    );
  const filtered = serverPaging
    ? query.data?.rows || []
    : (query.data?.rows || [])
        .filter(
          (r) =>
            JSON.stringify(r).toLowerCase().includes(q.toLowerCase()) &&
            (!active || String(r.active) === active) &&
            (!category || r.categoryId === category) &&
            (!stock || status(r.quantity, r.minimum) === stock) &&
            (!expiry || expiryInfo(r.expiryDate).state === expiry),
        )
        .sort((a, b) => {
          const av = value(a, sort),
            bv = value(b, sort);
          return (
            (typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : String(av ?? '').localeCompare(String(bv ?? ''), 'pt-BR', { numeric: true })) *
            (desc ? -1 : 1)
          );
        });
  const total = serverPaging ? query.data?.total || 0 : filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const rows = serverPaging ? filtered : filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => {
    if (query.data && page > totalPages) setPage(totalPages);
  }, [query.data, page, totalPages]);
  const invalidate = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: [kind] }),
      cache.invalidateQueries({ queryKey: ['lookups'] }),
      cache.invalidateQueries({ queryKey: ['entity-lookups'] }),
      cache.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };
  const save = async (data: Record<string, unknown>) => {
    if (kind === 'users' && !data.departmentId) data.departmentId = null;
    if (kind === 'materials' && !data.supplierId) data.supplierId = null;
    try {
      await api(`/${kind}${editor?.id ? '/' + editor.id : ''}`, editor?.id ? 'PUT' : 'POST', data);
      toast('Cadastro salvo com sucesso.');
      setEditor(null);
      await invalidate();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const render = (r: Row, key: string) => {
    if (key === 'code' && kind === 'materials')
      return (
        <div className="material-code-cell">
          <span>{r.code || '—'}</span>
          <button
            type="button"
            className="copy-code-button"
            title="Copiar código"
            aria-label={`Copiar código ${r.code || ''}`}
            disabled={!r.code}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(String(r.code));
                toast('Código copiado.');
              } catch {
                toast('Não foi possível copiar o código. Tente novamente.', true);
              }
            }}
          >
            <Copy size={14} aria-hidden="true" />
          </button>
        </div>
      );
    if (key === 'departmentId')
      return lookups.data?.departments.find((item) => item.id === r.departmentId)?.name || '—';
    if (key === 'name' && kind === 'users')
      return (
        <span className="user-name-with-photo">
          {r.photo && <img className="profile-photo-mini" src={r.photo} alt="" />}
          {r.name}
        </span>
      );
    if (key === 'stockStatus') {
      const s = status(r.quantity, r.minimum);
      return (
        <span
          className={`badge ${s === 'Normal' ? 'normal' : s === 'Sem estoque' || s === 'Crítico' ? 'critical' : 'low'}`}
        >
          {s}
        </span>
      );
    }
    if (key === 'expiryDate') {
      const info = expiryInfo(r.expiryDate);
      return (
        <div className="expiry-cell">
          <span>{info.date}</span>
          <span
            className={`badge ${info.state === 'expired' ? 'critical' : info.state === 'soon' ? 'low' : info.state === 'missing' ? 'muted' : 'normal'}`}
          >
            {info.label}
          </span>
        </div>
      );
    }
    if (key === 'active')
      return (
        <span className={`badge ${r.active ? 'normal' : 'muted'}`}>
          {r.active ? 'Ativo' : 'Inativo'}
        </span>
      );
    if (['unitPrice', 'value'].includes(key)) return currency(r[key]);
    if (key === 'category.name' || (kind === 'categories' && key === 'name'))
      return <span className="category-chip">{categoryLabel(value(r, key))}</span>;
    if (key === 'status') return assetStatuses[r.status] || r.status;
    if (key === 'role') return roles[r.role];
    return String(value(r, key) ?? '—');
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">GESTÃO DO NÚCLEO</span>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>
        {kind === 'materials' && user?.role !== 'OPERATOR' && (
          <Link className="button" to="/reports">
            Exportar estoque em Excel
          </Link>
        )}
        <Link className="button" to="/settings">
          Personalizar aparência
        </Link>
        {kind === 'materials' && (
          <button onClick={() => setQrEditor(true)}>
            <QrCode size={18} /> Gerar todos os QR Codes / editor
          </button>
        )}
        {writable && (
          <button className="primary" onClick={() => setEditor(undefined)}>
            <Plus size={18} /> Novo cadastro
          </button>
        )}
      </div>
      {kind === 'users' && (
        <p className="hint">
          Para o portal de pedidos, cadastre uma conta própria da coordenação, com e-mail ou
          matrícula e senha exclusivos, perfil Coordenação — pedidos (Consulta) e setor
          correspondente. Contas de gestão não entram no portal de pedidos.
        </p>
      )}
      <section className="card">
        <div className="filters">
          <div className="search-input">
            <Search size={18} aria-hidden="true" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={kind === 'materials' ? 'Buscar por nome ou código…' : 'Pesquisar…'}
              aria-label={`Pesquisar ${config.title}`}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setQ('');
              }}
            />
            {q && (
              <button
                type="button"
                className="search-input-clear"
                aria-label="Limpar pesquisa"
                title="Limpar pesquisa"
                onClick={(e) => {
                  setQ('');
                  (e.currentTarget.previousElementSibling as HTMLInputElement)?.focus();
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          {kind !== 'assets' && (
            <select
              aria-label="Status do cadastro"
              value={active}
              onChange={(e) => setActive(e.target.value)}
            >
              <option value="">Todos os status</option>
              <option value="true">Ativos</option>
              <option value="false">Inativos</option>
            </select>
          )}
          {['materials', 'assets'].includes(kind) && (
            <SearchSelect
              label="Categoria"
              value={category}
              onChange={setCategory}
              options={[
                { value: '', label: 'Todas as categorias' },
                ...(lookups.data?.categories || []).map((c) => ({
                  value: c.id,
                  label: categoryLabel(c.name),
                })),
              ]}
            />
          )}
          {kind === 'materials' && (
            <select
              aria-label="Situação do estoque"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
            >
              <option value="">Todos os saldos</option>
              {['Normal', 'Baixo', 'Crítico', 'Sem estoque'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
          {kind === 'materials' && (
            <select
              aria-label="Filtrar por validade"
              value={expiry}
              onChange={(event) => setExpiry(event.target.value)}
            >
              <option value="">Todas as validades</option>
              <option value="expired">Vencidos</option>
              <option value="soon">Vencem em até 30 dias</option>
              <option value="valid">Validade acima de 30 dias</option>
              <option value="missing">Validade não informada</option>
            </select>
          )}
          <span className="record-count">{total} registros</span>
        </div>
        {query.isPending ? (
          <p className="empty" role="status">
            Carregando cadastros…
          </p>
        ) : query.isError ? (
          <p className="error-box" role="alert">
            {query.error.message}
          </p>
        ) : (
          <>
            <div className="table-wrap">
              <table className={`entity-table${kind === 'materials' ? ' materials-table' : ''}${kind === 'categories' ? ' categories-table' : ''}`}>
                <thead>
                  <tr>
                    {config.columns.map((c) => (
                      <th key={c.key} data-column={c.key}>
                        <button
                          className="sort-button"
                          onClick={() => {
                            setSort(c.key);
                            setDesc(sort === c.key ? !desc : false);
                          }}
                        >
                          {c.label}
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                    ))}
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      {config.columns.map((c) => (
                        <td
                          key={c.key}
                          data-column={c.key}
                          className={
                            kind === 'materials' && c.key === 'name'
                              ? 'material-name-cell'
                              : undefined
                          }
                        >
                          {render(r, c.key)}
                        </td>
                      ))}
                      <td>
                        <div className="row-actions">
                          <button
                            className="action-details"
                            aria-label={`Consultar ${kind === 'categories' ? categoryLabel(r.name) : r.name}`}
                            title="Consultar detalhes"
                            onClick={() => setDetail(r)}
                          >
                            <FileSearch size={17} />
                          </button>
                          {writable && (
                            <button
                              className="action-edit"
                              aria-label={`Editar ${kind === 'categories' ? categoryLabel(r.name) : r.name}`}
                              title="Editar cadastro"
                              onClick={() => setEditor(r)}
                            >
                              <SquarePen size={17} />
                            </button>
                          )}
                          {kind === 'assets' && writable && (
                            <button
                              className="action-transfer"
                              title="Transferir patrimônio"
                              aria-label={`Transferir ${r.name}`}
                              onClick={() => setTransfer(r)}
                            >
                              <ArrowLeftRight size={17} />
                            </button>
                          )}
                          {kind === 'materials' && (
                            <button
                              className="action-qrcode"
                              aria-label={`QR Code de ${r.name}`}
                              title="Gerar QR Code"
                              onClick={() => setQr(r)}
                            >
                              <ScanQrCode size={17} />
                            </button>
                          )}
                          {kind === 'materials' && (
                            <button
                              className="action-barcode"
                              title="Gerar código de barras"
                              aria-label={`Código de barras de ${r.name}`}
                              onClick={() => setBarcode(r)}
                            >
                              <Tags size={17} />
                            </button>
                          )}
                          {['materials', 'users', 'categories'].includes(kind) &&
                            user?.role === 'ADMIN' &&
                            r.id !== user.id && (
                              <button
                                className="action-delete"
                                title="Excluir cadastro"
                                aria-label={`Excluir ${kind === 'categories' ? categoryLabel(r.name) : r.name}`}
                                onClick={() => {
                                  setReplacementId('');
                                  setRemoveMode('preserve');
                                  setRemoveConfirmation('');
                                  setRemove(r);
                                }}
                              >
                                <Trash2 size={17} />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && (
                <p className="empty">
                  Nenhum registro encontrado. Ajuste os filtros ou crie um cadastro.
                </p>
              )}
            </div>
            <div className="pagination">
              <span>
                Página {Math.min(page, totalPages)} de {totalPages}
              </span>
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Próxima
              </button>
            </div>
          </>
        )}
      </section>
      {editor !== null && (
        <Modal
          title={`${editor ? 'Editar' : 'Novo'} ${config.singular}`}
          wide={config.fields.length > 8}
          onClose={() => setEditor(null)}
        >
          {kind === 'materials' && !editor && (
            <p className="hint">
              Todos os campos são opcionais. Código e nome serão gerados se estiverem vazios; o
              saldo inicial será zero.
            </p>
          )}
          <EntityForm
            key={editor?.id || 'new'}
            fields={[
              ...config.fields.map((f) =>
                kind === 'users' && f.key === 'password' ? { ...f, required: !editor } : f,
              ),
              ...(kind === 'materials' && !editor
                ? [
                    {
                      key: 'initialBalance',
                      label: 'Saldo inicial (opcional)',
                      type: 'number' as const,
                      min: 0,
                    },
                  ]
                : []),
            ]}
            initial={editor || {}}
            lookups={lookups.data}
            onSubmit={save}
            onCancel={() => setEditor(null)}
          />
          {kind === 'assets' && editor && (
            <p className="hint">Para alterar o setor, utilize a ação de transferência.</p>
          )}
        </Modal>
      )}
      {detail && (
        <Modal
          title={(kind === 'categories' ? categoryLabel(detail.name) : detail.name) || 'Detalhes'}
          onClose={() => setDetail(null)}
        >
          <dl className="detail-grid">
            {config.fields
              .filter((f) => f.key !== 'password')
              .map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>
                    {f.type === 'photo' ? (
                      detail[f.key] ? (
                        <img className="profile-photo-preview" src={detail[f.key]} alt={f.label} />
                      ) : (
                        'Sem foto'
                      )
                    ) : f.source ? (
                      f.source === 'categories' ? (
                        categoryLabel(
                          lookups.data?.categories.find((r) => r.id === detail[f.key])?.name,
                        )
                      ) : (
                        lookups.data?.[f.source]?.find((r) => r.id === detail[f.key])?.name || '—'
                      )
                    ) : f.key === 'expiryDate' ? (
                      render(detail, 'expiryDate')
                    ) : f.type === 'date' ? (
                      date(detail[f.key])
                    ) : typeof detail[f.key] === 'boolean' ? (
                      detail[f.key] ? (
                        'Sim'
                      ) : (
                        'Não'
                      )
                    ) : kind === 'categories' && f.key === 'name' ? (
                      categoryLabel(detail[f.key])
                    ) : (
                      String(detail[f.key] ?? '—')
                    )}
                  </dd>
                </div>
              ))}
            {kind === 'materials' && (
              <div>
                <dt>Quantidade atual</dt>
                <dd>{detail.quantity}</dd>
              </div>
            )}
          </dl>
          {detail.createdAt && <p className="hint">Cadastrado em {date(detail.createdAt)}</p>}
          {['assets', 'suppliers', 'departments'].includes(kind) && (
            <>
              <h3>Histórico</h3>
              {history.isPending ? (
                <p>Carregando…</p>
              ) : history.isError ? (
                <p role="alert">{history.error.message}</p>
              ) : (
                <div className="history-list">
                  {history.data?.map((h) => (
                    <article key={h.id}>
                      <strong>{h.material?.name || `${h.from?.name} → ${h.to?.name}`}</strong>
                      <span>
                        {date(h.date)} · {h.quantity ? `${h.quantity} unidades · ` : ''}
                        {h.user?.name}
                      </span>
                    </article>
                  ))}
                  {!history.data?.length && <p>Nenhum registro no histórico.</p>}
                </div>
              )}
            </>
          )}
        </Modal>
      )}
      {transfer && (
        <Modal title={`Transferir ${transfer.name}`} onClose={() => setTransfer(null)}>
          <EntityForm
            fields={[
              {
                key: 'departmentId',
                label: 'Setor de destino',
                type: 'select',
                source: 'departments',
                required: true,
              },
              { key: 'responsible', label: 'Novo responsável', required: true },
              { key: 'responsibleRegistration', label: 'Matrícula do novo responsável' },
              { key: 'responsiblePhone', label: 'Telefone do novo responsável' },
              { key: 'notes', label: 'Observações', type: 'textarea' },
            ]}
            lookups={lookups.data}
            onSubmit={async (data) => {
              try {
                await api(`/assets/${transfer.id}/transfer`, 'POST', data);
                toast('Transferência registrada.');
                setTransfer(null);
                await invalidate();
              } catch (e) {
                toast((e as Error).message, true);
              }
            }}
          />
        </Modal>
      )}
      {qrEditor && (
        <Modal title="Editor de etiquetas QR Code" wide onClose={() => setQrEditor(false)}>
          <QrLabelEditor />
        </Modal>
      )}
      {remove && kind === 'categories' && (
        <Modal title="Excluir categoria" onClose={() => !removing && setRemove(null)}>
          <p>
            Excluir a categoria <strong>{categoryLabel(remove.name)}</strong>?
          </p>
          <p>
            Se houver materiais ou bens vinculados, escolha para qual categoria eles devem ser
            transferidos.
          </p>
          <label>
            Categoria de destino
            <select
              value={replacementId}
              onChange={(e) => setReplacementId(e.target.value)}
              disabled={removing}
            >
              <option value="">Excluir somente se estiver vazia</option>
              {lookups.data?.categories
                .filter((c) => c.id !== remove.id && c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryLabel(c.name)}
                  </option>
                ))}
            </select>
          </label>
          <div className="form-actions">
            <button disabled={removing} onClick={() => setRemove(null)}>
              Cancelar
            </button>
            <button
              className="danger"
              disabled={removing}
              onClick={async () => {
                setRemoving(true);
                try {
                  await api(
                    '/categories/' + remove.id,
                    'DELETE',
                    replacementId ? { replacementId } : {},
                  );
                  setRemove(null);
                  toast('Categoria excluída.');
                  await invalidate();
                  await cache.invalidateQueries({ queryKey: ['materials'] });
                  await cache.invalidateQueries({ queryKey: ['assets'] });
                } catch (error) {
                  toast((error as Error).message, true);
                } finally {
                  setRemoving(false);
                }
              }}
            >
              {removing ? 'Excluindo…' : 'Confirmar exclusão'}
            </button>
          </div>
        </Modal>
      )}
      {barcode && (
        <Modal title="Etiqueta do material" onClose={() => setBarcode(null)}>
          <BarcodeLabel row={barcode} />
        </Modal>
      )}
      {qr && (
        <Modal title="QR Code do material" onClose={() => setQr(null)}>
          <MaterialQrLabel row={query.data?.rows.find((m) => m.id === qr.id) || qr} />
        </Modal>
      )}
      {remove && kind === 'users' && (
        <Modal title="Excluir usuário" onClose={() => !removing && setRemove(null)}>
          <p>
            Excluir o usuário <strong>{remove.name}</strong> ({remove.email})?
          </p>
          <p>
            O usuário será removido da lista e perderá o acesso ao sistema imediatamente. Suas
            movimentações e os registros de auditoria serão preservados.
          </p>
          <div className="form-actions">
            <button disabled={removing} onClick={() => setRemove(null)}>
              Cancelar
            </button>
            <button
              className="danger"
              disabled={removing}
              onClick={async () => {
                setRemoving(true);
                try {
                  await api('/users/' + remove.id, 'DELETE');
                  setRemove(null);
                  toast('Usuário excluído.');
                  await invalidate();
                } catch (e) {
                  toast((e as Error).message, true);
                } finally {
                  setRemoving(false);
                }
              }}
            >
              {removing ? 'Excluindo…' : 'Confirmar e excluir'}
            </button>
          </div>
        </Modal>
      )}
      {remove && kind === 'materials' && (
        <Modal title="Confirmar exclusão" onClose={() => !removing && setRemove(null)}>
          <p>
            Escolha como remover o material <strong>{remove.name}</strong>.
          </p>
          <label>
            Tipo de exclusão
            <select
              value={removeMode}
              onChange={(e) => {
                setRemoveMode(e.target.value);
                setRemoveConfirmation('');
              }}
              disabled={removing}
            >
              <option value="preserve">Remover dos cadastros e preservar o histórico</option>
              <option value="permanent">
                Apagar definitivamente o material e todas as movimentações dele
              </option>
            </select>
          </label>
          {removeMode === 'permanent' ? (
            <>
              <p className="field-error" role="alert">
                Esta opção apaga o material, suas entradas, saídas e estornos. Não pode ser
                desfeita.
              </p>
              <label>
                Digite o código {remove.code} para confirmar
                <input
                  value={removeConfirmation}
                  onChange={(e) => setRemoveConfirmation(e.target.value)}
                  disabled={removing}
                  autoComplete="off"
                />
              </label>
            </>
          ) : (
            <p>
              O material sairá dos cadastros e do estoque disponível. As movimentações permanecerão
              no histórico. O código continuará reservado.
            </p>
          )}
          <div className="form-actions">
            <button disabled={removing} onClick={() => setRemove(null)}>
              Cancelar
            </button>
            <button
              className="danger"
              disabled={
                removing || (removeMode === 'permanent' && removeConfirmation !== remove.code)
              }
              onClick={async () => {
                setRemoving(true);
                try {
                  await api('/materials/' + remove.id, 'DELETE', {
                    mode: removeMode,
                    confirmation: removeConfirmation,
                  });
                  setRemove(null);
                  toast('Material excluído.');
                  await invalidate();
                  await cache.invalidateQueries({ queryKey: ['movements'] });
                } catch (e) {
                  toast((e as Error).message, true);
                } finally {
                  setRemoving(false);
                }
              }}
            >
              {removing
                ? 'Removendo…'
                : removeMode === 'permanent'
                  ? 'Confirmar e apagar definitivamente'
                  : 'Confirmar e remover'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
