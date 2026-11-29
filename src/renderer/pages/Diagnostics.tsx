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
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    const list = await api.diagnostics.crashes()
    setCrashes(list)
    if (!selected && list[0]) setSelected(list[0])
    if (activeInstanceId) {
      const files = await api.logs.list(activeInstanceId).catch(() => [])
      setLogs(files)
    }
  }, [selected, activeInstanceId])

  useEffect(() => {
    void load()
  }, [load])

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

      <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 18, alignItems: 'start' }}>
        <div className="card" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
          <div className="card-pad row between" style={{ paddingBottom: 10 }}>
            <div className="panel-title" style={{ margin: 0 }}>
              History
            </div>
            <button
              className="icon-btn tiny"
              title="Clear history"
              onClick={async () => {
                await api.diagnostics.clear()
                setCrashes([])
                setSelected(null)
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
          {crashes.length === 0 ? (
            <div className="muted small" style={{ padding: '0 20px 20px' }}>
              No crashes recorded. That is a good thing.
            </div>
          ) : (
            <div className="list">
              {crashes.map((crash) => (
                <button
                  key={crash.id}
                  className="list-row"
                  style={{
                    border: 0,
                    background: selected?.id === crash.id ? 'var(--panel-strong)' : 'transparent',
                    width: '100%',
                    textAlign: 'left',
                    cursor: 'pointer'
                  }}
                  onClick={() => setSelected(crash)}
                >
                  <span
                    className="ping-dot"
                    style={{ background: crash.severity === 'fatal' ? 'var(--red)' : 'var(--amber)' }}
                  />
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
                    <span className="panel-title" style={{ margin: 0 }}>
                      Log excerpt
                    </span>
                    <div className="row gap-8">
                      <button
                        className="btn btn-sm"
                        onClick={async () => {
                          const text = await api.logs.read(selected.logFile as string)
                          await navigator.clipboard.writeText(text)
                          toast('Log copied', 'success')
                        }}
                      >
                        <Clipboard size={13} /> Copy
                      </button>
                    </div>
                  </div>
                  <pre className="log-viewer" style={{ maxHeight: 300 }}>
                    {logContent || 'Loading…'}
                  </pre>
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
            <div className="card-pad row between" style={{ paddingBottom: 10 }}>
              <div className="panel-title" style={{ margin: 0 }}>
                Log files
              </div>
              <span className="muted tiny">{logs.length} files</span>
            </div>
            {logs.length === 0 ? (
              <div className="muted small" style={{ padding: '0 20px 20px' }}>
                No logs for this instance yet.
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
                        setLogContent(await api.logs.read(log.path))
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
