import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Send } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { Modal } from '../components/Modal';
import { useDebounce } from '../hooks/useDebounce';
import type { Material, Options, Order } from './materialRequestTypes';
export function NewRequestForm({ options, onClose }: { options: Options; onClose: () => void }) {
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const [departmentId, setDepartmentId] = useState(
    options.departments.find((department) => department.id === user?.departmentId)?.id ||
      options.departments[0]?.id ||
      '',
  );
  const [purpose, setPurpose] = useState('');
  const [requesterName, setRequesterName] = useState(
    user?.sharedPortalAccess ? '' : user?.name || '',
  );
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [items, setItems] = useState<(Material & { requested: number })[]>([]);
  const debounced = useDebounce(search);
  const materials = useQuery<{ rows: Material[] }>({
    queryKey: ['request-material-options', debounced],
    queryFn: () =>
      api(
        '/materials?' +
          new URLSearchParams({ page: '1', pageSize: '50', q: debounced, active: 'true' }),
      ),
  });
  const create = useMutation({
    mutationFn: () =>
      api<Order>('/material-requests', 'POST', {
        departmentId,
        requesterName: requesterName.trim(),
        purpose,
        items: items.map((item) => ({ materialId: item.id, quantity: item.requested })),
      }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['material-requests'] });
      toast('Pedido enviado. Acompanhe a autorização no painel.');
      onClose();
    },
    onError: (error) => toast(error.message, true),
  });
  function add() {
    const material = materials.data?.rows.find((m) => m.id === selectedId);
    if (material && material.quantity <= 0) {
      toast('Material sem estoque.', true);
      return;
    }
    if (!material || !Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647) return;
    if (items.some((i) => i.id === material.id)) {
      toast('Esse material já está no pedido.', true);
      return;
    }
    setItems((current) => [...current, { ...material, requested: quantity }]);
    setSelectedId('');
    setQuantity(1);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (items.length && purpose.trim().length >= 3 && requesterName.trim().length >= 2)
      create.mutate();
  }
  return (
    <Modal
      title="Solicitar materiais"
      wide
      onClose={() => {
        if (!create.isPending) onClose();
      }}
    >
      <form className="request-form" onSubmit={submit}>
        <p className="hint">
          O pedido será enviado para análise. O saldo será descontado somente na autorização.
        </p>
        <label>
          Coordenação solicitante
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            required
            disabled={create.isPending}
          >
            <option value="">Selecione a coordenação</option>
            {options.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nome do solicitante
          <input
            value={requesterName}
            onChange={(event) => setRequesterName(event.target.value)}
            required
            minLength={2}
            maxLength={160}
            disabled={create.isPending}
            autoComplete="name"
          />
        </label>
        <label>
          Finalidade do pedido
          <textarea
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            minLength={3}
            maxLength={2000}
            required
            rows={3}
            disabled={create.isPending}
            placeholder="Descreva para que os materiais serão utilizados."
          />
        </label>
        <fieldset disabled={create.isPending}>
          <legend>Adicionar materiais</legend>
          <label>
            Buscar material
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setSelectedId('');
              }}
              placeholder="Digite o nome ou código do material"
            />
          </label>
          {materials.isError && (
            <p className="error-box" role="alert">
              {materials.error.message}
            </p>
          )}
          <div className="request-add-item">
            <label>
              Material
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                disabled={materials.isFetching}
              >
                <option value="">
                  {materials.isFetching ? 'Buscando materiais…' : 'Selecione um material'}
                </option>
                {materials.data?.rows.map((m) => (
                  <option key={m.id} value={m.id} disabled={m.quantity <= 0}>
                    {m.code} — {m.name} (saldo: {m.quantity} {m.unit})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantidade
              <input
                type="number"
                min={1}
                max={2147483647}
                step={1}
                value={Number.isNaN(quantity) ? '' : quantity}
                onChange={(e) => setQuantity(e.target.valueAsNumber)}
              />
            </label>
            <button
              type="button"
              onClick={add}
              disabled={
                !selectedId ||
                (materials.data?.rows.find((m) => m.id === selectedId)?.quantity ?? 0) <= 0 ||
                materials.isFetching ||
                !Number.isInteger(quantity) ||
                quantity < 1 ||
                quantity > 2147483647 ||
                items.length >= 50
              }
            >
              <Plus size={16} /> Adicionar
            </button>
          </div>
        </fieldset>
        <div className="request-cart">
          {items.length === 0 ? (
            <p className="empty">Adicione pelo menos um material ao pedido.</p>
          ) : (
            items.map((item) => (
              <div className="request-cart-item" key={item.id}>
                <div>
                  <small>{item.code}</small>
                  <strong>{item.name}</strong>
                  <span>
                    {item.requested} {item.unit}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={create.isPending}
                  aria-label={`Remover ${item.name}`}
                  onClick={() => setItems((current) => current.filter((i) => i.id !== item.id))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>
        <div className="request-form-footer">
          <span>{items.length} materiais no pedido</span>
          <button
            className="primary"
            disabled={
              create.isPending ||
              !items.length ||
              !departmentId ||
              purpose.trim().length < 3 ||
              requesterName.trim().length < 2
            }
          >
            <Send size={16} />
            {create.isPending ? 'Enviando…' : 'Enviar pedido'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

