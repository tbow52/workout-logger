import { X } from 'lucide-react';
import { IconButton } from '../ui/kit';
import { dropToast, useUi } from './ui';

export function Toasts() {
  const { toasts } = useUi();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>
          <span>{t.text}</span>
          {t.action && <button type="button" onClick={() => { dropToast(t.id); t.action!.run(); }}>{t.action.label}</button>}
          <IconButton label="Dismiss" icon={X} size={16} onClick={() => dropToast(t.id)} />
        </div>
      ))}
    </div>
  );
}
