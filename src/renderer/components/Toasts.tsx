import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useApp } from '@/store/app'

export default function Toasts(): JSX.Element {
  const toasts = useApp((s) => s.toasts)
  const dismiss = useApp((s) => s.dismissToast)

  return (
    <div className="toast-stack" role="status" aria-live="polite" aria-relevant="additions">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            className={`toast ${toast.kind}`}
            layout
            initial={{ opacity: 0, x: 40, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 30, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 340, damping: 30 }}
          >
            <span className="toast-icon">
              {toast.kind === 'error' ? (
                <AlertTriangle size={17} />
              ) : toast.kind === 'success' ? (
                <CheckCircle2 size={17} />
              ) : (
                <Info size={17} />
              )}
            </span>
            <span className="toast-text">{toast.message}</span>
            <button className="icon-btn tiny" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
