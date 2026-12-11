import { useState } from 'react';

export function PhotoInput({
  value,
  onChange,
  label,
  onProcessing,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  onProcessing: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="profile-photo-field">
      {value ? (
        <img className="profile-photo-preview" src={value} alt={label} />
      ) : (
        <span className="profile-photo-placeholder">Sem foto</span>
      )}
      <input
        aria-label={label}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setError('');
          setBusy(true);
          onProcessing(true);
          const url = URL.createObjectURL(file);
          try {
            if (
              !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
              file.size > 5 * 1024 * 1024
            )
              throw new Error('Escolha uma foto JPG, PNG ou WebP de até 5 MB.');
            const image = new Image();
            image.src = url;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = 192;
            canvas.height = 192;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Não foi possível processar a foto.');
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, 192, 192);
            const side = Math.min(image.naturalWidth, image.naturalHeight);
            context.drawImage(
              image,
              (image.naturalWidth - side) / 2,
              (image.naturalHeight - side) / 2,
              side,
              side,
              0,
              0,
              192,
              192,
            );
            const photo = canvas.toDataURL('image/jpeg', 0.8);
            if (photo.length > 60000)
              throw new Error('Escolha uma foto menor ou com menos detalhes.');
            onChange(photo);
          } catch (error) {
            setError((error as Error).message);
          } finally {
            URL.revokeObjectURL(url);
            setBusy(false);
            onProcessing(false);
          }
        }}
      />
      <small>JPG, PNG ou WebP de até 5 MB. A foto será recortada e reduzida para o cadastro.</small>
      {busy && <small role="status">Preparando foto…</small>}
      {error && (
        <small role="alert" className="field-error">
          {error}
        </small>
      )}
      {value && (
        <button type="button" disabled={busy} onClick={() => onChange('')}>
          Remover foto
        </button>
      )}
    </div>
  );
}
