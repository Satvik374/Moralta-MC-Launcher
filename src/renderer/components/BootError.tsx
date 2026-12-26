import { useState } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

/**
 * Shown instead of the splash screen when the launcher cannot read its own
 * settings. Before this, init() failed silently and the splash stayed on screen
 * forever with no message and no way to retry short of restarting the app.
 */
export default function BootError({
  message,
  onRetry
}: {
  message: string
  onRetry: () => void
}): JSX.Element {
  const [trying, setTrying] = useState(false)
  const [copied, setCopied] = useState(false)

  const retry = (): void => {
    setTrying(true)
    onRetry()
    window.setTimeout(() => setTrying(false), 1500)
  }

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard may be blocked, the text is on screen anyway */
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px',
        background: 'var(--bg, #07080f)',
        color: 'var(--text, #f5f2ea)'
      }}
    >
      <div
        className="card"
        style={{ maxWidth: '620px', width: '100%', padding: '28px', display: 'grid', gap: '16px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <AlertTriangle size={22} style={{ color: 'var(--danger, #fb7185)' }} />
          <h1 style={{ margin: 0, fontSize: '20px' }}>Moralta could not start</h1>
        </div>
        <p style={{ margin: 0, lineHeight: 1.55 }}>
          The launcher could not read its settings file. Your instances and worlds are still on disk and
          were not changed.
        </p>
        <pre
          style={{
            margin: 0,
            padding: '12px',
            borderRadius: '10px',
            background: 'rgba(0, 0, 0, 0.35)',
            fontSize: '12px',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            maxHeight: '180px',
            overflow: 'auto'
          }}
        >
          {message}
        </pre>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={retry} disabled={trying}>
            <RotateCcw size={16} />
            {trying ? 'Trying again…' : 'Try again'}
          </button>
          <button className="btn" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy details'}
          </button>
        </div>
        <p style={{ margin: 0, fontSize: '13px', opacity: 0.8 }}>
          If this comes back every time, close the launcher, make sure its data folder is not read-only
          (a sync tool or antivirus can lock it), then start it again.
        </p>
      </div>
    </div>
  )
}
