import { categoryLabel } from '../utils/format';
import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

type Category = { name: string; value: number };
const number = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const previewSize = 8;

export function CategoryDistribution({ categories }: { categories: Category[] }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const ranked = categories
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'pt-BR'));
  const total = ranked.reduce((sum, c) => sum + c.value, 0);
  const visible = expanded ? ranked : ranked.slice(0, previewSize);
  const largest = ranked[0]?.value || 1;
  return (
    <section className="card category-distribution">
      <div className="card-heading">
        <h2>Materiais por categoria</h2>
          <Link to="/materials">Ver materiais <ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
      {total ? (
        <>
          <div className="category-distribution-summary">
            <div>
              <strong>{number.format(total)}</strong>
              <span>materiais cadastrados</span>
            </div>
            <span className="category-distribution-count">
              {number.format(ranked.length)} categorias
            </span>
          </div>
          <p className="category-distribution-caption">
            {expanded || ranked.length <= previewSize
              ? 'Categorias ordenadas por número de cadastros.'
              : 'As 8 categorias com mais materiais cadastrados.'}
          </p>
          <div className="category-distribution-columns" aria-hidden="true">
            <span>Categoria</span>
            <span>Materiais · % do total</span>
          </div>
          <div
            id={listId}
            className={`category-distribution-list${expanded ? ' is-expanded' : ''}`}
            tabIndex={expanded ? 0 : undefined}
            role="region"
            aria-label="Distribuição dos materiais por categoria"
          >
            <ol>
              {visible.map((category, index) => {
                return (
                  <li key={category.name} className="category-distribution-row">
                    <span className="category-distribution-rank" aria-hidden="true">
                      {index + 1}
                    </span>
                    <div className="category-distribution-item">
                      <div className="category-distribution-label">
                        <span className="category-distribution-name">
                          {categoryLabel(category.name)}
                        </span>
                        <span className="category-distribution-value">
                          <strong>{number.format(category.value)}</strong>
                          <small>{percent.format(category.value / total)}</small>
                        </span>
                      </div>
                      <div className="category-distribution-track" aria-hidden="true">
                        <span style={{ width: `${(category.value / largest) * 100}%` }} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
          {ranked.length > previewSize && (
            <button
              className="category-distribution-toggle"
              type="button"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded
                ? 'Mostrar apenas as principais'
                : `Ver todas as ${number.format(ranked.length)} categorias`}
              {expanded ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </button>
          )}
          <p className="category-distribution-note">
            Cada material conta como um cadastro, independentemente do saldo em estoque.
          </p>
        </>
      ) : (
        <p className="empty">Cadastre materiais para visualizar a distribuição.</p>
      )}
    </section>
  );
}
