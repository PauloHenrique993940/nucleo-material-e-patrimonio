import { SearchSelect } from '../components/SearchSelect';
import {
  saveRequestPDF,
  saveRequestJSON,
  saveRequestFolder,
  canChooseRequestFolder,
} from '../utils/requestExport';
import { useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  FolderDown,
  AlertTriangle,
  XCircle,
  Ban,
  Copy,
  Download,
  Trash2,
  ClipboardList,
  CheckCircle2,
  Truck,
  Clock,
  RefreshCw,
  Eye,
} from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { Modal } from '../components/Modal';
import './MaterialRequests.css';
import { NewRequestForm } from './NewRequestForm';
import type { Status, Action, Item, Order, Options, List } from './materialRequestTypes';

const labels: Record<Status, string> = {
  PENDING: 'Pendente',
  AUTHORIZED: 'Autorizado',
  SHIPPED: 'Enviado',
  RECEIVED: 'Recebido',
  REJECTED: 'Recusado',
  CANCELLED: 'Cancelado',
};
const actionLabels: Record<Action, string> = {
  authorize: 'Autorizar e baixar estoque',
  reject: 'Recusar pedido',
  ship: 'Registrar envio',
  receive: 'Confirmar recebimento',
  cancel: 'Cancelar pedido',
};
const numberLabel = (number: number) => `PED-${String(number).padStart(5, '0')}`;
const dateLabel = (value: string) => new Date(value).toLocaleString('pt-BR');
function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`request-status request-status-${status.toLowerCase()}`}>
      {status === 'PENDING' ? (
        <AlertTriangle size={15} />
      ) : status === 'AUTHORIZED' ? (
        <CheckCircle2 size={15} />
      ) : status === 'SHIPPED' ? (
        <Truck size={15} />
      ) : status === 'RECEIVED' ? (
        <CheckCircle2 size={15} />
      ) : status === 'REJECTED' ? (
        <XCircle size={15} />
      ) : (
        <Ban size={15} />
      )}
      {labels[status]}
    </span>
  );
}
export function MaterialRequests({
  requesterView = false,
  onNewRequest,
  initialStatus = '',
}: { requesterView?: boolean; onNewRequest?: () => void; initialStatus?: string } = {}) {
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const staff = !requesterView && (user?.role === 'ADMIN' || user?.role === 'MANAGER');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(initialStatus);
  const [newOrder, setNewOrder] = useState(false);
  const [requestParams, setRequestParams] = useSearchParams();
  const selectedId = requestParams.get('pedido');
  const setSelectedId = (id: string | null) =>
    setRequestParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (id) next.set('pedido', id);
        else next.delete('pedido');
        return next;
      },
      { replace: true },
    );
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState('');
  const [approved, setApproved] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteNumber, setDeleteNumber] = useState('');
  const options = useQuery<Options>({
    queryKey: ['material-request-options'],
    queryFn: () => api('/material-requests/options'),
    refetchInterval: 15000,
    refetchOnWindowFocus: 'always',
  });
  const orders = useQuery<List>({
    queryKey: ['material-requests', page, status],
    queryFn: () =>
      api(
        '/material-requests?' +
          new URLSearchParams({ page: String(page), ...(status ? { status } : {}) }),
      ),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const detail = useQuery<Order>({
    queryKey: ['material-request-detail', selectedId],
    queryFn: () => api(`/material-requests/${selectedId}`),
    enabled: !!selectedId,
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const change = useMutation({
    mutationFn: ({
      id,
      action,
      note,
      approvals,
    }: {
      id: string;
      action: Action;
      note: string;
      approvals?: { materialId: string; quantity: number }[];
    }) =>
      api<Order>(`/material-requests/${id}/actions`, 'POST', {
        action,
        note,
        ...(approvals ? { approvals } : {}),
      }),
    onSuccess: async (result) => {
      cache.setQueryData(['material-request-detail', result.id], result);
      setAction(null);
      setNote('');
      await Promise.all(
        [
          'material-requests',
          'request-updates',
          'coordination-catalog',
          'materials',
          'lookups',
          'dashboard',
          'movements',
          'stock-center',
          'request-material-options',
        ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      );
      toast(`Pedido ${labels[result.status].toLowerCase()}.`);
    },
    onError: async (error) => {
      toast(error.message, true);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['material-requests'] }),
        cache.invalidateQueries({ queryKey: ['material-request-detail'] }),
      ]);
    },
  });
  const remove = useMutation({
    mutationFn: ({ id, confirmation }: { id: string; confirmation: string }) =>
      api(`/material-requests/${id}`, 'DELETE', { confirmation }),
    onSuccess: async () => {
      setSelectedId(null);
      setDeleteConfirm(false);
      setDeleteNumber('');
      await Promise.all(
        ['material-requests', 'request-updates', 'material-request-detail'].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
      toast('Pedido excluído do painel. O histórico foi preservado.');
    },
    onError: (error) => toast(error.message, true),
  });
  const counts = orders.data?.counts || {};
  const order = detail.data;
  const receivingDepartmentId =
    options.data?.actorDepartmentId === undefined
      ? user?.departmentId
      : options.data.actorDepartmentId;
  const canReceive =
    !!order && !!receivingDepartmentId && receivingDepartmentId === order.department.id;
  const actions: Action[] = order
    ? [
        ...(staff && order.status === 'PENDING' ? (['authorize', 'reject'] as Action[]) : []),
        ...(staff && order.status === 'AUTHORIZED' ? (['ship'] as Action[]) : []),
        ...(order.status === 'SHIPPED' && canReceive ? (['receive'] as Action[]) : []),
        ...(order.status === 'PENDING' ? (['cancel'] as Action[]) : []),
      ]
    : [];
  return (
    <div className="requests-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">COORDENAÇÕES · ALMOXARIFADO</span>
          <h1>Pedidos de materiais</h1>
          <p>
            {staff
              ? 'Receba solicitações, autorize materiais e acompanhe as entregas.'
              : 'Solicite materiais para sua coordenação e acompanhe cada etapa.'}
          </p>
        </div>
        <button
          className="primary"
          onClick={() => (onNewRequest ? onNewRequest() : setNewOrder(true))}
          disabled={!options.data?.departments.length}
        >
          <Plus size={17} /> Novo pedido
        </button>
      </div>
      {options.isError && (
        <p className="error-box" role="alert">
          {options.error.message}
        </p>
      )}
      {options.data && !options.data.departments.length && (
        <p className="error-box">
          Para solicitar materiais, peça ao administrador que vincule seu usuário a uma coordenação
          ativa em Usuários.
        </p>
      )}
      {staff && (
        <div className="request-share-link">
          <div>
            <strong>Link para as coordenações</strong>
            <p>
              Compartilhe o portal com usuários do perfil Consulta, vinculados à sua coordenação.
            </p>
            <a href="/pedidos">{new URL('/pedidos', window.location.origin).href}</a>
          </div>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  new URL('/pedidos', window.location.origin).href,
                );
                toast('Link das coordenações copiado.');
              } catch {
                toast('Não foi possível copiar. Selecione e copie o link exibido.', true);
              }
            }}
          >
            <Copy size={16} /> Copiar link
          </button>
        </div>
      )}
      {!requesterView && (
        <div className="request-summary">
          {[
            { label: 'Aguardando autorização', value: counts.PENDING || 0, Icon: Clock },
            { label: 'Autorizados', value: counts.AUTHORIZED || 0, Icon: ClipboardList },
            { label: 'Em entrega', value: counts.SHIPPED || 0, Icon: Truck },
            { label: 'Recebidos', value: counts.RECEIVED || 0, Icon: CheckCircle2 },
          ].map(({ label, value, Icon }) => (
            <div className="card" key={label}>
              <Icon size={22} />
              <div>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            </div>
          ))}
        </div>
      )}
      <section className="card request-panel">
        <div className="request-toolbar">
          <SearchSelect
            label="Status"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'Todos os pedidos' },
              ...Object.entries(labels).map(([value, label]) => ({ value, label })),
            ]}
          />
          <div className="request-sync">
            <span className={`request-live-dot${orders.isError ? ' request-live-error' : ''}`} />
            <span>
              {orders.isError
                ? 'Falha na atualização automática'
                : 'Atualização automática a cada 5 s'}
              <small>
                {orders.dataUpdatedAt
                  ? `Última consulta: ${new Date(orders.dataUpdatedAt).toLocaleTimeString('pt-BR')}`
                  : 'Consultando pedidos…'}
              </small>
            </span>
            <button
              aria-label="Atualizar pedidos"
              aria-busy={orders.isFetching}
              onClick={() => void orders.refetch()}
              disabled={orders.isFetching}
            >
              <RefreshCw size={16} className={orders.isFetching ? 'refresh-spinning' : undefined} />
            </button>
          </div>
        </div>
        {orders.isError && (
          <p className="error-box" role="alert">
            {orders.error.message}
          </p>
        )}
        {orders.isPending ? (
          <p className="empty" role="status">
            Carregando pedidos…
          </p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="requests-table">
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Coordenação / solicitante</th>
                    <th>Materiais</th>
                    <th>Status</th>
                    <th>Enviado em</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.data?.rows.map((r) => (
                    <tr key={r.id} className={`request-row request-row-${r.status.toLowerCase()}`}>
                      <td>
                        <strong>{numberLabel(r.number)}</strong>
                      </td>
                      <td className="request-department">
                        {r.department.name}
                        <small>{r.requesterName || r.requester.name}</small>
                      </td>
                      <td>{r.items.length} itens</td>
                      <td>
                        <StatusBadge status={r.status} />
                      </td>
                      <td>{dateLabel(r.createdAt)}</td>
                      <td>
                        <div className="request-row-actions">
                          <button
                            type="button"
                            className="request-view-button"
                            aria-label={`Ver pedido ${numberLabel(r.number)}`}
                            title={`Ver pedido ${numberLabel(r.number)}`}
                            onClick={() => {
                              setDeleteConfirm(false);
                              setDeleteNumber('');
                              setSelectedId(r.id);
                              setAction(null);
                              setNote('');
                            }}
                          >
                            <Eye size={18} aria-hidden="true" />
                          </button>
                          {(staff || receivingDepartmentId === r.department.id) && (
                            <button
                              className="request-delete-button"
                              aria-label={`Excluir pedido ${numberLabel(r.number)}`}
                              title={
                                ['AUTHORIZED', 'SHIPPED'].includes(r.status)
                                  ? 'Conclua o recebimento antes de excluir este pedido'
                                  : 'Excluir pedido'
                              }
                              disabled={['AUTHORIZED', 'SHIPPED'].includes(r.status)}
                              onClick={() => {
                                setSelectedId(r.id);
                                setAction(null);
                                setNote('');
                                setDeleteConfirm(true);
                                setDeleteNumber('');
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {orders.data?.rows.length === 0 && (
              <p className="empty">Nenhum pedido encontrado. Envie uma solicitação para começar.</p>
            )}
            <div className="pagination">
              <span>
                {orders.data?.total || 0} pedidos · Página {page}
              </span>
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </button>
              <button
                disabled={page * 25 >= (orders.data?.total || 0)}
                onClick={() => setPage((p) => p + 1)}
              >
                Próxima
              </button>
            </div>
          </>
        )}
      </section>
      {newOrder && options.data && (
        <NewRequestForm options={options.data} onClose={() => setNewOrder(false)} />
      )}
      {selectedId && (
        <Modal
          title={order ? `Pedido ${numberLabel(order.number)}` : 'Detalhes do pedido'}
          wide
          onClose={() => {
            if (!change.isPending && !remove.isPending) {
              setSelectedId(null);
              setAction(null);
              setDeleteConfirm(false);
              setDeleteNumber('');
            }
          }}
        >
          {detail.isPending && (
            <p className="empty" role="status">
              Carregando pedido…
            </p>
          )}
          {detail.isError && (
            <p className="error-box" role="alert">
              {detail.error.message}
            </p>
          )}
          {order && (
            <div className="request-detail">
              <div className="request-detail-heading">
                <div>
                  <strong>{order.department.name}</strong>
                  <small>
                    Solicitado por {order.requesterName || order.requester.name} ·{' '}
                    {dateLabel(order.createdAt)}
                  </small>
                </div>
                <StatusBadge status={order.status} />
              </div>
              <div className={`request-status-notice request-notice-${order.status.toLowerCase()}`}>
                <ClipboardList size={23} aria-hidden="true" />
                <p>
                  {order.status === 'PENDING'
                    ? 'Aguardando autorização do almoxarifado.'
                    : order.status === 'AUTHORIZED'
                      ? 'Pedido autorizado! Aguarde o envio dos materiais.'
                      : order.status === 'SHIPPED'
                        ? canReceive
                          ? 'Materiais enviados! Confira a entrega e confirme o recebimento abaixo.'
                          : 'Materiais enviados. Aguardando confirmação do setor solicitante.'
                        : order.status === 'RECEIVED'
                          ? 'Entrega concluída. O setor confirmou o recebimento dos materiais.'
                          : order.status === 'REJECTED'
                            ? 'Pedido recusado. Consulte o motivo no histórico abaixo.'
                            : 'Este pedido foi cancelado.'}
                </p>
              </div>
              <section className="request-portable-actions" aria-label="Salvar pedido em arquivo">
                <div>
                  <strong>Salvar uma cópia do pedido</strong>
                  <p>
                    Guarde o PDF e os dados completos no computador ou pendrive. O PDF pode ser
                    consultado sem internet. Os pedidos enviados também ficam gravados no sistema.
                  </p>
                </div>
                <div className="request-action-buttons">
                  <button
                    disabled={exporting}
                    onClick={async () => {
                      setExporting(true);
                      try {
                        await saveRequestPDF(order);
                        toast(
                          'PDF salvo nos downloads. Você pode movê-lo para qualquer pasta ou pendrive.',
                        );
                      } catch {
                        toast('Não foi possível gerar o PDF. Tente novamente.', true);
                      } finally {
                        setExporting(false);
                      }
                    }}
                  >
                    <Download size={16} />
                    {exporting ? 'Gerando PDF…' : 'Salvar PDF'}
                  </button>
                  <button
                    disabled={exporting}
                    onClick={async () => {
                      setExporting(true);
                      try {
                        await saveRequestJSON(order);
                        toast('Dados salvos nos downloads.');
                      } catch {
                        toast('Não foi possível salvar o arquivo.', true);
                      } finally {
                        setExporting(false);
                      }
                    }}
                  >
                    <Download size={16} /> Salvar dados
                  </button>
                  {canChooseRequestFolder() && (
                    <button
                      className="primary"
                      disabled={exporting}
                      onClick={async () => {
                        setExporting(true);
                        try {
                          await saveRequestFolder(order);
                          toast('PDF e dados salvos na pasta escolhida.');
                        } catch (error) {
                          if (!(error instanceof DOMException && error.name === 'AbortError'))
                            toast(
                              'Não foi possível salvar na pasta. Verifique a permissão ou utilize os downloads.',
                              true,
                            );
                        } finally {
                          setExporting(false);
                        }
                      }}
                    >
                      <FolderDown size={16} /> Salvar em uma pasta
                    </button>
                  )}
                </div>
                <small className="request-folder-help">
                  {canChooseRequestFolder()
                    ? 'Escolha uma pasta e permita o salvamento. Arquivos com o mesmo número de pedido serão atualizados.'
                    : 'Seu navegador salva na pasta de downloads. Para escolher outra pasta, ative “Perguntar onde salvar” nas configurações do navegador.'}
                </small>
              </section>
              {(staff || user?.departmentId === order.department.id) &&
                !['AUTHORIZED', 'SHIPPED'].includes(order.status) && (
                  <section className="request-delete-section">
                    {deleteConfirm ? (
                      <form
                        className="request-action-confirm"
                        onSubmit={(e) => {
                          e.preventDefault();
                          remove.mutate({ id: order.id, confirmation: deleteNumber });
                        }}
                      >
                        <h3>Excluir {numberLabel(order.number)}?</h3>
                        <p>
                          O pedido sairá do painel de ambas as áreas. Se estiver pendente, será
                          cancelado. O histórico e as movimentações de estoque serão preservados.
                        </p>
                        <p>Você pode salvar uma cópia em PDF ou dados antes de excluir.</p>
                        <label>
                          Digite {numberLabel(order.number)} para confirmar
                          <input
                            value={deleteNumber}
                            onChange={(e) => setDeleteNumber(e.target.value)}
                            disabled={remove.isPending}
                            autoComplete="off"
                            required
                          />
                        </label>
                        <div className="request-action-buttons">
                          <button
                            type="button"
                            disabled={remove.isPending}
                            onClick={() => {
                              setDeleteConfirm(false);
                              setDeleteNumber('');
                            }}
                          >
                            Manter pedido
                          </button>
                          <button
                            disabled={
                              remove.isPending ||
                              change.isPending ||
                              detail.isError ||
                              deleteNumber !== numberLabel(order.number)
                            }
                          >
                            {remove.isPending ? 'Excluindo…' : 'Confirmar exclusão'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        disabled={change.isPending || remove.isPending}
                        onClick={() => {
                          setDeleteConfirm(true);
                          setDeleteNumber('');
                        }}
                      >
                        <Trash2 size={16} /> Excluir pedido
                      </button>
                    )}
                  </section>
                )}
              <section>
                <h3>Finalidade</h3>
                <p className="request-purpose">{order.purpose}</p>
              </section>
              <section>
                <h3>Materiais solicitados</h3>
                <div className="request-cart">
                  {order.items.map((item) => (
                    <div className="request-cart-item" key={item.id}>
                      <div>
                        <small>{item.code}</small>
                        <strong>{item.name}</strong>
                      </div>
                      <span>
                        <small>
                          Solicitado: {item.quantity} {item.unit}
                        </small>
                        {item.approvedQuantity != null && (
                          <strong
                            className={
                              item.approvedQuantity === 0
                                ? 'request-not-approved'
                                : 'request-approved-total'
                            }
                          >
                            {item.approvedQuantity === 0
                              ? 'Não aprovado'
                              : `Aprovado: ${item.approvedQuantity} ${item.unit}`}
                          </strong>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
              <section>
                <h3>Acompanhamento do pedido</h3>
                <ol className="request-timeline">
                  {order.events.map((event) => (
                    <li key={event.id}>
                      <StatusBadge status={event.status} />
                      <small>
                        {event.user.name} · {dateLabel(event.createdAt)}
                      </small>
                      {event.note && <p>{event.note}</p>}
                    </li>
                  ))}
                </ol>
              </section>
              {order.status === 'SHIPPED' && staff && !canReceive && (
                <p className="hint">
                  Aguardando a confirmação de recebimento pela coordenação solicitante:{' '}
                  {order.department.name}.
                </p>
              )}
              {action && actions.includes(action) ? (
                <form
                  className="request-action-confirm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    change.mutate({
                      id: order.id,
                      action,
                      note,
                      ...(action === 'authorize'
                        ? {
                            approvals: order.items.map((item) => ({
                              materialId: item.materialId,
                              quantity: Number(approved[item.materialId] ?? item.quantity),
                            })),
                          }
                        : {}),
                    });
                  }}
                >
                  <h3>{actionLabels[action]}</h3>
                  {action === 'authorize' && (
                    <>
                      <p>
                        Informe quanto o Núcleo vai atender de cada material. A baixa no estoque
                        será somente da quantidade aprovada. Use zero para não atender um item.
                      </p>
                      <button
                        type="button"
                        className="request-approve-all"
                        disabled={change.isPending}
                        onClick={() =>
                          setApproved(
                            Object.fromEntries(
                              order.items.map((item) => [item.materialId, String(item.quantity)]),
                            ),
                          )
                        }
                      >
                        Aprovar quantidade solicitada
                      </button>
                      <div className="request-approval-items">
                        {order.items.map((item) => (
                          <label key={item.id} className="request-approval-item">
                            <span>
                              <strong>{item.name}</strong>
                              <small>
                                Solicitado: {item.quantity} {item.unit}
                              </small>
                            </span>
                            <span>
                              Quantidade aprovada
                              <input
                                type="number"
                                aria-label={`Quantidade aprovada de ${item.name}`}
                                required
                                min={0}
                                max={item.quantity}
                                step={1}
                                disabled={change.isPending}
                                value={approved[item.materialId] ?? String(item.quantity)}
                                onChange={(event) =>
                                  setApproved((current) => ({
                                    ...current,
                                    [item.materialId]: event.target.value,
                                  }))
                                }
                              />
                            </span>
                          </label>
                        ))}
                      </div>
                      {!order.items.some(
                        (item) => Number(approved[item.materialId] ?? item.quantity) > 0,
                      ) && (
                        <p className="error-box" role="alert">
                          Aprove ao menos um material ou use Recusar pedido.
                        </p>
                      )}
                    </>
                  )}
                  {action === 'receive' && (
                    <p>
                      Confirme somente após receber e conferir as quantidades aprovadas pelo Núcleo
                      de Material.
                    </p>
                  )}
                  {action === 'ship' && (
                    <p>
                      Registre a entrega ou o envio à coordenação. Não haverá nova baixa no estoque.
                    </p>
                  )}
                  <label>
                    {action === 'reject' ? 'Motivo da recusa' : 'Observações (opcional)'}
                    <textarea
                      value={note}
                      maxLength={2000}
                      required={action === 'reject'}
                      minLength={action === 'reject' ? 3 : undefined}
                      onChange={(e) => setNote(e.target.value)}
                      disabled={change.isPending}
                      rows={2}
                    />
                  </label>
                  <div className="request-action-buttons">
                    <button
                      type="button"
                      disabled={change.isPending}
                      onClick={() => setAction(null)}
                    >
                      Voltar
                    </button>
                    <button
                      className="primary"
                      disabled={
                        change.isPending ||
                        remove.isPending ||
                        detail.isError ||
                        (action === 'authorize' &&
                          !order.items.some(
                            (item) => Number(approved[item.materialId] ?? item.quantity) > 0,
                          ))
                      }
                    >
                      {change.isPending ? 'Registrando…' : 'Confirmar'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="request-action-buttons">
                  {actions.map((value) => (
                    <button
                      key={value}
                      className={['authorize', 'ship', 'receive'].includes(value) ? 'primary' : ''}
                      disabled={change.isPending || remove.isPending || detail.isError}
                      onClick={() => {
                        setAction(value);
                        setApproved({});
                        setNote('');
                      }}
                    >
                      {actionLabels[value]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

