import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export function Spinner({ size = 18 }: { size?: number }): JSX.Element {
  return <span className="spinner" style={{ width: size, height: size }} />
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}): JSX.Element {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement | null>(null)
  const pressedBackdrop = useRef(false)
  const previouslyFocused = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Escape closes, the page behind stops scrolling and is made inert, focus
  // moves into the dialog, Tab stays inside it, and focus returns to the trigger
  // on close.
  useEffect(() => {
    if (!open) return
    previouslyFocused.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Everything behind the dialog is inert: no click, no Tab, no screen reader.
    const behind: HTMLElement[] = []
    Array.from(document.body.children).forEach((child) => {
      if (child instanceof HTMLElement && child !== dialog.current?.parentElement) {
        behind.push(child)
        child.setAttribute('inert', '')
        child.setAttribute('aria-hidden', 'true')
      }
    })
    const focusTimer = window.setTimeout(() => {
      // Prefer the first form field: opening a dialog should land on what you type into.
      const target =
        dialog.current?.querySelector<HTMLElement>('[autofocus]') ??
        dialog.current?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea') ??
        dialog.current?.querySelector<HTMLElement>('button')
      ;(target ?? dialog.current)?.focus({ preventScroll: true })
    }, 40)
    const focusable = (): HTMLElement[] => {
      const root = dialog.current
      if (!root) return []
      const selector =
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
        (node) => !node.hasAttribute('inert') && node.getClientRects().length > 0
      )
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const root = dialog.current
      if (!root) return
      const items = focusable()
      if (items.length === 0) {
        // Nothing to tab to: keep focus on the dialog itself.
        event.preventDefault()
        root.focus({ preventScroll: true })
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (!root.contains(active)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
        return
      }
      if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      behind.forEach((child) => {
        child.removeAttribute('inert')
        child.removeAttribute('aria-hidden')
      })
      previouslyFocused.current?.focus?.({ preventScroll: true })
    }
  }, [open])

  // Portal out of the page tree: a transformed/animated ancestor would otherwise
  // become the containing block for this fixed overlay and push it off screen.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            pressedBackdrop.current = event.target === event.currentTarget
          }}
          onClick={(event) => {
            // Only a click that both starts and ends on the backdrop closes the
            // dialog, so selecting text inside it cannot dismiss it by accident.
            if (event.target === event.currentTarget && pressedBackdrop.current) onClose()
            pressedBackdrop.current = false
          }}
        >
          <motion.div
            ref={dialog}
            className={`modal ${wide ? 'modal-wide' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.99 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <h2 id={titleId}>{title}</h2>
                {subtitle && <p className="muted small">{subtitle}</p>}
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Close dialog">
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">{children}</div>
            {footer && <div className="modal-foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}

export function EmptyState({
  icon,
  title,
  text,
  action
}: {
  icon?: ReactNode
  title: string
  text?: string
  action?: ReactNode
}): JSX.Element {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label?: string
}): JSX.Element {
  return (
    <button
      type="button"
      className={`toggle ${checked ? 'on' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label ?? 'Toggle'}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  )
}

export function Field({
  label,
  hint,
  children,
  inline
}: {
  label: string
  hint?: string
  children: ReactNode
  inline?: boolean
}): JSX.Element {
  return (
    <label className={`field ${inline ? 'field-inline' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function ProgressBar({ value, max, tone }: { value: number; max: number; tone?: string }): JSX.Element {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div
      className="progress-track"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${percent}%`}
    >
      <div className="progress-fill" style={{ width: `${percent}%`, background: tone }} />
    </div>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange
}: {
  options: { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
}): JSX.Element {
  return (
    <div className="segmented" role="group">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={value === option.id ? 'active' : ''}
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function SectionHeader({
  title,
  subtitle,
  actions
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}): JSX.Element {
  return (
    <div className="section-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row gap-8">{actions}</div>}
    </div>
  )
}

export function Badge({ children, tone }: { children: ReactNode; tone?: string }): JSX.Element {
  return <span className={`badge ${tone ?? ''}`}>{children}</span>
}

export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel = 'Confirm',
  danger,
  onConfirm,
  onClose
}: {
  open: boolean
  title: string
  text: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
  onClose: () => void
}): JSX.Element {
  const [busy, setBusy] = useState(false)
  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      await onConfirm()
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={title}
      footer={
        <>
          <button className="btn" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`} disabled={busy} onClick={() => void run()}>
            {busy && <Spinner size={14} />} {confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-text">{text}</p>
    </Modal>
  )
}

export function PromptDialog({
  open,
  title,
  label,
  initial,
  confirmLabel = 'Save',
  onSubmit,
  onClose
}: {
  open: boolean
  title: string
  label: string
  initial: string
  confirmLabel?: string
  onSubmit: (value: string) => void | Promise<void>
  onClose: () => void
}): JSX.Element {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setValue(initial)
  }, [open, initial])
  const run = async (): Promise<void> => {
    if (!value.trim()) return
    setBusy(true)
    try {
      await onSubmit(value.trim())
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={title}
      footer={
        <>
          <button className="btn" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || !value.trim()} onClick={() => void run()}>
            {busy && <Spinner size={14} />} {confirmLabel}
          </button>
        </>
      }
    >
      <Field label={label}>
        <input
          className="input"
          value={value}
          autoFocus
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void run()
            }
          }}
        />
      </Field>
    </Modal>
  )
}

export function SkeletonCards({ count = 8, className = 'card-grid' }: { count?: number; className?: string }): JSX.Element {
  return (
    <div className={`skeleton-grid ${className}`} role="status" aria-label="Loading content" aria-busy="true">
      <span className="sr-only">Loading content</span>
      {Array.from({ length: count }, (_, index) => (
        <div className="card skeleton-card" key={index}>
          <div className="skeleton skeleton-icon" />
          <div className="col gap-8 grow">
            <div className="skeleton skeleton-line w-70" />
            <div className="skeleton skeleton-line w-45" />
          </div>
          <div className="skeleton skeleton-line w-90" />
          <div className="skeleton skeleton-line w-60" />
        </div>
      ))}
    </div>
  )
}
