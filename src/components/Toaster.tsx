import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToasts } from '../ui/toast';

export function Toaster() {
  const toasts = useToasts((state) => state.toasts);
  const dismiss = useToasts((state) => state.dismiss);

  return (
    <div className="toaster" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.tone}`}>
          <span className="toast__icon">
            {toast.tone === 'success' ? (
              <CheckCircle2 size={18} />
            ) : toast.tone === 'error' ? (
              <XCircle size={18} />
            ) : (
              <Info size={18} />
            )}
          </span>
          <span>{toast.message}</span>
          <button type="button" onClick={() => dismiss(toast.id)} aria-label="Tutup notifikasi">
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
