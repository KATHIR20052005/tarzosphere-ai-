import { CheckCircle2, Info, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';

/**
 * Global toast notification stack anchored at bottom-right.
 */
export default function Toast() {
  const { toasts, removeToast } = useToast();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-item ${toast.type}`}>
          <div className="toast-body">
            {toast.type === 'success' ? (
              <CheckCircle2 size={18} className="toast-icon" aria-hidden="true" />
            ) : (
              <Info size={18} className="toast-icon" aria-hidden="true" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            className="toast-close"
            onClick={() => removeToast(toast.id)}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
