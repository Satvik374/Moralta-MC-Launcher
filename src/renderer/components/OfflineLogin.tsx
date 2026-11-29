import { useEffect, useRef, useState } from 'react'
import { Gamepad2, WifiOff } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { Field, Modal, Spinner } from '@/components/ui'

/** Mirrors normalizeOfflineName in the main process so the preview matches what gets saved. */
export function cleanOfflineName(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_]/g, '')
    .slice(0, 16)
}

export default function OfflineLoginModal({
  open,
  onClose,
  onDone,
  submitLabel = 'Add account'
}: {
  open: boolean
  onClose: () => void
  onDone?: (name: string) => void
  submitLabel?: string
}): JSX.Element {
  const refreshAccounts = useApp((s) => s.refreshAccounts)
  const toast = useApp((s) => s.toast)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const cleaned = cleanOfflineName(name)

  useEffect(() => {
    if (!open) return
    setName('')
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60)
    return () => window.clearTimeout(timer)
  }, [open])

  const submit = async (): Promise<void> => {
    if (!cleaned || busy) return
    setBusy(true)
    try {
      await api.accounts.addOffline(cleaned)
      await refreshAccounts()
      toast(`Logged in as ${cleaned}`, 'success')
      onClose()
      onDone?.(cleaned)
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Play offline"
      subtitle="Type any username. No password, no Microsoft account, no internet needed."
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!cleaned || busy} onClick={() => void submit()}>
            {busy ? <Spinner size={14} /> : <Gamepad2 size={14} />}
            {cleaned ? `${submitLabel} as ${cleaned}` : submitLabel}
          </button>
        </>
      }
    >
      <div className="col gap-12">
        <Field
          label="Username"
          hint="Up to 16 letters, numbers or underscores. Spaces become underscores; other characters are dropped."
        >
          <input
            ref={inputRef}
            className="input"
            value={name}
            placeholder="Steve"
            maxLength={32}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void submit()
              }
            }}
          />
        </Field>
        <div className="card card-pad row gap-8">
          <WifiOff size={16} style={{ color: 'var(--muted)' }} />
          <span className="muted small">
            Offline profiles work in singleplayer, LAN worlds and offline-mode servers. Online-mode servers require a
            Microsoft account.
          </span>
        </div>
      </div>
    </Modal>
  )
}
