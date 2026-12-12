import { accessArea } from './utils/accessArea';
import React, { lazy, Suspense, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider, useApp } from './contexts/AppContext';
import { Layout } from './layouts/Layout';
import { Login } from './pages/Login';
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const ModulePortal = lazy(() => import('./pages/ModulePortal').then((m) => ({ default: m.ModulePortal })));
const Entities = lazy(() => import('./pages/Entities').then((m) => ({ default: m.Entities })));
const Stock = lazy(() => import('./pages/Stock').then((m) => ({ default: m.Stock })));
const StockCenter = lazy(() =>
  import('./pages/StockCenter').then((m) => ({ default: m.StockCenter })),
);
const MaterialRequests = lazy(() =>
  import('./pages/MaterialRequests').then((m) => ({ default: m.MaterialRequests })),
);
const RequestPortal = lazy(() =>
  import('./layouts/RequestPortal').then((m) => ({ default: m.RequestPortal })),
);
const Movements = lazy(() => import('./pages/Movements').then((m) => ({ default: m.Movements })));
const Reports = lazy(() => import('./pages/Reports').then((m) => ({ default: m.Reports })));
const Audit = lazy(() => import('./pages/Audit').then((m) => ({ default: m.Audit })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
import './styles.css';
const QuemSomos = lazy(() => import('./pages/QuemSomos').then((m) => ({ default: m.QuemSomos })));
import './internal.css';
import './login.css';
import './reference.css';
import './appearance.css';
import './stockroom.css';
import './ssp-design.css';
import './redesign.css';
import './readability.css';
import './login-fix.css';
import { initializeAppearance } from './components/Appearance';
initializeAppearance();
function ScopedApp() {
  const { pathname } = useLocation();
  return <SessionArea key={accessArea(pathname)} />;
}
function SessionArea() {
  const { pathname } = useLocation();
  const area = accessArea(pathname);
  const [client] = React.useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15000 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <AppProvider area={area}>
        <App />
      </AppProvider>
    </QueryClientProvider>
  );
}
function App() {
  const { user, ready } = useApp();
  const { pathname } = useLocation();
  const previousPath = React.useRef(pathname);
  const [routeLoading, setRouteLoading] = React.useState(false);
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    setRouteLoading(true);
    const timer = window.setTimeout(() => setRouteLoading(false), 450);
    return () => window.clearTimeout(timer);
  }, [pathname]);
  useEffect(() => {
    const publicPage = !user && (pathname === '/' || pathname === '/login');
    document.title = pathname.startsWith('/pedidos')
      ? `${pathname === '/pedidos/login' ? 'Login de pedidos' : 'Pedidos de materiais'} | Portal das coordenações`
      : 'Núcleo de Material e Patrimônio | Gestão de Materiais';
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robots) robots.content = publicPage ? 'index, follow' : 'noindex, nofollow, noarchive';
  }, [pathname, user]);
  if (!ready)
    return (
      <main className="boot" role="status">
        Carregando sessão…
      </main>
    );
  return (
    <Suspense
      fallback={
        <p role="status" className="empty">
          Carregando página…
        </p>
      }
    >
      {routeLoading && (
        <div className="route-loading" role="status" aria-label="Carregando página">
          <span className="route-loading-bar" />
          <span className="sr-only">Carregando página…</span>
        </div>
      )}
      <Routes>
        <Route
          path="/pedidos/login"
          element={user ? <Navigate to="/pedidos" replace /> : <Login requestPortal />}
        />
        <Route
          path="/pedidos"
          element={user ? <RequestPortal /> : <Navigate to="/pedidos/login" replace />}
        />
        <Route path="/reset-password" element={<Login reset />} />
        <Route path="/login" element={user ? <Navigate to="/modulos" replace /> : <Login />} />
        <Route element={user ? <Layout /> : <Navigate to="/login" replace />}>
          <Route index element={<Navigate to="/modulos" replace />} />
          <Route path="modulos" element={<ModulePortal />} />
          <Route path="dashboard" element={user?.role === 'VIEWER' ? <Navigate to="/modulos" replace /> : <Dashboard />} />
          {['materials', 'categories', 'suppliers', 'departments', 'assets', 'users'].map(
            (kind) => (
              <Route
                path={kind}
                key={kind}
                element={
                  kind === 'users' && user?.role !== 'ADMIN' ? (
                    <Navigate to="/" />
                  ) : (
                    <Entities key={kind} kind={kind} />
                  )
                }
              />
            ),
          )}
          <Route
            path="entries"
            element={user?.role === 'VIEWER' ? <Navigate to="/" /> : <Stock key="IN" type="IN" />}
          />
          <Route
            path="exits"
            element={user?.role === 'VIEWER' ? <Navigate to="/" /> : <Stock key="OUT" type="OUT" />}
          />
          <Route
            path="material-requests"
            element={
              user?.role === 'VIEWER' ? <Navigate to="/pedidos" replace /> : <MaterialRequests />
            }
          />
          <Route path="movements" element={<Movements />} />
          <Route path="stock-center" element={<StockCenter />} />
          <Route
            path="reports"
            element={user?.role === 'OPERATOR' ? <Navigate to="/" /> : <Reports />}
          />
          <Route path="audit" element={user?.role === 'ADMIN' ? <Audit /> : <Navigate to="/" />} />
          <Route path="settings" element={<Settings />} />
          <Route path="quem-somos" element={<QuemSomos />} />
        </Route>
        <Route path="*" element={<Navigate to="/modulos" replace />} />
      </Routes>
    </Suspense>
  );
}
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ScopedApp />
    </BrowserRouter>
  </React.StrictMode>,
);

