import { useId, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, UserRound, Mail, Phone, Users } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../services/api';
import { Modal } from './Modal';
import { PhotoInput } from './PhotoInput';

type Details = {
  name: string;
  position: string;
  registration: string;
  unit: string;
  phone: string;
  email: string;
  bio: string;
  photo: string;
};
type Member = Omit<Details, 'registration'> & { id: string; registration: string | null };
const blank: Details = {
  name: '',
  position: '',
  registration: '',
  unit: 'Material e Patrimônio',
  phone: '',
  email: '',
  bio: '',
  photo: '',
};
function MemberForm({
  member,
  onSave,
  onCancel,
}: {
  member: Member | null;
  onSave: (data: Details) => Promise<void>;
  onCancel: () => void;
}) {
  const [data, setData] = useState<Details>(() =>
    member
      ? {
          name: member.name,
          position: member.position,
          registration: member.registration || '',
          unit: member.unit,
          phone: member.phone,
          email: member.email,
          bio: member.bio,
          photo: member.photo,
        }
      : { ...blank },
  );
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const id = useId();
  const update = (key: keyof Details, value: string) =>
    setData((old) => ({ ...old, [key]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || processing) return;
    setSaving(true);
    setError('');
    try {
      await onSave(data);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="team-member-form" onSubmit={submit}>
      <p className="team-form-intro">
        Preencha os dados para exibir o servidor na equipe. Nome e cargo são obrigatórios.
      </p>
      <fieldset disabled={saving} className="team-form-fields">
        <legend className="sr-only">Dados do servidor</legend>
        <PhotoInput
          label="Foto do servidor"
          value={data.photo}
          onChange={(value) => update('photo', value)}
          onProcessing={setProcessing}
        />
        <div className="team-form-grid">
          {(
            [
              { key: 'name', label: 'Nome completo', required: true, max: 200 },
              { key: 'position', label: 'Cargo ou função', required: true, max: 200 },
              { key: 'registration', label: 'Matrícula', max: 60 },
              { key: 'unit', label: 'Setor ou unidade', max: 200 },
              { key: 'phone', label: 'Telefone', type: 'tel', max: 60 },
              { key: 'email', label: 'E-mail institucional', type: 'email', max: 200 },
            ] as const
          ).map((field) => (
            <label key={field.key} htmlFor={`${id}-${field.key}`}>
              {field.label}
              {'required' in field && field.required ? ' *' : ''}
              <input
                id={`${id}-${field.key}`}
                value={data[field.key]}
                type={'type' in field ? field.type : 'text'}
                required={'required' in field && field.required}
                minLength={'required' in field ? 2 : undefined}
                maxLength={field.max}
                onChange={(event) => update(field.key, event.target.value)}
              />
            </label>
          ))}
          <label className="team-form-bio" htmlFor={`${id}-bio`}>
            Apresentação ou atribuições
            <textarea
              id={`${id}-bio`}
              rows={3}
              maxLength={2000}
              value={data.bio}
              onChange={(event) => update('bio', event.target.value)}
            />
          </label>
        </div>
      </fieldset>
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" disabled={saving || processing} onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="primary" disabled={saving || processing}>
          {processing
            ? 'Preparando foto…'
            : saving
              ? 'Salvando…'
              : member
                ? 'Salvar alterações'
                : 'Adicionar servidor'}
        </button>
      </div>
    </form>
  );
}
export function TeamDirectory() {
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const editable = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [editor, setEditor] = useState<Member | null | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), pageSize: '12', q: search });
  const query = useQuery<{ rows: Member[]; total: number }>({
    queryKey: ['team-members', params.toString()],
    queryFn: () => api('/team?' + params),
  });
  const members = query.data?.rows || [];
  const totalPages = Math.max(1, Math.ceil((query.data?.total || 0) / 12));
  return (
    <section className="institutional-team" aria-labelledby="equipe-titulo">
      <div className="institutional-team-heading">
        <div>
          <span className="eyebrow">SERVIDORES</span>
          <h2 id="equipe-titulo">Nossa equipe</h2>
          <p>Conheça os servidores do Núcleo de Material e Patrimônio.</p>
        </div>
        {editable && (
          <button className="primary" type="button" onClick={() => setEditor(null)}>
            <Plus size={18} aria-hidden="true" />
            Adicionar servidor
          </button>
        )}
      </div>
      <div className="filters">
        <input aria-label="Buscar servidor da equipe" placeholder="Buscar por nome, cargo ou unidade" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
      </div>
      {query.isPending ? (
        <p role="status">Carregando equipe…</p>
      ) : query.isError ? (
        <div className="error-box" role="alert">
          <p>{query.error.message}</p>
          <button type="button" onClick={() => query.refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : members.length ? (
        <ul className="institutional-team-grid">
          {members.map((member) => (
            <li key={member.id} className="institutional-server">
              <div className="institutional-server-avatar">
                {member.photo ? (
                  <img src={member.photo} alt={`Foto de ${member.name}`} />
                ) : (
                  <UserRound size={32} strokeWidth={1.5} aria-hidden="true" />
                )}
              </div>
              {member.registration && (
                <span className="institutional-server-number">Matrícula {member.registration}</span>
              )}
              <h3>{member.name}</h3>
              <p>{member.position}</p>
              {member.bio && <p className="institutional-server-bio">{member.bio}</p>}
              {(member.email || member.phone) && (
                <div className="institutional-server-contact">
                  {member.email && (
                    <a href={`mailto:${member.email}`}>
                      <Mail size={14} aria-hidden="true" />
                      {member.email}
                    </a>
                  )}
                  {member.phone && (
                    <a href={`tel:${member.phone.replace(/[^\d+]/g, '')}`}>
                      <Phone size={14} aria-hidden="true" />
                      {member.phone}
                    </a>
                  )}
                </div>
              )}
              {member.unit && <span className="institutional-server-unit">{member.unit}</span>}
              {editable && (
                <button
                  className="institutional-server-edit"
                  type="button"
                  aria-label={`Editar servidor ${member.name}`}
                  onClick={() => setEditor(member)}
                >
                  <Pencil size={15} aria-hidden="true" />
                  Editar dados
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="card institutional-team-empty">
          <Users size={36} aria-hidden="true" />
          <h3>Nenhum servidor cadastrado</h3>
          <p>
            {editable
              ? 'Adicione o primeiro servidor com seus dados e uma foto.'
              : 'A equipe será apresentada aqui após o cadastro.'}
          </p>
          {editable && (
            <button type="button" onClick={() => setEditor(null)}>
              <Plus size={17} aria-hidden="true" />
              Cadastrar primeiro servidor
            </button>
          )}
        </div>
      )}
      {!query.isPending && !query.isError && !!query.data?.total && (
        <div className="pagination">
          <span>{query.data.total} servidores · Página {Math.min(page, totalPages)} de {totalPages}</span>
          <button disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Anterior</button>
          <button disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Próxima</button>
        </div>
      )}
      {editor !== undefined && (
        <Modal
          title={editor ? 'Editar servidor' : 'Adicionar servidor'}
          onClose={() => setEditor(undefined)}
        >
          <MemberForm
            key={editor?.id || 'new'}
            member={editor}
            onCancel={() => setEditor(undefined)}
            onSave={async (data) => {
              await api(editor ? `/team/${editor.id}` : '/team', editor ? 'PUT' : 'POST', data);
              await cache.invalidateQueries({ queryKey: ['team-members'] });
              setEditor(undefined);
              toast(editor ? 'Dados do servidor atualizados.' : 'Servidor adicionado à equipe.');
            }}
          />
        </Modal>
      )}
    </section>
  );
}
