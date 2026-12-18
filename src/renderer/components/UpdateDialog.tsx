import { useCallback, useEffect, useState } from 'react'
import { Download, ExternalLink, RefreshCw } from 'lucide-react'
import { Modal, ProgressBar, Spinner } from '@/components/ui'
import { api } from '@/lib/api'
import { useApp } from '@/store/app'
import type { UpdateState } from '@shared/types'

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`
}

function titleFor(state: UpdateState | null): string {
  switch (state?.phase) {
    case 'checking':
      return 'Checking for updates'
    case 'up-to-date':
      return 'You are up to date'
    case 'available':
    case 'downloading':
      return `Moralta ${state.info?.latestVersion ?? ''} is available`.trim()
    case 'ready':
      return 'Update ready to install'
    case 'installing':
      return 'Installing update'
    case 'error':
      return 'Could not check for updates'
    default:
      return 'Launcher updates'
  }
}

export default function UpdateDialog(): JSX.Element {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<UpdateState | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const launch = useApp((s) => s.launch)
  const gameRunning = Boolean(launch.running)

  const phase = state?.phase ?? 'idle'
  const info = state?.info

  useEffect(() => {
    api.updates.state().then(setState).catch(() => undefined)
    // The main process checks on start-up; open the dialog only once there is
    // something to show, so a silent up-to-date check never interrupts anyone.
    const off = window.launcher.on('update:state', (payload) => {
      const next = payload as UpdateState
      setState(next)
      if (next.phase === 'available' || next.phase === 'downloading' || next.phase === 'ready') setOpen(true)
    })
    return off
  }, [])

  const check = useCallback(async () => {
    setProblem('')
    setOpen(true)
    setBusy(true)
    try {
      const next = await api.updates.check()
      setState(next)
      if (next.phase === 'available') {
        setState(await api.updates.download())
      }
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    const onAsk = (): void => {
      void check()
    }
    window.addEventListener('moralta:check-updates', onAsk)
    return () => window.removeEventListener('moralta:check-updates', onAsk)
  }, [check])

  const install = async (): Promise<void> => {
    setProblem('')
    setBusy(true)
    try {
      await api.updates.install()
    } catch (error) {
      setProblem((error as Error).message)
      setBusy(false)
    }
  }

  const subtitle =
    info && info.available
      ? `Version ${state?.currentVersion ?? ''} → ${info.latestVersion}`
      : `Installed version ${state?.currentVersion ?? ''}`.trim()

  const footer =
    phase === 'installing' ? undefined : (
      <>
        {phase !== 'up-to-date' && (
          <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
            Later
          </button>
        )}
        {(phase === 'available' || phase === 'downloading' || phase === 'ready' || phase === 'error') && (
          <button className="btn btn-sm" onClick={() => void api.updates.openRelease()}>
            <ExternalLink size={13} /> Release notes
          </button>
        )}
        {phase === 'up-to-date' && (
          <button className="btn btn-sm" onClick={() => setOpen(false)}>
            Close
          </button>
        )}
        {phase === 'available' && (
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void api.updates.download()}>
            <Download size={13} /> Download
          </button>
        )}
        {phase === 'ready' && (
          <button
            className="btn btn-primary btn-sm"
            disabled={busy || gameRunning}
            onClick={() => void install()}
          >
            Install and restart
          </button>
        )}
        {phase === 'error' && (
          <button className="btn btn-sm" disabled={busy} onClick={() => void check()}>
            <RefreshCw size={13} /> Try again
          </button>
        )}
      </>
    )

  return (
    <Modal open={open} onClose={() => setOpen(false)} title={titleFor(state)} subtitle={subtitle} footer={footer}>
      <div className="col gap-12">
        {phase === 'checking' && (
          <div className="row gap-8">
            <Spinner size={16} />
            <span className="muted small">Asking GitHub for the newest Moralta release…</span>
          </div>
        )}

        {phase === 'up-to-date' && (
          <p className="muted small">
            Moralta {state?.currentVersion} is the newest release. You will be told here when a new one ships.
          </p>
        )}

        {(phase === 'downloading' || phase === 'ready') && (
          <div className="update-progress">
            <ProgressBar value={state?.received ?? 0} max={state?.total ?? 0} />
            <div className="update-progress-meta">
              <span>{phase === 'ready' ? 'Installer downloaded' : `Downloading ${info?.assetName ?? 'installer'}`}</span>
              <span>
                {phase === 'ready' ? formatBytes(state?.total) : `${state?.percent ?? 0}% of ${formatBytes(state?.total)}`}
              </span>
            </div>
          </div>
        )}

        {phase === 'available' && !info?.assetUrl && (
          <p className="muted small">
            This release has no Windows installer attached. Open the release notes to download it by hand.
          </p>
        )}

        {info?.notes && (phase === 'available' || phase === 'downloading' || phase === 'ready') && (
          <div className="col gap-6">
            <div className="panel-title">What&apos;s new</div>
            <div className="update-notes">{info.notes}</div>
          </div>
        )}

        {phase === 'ready' && (
          <p className="muted small">
            Moralta closes, runs the installer, then opens again on version {info?.latestVersion}.
          </p>
        )}

        {phase === 'ready' && gameRunning && (
          <p className="update-warning">Minecraft is running. Close the game before installing the update.</p>
        )}

        {phase === 'installing' && (
          <div className="row gap-8">
            <Spinner size={16} />
            <span className="muted small">
              The installer is running. Moralta restarts on its own when it finishes — this window will close.
            </span>
          </div>
        )}

        {phase === 'error' && <p className="muted small">{(problem || state?.error) ?? 'The update could not be checked.'}</p>}

        {problem && phase !== 'error' && <p className="update-warning">{problem}</p>}
      </div>
    </Modal>
  )
}
