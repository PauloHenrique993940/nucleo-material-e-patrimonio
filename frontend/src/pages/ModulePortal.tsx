import { Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';

const moduleGroups = [
  {
    label: 'Administração e controle',
    modules: [
      { path: '/dashboard', name: 'Painel operacional', description: 'Indicadores e movimentações recentes.', icon: 'dashboard' },
      { path: '/users', name: 'Usuários', description: 'Contas, perfis e acessos ao sistema.', icon: 'users' },
      { path: '/audit', name: 'Auditoria', description: 'Histórico de ações e alterações.', icon: 'audit' },
      { path: '/settings', name: 'Configurações', description: 'Preferências e dados do seu perfil.', icon: 'settings' },
    ],
  },
  {
    label: 'Almoxarifado e estoque',
    modules: [
      { path: '/materials', name: 'Catálogo de materiais', description: 'Materiais, saldos e localizações.', icon: 'materials' },
      { path: '/stock-center', name: 'Inventário e reposição', description: 'Contagens, divergências e reposição.', icon: 'inventory' },
      { path: '/entries', name: 'Entrada de materiais', description: 'Registre recebimentos no estoque.', icon: 'inbound' },
      { path: '/exits', name: 'Saída de materiais', description: 'Registre entregas e consumo.', icon: 'outbound' },
      { path: '/movements', name: 'Movimentações', description: 'Consulte entradas e saídas registradas.', icon: 'movements' },
    ],
  },
  {
    label: 'Requisições e cadastros',
    modules: [
      { path: '/material-requests', name: 'Requisições', description: 'Solicitações e atendimento dos setores.', icon: 'requisitions' },
      { path: '/categories', name: 'Categorias', description: 'Organize os materiais cadastrados.', icon: 'categories' },
      { path: '/suppliers', name: 'Fornecedores', description: 'Consulte fornecedores cadastrados.', icon: 'suppliers' },
      { path: '/departments', name: 'Setores', description: 'Unidades solicitantes do sistema.', icon: 'departments' },
    ],
  },
  {
    label: 'Patrimônio e consultas',
    modules: [
      { path: '/assets', name: 'Patrimônio', description: 'Bens, registros e responsáveis.', icon: 'assets' },
      { path: '/reports', name: 'Relatórios', description: 'Consultas e exportações disponíveis.', icon: 'reports' },
      { path: '/quem-somos', name: 'Quem somos', description: 'Informações institucionais.', icon: 'about' },
    ],
  },
];

const portals = [
  { path: '/pedidos', name: 'Portal das coordenações', description: 'Acompanhe pedidos dos setores.', icon: 'portal' },
];

type ModuleCardData = { path: string; name: string; description: string; icon: string };
function ModuleCard({ module }: { module: ModuleCardData }) {
  return (
    <Link className="home-module-card" to={module.path}>
      <span className={`home-module-icon module-icon-art module-icon-${module.icon}`} aria-hidden="true" />
      <span className="home-module-copy">
        <strong>{module.name}</strong>
        <small>{module.description}</small>
      </span>
    </Link>
  );
}

export function ModulePortal() {
  const { user } = useApp();
  const canSeeModule = (path: string) =>
    !(['/users', '/audit'].includes(path) && user?.role !== 'ADMIN') &&
    !(path === '/reports' && user?.role === 'OPERATOR') &&
    !(['/entries', '/exits', '/dashboard', '/material-requests'].includes(path) && user?.role === 'VIEWER');

  return (
    <div className="module-portal-page">
      <div className="page-heading dashboard-heading">
        <div>
          <span className="eyebrow">SISTEMA DE ALMOXARIFADO</span>
          <h1>Módulos do sistema</h1>
          <p>Selecione um módulo para acessar as operações e informações disponíveis para seu perfil.</p>
        </div>
      </div>
      <section className="home-module-sections" aria-label="Módulos e portais do sistema">
        <div className="home-modules-area">
          <h2 className="home-area-heading">Módulos</h2>
          <div className="home-module-categories">
            {moduleGroups.map((group) => {
              const modules = group.modules.filter((module) => canSeeModule(module.path));
              if (!modules.length) return null;
              return (
                <section className="home-module-section" key={group.label} aria-label={group.label}>
                  <h3>{group.label}</h3>
                  <div className="home-module-grid">
                    {modules.map((module) => <ModuleCard key={module.path} module={module} />)}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
        <aside className="home-portals-area" aria-label="Portais">
          <h2 className="home-area-heading">Portais</h2>
          <div className="home-module-grid">
            {portals.map((module) => <ModuleCard key={module.path} module={module} />)}
          </div>
        </aside>
      </section>
    </div>
  );
}
