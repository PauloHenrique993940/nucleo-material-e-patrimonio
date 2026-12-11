import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { useApp } from '../contexts/AppContext';
import { EntityForm } from './EntityForm';
import type { Row, User } from '../types';
export function ProfileForm() {
  const { user, refreshUser, toast } = useApp();
  const departments = useQuery<Row[]>({
    queryKey: ['profile-departments'],
    queryFn: () => api('/departments'),
  });
  if (!user) return null;
  return (
    <section className="card" id="meu-perfil">
      <h2>Meu perfil</h2>
      <p>
        Preencha seus dados e clique em Salvar. A foto, matrícula e setor ficam associados ao seu
        cadastro.
      </p>
      {departments.isPending ? (
        <p role="status">Carregando setores…</p>
      ) : departments.isError ? (
        <p role="alert">
          Não foi possível carregar os setores.{' '}
          <button onClick={() => departments.refetch()}>Tentar novamente</button>
        </p>
      ) : (
        <EntityForm
          initial={user}
          lookups={{ departments: departments.data || [] }}
          fields={[
            { key: 'name', label: 'Nome completo', required: true },
            { key: 'email', label: 'E-mail', type: 'email', required: true },
            { key: 'registration', label: 'Matrícula', required: true },
            { key: 'departmentId', label: 'Setor', type: 'select', source: 'departments' },
            { key: 'position', label: 'Cargo / função' },
            { key: 'phone', label: 'Telefone / celular' },
            { key: 'photo', label: 'Minha foto', type: 'photo' },
            { key: 'notes', label: 'Observações', type: 'textarea' },
          ]}
          onSubmit={async (data) => {
            try {
              await api<User>('/auth/profile', 'PUT', {
                ...data,
                departmentId: data.departmentId || null,
              });
              await refreshUser();
              toast('Seus dados foram salvos.');
            } catch (error) {
              toast((error as Error).message, true);
            }
          }}
        />
      )}
    </section>
  );
}
