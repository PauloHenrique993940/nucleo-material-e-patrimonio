import { categoryLabel } from '../utils/format';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Download, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { Modal } from '../components/Modal';
import { currency } from '../utils/format';
import { expiryInfo } from '../utils/expiry';
import { exportExcelBundle, type Report } from '../utils/export';
import { countDifference, readCounts, replenishment, type Count } from '../utils/planning';
import type { Row } from '../types';
import './StockCenter.css';

const tabs = {
  inventory: 'Inventário físico',
  purchase: 'Reposição de estoque',
  expiry: 'Validades',
} as const;
type Tab = keyof typeof tabs;
type CountSummary = { id: string; title: string; status: 'DRAFT' | 'APPROVED' | 'APPLIED' | 'CANCELLED'; createdBy: { id: string; name: string }; _count: { lines: number } };
type CountDetail = CountSummary & { lines: { materialId: string; expectedQuantity: number; countedQuantity: number; countedAt: string }[] };
const planFor = (row: Row) =>
  replenishment({
    quantity: Number(row.quantity),
    minimum: Number(row.minimum || 0),
    maximum: Number(row.maximum || 0),
    unitPrice: row.unitPrice,
    active: row.active,
  });
export function StockCenter() {
  const { user, toast } = useApp();
  // Remount the draft when a different user starts a session.
  return (
      <StockCenterContent key={user!.id} userId={user!.id} userName={user!.name} userRole={user!.role} toast={toast} />
  );
}
function StockCenterContent({
  userId,
  userName,
  userRole,
  toast,
}: {
  userId: string;
  userName: string;
  userRole: string;
  toast: (text: string, error?: boolean) => void;
}) {
  const storageKey = 'nucleo-inventory-v1-' + userId;
  const migratedKey = 'nucleo-inventory-central-v1-' + userId;
  const cache = useQueryClient();
  const [counts, setCounts] = useState<Record<string, Count>>(() => {
    try {
      return readCounts(localStorage.getItem(storageKey));
    } catch {
      return {};
    }
  });
  const [tab, setTab] = useState<Tab>('inventory');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [scope, setScope] = useState('all');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [clear, setClear] = useState(false);
  const [saved, setSaved] = useState(true);
  const [countSessionId, setCountSessionId] = useState('');
  const [countTitle, setCountTitle] = useState('');
  const [countReady, setCountReady] = useState(false);
  const [countStatus, setCountStatus] = useState<CountSummary['status']>('DRAFT');
  const [countSyncError, setCountSyncError] = useState('');
  const [busyCountAction, setBusyCountAction] = useState(false);
  const initializingCount = useRef(false);
  const canApproveCount = ['ADMIN', 'MANAGER'].includes(userRole);
  const canCount = userRole !== 'VIEWER';
  const countsList = useQuery<{ rows: CountSummary[]; total: number }>({
    queryKey: ['inventory-counts'],
    queryFn: () => api('/inventory-counts?page=1&pageSize=100'),
  });
  const countDetail = useQuery<CountDetail>({
    queryKey: ['inventory-count', countSessionId],
    queryFn: () => api(`/inventory-counts/${countSessionId}`),
    enabled: !!countSessionId,
  });
  const query = useQuery<Row[]>({
    queryKey: ['stock-center-materials'],
    queryFn: () => api('/materials'),
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (countsList.isPending || countsList.isError || initializingCount.current) return;
    if (countSessionId) return;
    if (localStorage.getItem(migratedKey) !== 'true') {
      const legacy = readCounts(localStorage.getItem(storageKey));
      const legacyLines = Object.entries(legacy).map(([materialId, count]) => ({ materialId, countedQuantity: count.quantity, countedAt: count.at }));
      if (legacyLines.length) {
        initializingCount.current = true;
        void (async () => {
          const title = 'Contagem migrada deste dispositivo';
          const created = await api<{ id: string }>('/inventory-counts', 'POST', { title });
          await api(`/inventory-counts/${created.id}`, 'PUT', { title, lines: legacyLines });
          localStorage.setItem(migratedKey, 'true');
          setCountSessionId(created.id);
          setCountTitle(title);
          setCountStatus('DRAFT');
          setCountReady(false);
          await cache.invalidateQueries({ queryKey: ['inventory-counts'] });
        })().catch((error) => setCountSyncError((error as Error).message)).finally(() => {
          initializingCount.current = false;
        });
        return;
      }
      localStorage.setItem(migratedKey, 'true');
    }
    const remoteDraft = countsList.data?.rows.find((count) => count.status === 'DRAFT');
    const remoteApproved = canApproveCount ? countsList.data?.rows.find((count) => count.status === 'APPROVED') : undefined;
    const selected = remoteDraft || remoteApproved;
    if (selected) {
      setCountSessionId(selected.id);
      setCountTitle(selected.title);
      setCountStatus(selected.status);
      setCountReady(false);
      return;
    }
    setCountReady(true);
  }, [cache, canApproveCount, countSessionId, countsList.data, countsList.isError, countsList.isPending, migratedKey, storageKey]);
  useEffect(() => {
    if (!countSessionId || !countDetail.data || countDetail.data.id !== countSessionId) return;
    setCountTitle(countDetail.data.title);
    setCountStatus(countDetail.data.status);
    setCounts(Object.fromEntries(countDetail.data.lines.map((line) => [line.materialId, {
      quantity: line.countedQuantity,
      expected: line.expectedQuantity,
      at: line.countedAt,
    }])));
    setCountReady(true);
  }, [countDetail.data, countSessionId]);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(counts));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [counts, storageKey]);
  useEffect(() => {
    if (!countReady || !countSessionId || countStatus !== 'DRAFT') return;
    const timer = window.setTimeout(() => {
      void api(`/inventory-counts/${countSessionId}`, 'PUT', {
        title: countTitle,
        lines: Object.entries(counts).map(([materialId, count]) => ({ materialId, countedQuantity: count.quantity, countedAt: count.at })),
      }).then(() => {
        setCountSyncError('');
        setSaved(true);
        void cache.invalidateQueries({ queryKey: ['inventory-counts'] });
      }).catch((error) => {
        setSaved(false);
        setCountSyncError((error as Error).message);
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [cache, countReady, countSessionId, countStatus, countTitle, counts]);
  const materials = query.data || [];
  const active = materials.filter((row) => row.active !== false);
  const locationOptions = [
    ...new Map(
      active.map((row) => {
        const parts = [String(row.location || '').trim(), String(row.shelf || '').trim()];
        return [
          JSON.stringify(parts),
          {
            value: JSON.stringify(parts),
            label: parts.filter(Boolean).join(' · ') || 'Local não informado',
          },
        ] as const;
      }),
    ).values(),
  ].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  const locationFiltered = active.filter(
    (row) =>
      !location ||
      JSON.stringify([String(row.location || '').trim(), String(row.shelf || '').trim()]) ===
        location,
  );
  const categories = [
    ...new Set(materials.map((row) => String(row.category?.name || 'Sem categoria'))),
  ].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const visible = locationFiltered.filter((row) => {
    const info = expiryInfo(row.expiryDate);
    const count = countDifference(counts[row.id], row.quantity);
    return (
      (!search ||
        [row.code, row.name, row.location, row.shelf, row.supplier?.name]
          .join(' ')
          .toLocaleLowerCase('pt-BR')
          .includes(search.toLocaleLowerCase('pt-BR'))) &&
      (!category || (row.category?.name || 'Sem categoria') === category) &&
      (tab !== 'purchase' || planFor(row).quantity > 0) &&
      (scope === 'all' ||
        (tab === 'inventory'
          ? scope === 'pending'
            ? !count
            : scope === 'stale'
              ? count?.stale
              : count && count.difference !== 0
          : info.state === scope))
    );
  });
  const pages = Math.max(1, Math.ceil(visible.length / 20));
  const currentPage = Math.min(page, pages);
  const countRows = active.filter((row) => counts[row.id]);
  const divergences = countRows.filter(
    (row) => countDifference(counts[row.id], row.quantity)?.difference !== 0,
  );
  const purchaseRows = locationFiltered.filter((row) => planFor(row).quantity > 0);
  const expiryRows = locationFiltered.filter((row) =>
    ['expired', 'soon'].includes(expiryInfo(row.expiryDate).state),
  );
  const updateCount = (row: Row, input: string) => {
    setSaved(false);
    if (input === '') {
      setCounts((value) => {
        const next = { ...value };
        delete next[row.id];
        return next;
      });
      return;
    }
    const quantity = Number(input);
    if (!Number.isSafeInteger(quantity) || quantity < 0) return;
    setCounts((value) => ({
      ...value,
      [row.id]: {
        quantity,
        expected: value[row.id]?.expected ?? row.quantity,
        at: new Date().toISOString(),
      },
    }));
  };
  const startCount = async () => {
    if (!canCount) return;
    setSaved(false);
    try {
      const title = `Contagem física · ${new Date().toLocaleDateString('pt-BR')}`;
      const created = await api<{ id: string }>('/inventory-counts', 'POST', { title });
      setCountSessionId(created.id);
      setCountTitle(title);
      setCountStatus('DRAFT');
      setCounts({});
      setCountReady(false);
      setCountSyncError('');
      setClear(false);
      await cache.invalidateQueries({ queryKey: ['inventory-counts'] });
    } catch (error) {
      setCountSyncError((error as Error).message);
      toast((error as Error).message, true);
      setSaved(false);
    }
  };
  const approveCount = async () => {
    if (!countSessionId) return;
    setBusyCountAction(true);
    try {
      await api(`/inventory-counts/${countSessionId}`, 'PUT', {
        title: countTitle,
        lines: Object.entries(counts).map(([materialId, count]) => ({ materialId, countedQuantity: count.quantity, countedAt: count.at })),
      });
      await api(`/inventory-counts/${countSessionId}/approve`, 'POST', {});
      setCountStatus('APPROVED');
      await Promise.all([cache.invalidateQueries({ queryKey: ['inventory-counts'] }), countDetail.refetch()]);
      toast('Contagem aprovada. Os ajustes ainda precisam ser aplicados.');
    } catch (error) {
      toast((error as Error).message, true);
    } finally {
      setBusyCountAction(false);
    }
  };
  const applyCount = async () => {
    if (!countSessionId) return;
    setBusyCountAction(true);
    try {
      const result = await api<{ adjustments: unknown[] }>(`/inventory-counts/${countSessionId}/apply`, 'POST', {});
      setCountStatus('APPLIED');
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['inventory-counts'] }),
        cache.invalidateQueries({ queryKey: ['stock-center-materials'] }),
        query.refetch(),
        countDetail.refetch(),
      ]);
      toast(`${result.adjustments.length} ajuste(s) de inventário aplicado(s).`);
    } catch (error) {
      toast((error as Error).message, true);
    } finally {
      setBusyCountAction(false);
    }
  };
  const exportRows = (rows: Row[], kind: Tab): Report => ({
    title: 'Central de estoque · ' + tabs[kind],
    issuedAt: new Date().toISOString(),
    user: userName,
    kind,
    rows: rows.map((row) => {
      const base = {
        Código: String(row.code),
        Material: row.name,
        Categoria: categoryLabel(row.category?.name) || '',
        Unidade: row.unit,
        Localização: [row.location, row.shelf].filter(Boolean).join(' · '),
      };
      const count = counts[row.id];
      if (kind === 'inventory')
        return {
          ...base,
          'Saldo atual': row.quantity,
          'Saldo na contagem': count?.expected ?? '',
          Contagem: count?.quantity ?? '',
          Divergência: count ? count.quantity - count.expected : '',
          Conferência: !count
            ? 'Pendente'
            : count.expected !== row.quantity
              ? 'Saldo mudou; reconferir'
              : count.quantity !== count.expected
                ? 'Divergente'
                : 'Conferido',
          'Contado em': count?.at || '',
        };
      if (kind === 'purchase') {
        const plan = planFor(row);
        return {
          ...base,
          Fornecedor: row.supplier?.name || '',
          'Saldo atual': row.quantity,
          Mínimo: row.minimum,
          'Saldo alvo': plan.target,
          Quantidade: plan.quantity,
          'Valor unitário': Number(row.unitPrice || 0),
          'Valor total': plan.cost,
        };
      }
      const info = expiryInfo(row.expiryDate);
      return { ...base, Quantidade: row.quantity, Validade: info.date, Situação: info.label };
    }),
  });
  const download = async (all = false) => {
    setExporting(true);
    try {
      const sheets = all
        ? [
            { report: exportRows(locationFiltered, 'inventory'), label: tabs.inventory },
            { report: exportRows(purchaseRows, 'purchase'), label: tabs.purchase },
            { report: exportRows(expiryRows, 'expiry'), label: tabs.expiry },
          ]
        : [{ report: exportRows(visible, tab), label: tabs[tab] }];
      await exportExcelBundle(sheets);
      toast('Planilha gerada.');
    } catch (error) {
      toast((error as Error).message, true);
    } finally {
      setExporting(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">CONFERÊNCIA E PLANEJAMENTO</span>
          <h1>Central de estoque</h1>
          <p>Conte os materiais, planeje reposições e acompanhe os vencimentos.</p>
        </div>
        <ClipboardCheck className="large-icon" />
      </div>
      <div className="stock-center-summary">
        <article className="card">
          <span>Materiais contados</span>
          <strong>
            {countRows.length} / {active.length}
          </strong>
        </article>
        <article className="card">
          <span>Com divergência</span>
          <strong>{divergences.length}</strong>
        </article>
        <article className="card">
          <span>Precisam de reposição</span>
          <strong>{purchaseRows.length}</strong>
        </article>
        <article className="card">
          <span>Vencidos ou a vencer</span>
          <strong>{expiryRows.length}</strong>
        </article>
      </div>
      <section className="card">
        <div className="stock-center-tabs" role="group" aria-label="Consulta de estoque">
          {Object.entries(tabs).map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={tab === key}
              className={tab === key ? 'primary' : ''}
              onClick={() => {
                setTab(key as Tab);
                setScope('all');
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="filters filters-labelled">
          <label>
            Pesquisar
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Código, material, local ou fornecedor"
            />
          </label>
          <label>
            Localização
            <select
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todas</option>
              {locationOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Categoria
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todas</option>
              {categories.map((name) => (
                <option key={name} value={name}>
                  {categoryLabel(name)}
                </option>
              ))}
            </select>
          </label>
          {tab !== 'purchase' && (
            <label>
              Situação
              <select
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">Todas</option>
                {tab === 'inventory' ? (
                  <>
                    <option value="pending">Não contados</option>
                    <option value="difference">Com divergência</option>
                    <option value="stale">Saldo alterado após contagem</option>
                  </>
                ) : (
                  <>
                    <option value="expired">Vencidos</option>
                    <option value="soon">Vencem em até 30 dias</option>
                    <option value="valid">Dentro da validade</option>
                    <option value="missing">Sem validade informada</option>
                  </>
                )}
              </select>
            </label>
          )}
          <button type="button" disabled={query.isFetching} onClick={() => query.refetch()}>
            <RefreshCw size={16} /> Atualizar saldos
          </button>
          <button
            type="button"
            disabled={exporting || !query.data || query.isError}
            onClick={() => download()}
          >
            <Download size={16} /> Exportar consulta
          </button>
          <button
            type="button"
            disabled={exporting || !query.data || query.isError}
            onClick={() => download(true)}
          >
            Excel completo da central
          </button>
        </div>
        {tab === 'inventory' && (
          <div className="stock-center-note">
            <div className="form-grid">
              <label>Contagem compartilhada
                <select value={countSessionId} onChange={(event) => {
                  const selected = countsList.data?.rows.find((entry) => entry.id === event.target.value);
                  setCountSessionId(event.target.value);
                  setCountTitle(selected?.title || '');
                  setCountStatus(selected?.status || 'DRAFT');
                  setCounts({});
                  setCountReady(false);
                }}>
                  <option value="">Selecione uma contagem</option>
                  {(countsList.data?.rows || []).map((entry) => <option key={entry.id} value={entry.id}>{entry.title || 'Contagem'} · {entry.status} · {entry.createdBy.name}</option>)}
                </select>
              </label>
              <label>Título da contagem
                <input value={countTitle} disabled={!canCount || countStatus !== 'DRAFT'} onChange={(event) => { setSaved(false); setCountTitle(event.target.value); }} />
              </label>
            </div>
            <p>Rascunhos são sincronizados no banco para usuários autorizados. A contagem não altera o saldo até a aprovação e aplicação.</p>
            <p role="status">{countSyncError ? `Sincronização pendente: ${countSyncError}` : saved ? 'Dados sincronizados com o sistema.' : 'Salvando contagem…'}</p>
            {canCount && <button type="button" disabled={busyCountAction} onClick={() => setClear(true)}>Iniciar nova contagem</button>}
            {canApproveCount && countStatus === 'DRAFT' && <button type="button" disabled={busyCountAction || !countReady || !Object.keys(counts).length || !saved} onClick={() => void approveCount()}>Aprovar contagem</button>}
            {canApproveCount && countStatus === 'APPROVED' && <button type="button" className="primary" disabled={busyCountAction} onClick={() => void applyCount()}>Aplicar ajustes ao estoque</button>}
          </div>
        )}
        {tab === 'purchase' && (
          <p>
            Reposição sugerida para materiais no mínimo ou abaixo dele, até o máximo cadastrado. Sem
            máximo, o alvo é o mínimo + 1. Custo estimado da consulta:{' '}
            <strong>{currency(visible.reduce((sum, row) => sum + planFor(row).cost, 0))}</strong>. A
            sugestão não emite pedido de compra.
          </p>
        )}
        {tab === 'expiry' && (
          <p>
            Validade do cadastro do material, com referência ao dia em Brasília. Confira os lotes
            físicos antes da distribuição.
          </p>
        )}
        {query.isPending ? (
          <p role="status">Carregando materiais…</p>
        ) : query.isError ? (
          <div className="error-box" role="alert">
            {query.error.message}
            <button onClick={() => query.refetch()}>Tentar novamente</button>
          </div>
        ) : (
          <>
            <p className="stock-center-result-meta">
              {visible.length} materiais na consulta · Atualização:{' '}
              {new Date(query.dataUpdatedAt).toLocaleString('pt-BR')}
            </p>
            <div className="table-wrap">
              <table className="stock-center-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Material / localização</th>
                    <th>Categoria</th>
                    <th>Saldo</th>
                    {tab === 'inventory' ? (
                      <>
                        <th>Contagem física</th>
                        <th>Divergência</th>
                        <th>Conferência</th>
                      </>
                    ) : tab === 'purchase' ? (
                      <>
                        <th>Mínimo / alvo</th>
                        <th>Comprar</th>
                        <th>Custo estimado</th>
                      </>
                    ) : (
                      <>
                        <th>Validade</th>
                        <th>Situação</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {visible.slice((currentPage - 1) * 20, currentPage * 20).map((row) => {
                    const count = counts[row.id];
                    const result = countDifference(count, row.quantity);
                    const plan = planFor(row);
                    const info = expiryInfo(row.expiryDate);
                    return (
                      <tr key={row.id}>
                        <td>{row.code}</td>
                        <td>
                          <Link to={'/materials?q=' + encodeURIComponent(row.code)}>
                            {row.name}
                          </Link>
                          <small className="stock-center-location">
                            {[row.location, row.shelf].filter(Boolean).join(' · ') ||
                              'Local não informado'}
                          </small>
                        </td>
                        <td>{categoryLabel(row.category?.name)}</td>
                        <td>
                          {row.quantity} {row.unit}
                        </td>
                        {tab === 'inventory' ? (
                          <>
                            <td>
                              <input
                                className="stock-count-input"
                                type="number"
                                min="0"
                                step="1"
                                disabled={!canCount || !countSessionId || countStatus !== 'DRAFT' || !countReady}
                                aria-label={'Contagem de ' + row.code}
                                value={count?.quantity ?? ''}
                                placeholder="Não contado"
                                onChange={(e) => updateCount(row, e.target.value)}
                              />
                            </td>
                            <td>
                              {result
                                ? (result.difference > 0 ? '+' : '') + result.difference
                                : '—'}
                            </td>
                            <td>
                              {result?.stale ? (
                                <span className="badge warning">Saldo mudou; reconferir</span>
                              ) : !result ? (
                                'Pendente'
                              ) : result.difference ? (
                                <span className="badge warning">Divergente</span>
                              ) : (
                                <span className="badge success">Conferido</span>
                              )}
                              {result?.stale && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCounts((value) => {
                                      const next = { ...value };
                                      delete next[row.id];
                                      return next;
                                    })
                                  }
                                >
                                  Recontar
                                </button>
                              )}
                            </td>
                          </>
                        ) : tab === 'purchase' ? (
                          <>
                            <td>
                              {row.minimum} / {plan.target}
                            </td>
                            <td>
                              {plan.quantity} {row.unit}
                            </td>
                            <td>{currency(plan.cost)}</td>
                          </>
                        ) : (
                          <>
                            <td>{info.date}</td>
                            <td>
                              <span
                                className={
                                  'badge ' +
                                  (info.state === 'expired'
                                    ? 'danger'
                                    : info.state === 'soon'
                                      ? 'warning'
                                      : '')
                                }
                              >
                                {info.label}
                              </span>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!visible.length && (
              <p className="empty">Nenhum material encontrado para esta consulta.</p>
            )}
            <div className="stock-center-pagination">
              <span>
                Página {currentPage} de {pages}
              </span>
              <button disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                Anterior
              </button>
              <button disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>
                Próxima
              </button>
            </div>
          </>
        )}
      </section>
      {clear && (
        <Modal title="Iniciar nova contagem" onClose={() => setClear(false)}>
          <p>A contagem atual será mantida no histórico. Uma nova contagem compartilhada será criada no banco e poderá ser atualizada por outros usuários autorizados.</p>
          <div className="form-actions">
            <button onClick={() => setClear(false)}>Cancelar</button>
            <button className="primary" disabled={busyCountAction} onClick={() => void startCount()}>
              Criar nova contagem
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
