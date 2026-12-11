import { SelectCoordination } from '../components/SelectCoordination';
import { RequestNotifications } from '../components/RequestNotifications';
import { LogOut } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { CoordinationRequests } from '../pages/CoordinationRequests';
import './RequestPortal.css';

export function RequestPortal() {
  const { user, logout, toast } = useApp();
  async function signOut() {
    try {
      await logout();
    } catch (error) {
      toast((error as Error).message, true);
    } finally {
      window.location.replace('/pedidos/login');
    }
  }
  return (
    <div className="app-shell request-portal">
      <a href="#portal-main" className="skip-link">
        Ir para os pedidos
      </a>
      <header className="request-portal-header">
        <div className="request-portal-brand">
          <img src="/images/stelecom-logo.png" alt="STELECOM" width={54} height={54} />
          <div>
            <strong>Portal das coordenações</strong>
            <small>Núcleo de Material e Patrimônio</small>
          </div>
        </div>
        <div className="request-portal-account">
          {(!user?.sharedPortalAccess || user.departmentId) && <RequestNotifications portal />}
          <span>
            {user?.name}
            <small>
              {user?.role === 'VIEWER' ? 'Acesso da coordenação' : 'Acesso aos pedidos'}
            </small>
          </span>
          <button onClick={() => void signOut()}>
            <LogOut size={16} /> Sair
          </button>
        </div>
      </header>
      <main id="portal-main" className="request-portal-content">
        {user?.sharedPortalAccess && !user.departmentId ? (
          <SelectCoordination />
        ) : (
          <CoordinationRequests />
        )}
      </main>
      <footer className="request-portal-footer">
        Solicitações e acompanhamento de materiais por coordenação.
      </footer>
    </div>
  );
}
