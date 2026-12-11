import { useApp } from '../contexts/AppContext';
import { Sun, Moon, Palette, Type, Table2, RotateCcw, Check, CheckCircle2 } from 'lucide-react';
import { useEffect, useState } from 'react';

const fonts = ['Segoe UI', 'Arial', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New'];
const colors = [
  ['Fundo', '--bg', '#f3f5f7'],
  ['Painéis e tabelas', '--surface', '#ffffff'],
  ['Texto', '--text', '#263b4d'],
  ['Cor principal', '--primary', '#19456b'],
  ['Menu lateral', '--custom-sidebar', '#07264f'],
  ['Cabeçalho das tabelas', '--custom-table-head', '#edf3f8'],
  ['Linhas alternadas', '--custom-table-stripe', '#f3f5f7'],
  ['Botões', '--button', '#19456b'],
] as const;
type Preferences = {
  font: string;
  uppercase: boolean;
  colors: Record<string, string>;
  size: number;
  weight: string;
  spacing: string;
  density: string;
  striped: boolean;
};
const defaults: Preferences = {
  font: 'Segoe UI',
  uppercase: false,
  colors: {},
  size: 100,
  weight: '400',
  spacing: 'normal',
  density: 'normal',
  striped: false,
};
const key = 'nucleo-appearance-v1';
function load(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (!saved || typeof saved !== 'object') return defaults;
    return {
      font: fonts.includes(saved.font) ? saved.font : defaults.font,
      uppercase: saved.uppercase === true,
      size: [90, 100, 110, 120, 130].includes(saved.size) ? saved.size : 100,
      weight: ['400', '500', '600', '700'].includes(saved.weight) ? saved.weight : '400',
      spacing: ['normal', '0.04em', '0.08em'].includes(saved.spacing) ? saved.spacing : 'normal',
      density: ['compact', 'normal', 'comfortable'].includes(saved.density)
        ? saved.density
        : 'normal',
      striped: saved.striped === true,
      colors: Object.fromEntries(
        colors
          .filter(([, variable]) => /^#[0-9a-f]{6}$/i.test(saved.colors?.[variable] || ''))
          .map(([, variable]) => [variable, saved.colors[variable]]),
      ),
    };
  } catch {
    return defaults;
  }
}
export function applyAppearance(value: Preferences) {
  const root = document.documentElement;
  root.style.setProperty(
    '--custom-font',
    `'${value.font}', ${['Georgia', 'Times New Roman'].includes(value.font) ? 'serif' : value.font === 'Courier New' ? 'monospace' : 'sans-serif'}`,
  );
  root.dataset.uppercase = String(value.uppercase);
  root.dataset.density = value.density;
  root.dataset.striped = String(value.striped);
  root.style.setProperty('--custom-scale', String(value.size / 100));
  root.style.setProperty('--custom-weight', value.weight);
  root.style.setProperty('--custom-spacing', value.spacing);
  for (const [, variable] of colors) {
    if (value.colors[variable]) root.style.setProperty(variable, value.colors[variable]);
    else root.style.removeProperty(variable);
  }
  for (const variable of ['--panel', '--input']) {
    if (value.colors['--surface']) root.style.setProperty(variable, value.colors['--surface']);
    else root.style.removeProperty(variable);
  }
}
export function initializeAppearance() {
  applyAppearance(load());
}
export function Appearance() {
  const { dark, toggleTheme } = useApp();
  const [value, setValue] = useState(load);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    applyAppearance(value);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      setNotice('Não foi possível salvar neste navegador. As alterações valem para esta sessão.');
    }
  }, [value]);
  return (
    <div className="appearance-settings">
      <div className="appearance-header">
        <div className="appearance-title">
          <span className="appearance-title-icon">
            <Palette size={22} aria-hidden="true" />
          </span>
          <div>
            <h2>Aparência</h2>
            <p>Deixe o sistema do seu jeito.</p>
          </div>
        </div>
        <span className="appearance-save-state" role="status">
          <CheckCircle2 size={15} aria-hidden="true" />
          {notice || 'Salvo automaticamente neste navegador'}
        </span>
      </div>
      <div className="appearance-workspace">
        <div className="appearance-controls">
          <section className="appearance-section" aria-labelledby="appearance-theme-title">
            <div className="appearance-section-title">
              <Sun size={18} aria-hidden="true" />
              <h3 id="appearance-theme-title">Tema da interface</h3>
            </div>
            <p>Escolha a aparência mais confortável para você.</p>
            <div className="appearance-theme-options" role="group" aria-label="Tema da interface">
              {[
                { isDark: false, label: 'Claro', Icon: Sun },
                { isDark: true, label: 'Escuro', Icon: Moon },
              ].map(({ isDark, label, Icon }) => (
                <button
                  key={label}
                  className={'appearance-theme-option ' + (isDark ? 'theme-dark' : 'theme-light')}
                  type="button"
                  aria-pressed={dark === isDark}
                  onClick={() => {
                    if (dark !== isDark) toggleTheme();
                  }}
                >
                  <span className="appearance-theme-mini" aria-hidden="true">
                    <i />
                    <span>
                      <b />
                      <b />
                      <b />
                    </span>
                  </span>
                  <span className="appearance-theme-label">
                    <Icon size={17} aria-hidden="true" />
                    {label}
                    {dark === isDark && <Check size={17} aria-hidden="true" />}
                  </span>
                </button>
              ))}
            </div>
          </section>
          <section className="appearance-section" aria-labelledby="appearance-text-title">
            <div className="appearance-section-title">
              <Type size={18} aria-hidden="true" />
              <h3 id="appearance-text-title">Texto e leitura</h3>
            </div>
            <p>Ajuste a fonte e o tamanho para facilitar a leitura.</p>
            <div className="appearance-typography">
              <label htmlFor="appearance-font">Fonte do texto</label>
              <select
                id="appearance-font"
                value={value.font}
                onChange={(e) => setValue((v) => ({ ...v, font: e.target.value }))}
              >
                {fonts.map((font) => (
                  <option key={font} style={{ fontFamily: font }}>
                    {font}
                  </option>
                ))}
              </select>
              <div className="appearance-grid">
                <label>
                  Tamanho da interface
                  <select
                    value={value.size}
                    onChange={(e) => setValue((v) => ({ ...v, size: Number(e.target.value) }))}
                  >
                    {[90, 100, 110, 120, 130].map((size) => (
                      <option key={size} value={size}>
                        {size}%
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Peso do texto
                  <select
                    value={value.weight}
                    onChange={(e) => setValue((v) => ({ ...v, weight: e.target.value }))}
                  >
                    <option value="400">Normal</option>
                    <option value="500">Médio</option>
                    <option value="600">Seminegrito</option>
                    <option value="700">Negrito</option>
                  </select>
                </label>
                <label>
                  Espaçamento das letras
                  <select
                    value={value.spacing}
                    onChange={(e) => setValue((v) => ({ ...v, spacing: e.target.value }))}
                  >
                    <option value="normal">Normal</option>
                    <option value="0.04em">Ampliado</option>
                    <option value="0.08em">Muito ampliado</option>
                  </select>
                </label>
                <label>
                  Densidade das tabelas
                  <select
                    value={value.density}
                    onChange={(e) => setValue((v) => ({ ...v, density: e.target.value }))}
                  >
                    <option value="compact">Compacta</option>
                    <option value="normal">Normal</option>
                    <option value="comfortable">Confortável</option>
                  </select>
                </label>
              </div>
            </div>
          </section>
          <section className="appearance-section" aria-labelledby="appearance-table-title">
            <div className="appearance-section-title">
              <Table2 size={18} aria-hidden="true" />
              <h3 id="appearance-table-title">Exibição das informações</h3>
            </div>
            <label className="appearance-option-row">
              <span>
                <strong>Linhas alternadas nas tabelas</strong>
                <small>Facilita acompanhar os dados de cada linha.</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={value.striped}
                onChange={(e) => setValue((v) => ({ ...v, striped: e.target.checked }))}
              />
            </label>
            <label className="appearance-option-row">
              <span>
                <strong>Textos em maiúsculas</strong>
                <small>Altera apenas a exibição. Os dados originais são preservados.</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={value.uppercase}
                onChange={(e) => setValue((v) => ({ ...v, uppercase: e.target.checked }))}
              />
            </label>
          </section>
          <section className="appearance-section" aria-labelledby="appearance-colors-title">
            <div className="appearance-section-title">
              <Palette size={18} aria-hidden="true" />
              <h3 id="appearance-colors-title">Cores personalizadas</h3>
            </div>
            <p>Personalize os detalhes. Cores escolhidas aqui prevalecem sobre o tema.</p>
            <div className="appearance-palette-grid">
              {colors.map(([label, variable, fallback]) => (
                <div className="appearance-color-card" key={variable}>
                  <label htmlFor={'appearance' + variable}>{label}</label>
                  <div className="appearance-color">
                    <input
                      id={'appearance' + variable}
                      type="color"
                      value={value.colors[variable] || fallback}
                      onChange={(e) =>
                        setValue((v) => ({
                          ...v,
                          colors: { ...v.colors, [variable]: e.target.value },
                        }))
                      }
                    />
                    <code>{value.colors[variable] || fallback}</code>
                    <button
                      type="button"
                      aria-label={`Restaurar cor padrão: ${label}`}
                      title="Restaurar cor padrão"
                      disabled={!value.colors[variable]}
                      onClick={() =>
                        setValue((v) => {
                          const next = { ...v.colors };
                          delete next[variable];
                          return { ...v, colors: next };
                        })
                      }
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
        <aside className="appearance-preview-panel" aria-labelledby="appearance-preview-title">
          <div className="appearance-preview-heading">
            <span className="eyebrow">EM TEMPO REAL</span>
            <h3 id="appearance-preview-title">Sua aparência, na prática</h3>
            <p>Veja como as escolhas ficam no sistema.</p>
          </div>
          <div className="appearance-preview">
            <div className="appearance-preview-topbar">
              <span className="appearance-preview-mark" aria-hidden="true">
                N
              </span>
              <strong>Núcleo de Material</strong>
              <span className="appearance-preview-dot" aria-hidden="true" />
            </div>
            <div className="appearance-preview-content">
              <span className="eyebrow">VISÃO GERAL</span>
              <h4>Controle do estoque</h4>
              <p>Informações organizadas para o seu dia a dia.</p>
              <div className="appearance-preview-stat">
                <span>Materiais disponíveis</span>
                <strong>
                  144 <small>unidades</small>
                </strong>
                <span className="badge normal">Estoque disponível</span>
              </div>
              <div className="appearance-preview-table-wrap">
                <table>
                  <caption>Dados ilustrativos para visualizar sua aparência</caption>
                  <thead>
                    <tr>
                      <th>Material</th>
                      <th>Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Papel A4</td>
                      <td>120</td>
                    </tr>
                    <tr>
                      <td>Cabo HDMI</td>
                      <td>24</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <span className="appearance-preview-button">Exemplo de botão</span>
            </div>
          </div>
          <p className="appearance-preview-hint">
            As alterações são imediatas em todas as telas. Não é necessário salvar.
          </p>
        </aside>
      </div>
      <div className="appearance-footer">
        <div>
          <strong>Quer começar de novo?</strong>
          <p>Restaure as opções de texto, cores e tabelas.</p>
        </div>
        <button
          type="button"
          className="appearance-reset"
          onClick={() => {
            setValue(defaults);
            setNotice('Personalização padrão restaurada.');
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
          Restaurar padrão
        </button>
      </div>
    </div>
  );
}
