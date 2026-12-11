import { CategoryDistribution } from '../components/CategoryDistribution';
import { useDashboard } from '../hooks/useDashboard';
import { Link } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import {
  Package,
  Boxes,
  TriangleAlert,
  PackageX,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  ArrowRight,
  ClipboardList,
  ClipboardCheck,
  ArrowLeftRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import { currency, date } from '../utils/format';
const compactNumber = (value: number) =>
  new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const chartTooltipStyle = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 10,
  color: 'var(--text)',
  maxWidth: 280,
  whiteSpace: 'normal' as const,
  overflowWrap: 'anywhere' as const,
};
export function Dashboard() {
  const query = useDashboard();
  const { user } = useApp();
  if (query.isPending) return <p role="status">Carregando visão geral…</p>;
  if (query.isError && !query.data)
    return (
      <div className="error-box" role="alert">
        {query.error.message}
        <button onClick={() => query.refetch()}>Tentar novamente</button>
      </div>
    );
  const d = query.data;
  const cards = [
    ['SKUs ativos', d.cards.materials, Package],
    ['Materiais zerados', d.cards.empty, PackageX],
    ['Recebimentos no mês', d.cards.entries, ArrowDownLeft],
    ['Baixas no mês', d.cards.exits, ArrowUpRight],
  ] as const;
  const summary = [
    ['Materiais abaixo do ponto de pedido', d.cards.low, TriangleAlert, 'warning'],
    ['Unidades em estoque', d.cards.quantity, Boxes, 'quantity'],
    ['Valor do estoque', currency(d.cards.value), Wallet, 'value'],
  ] as const;
  const shortcuts = [
    ['/entries', 'Receber materiais', 'Conferir a nota e registrar a entrada.', ArrowDownLeft],
    ['/exits', 'Separar e dar baixa', 'Registrar entrega e consumo por setor.', ArrowUpRight],
    ['/material-requests', 'Atender requisições', 'Acompanhar solicitações dos setores.', ClipboardList],
    ['/stock-center', 'Contar e repor', 'Inventário físico e planejamento de reposição.', ClipboardCheck],
    ['/materials', 'Consultar posição', 'Localizar material, saldo e endereço.', Boxes],
    ['/movements', 'Rastrear movimentações', 'Consultar o histórico de entradas e baixas.', ArrowLeftRight],
  ] as const;
  return (
    <div className="reference-dashboard">
      <div className="page-heading dashboard-heading">
        <div>
          <span className="eyebrow">ROTINA DO ALMOXARIFADO</span>
          <h1>Painel operacional</h1>
          <p>Acompanhe saldos, recebimentos, baixas e reposições.</p>
        </div>
      </div>
      <div className="dashboard-summary">
        {summary.map(([label, value, Icon, tone]) => (
          <Link className={'summary-card summary-' + tone + ' dashboard-card-link'} key={label} to="/materials" aria-label={`Acessar materiais: ${label}`}>
            <div>
              <span>{label}</span>
              <strong>{typeof value === 'number' ? value.toLocaleString('pt-BR') : value}</strong>
            </div>
            <Icon size={32} aria-hidden="true" />
            <span className="dashboard-access-cue">Acessar <ArrowRight size={16} aria-hidden="true" /></span>
          </Link>
        ))}
      </div>
      <section className="dashboard-shortcuts" aria-labelledby="shortcuts-heading">
        <h2 id="shortcuts-heading">Operações do almoxarifado</h2>
        <div className="shortcut-grid">
          {shortcuts
            .filter(([path]) => !(user?.role === 'VIEWER' && ['/entries', '/exits'].includes(path)))
            .map(([path, label, description, Icon]) => (
              <Link className="shortcut-card" to={path} key={path}>
                <Icon size={48} strokeWidth={1.6} aria-hidden="true" />
                <span className="shortcut-label">{label}</span>
                <p>{description}</p>
              </Link>
            ))}
        </div>
      </section>
      <div className="stat-grid">
        {cards.map(([label, value, Icon], i) => (
          <Link className="stat-card dashboard-card-link" key={label} to={['/materials', '/materials', '/entries', '/exits'][i]} aria-label={`Acessar ${label}`}>
            <div className={`stat-icon tone-${[0, 3, 4, 5, 7][i]}`}>
              <Icon size={20} />
            </div>
            <span>{label}</span>
            <strong>{typeof value === 'number' ? value.toLocaleString('pt-BR') : value}</strong>
            <small>
              {i === 1
                ? 'Acompanhe a reposição'
                : i === 2
                  ? 'Unidades recebidas no mês'
                  : i === 3
                    ? 'Unidades entregues no mês'
                    : 'Dados do cadastro atual'}
            </small>
            <span className="dashboard-access-cue">Acessar <ArrowRight size={16} aria-hidden="true" /></span>
          </Link>
        ))}
      </div>
      <div className="chart-grid">
        <section className="card">
          <div className="card-heading">
            <h2>Entradas e saídas</h2>
            <Link to="/reports">Ver relatórios <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={d.series}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 14 }}
                tickLine={false}
                axisLine={false}
                minTickGap={12}
              />
              <YAxis
                width={56}
                allowDecimals={false}
                tickFormatter={compactNumber}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                formatter={(value) => Number(value).toLocaleString('pt-BR')}
                contentStyle={chartTooltipStyle}
                labelStyle={{ color: 'var(--text)', fontWeight: 600 }}
              />
              <Bar
                isAnimationActive={false}
                dataKey="entrada"
                name="Entradas"
                fill="var(--chart-in)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                isAnimationActive={false}
                dataKey="saida"
                name="Saídas"
                fill="var(--chart-out)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
          <div className="chart-legend">
            <span>● Entradas</span>
            <span>● Saídas</span>
          </div>
        </section>
        <CategoryDistribution categories={d.categories} />
        <section className="card">
          <div className="card-heading">
            <h2>Mais movimentados</h2>
            <Link to="/movements">Ver movimentações <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          {d.top.length ? (
            <div
              className="ranking-chart-scroll"
              tabIndex={0}
              role="region"
              aria-label="Materiais mais movimentados, role para ver todos"
            >
              <div
                className="ranking-chart-canvas"
                style={{ height: Math.max(260, d.top.length * 72 + 40) }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={d.top}
                    layout="vertical"
                    margin={{ top: 8, right: 24, bottom: 8, left: 8 }}
                    barSize={28}
                  >
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tickFormatter={compactNumber}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={180}
                      interval={0}
                      tick={({ x, y, payload }) => (
                        <g transform={`translate(${x},${y})`}>
                          <foreignObject x={-176} y={-27} width={168} height={54}>
                            <div className="ranking-chart-label" title={String(payload.value)}>
                              <span>{payload.value}</span>
                            </div>
                          </foreignObject>
                        </g>
                      )}
                    />
                    <Tooltip
                      formatter={(value) => Number(value).toLocaleString('pt-BR')}
                      contentStyle={chartTooltipStyle}
                      labelStyle={{ color: 'var(--text)', fontWeight: 600 }}
                    />
                    <Bar
                      isAnimationActive={false}
                      dataKey="quantity"
                      name="Quantidade"
                      fill="var(--chart-stock)"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <p className="empty">Nenhuma movimentação no período.</p>
          )}
        </section>
        <section className="card">
          <div className="card-heading">
            <h2>Evolução do estoque</h2>
            <Link to="/materials">Ver estoque <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={d.series}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                minTickGap={12}
              />
              <YAxis
                width={56}
                allowDecimals={false}
                tickFormatter={compactNumber}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                formatter={(value) => Number(value).toLocaleString('pt-BR')}
                contentStyle={chartTooltipStyle}
                labelStyle={{ color: 'var(--text)', fontWeight: 600 }}
              />
              <Line
                isAnimationActive={false}
                type="monotone"
                dataKey="estoque"
                name="Saldo"
                stroke="var(--chart-stock)"
                strokeWidth={3}
                dot={{ r: 3, strokeWidth: 2, fill: 'var(--surface)' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </section>
      </div>
      <section className="card">
        <div className="card-heading">
          <h2>Últimas movimentações</h2>
          <Link to="/movements">
            Ver histórico <ArrowRight size={15} />
          </Link>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {['Data', 'Material', 'Tipo', 'Quantidade', 'Responsável', 'Setor'].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.latest.map((m) => (
                <tr key={m.id}>
                  <td>{date(m.date)}</td>
                  <td>
                    <strong>{m.material.name}</strong>
                    <small>{m.material.code}</small>
                  </td>
                  <td>
                    <span className={`badge ${m.type === 'IN' ? 'normal' : 'low'}`}>
                      {m.type === 'IN' ? '↙ Entrada' : '↗ Saída'}
                    </span>
                  </td>
                  <td>{m.quantity}</td>
                  <td>{m.user.name}</td>
                  <td>{m.department?.name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!d.latest.length && <p className="empty">Nenhuma movimentação registrada.</p>}
        </div>
      </section>
    </div>
  );
}
