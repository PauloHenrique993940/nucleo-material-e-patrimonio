import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Volume2, VolumeX, X, RefreshCw } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useRequestUpdates, requestUpdateMessage } from '../hooks/useRequestUpdates';
import './RequestNotifications.css';
export function RequestNotifications({ portal = false }: { portal?: boolean }) {
  const { user, toast } = useApp();
  const query = useRequestUpdates();
  const storageKey = `request-notifications-read:${user?.id}`;
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string').slice(-500)
        : [];
    } catch {
      return [];
    }
  });
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const observed = useRef<Set<string> | null>(null);
  const events = query.data?.events || [];
  const unread = events.filter((event) => !readIds.includes(event.id));
  useEffect(() => {
    if (!query.data) return;
    const fresh = observed.current
      ? query.data.events.filter((event) => !observed.current!.has(event.id))
      : [];
    observed.current = new Set(
      [...(observed.current || []), ...query.data.events.map((event) => event.id)].slice(-500),
    );
    if (!fresh.length) return;
    toast(
      fresh.length === 1
        ? requestUpdateMessage(fresh[0])
        : `${fresh.length} novidades nos pedidos. Consulte o sino.`,
    );
    const context = audio.current;
    if (sound && context?.state === 'running') {
      for (const [index, frequency] of [740, 988].entries()) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + index * 0.18;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.1, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.18);
        oscillator.onended = () => {
          oscillator.disconnect();
          gain.disconnect();
        };
      }
    }
  }, [query.data, sound, toast]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open]);
  function markRead(ids: string[]) {
    const updated = [...new Set([...readIds, ...ids])].slice(-500);
    setReadIds(updated);
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      /* Alerts remain usable if storage is unavailable. */
    }
  }
  async function toggleSound() {
    if (sound) {
      setSound(false);
      return;
    }
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      if (audio.current.state !== 'running') throw new Error('Audio unavailable');
      setSound(true);
      toast('Sinal sonoro ativado para novidades nos pedidos.');
    } catch {
      toast(
        'Não foi possível ativar o som neste navegador. Os alertas visuais continuam ativos.',
        true,
      );
    }
  }
  const destination = (id: string) =>
    `${portal ? '/pedidos' : '/material-requests'}?aba=pedidos&pedido=${encodeURIComponent(id)}`;
  return (
    <div className="request-notifications">
      <button
        type="button"
        className={`request-notification-trigger${unread.length ? ' has-updates' : ''}`}
        aria-label={`Novidades dos pedidos: ${unread.length}`}
        aria-expanded={open}
        aria-controls="request-notification-panel"
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={19} />
        {unread.length > 0 && <span>{unread.length}</span>}
      </button>
      {open && (
        <section
          id="request-notification-panel"
          className="request-notification-panel"
          aria-label="Novidades dos pedidos"
        >
          <header>
            <strong>Novidades dos pedidos</strong>
            <button aria-label="Fechar novidades" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </header>
          <div className="request-notification-tools">
            <button onClick={() => void toggleSound()}>
              {sound ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {sound ? 'Som ativado' : 'Ativar som'}
            </button>
            <button
              disabled={!unread.length}
              onClick={() => markRead(events.map((event) => event.id))}
            >
              Marcar como lidas
            </button>
          </div>
          {query.isError && (
            <p className="error-box" role="alert">
              Falha ao atualizar.{' '}
              <button onClick={() => void query.refetch()}>
                <RefreshCw size={14} /> Tentar novamente
              </button>
            </p>
          )}
          {query.isPending ? (
            <p className="empty">Consultando pedidos…</p>
          ) : events.length === 0 ? (
            <p className="empty">Nenhuma novidade nos últimos 7 dias.</p>
          ) : (
            <ul>
              {events.map((event) => (
                <li key={event.id} className={readIds.includes(event.id) ? '' : 'unread'}>
                  <Link
                    to={destination(event.request.id)}
                    onClick={() => {
                      markRead([event.id]);
                      setOpen(false);
                    }}
                  >
                    <strong>{requestUpdateMessage(event)}</strong>
                    <small>
                      {event.request.department.name} ·{' '}
                      {new Date(event.createdAt).toLocaleString('pt-BR')}
                    </small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <footer>Atualização automática a cada 5 segundos.</footer>
        </section>
      )}
    </div>
  );
}
