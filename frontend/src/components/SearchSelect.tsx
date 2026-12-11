import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import './SearchSelect.css';
type Option = { value: string; label: string };
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export function SearchSelect({
  label,
  value,
  options,
  onChange,
  placeholder = 'Selecione uma opção',
  disabled = false,
  required = false,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const filtered = options.filter((option) => normalize(option.label).includes(normalize(query)));
  const selected = options.find((option) => option.value === value);
  function close() {
    setOpen(false);
    setQuery('');
    setActive(0);
  }
  function choose(option: Option) {
    onChange(option.value);
    close();
  }
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
        setActive(0);
      }
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useEffect(() => {
    if (open)
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open, id]);
  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive((current) =>
        !open
          ? 0
          : Math.max(
              0,
              Math.min(filtered.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)),
            ),
      );
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') close();
  }
  return (
    <div className="search-select" ref={root}>
      <label className="search-select-label" htmlFor={id}>
        {label}
      </label>
      <div className={`search-select-field${open ? ' is-open' : ''}`}>
        <Search size={18} aria-hidden="true" />
        <input
          id={id}
          ref={input}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-required={required}
          aria-activedescendant={open && filtered[active] ? `${id}-option-${active}` : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={open ? 'Digite para buscar…' : placeholder}
          value={open ? query : selected?.label || ''}
          onFocus={() => {
            setOpen(true);
            setQuery('');
            setActive(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={keyboard}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={`Abrir opções: ${label}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (open) close();
            else {
              input.current?.focus();
              setOpen(true);
            }
          }}
        >
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div className="search-select-menu">
          <div className="search-select-count">
            {filtered.length} {filtered.length === 1 ? 'opção disponível' : 'opções disponíveis'}
          </div>
          <ul id={`${id}-list`} role="listbox" aria-label={label}>
            {filtered.map((option, index) => (
              <li
                key={option.value}
                role="option"
                id={`${id}-option-${index}`}
                aria-selected={option.value === value}
                className={index === active ? 'is-active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {option.value === value && <Check size={17} aria-hidden="true" />}
              </li>
            ))}
            {!filtered.length && (
              <li className="search-select-empty" role="presentation">
                Nenhum resultado encontrado.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
