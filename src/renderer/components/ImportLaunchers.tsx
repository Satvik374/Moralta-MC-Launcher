import { useEffect, useMemo, useState } from 'react'
import { FolderSearch, HardDriveDownload } from 'lucide-react'
import { api } from '@/lib/api'
import { useApp } from '@/store/app'
import { Modal, ProgressBar, Spinner } from '@/components/ui'
import { formatBytes, loaderLabel } from '@/lib/format'
import type { DetectedLauncher, DownloadProgress, ImportResult } from '@shared/types'

function packCount(count: number): string {
  return `${count} ${count === 1 ? 'pack' : 'packs'}`
}

function modCount(count: number): string {
  return `${count} ${count === 1 ? 'mod' : 'mods'}`
}

export default function ImportLaunchers(): JSX.Element {
  const settings = useApp((state) => state.settings)
  const patchSettings = useApp((state) => state.patchSettings)
  const refreshInstances = useApp((state) => state.refreshInstances)
  const toast = useApp((state) => state.toast)

  // Shown exactly once per profile: the flag lives in settings, not in component state.
  const open = Boolean(settings && !settings.importOffered)

  const [scanning, setScanning] = useState(true)
  const [launchers, setLaunchers] = useState<DetectedLauncher[]>([])
  const [selected, setSelected] = useState('')
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<DownloadProgress | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  useEffect(() => {
    if (!open || !scanning) return
    let cancelled = false
    api.imports
      .detect()
      .then((list) => {
        if (cancelled) return
        setLaunchers(list)
        setSelected(list[0]?.id ?? '')
      })
      .catch((error: Error) => toast(error.message, 'error'))
      .finally(() => {
        if (!cancelled) setScanning(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, scanning, toast])

  useEffect(() => {
    if (!running) return
    const off = window.launcher.on('progress', (payload) => {
      const update = payload as DownloadProgress
      if (update.id?.startsWith('import:')) setProgress(update)
    })
    return off
  }, [running])

  const chosen = useMemo(() => launchers.find((launcher) => launcher.id === selected), [launchers, selected])
  const totals = useMemo(() => {
    const empty = { mods: 0, resourcepacks: 0, shaderpacks: 0, configs: 0 }
    return (chosen?.instances ?? []).reduce(
      (sum, instance) => ({
        mods: sum.mods + instance.counts.mods,
        resourcepacks: sum.resourcepacks + instance.counts.resourcepacks,
        shaderpacks: sum.shaderpacks + instance.counts.shaderpacks,
        configs: sum.configs + instance.counts.configs
      }),
      empty
    )
  }, [chosen])

  const close = (): void => {
    if (running) return
    void patchSettings({ importOffered: true })
  }

  const run = async (): Promise<void> => {
    if (!chosen || running) return
    setRunning(true)
    setProgress(null)
    try {
      const summary = await api.imports.run(chosen.id)
      setResult(summary)
      await refreshInstances()
      toast(
        `${summary.instances.length} ${summary.instances.length === 1 ? 'instance' : 'instances'} imported from ${summary.launcherName}.`,
        'success'
      )
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setRunning(false)
    }
  }

  const footer = result ? (
    <button className="btn btn-primary" onClick={close}>
      Done
    </button>
  ) : (
    <>
      <button className="btn" onClick={close} disabled={running}>
        Skip for now
      </button>
      <button className="btn btn-primary" onClick={() => void run()} disabled={!chosen || running}>
        {running ? <Spinner size={15} /> : <HardDriveDownload size={15} />}
        {chosen ? `Import ${chosen.instances.length === 1 ? 'profile' : `${chosen.instances.length} instances`}` : 'Import'}
      </button>
    </>
  )

  return (
    <Modal
      open={open}
      onClose={close}
      title="Import Minecraft data"
      subtitle="Moralta can take over the mods, packs and settings you already have."
      wide
      footer={footer}
    >
      {result ? (
        <div className="col gap-16">
          <p className="muted">
            Imported {result.instances.length} {result.instances.length === 1 ? 'instance' : 'instances'} from{' '}
            {result.launcherName} ({formatBytes(result.sizeBytes)}). The originals are untouched.
          </p>
          <div className="list import-summary">
            {result.instances.map((instance) => (
              <div className="list-row" key={instance.id}>
                <div className="grow min-w-0">
                  <div className="strong nowrap">{instance.name}</div>
                  <div className="muted small nowrap">
                    {instance.mcVersion} · {loaderLabel(instance.loader)} · {modCount(instance.mods)} ·{' '}
                    {packCount(instance.resourcepacks)} · {packCount(instance.shaderpacks)}
                  </div>
                </div>
                <span className="muted small nowrap">{formatBytes(instance.sizeBytes)}</span>
              </div>
            ))}
          </div>
          {result.warnings.length > 0 && (
            <div className="col gap-4">
              {result.warnings.map((warning) => (
                <p className="muted small" key={warning}>
                  {warning}
                </p>
              ))}
            </div>
          )}
          {result.skipped.length > 0 && (
            <div className="col gap-4">
              {result.skipped.map((entry) => (
                <p className="muted small" key={entry.instance}>
                  Skipped {entry.instance}: {entry.reason}
                </p>
              ))}
            </div>
          )}
          <p className="muted small">
            Worlds and screenshots were left alone. Install a version on an imported instance before launching it.
          </p>
        </div>
      ) : (
        <div className="col gap-16">
          {scanning ? (
            <div className="col gap-8" role="status" aria-live="polite">
              <span className="muted small">Scanning this PC for other launchers…</span>
              <div className="list import-list" aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <div className="import-row" key={index}>
                    <span className="skeleton" style={{ display: 'block', width: 14, height: 14, borderRadius: 4 }} />
                    <span className="import-row-main">
                      <span className="skeleton skeleton-line w-45" style={{ display: 'block' }} />
                      <span className="skeleton skeleton-line w-70" style={{ display: 'block' }} />
                    </span>
                    <span className="skeleton skeleton-line" style={{ display: 'block', width: 72 }} />
                  </div>
                ))}
              </div>
            </div>
          ) : launchers.length === 0 ? (
            <div className="import-empty">
              <FolderSearch size={22} />
              <div>
                <div className="strong">No other launchers found</div>
                <p className="muted small">
                  Moralta looked for the Minecraft Launcher, Prism, CurseForge, Modrinth, MultiMC, ATLauncher, GDLauncher,
                  PolyMC and Technic. Nothing to import yet — you can start fresh.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="list import-list">
                {launchers.map((launcher) => (
                  <button
                    key={launcher.id}
                    type="button"
                    className={`import-row ${launcher.id === selected ? 'active' : ''}`}
                    onClick={() => setSelected(launcher.id)}
                  >
                    <span className="import-radio" aria-hidden />
                    <span className="import-row-main">
                      <span className="import-name">{launcher.name}</span>
                      <span className="import-path mono small">{launcher.path}</span>
                    </span>
                    <span className="import-meta">
                      {launcher.instances.length} {launcher.instances.length === 1 ? 'profile' : 'instances'} ·{' '}
                      {formatBytes(launcher.totalBytes)}
                    </span>
                  </button>
                ))}
              </div>

              {chosen && (
                <div className="col gap-12">
                  <div className="import-totals">
                    <span>{modCount(totals.mods)}</span>
                    <span>{packCount(totals.resourcepacks)}</span>
                    <span>{packCount(totals.shaderpacks)}</span>
                    <span>{totals.configs} config files</span>
                  </div>
                  <div className="list import-preview">
                    {chosen.instances.slice(0, 6).map((instance) => (
                      <div className="list-row" key={instance.key}>
                        <div className="grow min-w-0">
                          <div className="nowrap">{instance.name}</div>
                          <div className="muted small nowrap">
                            {instance.mcVersion ?? 'version unknown'} · {loaderLabel(instance.loader)}
                          </div>
                        </div>
                        <span className="muted small nowrap">
                          {modCount(instance.counts.mods)} · {formatBytes(instance.sizeBytes)}
                        </span>
                      </div>
                    ))}
                    {chosen.instances.length > 6 && (
                      <div className="list-row muted small">and {chosen.instances.length - 6} more…</div>
                    )}
                  </div>
                </div>
              )}

              {running && (
                <div className="col gap-8">
                  <div className="row between small muted">
                    <span>{progress?.label ?? 'Preparing…'}</span>
                    <span>
                      {progress && progress.total > 0 ? `${progress.current} / ${progress.total} files` : ''}
                    </span>
                  </div>
                  <ProgressBar value={progress?.current ?? 0} max={progress?.total || 1} />
                </div>
              )}

              <p className="muted small">
                Import copies each instance with its settings, mods, resource packs, shader packs, mod configs and server
                list into your Moralta folder. Nothing is moved or deleted from the other launcher.
              </p>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
