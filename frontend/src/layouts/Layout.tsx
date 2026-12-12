import { RequestNotifications } from '../components/RequestNotifications';
import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RefreshCw,
  Package,
  LayoutDashboard,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  Landmark,
  Network,
  Tags,
  Truck,
  Users,
  FileChartColumn,
  ShieldCheck,
  Settings,
  Info,
  Search,
  Bell,
  LogOut,
  Sun,
  Moon,
  Cloud,
  X,
  ClipboardCheck,
  ClipboardList,
  ChevronDown,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../services/api';
import { roles } from '../utils/format';
import { useDebounce } from '../hooks/useDebounce';
import { useStockAlerts } from '../hooks/useStockAlerts';
const links = [
  ['/modulos', 'Módulos do sistema', LayoutDashboard],
  ['/dashboard', 'Painel operacional', LayoutDashboard],
  ['/materials', 'Catálogo de materiais', Package],
  ['/material-requests', 'Requisições', ClipboardList],
  ['/stock-center', 'Inventário e reposição', ClipboardCheck],
  ['/entries', 'Recebimento / entrada', ArrowDownToLine],
  ['/exits', 'Baixa / saída', ArrowUpFromLine],
  ['/movements', 'Movimentações', ArrowLeftRight],
  ['/assets', 'Patrimônio', Landmark],
  ['/categories', 'Categorias', Tags],
  ['/suppliers', 'Fornecedores', Truck],
  ['/departments', 'Setores', Network],
  ['/reports', 'Relatórios', FileChartColumn],
  ['/users', 'Usuários', Users],
  ['/audit', 'Auditoria', ShieldCheck],
  ['/settings', 'Configurações', Settings],
  ['/quem-somos', 'Quem somos', Info],
  ['/pedidos', 'Portal das coordenações', ClipboardList],
] as const;
const linkGroups = [
  {
    label: 'Operação de estoque',
    icon: 'warehouse',
    paths: ['/modulos', '/dashboard', '/material-requests', '/stock-center', '/entries', '/exits', '/movements'],
  },
  {
    label: 'Cadastros',
    icon: 'materials',
    paths: ['/materials', '/categories', '/suppliers', '/departments', '/assets'],
  },
  {
    label: 'Gestão e administração',
    icon: 'settings',
    paths: ['/reports', '/users', '/audit', '/settings', '/quem-somos'],
  },
  { label: 'Portais', icon: 'portal', paths: ['/pedidos'] },
] as const;
export function Layout() {
  const location = useLocation();
  const activeGroup =
    linkGroups.find((group) => (group.paths as readonly string[]).includes(location.pathname))?.label ||
    linkGroups[0].label;
  const [expandedGroup, setExpandedGroup] = useState<string | null>(activeGroup);
  const cache = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const { user, logout, dark, toggleTheme, toast } = useApp();
  async function signOut() {
    try {
      await logout();
    } catch (error) {
      toast((error as Error).message, true);
    } finally {
      window.location.replace('/login');
    }
  }
  const [open, setOpen] = useState(false),
    [q, setQ] = useState(''),
    [notifications, setNotifications] = useState(false);
  const debounced = useDebounce(q);
  useEffect(() => setExpandedGroup(activeGroup), [activeGroup]);
  useEffect(() => {
    if (!open) return;
    menuPanelRef.current?.querySelector<HTMLElement>('.portal-nav-panel:not([hidden]) a')?.focus();
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuPanelRef.current?.contains(target) && !menuButtonRef.current?.contains(target))
        setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);
  type SearchItem = { id: string; name: string; code?: string; number?: string };
  type SearchResults = Record<'materials' | 'assets' | 'suppliers' | 'departments', SearchItem[]>;
  const search = useQuery<SearchResults>({
    queryKey: ['search', debounced],
    queryFn: () => api('/search?q=' + encodeURIComponent(debounced)),
    enabled: debounced.length >= 2,
  });
  const alerts = useStockAlerts();
  const requestInbox = useQuery<{ counts: Record<string, number> }>({
    queryKey: ['material-requests', 'inbox'],
    queryFn: () => api('/material-requests/summary'),
    refetchInterval: 15000,
    retry: false,
  });
  const requestCount =
    user?.role === 'ADMIN' || user?.role === 'MANAGER'
      ? requestInbox.data?.counts.PENDING || 0
      : (requestInbox.data?.counts.AUTHORIZED || 0) + (requestInbox.data?.counts.SHIPPED || 0);
  const allowed = links.filter(
    ([path]) =>
      !(['/users', '/audit'].includes(path) && user?.role !== 'ADMIN') &&
      !(path === '/reports' && user?.role === 'OPERATOR') &&
      !(['/entries', '/exits', '/dashboard', '/material-requests'].includes(path) && user?.role === 'VIEWER'),
  );
  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">
        Ir para o conteudo
      </a>
      <div className="workspace">
        <div className="workspace-institutional-bar">
          <span>
            <ShieldCheck size={13} /> SISTEMA DE ALMOXARIFADO
          </span>
          <span>SSP · Núcleo de Material e Patrimônio</span>
        </div>
        <header className="topbar">
          <Link className="header-brand" to="/modulos" aria-label="Sistema de Almoxarifado — início">
            <Cloud size={27} aria-hidden="true" />
            <strong>
              Almoxarifado <span>Núcleo de Material e Patrimônio</span>
            </strong>
          </Link>
          <div className="global-search">
            <Search size={18} aria-hidden="true" />
            <input
              placeholder="Pesquisar no Núcleo…"
              aria-label="Busca global"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button aria-label="Limpar pesquisa" onClick={() => setQ('')}>
                <X size={16} />
              </button>
            )}
            {debounced.length >= 2 && (
              <div className="search-results">
                {search.isPending ? (
                  'Buscando…'
                ) : search.isError ? (
                  <p role="alert">{search.error.message}</p>
                ) : (
                  Object.entries(search.data || {}).map(([kind, rows]) => (
                    <div key={kind}>
                      {rows.map((r) => (
                        <Link
                          key={r.id}
                          to={`/${kind}?q=${encodeURIComponent(r.code || r.number || r.name)}`}
                          onClick={() => setQ('')}
                        >
                          <span>{r.name}</span>
                          <small>
                            {r.code ||
                              r.number ||
                              (kind === 'suppliers' ? 'Fornecedor' : 'Setor')}
                          </small>
                        </Link>
                      ))}
                    </div>
                  ))
                )}
                {search.data &&
                  Object.values(search.data).every((rows) => rows.length === 0) && (
                    <p>Nenhum resultado encontrado.</p>
                  )}
              </div>
            )}
          </div>
          <div className="topbar-actions">
            <button
              title="Atualizar página"
              aria-label="Atualizar página"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await cache.refetchQueries({ type: 'active' }, { throwOnError: true });
                  toast('Dados atualizados.');
                } catch (error) {
                  toast((error as Error).message, true);
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              <RefreshCw size={20} className={refreshing ? 'refresh-spinning' : ''} aria-hidden="true" />
            </button>
            <button
              onClick={toggleTheme}
              aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'}
            >
              {dark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <RequestNotifications />
            <div className="notifications">
              <button
                aria-label={`Alertas de estoque: ${alerts.data?.length || 0}`}
                aria-expanded={notifications}
                onClick={() => setNotifications((v) => !v)}
              >
                <Bell size={20} />
                {!!alerts.data?.length && (
                  <span className="notification-dot">{alerts.data.length}</span>
                )}
              </button>
              {notifications && (
                <div className="notification-panel">
                  <h3>Alertas de estoque</h3>
                  {alerts.isError ? (
                    <p role="alert">Não foi possível atualizar os alertas.</p>
                  ) : alerts.isPending ? (
                    <p>Carregando alertas…</p>
                  ) : alerts.data?.length ? (
                    alerts.data.map((a) => (
                      <Link
                        key={a.id}
                        to={`/materials?q=${encodeURIComponent(a.code)}`}
                        onClick={() => setNotifications(false)}
                      >
                        {a.name}
                        <small>
                          {a.status} · {a.quantity} {a.unit} · mínimo: {a.minimum}
                        </small>
                      </Link>
                    ))
                  ) : (
                    <p>Nenhum alerta no momento.</p>
                  )}
                </div>
              )}
            </div>
            <Link className="user-label" to="/settings#meu-perfil" aria-label={`Perfil de ${user?.name || 'usuário'}`}>
              <span className={`header-user-avatar${user?.photo ? '' : ' module-icon-users'}`} aria-hidden="true">
                {user?.photo ? <img src={user.photo} alt="" /> : null}
              </span>
              <span className="header-user-copy">
                {user?.name}
                <small>{roles[user?.role || '']}</small>
              </span>
            </Link>
            <button aria-label="Sair" title="Sair" onClick={() => void signOut()}>
              <LogOut size={19} aria-hidden="true" />
            </button>
          </div>
        </header>
        <nav className="portal-navigation" aria-label="Áreas do almoxarifado" ref={menuPanelRef}>
          {linkGroups.map((group, index) => {
            const groupLinks = allowed.filter(([path]) =>
              (group.paths as readonly string[]).includes(path),
            );
            if (!groupLinks.length) return null;
            const expanded = open && expandedGroup === group.label;
            const groupId = `portal-group-${index}`;
            return (
              <div className="portal-nav-group" key={group.label}>
                <button
                  ref={expanded ? menuButtonRef : undefined}
                  type="button"
                  className={`portal-nav-trigger${activeGroup === group.label ? ' is-current' : ''}`}
                  aria-expanded={expanded}
                  aria-controls={groupId}
                  onClick={() => {
                    setExpandedGroup(group.label);
                    setOpen((value) => !(value && expandedGroup === group.label));
                  }}
                >
                  <span className={`portal-nav-icon module-icon-${group.icon}`} aria-hidden="true" />
                  <span>{group.label}</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                <div className="portal-nav-panel" id={groupId} hidden={!expanded}>
                  {groupLinks.map(([path, label, Icon]) => (
                    <NavLink key={path} to={path} end onClick={() => setOpen(false)}>
                      <Icon size={18} aria-hidden="true" />
                      <span>{label}</span>
                      {path === '/material-requests' && requestCount > 0 && (
                        <span className="request-nav-count">{requestCount}</span>
                      )}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        <main id="main" className="page-content">
          <nav className="breadcrumbs" aria-label="Localização atual">
            <Link to="/modulos">Almoxarifado</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">
              {links.find(([path]) => path === location.pathname)?.[1] || 'Módulos do sistema'}
            </span>
          </nav>
          <Outlet />
        </main>
        <footer className="app-footer">
          <div className="app-footer-copy">
            <span>SSP · Núcleo de Material e Patrimônio</span>
            <span>Gestão com rastreabilidade</span>
          </div>
          <img
            className="app-footer-logo"
            src="/images/governo-bahia.jpg"
            alt="Bahia — Governo do Estado"
            width={180}
            height={56}
          />
        </footer>
      </div>
    </div>
  );
}
