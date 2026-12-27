import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Download,
  FileWarning,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Trash2
} from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { EmptyState, SectionHeader, Spinner } from '@/components/ui'
import { formatBytes, relativeTime } from '@/lib/format'
import type { CrashEntry, LogFile } from '@shared/types'

const actionTarget: Record<string, { page: 'settings' | 'instance' | 'browse' | 'diagnostics'; label: string }> = {
  'open-java': { page: 'settings', label: 'Open Java settings' },
  'open-settings': { page: 'settings', label: 'Open settings' },
  'open-mods': { page: 'instance', label: 'Open mods' },
  'open-shaders': { page: 'browse', label: 'Browse shaders' },
  'open-logs': { page: 'diagnostics', label: 'Open logs' }
}

export default function Diagnostics(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const navigate = useApp((s) => s.navigate)
  const toast = useApp((s) => s.toast)
  const [crashes, setCrashes] = useState<CrashEntry[]>([])
  const [selected, setSelected] = useState<CrashEntry | null>(null)
  const [logs, setLogs] = useState<LogFile[]>([])
  const [logContent, setLogContent] = useState('')
  const [logLoading, setLogLoading] = useState(false)
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try {
      const list = await api.diagnostics.crashes()
      setCrashes(list)
      if (!selected && list[0]) setSelected(list[0])
    } catch (error) {
      toast((error as Error).message, 'error')
    }
    if (activeInstanceId) {
      try {
        const files = await api.logs.list(activeInstanceId)
        setLogs(files)
      } catch (error) {
        toast((error as Error).message, 'error')
      }
    }
  }, [selected, activeInstanceId, toast])

  useEffect(() => {
    void load()
  }, [load])

  // Load the selected crash's log straight away instead of waiting for a click.
  useEffect(() => {
    const file = selected?.logFile
    if (!file) {
      setLogContent('')
      return
    }
    let cancelled = false
    setLogContent('')
    setLogLoading(true)
    api.logs
      .read(file)
      .then((text) => {
        if (!cancelled) setLogContent(text)
      })
      .catch(() => {
        if (!cancelled) setLogContent('The log file could not be read.')
      })
      .finally(() => {
        if (!cancelled) setLogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selected?.id, selected?.logFile])

  const analyzeLatest = async (): Promise<void> => {
    if (!logs[0]) {
      toast('No log files found for this instance.', 'error')
      return
    }
    setBusy('analyse')
    try {
      const entry = await api.diagnostics.analyzeLog(logs[0].path, activeInstanceId)
      toast(entry.headline, 'info')
      setCrashes(await api.diagnostics.crashes())
      setSelected(entry)
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page">
      <SectionHeader
        title="Crash reports"
        subtitle="Plain-English explanations of what went wrong and what to do next."
        actions={
          <>
            <select
              className="select"
              style={{ width: 230 }}
              value={activeInstanceId ?? ''}
              onChange={(event) => setActiveInstance(event.target.value)}
            >
              {instances.length === 0 && <option value="">No instance</option>}
              {instances.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <button className="btn" disabled={busy === 'analyse'} onClick={() => void analyzeLatest()}>
              {busy === 'analyse' ? <Spinner size={14} /> : <RefreshCw size={14} />} Analyse newest log
            </button>
            <button
              className="btn"
              disabled={!activeInstanceId}
              onClick={async () => {
                try {
                  await api.diagnostics.export(activeInstanceId as string)
                  toast('Diagnostic report created', 'success')
                } catch (error) {
                  toast((error as Error).message, 'error')
                }
              }}
            >
              <Download size={14} /> Export report
            </button>
          </>
        }
      />

      <div className="crash-layout">
        <div className="card crash-history">
          <div className="row between crash-panel-head">
            <div className="panel-title">History</div>
            <button
              className="icon-btn tiny"
              title="Clear history"
              onClick={async () => {
                try {
                  await api.diagnostics.clear()
                  setCrashes([])
                  setSelected(null)
                } catch (error) {
                  toast((error as Error).message, 'error')
                }
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
          {crashes.length === 0 ? (
            <div className="crash-history-empty">
              <CheckCircle2 size={20} />
              <span className="small strong">No crashes recorded</span>
              <span className="muted tiny">If a launch fails, the report will appear here.</span>
            </div>
          ) : (
            <div className="list">
              {crashes.map((crash) => (
                <button
                  key={crash.id}
                  className={`list-row crash-history-row${selected?.id === crash.id ? ' active' : ''}`}
                  onClick={() => setSelected(crash)}
                >
                  <span className={`ping-dot ${crash.severity === 'fatal' ? 'offline' : 'warning'}`} />
                  <div className="min-w-0 grow">
                    <div className="small strong truncate">{crash.headline}</div>
                    <div className="muted tiny truncate">
                      {crash.instanceName} · {relativeTime(crash.createdAt)}
                    </div>
                  </div>
                  <span className="badge">{crash.causes.length}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="col gap-16">
          {selected ? (
            <>
              <div className="card crash-card">
                <div className="row between gap-12">
                  <div>
                    <div className="row gap-8">
                      <ShieldAlert size={16} style={{ color: 'var(--red)' }} />
                      <span className="strong">{selected.headline}</span>
                    </div>
                    <p className="muted small mt-8">{selected.summary}</p>
                    <div className="row gap-8 mt-8">
                      <span className="badge red">Exit code {selected.exitCode ?? 'unknown'}</span>
                      <span className="badge">{new Date(selected.createdAt).toLocaleString()}</span>
                      <span className="badge">{selected.instanceName}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="col gap-12">
                <h2>Likely causes and fixes</h2>
                {selected.causes.map((cause, index) => (
                  <div key={`${cause.title}-${index}`} className="cause">
                    <div className="row between gap-8">
                      <span className="strong">{cause.title}</span>
                      <span className={`badge ${cause.confidence === 'high' ? 'red' : cause.confidence === 'medium' ? 'amber' : ''}`}>
                        {cause.confidence} confidence
                      </span>
                    </div>
                    <p className="muted small mt-8">{cause.detail}</p>
                    <ul className="fix-list">
                      {cause.fixes.map((fix) => (
                        <li key={fix}>{fix}</li>
                      ))}
                    </ul>
                    {cause.action && actionTarget[cause.action] && (
                      <button
                        className="btn btn-sm mt-12"
                        onClick={() => {
                          const target = actionTarget[cause.action as string]
                          if (target.page === 'instance' && selected.instanceId) {
                            navigate('instance', selected.instanceId)
                          } else if (target.page === 'browse') {
                            navigate('browse')
                          } else {
                            navigate(target.page)
                          }
                        }}
                      >
                        <Settings2 size={13} /> {actionTarget[cause.action].label}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {selected.logFile && (
                <div className="card card-pad col gap-12">
                  <div className="row between">
                    <span className="panel-title">Log excerpt</span>
                    <div className="row gap-8">
                      <button
                        className="btn btn-sm"
                        onClick={async () => {
                          try {
                            const text = await api.logs.read(selected.logFile as string)
                            await navigator.clipboard.writeText(text)
                            toast('Log copied', 'success')
                          } catch (error) {
                            toast((error as Error).message, 'error')
                          }
                        }}
                      >
                        <Clipboard size={13} /> Copy
                      </button>
                    </div>
                  </div>
                  {logLoading ? (
                    <div className="col gap-8 crash-log-loading" role="status" aria-live="polite">
                      <span className="muted small">Reading the selected log…</span>
                      <div className="skeleton" style={{ height: 190, borderRadius: 10 }} aria-hidden="true" />
                    </div>
                  ) : (
                    <pre className="log-viewer crash-log">{logContent || 'This report has no saved log excerpt.'}</pre>
                  )}
                </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={<CheckCircle2 size={22} />}
              title="No crash selected"
              text="Launch the game and if it fails, Moralta analyses the log, explains the cause and suggests fixes."
            />
          )}

          <div className="card">
            <div className="row between crash-panel-head">
              <div className="panel-title">Log files</div>
              <span className="muted tiny">{logs.length} files</span>
            </div>
            {logs.length === 0 ? (
              <div className="crash-history-empty">
                <FileWarning size={20} />
                <span className="small strong">No logs for this instance yet</span>
                <span className="muted tiny">Launch the game once and its log will appear here.</span>
              </div>
            ) : (
              <div className="list">
                {logs.slice(0, 8).map((log) => (
                  <div key={log.path} className="list-row">
                    <FileWarning size={15} className="muted" />
                    <div className="grow min-w-0">
                      <div className="small truncate">{log.name}</div>
                      <div className="muted tiny">
                        {formatBytes(log.sizeBytes)} · {relativeTime(log.modified)}
                      </div>
                    </div>
                    <button
                      className="btn btn-sm"
                      onClick={async () => {
                        try {
                          setLogContent(await api.logs.read(log.path))
                        } catch (error) {
                          toast((error as Error).message, 'error')
                        }
                      }}
                    >
                      View
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={async () => {
                        setBusy('log')
                        try {
                          const entry = await api.diagnostics.analyzeLog(log.path, activeInstanceId)
                          setSelected(entry)
                          setCrashes(await api.diagnostics.crashes())
                        } finally {
                          setBusy('')
                        }
                      }}
                    >
                      <AlertTriangle size={13} /> Analyse
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
