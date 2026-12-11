import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRequestUpdates } from '../hooks/useRequestUpdates';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Package,
  Plus,
  Minus,
  Trash2,
  Send,
  CheckCircle2,
  ClipboardList,
  ShoppingBasket,
  RefreshCw,
  Bell,
} from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { useDebounce } from '../hooks/useDebounce';
import { MaterialRequests } from './MaterialRequests';
import './CoordinationRequests.css';

type Material = { id: string; code: string; name: string; unit: string; quantity: number };
type CartItem = Material & { requested: number };
type Options = { departments: { id: string; name: string }[] };
const maxQuantity = 2147483647;
function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}
export function CoordinationRequests() {
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [localView, setLocalView] = useState<'catalog' | 'history'>('catalog');
  const [historyStatus, setHistoryStatus] = useState('');
  const view = params.get('aba') === 'pedidos' ? 'history' : localView;
  function setView(next: 'catalog' | 'history') {
    setLocalView(next);
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        updated.delete('aba');
        updated.delete('pedido');
        return updated;
      },
      { replace: true },
    );
  }
  const updates = useRequestUpdates();
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const counts = updates.data?.counts || {};
  function showStatus(status: string) {
    setHistoryStatus(status);
    setView('history');
  }
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageNavigating, setPageNavigating] = useState(false);
  const changingPage = useRef(false);
  const navigationTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(navigationTimer.current), []);
  const catalogTop = useRef<HTMLElement>(null);
  const [requesterName, setRequesterName] = useState(
    user?.sharedPortalAccess ? '' : user?.name || '',
  );
  const [items, setItems] = useState<CartItem[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [purpose, setPurpose] = useState('');
  const [departmentId, setDepartmentId] = useState(user?.departmentId || '');
  const [sent, setSent] = useState<{ id: string; number: number } | null>(null);
  const debounced = useDebounce(search.trim());
  const options = useQuery<Options>({
    queryKey: ['material-request-options'],
    queryFn: () => api('/material-requests/options'),
  });
  const selectedDepartment =
    options.data?.departments.find((d) => d.id === departmentId) || options.data?.departments[0];
  const catalog = useQuery<{ rows: Material[]; total: number }>({
    queryKey: ['coordination-catalog', debounced, page],
    queryFn: () =>
      api(
        '/materials?' +
          new URLSearchParams({ page: String(page), pageSize: '12', q: debounced, active: 'true' }),
      ),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === debounced ? previous : undefined,
    enabled: view === 'catalog' && !sent && debounced.length > 0,
    refetchInterval: 15000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useEffect(() => {
    if (!changingPage.current || catalog.isFetching || catalog.isPlaceholderData) return;
    changingPage.current = false;
    if (!catalog.isError)
      catalogTop.current?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'start',
      });
    navigationTimer.current = window.setTimeout(() => setPageNavigating(false), 450);
  }, [catalog.isFetching, catalog.isPlaceholderData, catalog.isError]);
  function changePage(delta: number) {
    if (changingPage.current || pageNavigating || catalog.isFetching) return;
    changingPage.current = true;
    setPageNavigating(true);
    setPage((current) => Math.max(1, current + delta));
  }
  const send = useMutation({
    mutationFn: () =>
      api<{ id: string; number: number }>('/material-requests', 'POST', {
        departmentId: selectedDepartment?.id,
        requesterName: requesterName.trim(),
        purpose,
        items: items.map((item) => ({ materialId: item.id, quantity: item.requested })),
      }),
    onSuccess: (result) => {
      setSent(result);
      setItems([]);
      setPurpose('');
      setQuantities({});
      void cache.invalidateQueries({ queryKey: ['material-requests'] });
      toast('Solicitação enviada ao almoxarifado.');
    },
    onError: (error) => {
      toast(error.message, true);
      void cache.invalidateQueries({ queryKey: ['coordination-catalog'] });
    },
  });
  function add(material: Material) {
    if (material.quantity <= 0) {
      toast('Material sem estoque. Não é possível adicionar ao pedido.', true);
      return;
    }
    const quantity = quantities[material.id] ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity) {
      toast('Informe uma quantidade inteira maior que zero.', true);
      return;
    }
    const existing = items.find((item) => item.id === material.id);
    if (existing && existing.requested + quantity > maxQuantity) {
      toast('Quantidade acima do limite permitido.', true);
      return;
    }
    if (!existing && items.length >= 50) {
      toast('Cada pedido pode ter até 50 materiais diferentes.', true);
      return;
    }
    setItems((current) =>
      existing
        ? current.map((item) =>
            item.id === material.id ? { ...item, requested: item.requested + quantity } : item,
          )
        : [...current, { ...material, requested: quantity }],
    );
    toast('Material adicionado ao pedido.');
  }
  function adjust(id: string, delta: number) {
    setItems((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, requested: Math.max(1, Math.min(maxQuantity, item.requested + delta)) }
          : item,
      ),
    );
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (
      !items.length ||
      !selectedDepartment ||
      purpose.trim().length < 3 ||
      requesterName.trim().length < 2 ||
      send.isPending
    )
      return;
    send.mutate();
  }
  function newOrder() {
    setSent(null);
    setView('catalog');
  }
  return (
    <div className="coordination-system">
      <div className="coordination-live-bar">
        <span
          className={`request-live-dot${!online || updates.isError ? ' request-live-error' : ''}`}
        />
        <span>
          {!online
            ? 'Sem conexão. A atualização será retomada ao reconectar.'
            : updates.isError
              ? 'Falha na atualização automática. Tentando reconectar…'
              : 'Painel atualizado automaticamente a cada 5 segundos.'}
          {updates.dataUpdatedAt > 0 && (
            <small>
              Última atualização: {new Date(updates.dataUpdatedAt).toLocaleTimeString('pt-BR')}
            </small>
          )}
        </span>
        <button
          type="button"
          aria-label="Atualizar painel de pedidos"
          aria-busy={updates.isFetching}
          onClick={() => void updates.refetch()}
          disabled={updates.isFetching || !online}
        >
          <RefreshCw size={15} className={updates.isFetching ? 'refresh-spinning' : undefined} />{' '}
          Atualizar
        </button>
      </div>
      <div className="coordination-overview" aria-label="Resumo dos seus pedidos">
        <button onClick={() => showStatus('PENDING')}>
          <span>Aguardando autorização</span>
          <strong>{counts.PENDING || 0}</strong>
          <small>Em análise pelo almoxarifado</small>
        </button>
        <button
          className={(counts.AUTHORIZED || 0) > 0 ? 'has-authorized' : ''}
          onClick={() => showStatus('AUTHORIZED')}
        >
          <span>Pedidos autorizados</span>
          <strong>{counts.AUTHORIZED || 0}</strong>
          <small>Materiais liberados para envio</small>
        </button>
        <button onClick={() => showStatus('SHIPPED')}>
          <span>Aguardando recebimento</span>
          <strong>{counts.SHIPPED || 0}</strong>
          <small>Confira e confirme a entrega</small>
        </button>
      </div>
      {(counts.AUTHORIZED || 0) > 0 && (
        <div className="coordination-authorized-banner" role="status">
          <Bell size={22} />
          <div>
            <strong>Pedido autorizado!</strong>
            <p>
              Você tem {counts.AUTHORIZED} pedido(s) autorizado(s) pelo almoxarifado. Acompanhe o
              envio dos materiais.
            </p>
          </div>
          <button onClick={() => showStatus('AUTHORIZED')}>Ver autorizados</button>
        </div>
      )}
      <nav className="coordination-tabs" aria-label="Área da coordenação">
        <button
          type="button"
          aria-current={view === 'catalog' ? 'page' : undefined}
          onClick={() => setView('catalog')}
        >
          <Package size={18} /> Solicitar materiais
        </button>
        <button
          type="button"
          aria-current={view === 'history' ? 'page' : undefined}
          onClick={() => setView('history')}
        >
          <ClipboardList size={18} /> Meus pedidos
        </button>
        {items.length > 0 && (
          <span className="coordination-basket-count">
            <ShoppingBasket size={16} /> {items.length} itens no pedido
          </span>
        )}
      </nav>
      {view === 'history' ? (
        <MaterialRequests
          key={historyStatus}
          requesterView
          initialStatus={historyStatus}
          onNewRequest={newOrder}
        />
      ) : sent ? (
        <section className="card coordination-success" role="status">
          <CheckCircle2 size={52} />
          <span className="eyebrow">SOLICITAÇÃO REGISTRADA</span>
          <h1>Pedido enviado ao almoxarifado</h1>
          <strong>Pedido PED-{String(sent.number).padStart(5, '0')}</strong>
          <p>
            Sua solicitação está aguardando análise. A coordenação poderá acompanhar a autorização,
            o envio e confirmar o recebimento em Meus pedidos.
          </p>
          <div>
            <button className="primary" onClick={() => setView('history')}>
              Acompanhar pedido
            </button>
            <button onClick={newOrder}>Fazer outro pedido</button>
          </div>
        </section>
      ) : (
        <>
          <div className="coordination-welcome">
            <div>
              <span className="eyebrow">ÁREA DA COORDENAÇÃO</span>
              <h1>Solicitar materiais</h1>
              <p>Escolha os materiais, monte seu pedido e envie ao almoxarifado.</p>
            </div>
            {selectedDepartment && (
              <span className="coordination-department">{selectedDepartment.name}</span>
            )}
          </div>
          <ol className="coordination-steps">
            <li>
              <span>1</span> Escolha os materiais
            </li>
            <li>
              <span>2</span> Confira o pedido
            </li>
            <li>
              <span>3</span> Envie e acompanhe
            </li>
          </ol>
          {options.isError && (
            <p className="error-box" role="alert">
              {options.error.message}
            </p>
          )}
          {options.data && !selectedDepartment && (
            <p className="error-box" role="alert">
              Seu acesso ainda não está vinculado a uma coordenação ativa. Solicite o vínculo ao
              administrador para enviar pedidos.
            </p>
          )}
          <div className="coordination-order-layout">
            <section
              ref={catalogTop}
              className="coordination-catalog"
              aria-label="Catálogo de materiais"
            >
              <div className="coordination-search">
                <Search size={18} />
                <input
                  aria-label="Buscar materiais"
                  placeholder="Buscar por nome ou código do material…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              {!search.trim() ? (
                <div className="coordination-search-prompt">
                  <Search size={30} aria-hidden="true" />
                  <h2>Qual material você precisa?</h2>
                  <p>Pesquise pelo nome ou código para ver os materiais disponíveis.</p>
                </div>
              ) : search.trim() !== debounced || catalog.isPending ? (
                <p className="empty" role="status">
                  Carregando materiais…
                </p>
              ) : catalog.isError ? (
                <p className="error-box" role="alert">
                  {catalog.error.message}
                </p>
              ) : (
                <>
                  <p className="coordination-result-count">
                    {catalog.data?.total ?? catalog.data?.rows.length ?? 0} materiais encontrados
                  </p>
                  {(catalog.isPlaceholderData || pageNavigating) && (
                    <p className="coordination-page-loading" role="status">
                      <RefreshCw size={15} className="refresh-spinning" /> Atualizando catálogo…
                    </p>
                  )}
                  <div
                    className="coordination-material-grid"
                    aria-busy={catalog.isPlaceholderData || pageNavigating}
                  >
                    {catalog.data?.rows.map((material) => (
                      <article className="card coordination-material" key={material.id}>
                        <div className="coordination-material-icon">
                          <Package size={20} />
                          <small>{material.code}</small>
                        </div>
                        <h2>{material.name}</h2>
                        <span className="coordination-material-unit">Unidade: {material.unit}</span>
                        <span
                          className={`coordination-stock ${material.quantity <= 0 ? 'coordination-stock-empty' : ''}`}
                        >
                          {material.quantity <= 0
                            ? 'Sem estoque · saldo: 0'
                            : `Saldo disponível: ${material.quantity} ${material.unit}`}
                        </span>
                        <div className="coordination-material-add">
                          <label>
                            Quantidade
                            <input
                              type="number"
                              aria-label={`Quantidade de ${material.name}`}
                              min={1}
                              max={maxQuantity}
                              step={1}
                              value={
                                Number.isNaN(quantities[material.id])
                                  ? ''
                                  : (quantities[material.id] ?? 1)
                              }
                              disabled={
                                send.isPending ||
                                material.quantity <= 0 ||
                                catalog.isPlaceholderData
                              }
                              onChange={(e) =>
                                setQuantities((current) => ({
                                  ...current,
                                  [material.id]: e.target.valueAsNumber,
                                }))
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="primary"
                            aria-label={`Adicionar ${material.name} ao pedido`}
                            disabled={
                              send.isPending ||
                              !selectedDepartment ||
                              material.quantity <= 0 ||
                              catalog.isPlaceholderData
                            }
                            onClick={() => add(material)}
                          >
                            <Plus size={16} />{' '}
                            {material.quantity <= 0 ? 'Sem estoque' : 'Adicionar'}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                  {catalog.data?.rows.length === 0 && (
                    <p className="empty">Nenhum material encontrado. Tente outro nome ou código.</p>
                  )}
                  <div className="pagination">
                    <span aria-live="polite">
                      {catalog.isPlaceholderData
                        ? `Carregando página ${page}…`
                        : `Página ${page} de ${Math.max(1, Math.ceil((catalog.data?.total ?? 0) / 12))}`}
                    </span>
                    <button
                      disabled={page <= 1 || pageNavigating || catalog.isFetching}
                      onClick={() => changePage(-1)}
                    >
                      Anterior
                    </button>
                    <button
                      disabled={
                        page * 12 >= (catalog.data?.total ?? 0) ||
                        pageNavigating ||
                        catalog.isFetching ||
                        catalog.isPlaceholderData
                      }
                      onClick={() => changePage(1)}
                    >
                      Próxima
                    </button>
                  </div>
                </>
              )}
            </section>
            <aside className="card coordination-order" aria-label="Seu pedido">
              <div className="coordination-order-title">
                <ShoppingBasket size={21} />
                <h2>Seu pedido</h2>
                <span>{items.length}</span>
              </div>
              <form onSubmit={submit}>
                {items.length === 0 ? (
                  <div className="coordination-empty-basket">
                    <Package size={36} />
                    <p>Seu pedido está vazio.</p>
                    <small>Adicione materiais do catálogo ao lado.</small>
                  </div>
                ) : (
                  <ul className="coordination-cart">
                    {items.map((item) => (
                      <li key={item.id}>
                        <strong>{item.name}</strong>
                        <small>
                          {item.code} · {item.unit}
                        </small>
                        <div className="coordination-cart-controls">
                          <button
                            type="button"
                            aria-label={`Diminuir ${item.name}`}
                            disabled={send.isPending || item.requested <= 1}
                            onClick={() => adjust(item.id, -1)}
                          >
                            <Minus size={14} />
                          </button>
                          <span aria-label={`Quantidade solicitada de ${item.name}`}>
                            {item.requested}
                          </span>
                          <button
                            type="button"
                            aria-label={`Aumentar ${item.name}`}
                            disabled={send.isPending || item.requested >= maxQuantity}
                            onClick={() => adjust(item.id, 1)}
                          >
                            <Plus size={14} />
                          </button>
                          <button
                            type="button"
                            className="coordination-remove"
                            aria-label={`Remover ${item.name}`}
                            disabled={send.isPending}
                            onClick={() =>
                              setItems((current) => current.filter((i) => i.id !== item.id))
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <label>
                  Coordenação
                  {(options.data?.departments.length ?? 0) > 1 ? (
                    <select
                      value={selectedDepartment?.id || ''}
                      disabled={send.isPending}
                      onChange={(e) => setDepartmentId(e.target.value)}
                    >
                      {options.data?.departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={selectedDepartment?.name || 'Coordenação não vinculada'}
                      readOnly
                    />
                  )}
                </label>
                <label>
                  Nome do solicitante
                  <input
                    value={requesterName}
                    onChange={(event) => setRequesterName(event.target.value)}
                    required
                    minLength={2}
                    maxLength={160}
                    disabled={send.isPending}
                    autoComplete="name"
                    placeholder="Nome de quem está solicitando"
                  />
                </label>
                <label>
                  Finalidade do pedido
                  <textarea
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    required
                    minLength={3}
                    maxLength={2000}
                    rows={3}
                    disabled={send.isPending}
                    placeholder="Para que os materiais serão utilizados?"
                  />
                </label>
                <div className="coordination-order-total">
                  <span>{items.length} materiais</span>
                  <strong>{items.length} tipos de material</strong>
                </div>
                <button
                  className="primary coordination-send"
                  disabled={
                    send.isPending ||
                    !items.length ||
                    !selectedDepartment ||
                    purpose.trim().length < 3 ||
                    requesterName.trim().length < 2
                  }
                >
                  <Send size={17} />
                  {send.isPending ? 'Enviando solicitação…' : 'Enviar solicitação'}
                </button>
                {send.isError && (
                  <p className="error-box" role="alert">
                    {send.error.message}
                  </p>
                )}
                <p className="coordination-order-note">
                  O atendimento será analisado pelo almoxarifado, conforme a disponibilidade dos
                  materiais.
                </p>
              </form>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
