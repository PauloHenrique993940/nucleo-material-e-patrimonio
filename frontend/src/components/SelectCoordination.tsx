import { SearchSelect } from './SearchSelect';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Building2, ArrowRight, ShieldCheck, ClipboardList, CheckCircle2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../services/api';
export function SelectCoordination() {
  const { selectCoordination } = useApp();
  const [departmentId, setDepartmentId] = useState('');
  const options = useQuery<{ departments: { id: string; name: string; acronym?: string }[] }>({
    queryKey: ['material-request-options'],
    queryFn: () => api('/material-requests/options'),
  });
  const choose = useMutation({ mutationFn: () => selectCoordination(departmentId) });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (departmentId && !choose.isPending) choose.mutate();
  }
  return (
    <section className="card select-coordination">
      <div className="coordination-welcome-icon">
        <Building2 size={32} />
      </div>
      <span className="eyebrow">VAMOS COMEÇAR</span>
      <h1>Qual é a sua coordenação?</h1>
      <p>Escolha seu setor para solicitar materiais e acompanhar cada etapa da entrega.</p>
      {options.isPending ? (
        <p role="status">Carregando coordenações…</p>
      ) : options.isError ? (
        <p className="error-box" role="alert">
          {options.error.message}
        </p>
      ) : (
        <form onSubmit={submit}>
          <SearchSelect
            label="Coordenação / setor"
            required
            value={departmentId}
            disabled={choose.isPending}
            onChange={setDepartmentId}
            placeholder="Busque e selecione sua coordenação"
            options={(options.data?.departments || []).map((d) => ({
              value: d.id,
              label:
                d.acronym && d.acronym.trim().toLowerCase() !== d.name.trim().toLowerCase()
                  ? `${d.name} · ${d.acronym}`
                  : d.name,
            }))}
          />
          {departmentId && (
            <div className="coordination-selection-preview">
              <CheckCircle2 size={19} />
              <div>
                <small>Setor selecionado</small>
                <strong>
                  {options.data?.departments.find((d) => d.id === departmentId)?.name}
                </strong>
              </div>
            </div>
          )}
          {choose.isError && (
            <p className="error-box" role="alert">
              {choose.error.message}
            </p>
          )}
          <button className="primary" disabled={!departmentId || choose.isPending}>
            {choose.isPending ? 'Abrindo pedidos…' : 'Entrar na coordenação'}
            <ArrowRight size={17} />
          </button>
        </form>
      )}
      <div className="coordination-welcome-benefits">
        <span>
          <ClipboardList size={17} /> Pedidos do seu setor
        </span>
        <span>
          <ShieldCheck size={17} /> Recebimento acompanhado
        </span>
      </div>
      <small>Para trocar de setor, saia e entre novamente com o mesmo acesso.</small>
    </section>
  );
}
