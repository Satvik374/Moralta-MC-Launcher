import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  Gauge,
  Globe2,
  Image as ImageIcon,
  Loader2,
  Package,
  Play,
  RefreshCw,
  Save,
  Search,
  Square,
  Trash2,
  Upload
} from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import type { StateReport } from '@/lib/api'
import { ConfirmDialog, Field, Modal, ProgressBar, PromptDialog, Spinner, Toggle } from '@/components/ui'
import Monitor from '@/components/Monitor'
import { Lightbox } from '@/components/Lightbox'
import { formatBytes, loaderLabel, playtime, relativeTime } from '@/lib/format'
import { contrastInk } from '@/lib/contrast'
import type {
  BackupInfo,
  CompatibilityReport,
  DependencyNode,
  InstalledMod,
  Instance,
  JavaRuntime,
  LogFile,
  ModProfile,
  ScreenshotEntry,
  ScreenshotList,
  WorldInfo
} from '@shared/types'

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'mods', label: 'Mods' },
  { id: 'worlds', label: 'Worlds' },
  { id: 'screenshots', label: 'Screenshots' },
  { id: 'performance', label: 'Performance' },
  { id: 'logs', label: 'Logs' }
] as const

type TabId = (typeof tabs)[number]['id']

export default function InstanceDetail(): JSX.Element {
  const routeId = useApp((s) => s.routeId)
  const instances = useApp((s) => s.instances)
  const navigate = useApp((s) => s.navigate)
  const toast = useApp((s) => s.toast)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const launch = useApp((s) => s.launch)
  const launching = useApp((s) => s.launching)
  const startLaunch = useApp((s) => s.startLaunch)
  const stopGame = useApp((s) => s.stopGame)
  const accounts = useApp((s) => s.accounts)
  const [tab, setTab] = useState<TabId>('overview')
  const [state, setState] = useState<StateReport | null>(null)
  const instance = instances.find((i) => i.id === routeId)

  useEffect(() => {
    if (!instance) return
    setActiveInstance(instance.id)
    api.instances
      .state(instance.id)
      .then(setState)
      .catch(() => undefined)
  }, [instance?.id, setActiveInstance])

  if (!instance) {
    return (
      <div className="page">
        <p className="muted">Instance not found.</p>
        <button className="btn mt-12" onClick={() => navigate('instances')}>
          <ArrowLeft size={15} /> Back to instances
        </button>
      </div>
    )
  }

  const running = launch.running && launch.instanceId === instance.id
  const activeAccount = accounts.find((a) => a.active)

  return (
    <div className="page">
      <button className="btn btn-ghost btn-sm mb-12" onClick={() => navigate('instances')}>
        <ArrowLeft size={15} /> All instances
      </button>

      <div className="card card-pad instance-head row gap-20 wrap">
        <div
          className="instance-art instance-art-lg"
          style={{ background: instance.color, color: contrastInk(instance.color) }}
        >
          {instance.name.charAt(0).toUpperCase()}
        </div>
        <div className="grow min-w-0">
          <h1 className="truncate">{instance.name}</h1>
          <div className="row gap-8 wrap mt-8">
            <span className="badge accent">{instance.mcVersion}</span>
            <span className="badge">{loaderLabel(instance.loader)}</span>
            {instance.loaderVersion && <span className="badge">{instance.loaderVersion}</span>}
            <span className="badge">{state ? formatBytes(state.sizeBytes) : '…'}</span>
            <span className="badge">{formatBytes(instance.maxRam * 1024 * 1024)} max RAM</span>
            {running && <span className="badge green">Running</span>}
          </div>
        </div>
        <div className="row gap-8">
          {running ? (
            <button className="play-button stop" onClick={() => void stopGame()}>
              <Square size={16} /> Stop
            </button>
          ) : (
            <button
              className="play-button"
              disabled={launching || launch.running}
              onClick={() => void startLaunch(instance.id)}
            >
              <Play size={17} fill="currentColor" />{' '}
              {launching ? 'Launching…' : activeAccount ? 'Play' : 'Play offline'}
            </button>
          )}
          <button className="btn" onClick={() => void api.instances.openFolder(instance.id)}>
            <FolderOpen size={15} /> Folder
          </button>
        </div>
      </div>

      <div className="tabs mt-24">
        {tabs.map((entry) => (
          <button
            key={entry.id}
            className={`tab ${tab === entry.id ? 'active' : ''}`}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <Overview instance={instance} state={state} onRefresh={refreshInstances} />}
      {tab === 'mods' && <ModsTab instance={instance} />}
      {tab === 'worlds' && <WorldsTab instance={instance} />}
      {tab === 'screenshots' && <ScreenshotsTab instance={instance} />}
      {tab === 'performance' && <PerformanceTab instance={instance} onSaved={refreshInstances} />}
      {tab === 'logs' && <LogsTab instance={instance} />}
    </div>
  )
}

function Overview({
  instance,
  state,
  onRefresh
}: {
  instance: Instance
  state: StateReport | null
  onRefresh: () => Promise<void>
}): JSX.Element {
  const toast = useApp((s) => s.toast)
  const navigate = useApp((s) => s.navigate)
  const [java, setJava] = useState<JavaRuntime[]>([])
  const [busy, setBusy] = useState(false)
  const [preflight, setPreflight] = useState<{ warnings: string[]; ready: boolean; java?: { major: number } } | null>(null)

  useEffect(() => {
    api.java.list().then(setJava).catch(() => undefined)
    api.launch.preflight(instance.id).then(setPreflight).catch(() => undefined)
  }, [instance.id])

  const install = async (): Promise<void> => {
    setBusy(true)
    try {
      await api.instances.install(instance.id)
      toast('Game files installed', 'success')
      await onRefresh()
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="col gap-16">
      {preflight && preflight.warnings.length > 0 && (
        <div className="callout warn col gap-8">
          <div className="row gap-8">
            <AlertTriangle size={16} className="callout-icon" />
            <span className="strong">Before you launch</span>
          </div>
          <ul className="fix-list">
            {preflight.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

                <div className="stats-grid panel-stats">
            <div className="stat">
              <div className="stat-label">Installed</div>
          <div className="stat-value">{state?.installed ? 'Ready' : 'Not yet'}</div>
          <div className="stat-note">{state?.installed ? 'All game files present' : 'Files download on first launch'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Mods</div>
          <div className="stat-value">{state?.mods ?? 0}</div>
          <div className="stat-note">Jars in the mods folder</div>
        </div>
        <div className="stat">
          <div className="stat-label">Worlds</div>
          <div className="stat-value">{state?.worlds ?? 0}</div>
          <div className="stat-note">Local singleplayer saves</div>
        </div>
        <div className="stat">
          <div className="stat-label">Playtime</div>
          <div className="stat-value">{playtime(instance.playTimeMs)}</div>
          <div className="stat-note">Last played {relativeTime(instance.lastPlayed)}</div>
        </div>
      </div>

      <div className="card card-pad col gap-12">
        <div className="panel-title">Details</div>
        <div className="row between small">
          <span className="muted">Game directory</span>
          <span className="mono tiny truncate" style={{ maxWidth: '60%' }}>
            {instance.path}
          </span>
        </div>
        <div className="row between small">
          <span className="muted">Java runtime</span>
          <span>
            {instance.javaMajor ? `Java ${instance.javaMajor}` : preflight?.java ? `Java ${preflight.java.major}` : 'Auto'}
            {java.length > 0 && <span className="muted tiny"> · {java.length} detected</span>}
          </span>
        </div>
        <div className="row between small">
          <span className="muted">Created</span>
          <span>{new Date(instance.createdAt).toLocaleDateString()}</span>
        </div>
        <div className="divider" />
        <div className="row gap-8 wrap">
          <button className="btn btn-sm" disabled={busy} onClick={() => void install()}>
            {busy ? <Spinner size={13} /> : <Download size={14} />} Reinstall / verify files
          </button>
          <button className="btn btn-sm" onClick={() => navigate('browse')}>
            <Package size={14} /> Add mods
          </button>
          <button className="btn btn-sm" onClick={() => navigate('performance')}>
            <Gauge size={14} /> Performance
          </button>
          <button
            className="btn btn-sm"
            onClick={async () => {
              try {
                const file = await api.modpacks.export(instance.id)
                toast(`Modpack exported to ${file}`, 'success')
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            <Upload size={14} /> Export as modpack
          </button>
        </div>
      </div>
    </div>
  )
}

function ModsTab({ instance }: { instance: Instance }): JSX.Element {
  const toast = useApp((s) => s.toast)
  const navigate = useApp((s) => s.navigate)
  const [mods, setMods] = useState<InstalledMod[]>([])
  const [compat, setCompat] = useState<CompatibilityReport | null>(null)
  const [graph, setGraph] = useState<DependencyNode[]>([])
  const [profiles, setProfiles] = useState<ModProfile[]>([])
  const [profileId, setProfileId] = useState('')
  const [modBackups, setModBackups] = useState<BackupInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<InstalledMod | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await api.mods.installed(instance.id)
      setMods(list)
      const [report, nodes, savedProfiles, backups] = await Promise.all([
        api.mods.compat(instance.id).catch(() => null),
        api.mods.graph(instance.id).catch(() => [] as DependencyNode[]),
        api.mods.profiles(instance.id).catch(() => [] as ModProfile[]),
        api.mods.modBackups(instance.id).catch(() => [] as BackupInfo[])
      ])
      setCompat(report)
      setGraph(nodes)
      setProfiles(savedProfiles)
      setModBackups(backups)
      if (savedProfiles[0]) setProfileId((current) => current || savedProfiles[0].id)
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [instance.id, toast])

  useEffect(() => {
    void load()
  }, [load])

  const pending = mods.filter((mod) => mod.updateAvailable)

  const updateAll = async (): Promise<void> => {
    if (!pending.length) return
    setBusy(true)
    let updated = 0
    const failures: string[] = []
    for (const mod of pending) {
      try {
        await api.mods.update(instance.id, mod.fileName)
        updated += 1
      } catch (error) {
        failures.push(`${mod.name}: ${(error as Error).message}`)
      }
    }
    await load()
    setBusy(false)
    if (updated) {
      toast(
        `Updated ${updated} mod${updated === 1 ? '' : 's'}${failures.length ? `, ${failures.length} could not update` : ''}`,
        failures.length ? 'info' : 'success'
      )
    }
    if (failures.length) toast(failures[0], 'error')
  }

  const checkUpdates = async (): Promise<void> => {
    setBusy(true)
    try {
      const updated = await api.mods.updates(instance.id)
      setMods(updated)
      const pending = updated.filter((m) => m.updateAvailable)
      toast(pending.length ? `${pending.length} update${pending.length > 1 ? 's' : ''} available` : 'All mods are up to date', 'success')
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="col gap-16">
      <div className="row between wrap gap-8">
        <div className="row gap-8">
          <span className="badge">{mods.length} mods</span>
          {compat?.healthy ? (
            <span className="badge green">
              <CheckCircle2 size={11} /> No conflicts detected
            </span>
          ) : (
            compat && (
              <span className="badge amber">
                <AlertTriangle size={11} /> {compat.missing.length + compat.conflicts.length + compat.duplicateIds.length} issues
              </span>
            )
          )}
        </div>
        <div className="row gap-8">
          <button className="btn btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> Reload
          </button>
          <button className="btn btn-sm" disabled={busy} onClick={() => void checkUpdates()}>
            {busy ? <Spinner size={13} /> : <Download size={13} />} Check updates
          </button>
          {pending.length > 0 && (
            <button className="btn btn-sm btn-soft" disabled={busy} onClick={() => void updateAll()}>
              <Download size={13} /> Update all ({pending.length})
            </button>
          )}
          <button className="btn btn-primary btn-sm" onClick={() => navigate('browse')}>
            <Package size={13} /> Get mods
          </button>
        </div>
      </div>

      {compat && !compat.healthy && (
        <div className="card card-pad col gap-12">
          <div className="panel-title">Compatibility report</div>
          {compat.missing.map((item) => (
            <div key={`${item.modId}-${item.requiredBy}`} className="row gap-8 small">
              <AlertTriangle size={14} style={{ color: 'var(--amber)', flexShrink: 0 }} />
              <span>
                <span className="strong">{item.requiredBy}</span> requires <span className="mono">{item.modId}</span>, which is not installed.
              </span>
            </div>
          ))}
          {compat.duplicateIds.map((item) => (
            <div key={item.modId} className="row gap-8 small">
              <AlertTriangle size={14} style={{ color: 'var(--red)', flexShrink: 0 }} />
              <span>
                Duplicate mod ID <span className="mono">{item.modId}</span>: {item.files.join(', ')}
              </span>
            </div>
          ))}
          {compat.conflicts.map((item) => (
            <div key={`${item.a}-${item.b}`} className="row gap-8 small">
              <AlertTriangle size={14} style={{ color: 'var(--red)', flexShrink: 0 }} />
              <span>
                {/* deslop-ignore-next-line 15 — arrow glyph, not an emoji */}
                {item.a} ↔ {item.b}: {item.reason}
              </span>
            </div>
          ))}
          {compat.loaderMismatch.map((item) => (
            <div key={item} className="row gap-8 small">
              <AlertTriangle size={14} style={{ color: 'var(--amber)', flexShrink: 0 }} />
              <span>{item}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card card-pad row gap-8 wrap">
        <span className="strong small">Mod profiles</span>
        <select
          className="select"
          style={{ width: 190 }}
          value={profileId}
          onChange={(event) => setProfileId(event.target.value)}
        >
          <option value="">{profiles.length ? 'Select a profile' : 'No saved profiles'}</option>
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name} ({profile.enabledFiles.length} on)
            </option>
          ))}
        </select>
        <button
          className="btn btn-sm"
          disabled={!profileId}
          onClick={async () => {
            try {
              const changed = await api.mods.applyProfile(profileId)
              toast(`Profile applied — ${changed} mod${changed === 1 ? '' : 's'} switched`, 'success')
              await load()
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          Apply
        </button>
        <button className="btn btn-sm" onClick={() => setProfileOpen(true)}>
          Save current
        </button>
        <button
          className="btn btn-sm btn-ghost"
          disabled={!profileId}
          onClick={async () => {
            if (!profileId) return
            try {
              await api.mods.deleteProfile(profileId)
              setProfileId('')
              await load()
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          Delete
        </button>
        <span style={{ width: 1, height: 20, background: 'var(--border)' }} />
        <button
          className="btn btn-sm"
          onClick={async () => {
            try {
              await api.mods.backup(instance.id)
              toast('Mods folder backed up', 'success')
              await load()
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          <Save size={13} /> Backup mods
        </button>
        <button className="btn btn-sm" disabled={!modBackups[0]} onClick={() => setRestoreOpen(true)}>
          Restore mods
        </button>
      </div>

      <div className="card">
        {loading ? (
          <div className="col" role="status" aria-live="polite">
            <span className="muted small" style={{ padding: '14px 14px 0' }}>
              Scanning mods folder…
            </span>
            <div className="table-wrap" aria-hidden="true">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 44 }}>On</th>
                    <th>Mod</th>
                    <th>Version</th>
                    <th>Loader</th>
                    <th style={{ width: 180 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2, 3].map((index) => (
                    <tr key={index}>
                      <td>
                        <div className="skeleton" style={{ width: 34, height: 18, borderRadius: 999 }} />
                      </td>
                      <td>
                        <div className="row gap-8">
                          <div className="skeleton" style={{ width: 26, height: 26, borderRadius: 6 }} />
                          <div className="col gap-4 grow">
                            <div className="skeleton skeleton-line w-45" />
                            <div className="skeleton skeleton-line w-70" />
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="skeleton skeleton-line" style={{ width: 56 }} />
                      </td>
                      <td>
                        <div className="skeleton skeleton-line" style={{ width: 48 }} />
                      </td>
                      <td>
                        <div className="skeleton skeleton-line" style={{ width: 96 }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : mods.length === 0 ? (
          <div className="empty" style={{ border: 0 }}>
            <h3>No mods installed</h3>
            <p className="muted">Browse Modrinth and CurseForge without leaving the launcher.</p>
            <button className="btn btn-primary mt-8" onClick={() => navigate('browse')}>
              <Package size={14} /> Browse mods
            </button>
          </div>
        ) : (
          <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 44 }}>On</th>
                <th>Mod</th>
                <th>Version</th>
                <th>Loader</th>
                <th style={{ width: 180 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {mods.map((mod) => (
                <tr key={mod.fileName}>
                  <td>
                    <Toggle
                      checked={mod.enabled}
                      label={`Enable ${mod.name}`}
                      onChange={async (value) => {
                        try {
                          await api.mods.toggle(instance.id, mod.fileName, value)
                          await load()
                        } catch (error) {
                          toast((error as Error).message, 'error')
                        }
                      }}
                    />
                  </td>
                  <td>
                    <div className="row gap-8">
                      {mod.icon ? (
                        <img src={mod.icon} alt="" style={{ width: 26, height: 26, borderRadius: 6 }} />
                      ) : (
                        <div className="browse-icon" style={{ width: 26, height: 26, borderRadius: 6 }}>
                          <Package size={13} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="strong truncate" style={{ maxWidth: 320 }}>
                          {mod.name}
                        </div>
                        <div className="muted tiny truncate" style={{ maxWidth: 320 }}>
                          {mod.description || mod.modId}
                        </div>
                      </div>
                      {mod.updateAvailable && <span className="badge amber">Update {mod.updateAvailable}</span>}
                    </div>
                  </td>
                  <td className="muted small">{mod.version}</td>
                  <td>
                    <span className="badge">{mod.loader}</span>
                  </td>
                  <td>
                    <div className="row gap-4">
                      {mod.updateAvailable && (
                        <button
                          className="btn btn-sm btn-soft"
                          onClick={async () => {
                            try {
                              await api.mods.update(instance.id, mod.fileName)
                              toast(`${mod.name} updated`, 'success')
                              await load()
                            } catch (error) {
                              toast((error as Error).message, 'error')
                            }
                          }}
                        >
                          Update
                        </button>
                      )}
                      <button
                        className="icon-btn danger"
                        title="Delete mod"
                        aria-label={`Delete ${mod.name}`}
                        onClick={() => setPendingDelete(mod)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {graph.length > 0 && (
        <div className="card card-pad">
          <div className="panel-title">Dependency graph</div>
          <div className="col gap-8">
            {graph.slice(0, 40).map((node) => (
              <div key={node.id} className="row gap-8 wrap small">
                <span className={`badge ${node.missing ? 'red' : 'accent'}`}>{node.name}</span>
                <span className="muted tiny">{node.version}</span>
                {node.children.length > 0 && <span className="muted tiny">→</span>}
                {node.children.map((child) => (
                  <span key={child} className="chip">
                    {child}
                  </span>
                ))}
                {node.missing && <span className="badge red">missing dependency</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      <PromptDialog
        open={profileOpen}
        title="Save mod profile"
        label="Profile name"
        initial={`Profile ${profiles.length + 1}`}
        confirmLabel="Save profile"
        onClose={() => setProfileOpen(false)}
        onSubmit={async (name) => {
          try {
            const profile = await api.mods.saveProfile(instance.id, name)
            setProfileId(profile.id)
            await load()
            toast('Mod profile saved', 'success')
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
      <ConfirmDialog
        open={restoreOpen}
        title="Restore the newest mods backup?"
        text="The current mods folder is replaced with the newest backup. Save a profile first if you want to keep this mix."
        confirmLabel="Restore mods"
        onClose={() => setRestoreOpen(false)}
        onConfirm={async () => {
          if (!modBackups[0]) return
          try {
            await api.mods.restore(instance.id, modBackups[0].id)
            toast('Mods restored', 'success')
            await load()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this mod?"
        text={`${pendingDelete?.fileName ?? 'This file'} will be removed from the instance. You can add it again from Browse.`}
        confirmLabel="Delete mod"
        danger
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return
          try {
            await api.mods.remove(instance.id, pendingDelete.fileName)
            await load()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
    </div>
  )
}

function WorldsTab({ instance }: { instance: Instance }): JSX.Element {
  const toast = useApp((s) => s.toast)
  const [worlds, setWorlds] = useState<WorldInfo[]>([])
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [renameTarget, setRenameTarget] = useState<WorldInfo | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<WorldInfo | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<{ backup: BackupInfo; latest: boolean } | null>(null)

  const load = useCallback(async () => {
    try {
      const [list, all] = await Promise.all([api.worlds.list(instance.id), api.worlds.backups()])
      setWorlds(list)
      setBackups(all.filter((b) => b.instanceId === instance.id))
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }, [instance.id, toast])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="col gap-16">
      <div className="row between wrap gap-8">
        <span className="badge">{worlds.length} worlds</span>
        <div className="row gap-8">
          <button
            className="btn btn-sm"
            onClick={async () => {
              try {
                await api.worlds.backup(instance.id)
                toast('Worlds backed up', 'success')
                await load()
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            <Save size={13} /> Backup all worlds
          </button>
          <button
            className="btn btn-sm"
            onClick={async () => {
              try {
                const imported = await api.worlds.import(instance.id)
                if (imported) {
                  toast('World imported', 'success')
                  await load()
                }
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            <Upload size={13} /> Import world
          </button>
        </div>
      </div>

      {worlds.length === 0 ? (
        <div className="empty">
          <Globe2 size={22} />
          <h3>No worlds yet</h3>
          <p className="muted">Create a world in-game, or import a save folder or zip.</p>
        </div>
      ) : (
        <div className="col gap-12">
          {worlds.map((world) => {
            const worldBackups = backups.filter((b) => b.worldFolder === world.folder)
            return (
              <div key={world.folder} className="card world-card">
                <div className="world-thumb">
                  <Globe2 size={22} />
                </div>
                <div className="grow min-w-0">
                  <div className="strong truncate">{world.name}</div>
                  <div className="row gap-8 wrap mt-4">
                    <span className="badge">{formatBytes(world.sizeBytes)}</span>
                    {world.version && <span className="badge">{world.version}</span>}
                    <span className="badge">{world.gameType}</span>
                    <span className="badge">{world.difficulty}</span>
                    {world.hardcore && <span className="badge red">Hardcore</span>}
                  </div>
                  <div className="muted tiny mt-4">
                    Seed: {world.seed ?? 'hidden'} · Last played {relativeTime(world.lastPlayed)}
                  </div>
                </div>
                <div className="row gap-4 wrap">
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      try {
                        await api.worlds.backup(instance.id, world.folder)
                        toast(`${world.name} backed up`, 'success')
                        await load()
                      } catch (error) {
                        toast((error as Error).message, 'error')
                      }
                    }}
                  >
                    Backup
                  </button>
                  {worldBackups[0] && (
                    <button className="btn btn-sm" onClick={() => setRestoreTarget({ backup: worldBackups[0], latest: true })}>
                      Restore
                    </button>
                  )}
                  <button className="btn btn-sm" onClick={() => setRenameTarget(world)}>
                    Rename
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      try {
                        await api.worlds.duplicate(instance.id, world.folder)
                        toast('World duplicated', 'success')
                        await load()
                      } catch (error) {
                        toast((error as Error).message, 'error')
                      }
                    }}
                  >
                    Copy
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => void api.worlds.export(instance.id, world.folder)}
                  >
                    Export
                  </button>
                  <button
                    className="icon-btn danger"
                    title="Delete world"
                    aria-label={`Delete ${world.name}`}
                    onClick={() => setDeleteTarget(world)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {backups.length > 0 && (
        <div className="card">
          <div className="card-pad" style={{ paddingBottom: 0 }}>
            <div className="panel-title">World backups</div>
          </div>
          <div className="list">
            {backups.slice(0, 10).map((backup) => (
              <div key={backup.id} className="list-row">
                <FileText size={15} className="muted" />
                <div className="grow min-w-0">
                  <div className="small truncate">{backup.label ?? 'manual'} · {backup.worldFolder}</div>
                  <div className="muted tiny">
                    {new Date(backup.createdAt).toLocaleString()} · {formatBytes(backup.sizeBytes)}
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setRestoreTarget({ backup, latest: false })}>
                  Restore
                </button>
                <button
                  className="icon-btn danger"
                  title="Delete this backup"
                  aria-label={`Delete ${backup.label ?? 'backup'}`}
                  onClick={async () => {
                    try {
                      await api.worlds.deleteBackup(backup.id)
                      await load()
                    } catch (error) {
                      toast((error as Error).message, 'error')
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <PromptDialog
        open={Boolean(renameTarget)}
        title="Rename world"
        label="World name"
        initial={renameTarget?.name ?? ''}
        confirmLabel="Rename"
        onClose={() => setRenameTarget(null)}
        onSubmit={async (name) => {
          if (!renameTarget) return
          try {
            await api.worlds.rename(instance.id, renameTarget.folder, name)
            await load()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this world?"
        text={`“${deleteTarget?.name ?? 'This world'}” will be permanently removed from this instance.`}
        confirmLabel="Delete world"
        danger
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await api.worlds.remove(instance.id, deleteTarget.folder)
            await load()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title="Restore this backup?"
        text={restoreTarget?.latest ? 'The current world is backed up first, then replaced with the latest backup.' : 'The saved backup replaces the current world folder.'}
        confirmLabel="Restore backup"
        onClose={() => setRestoreTarget(null)}
        onConfirm={async () => {
          if (!restoreTarget) return
          try {
            await api.worlds.restore(instance.id, restoreTarget.backup.id)
            toast('Backup restored', 'success')
            await load()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
    </div>
  )
}

function PerformanceTab({ instance, onSaved }: { instance: Instance; onSaved: () => Promise<void> }): JSX.Element {
  const toast = useApp((s) => s.toast)
  const [maxRam, setMaxRam] = useState(instance.maxRam)
  const [javaArgs, setJavaArgs] = useState(instance.javaArgs ?? '')
  const [saving, setSaving] = useState(false)
  const [profiles, setProfiles] = useState<{ id: string; name: string; description: string; ram: number; score: number }[]>([])
  const [applying, setApplying] = useState('')

  useEffect(() => {
    api.performance.profiles().then(setProfiles).catch(() => undefined)
  }, [])

  return (
    <div className="col gap-16">
      <div className="card card-pad col gap-16">
        <div className="panel-title">Memory &amp; arguments</div>
        <Field label={`Maximum RAM — ${maxRam} MB`} hint="Leave headroom for the operating system. 4–6 GB is enough for most modpacks.">
          <input
            type="range"
            min={1024}
            max={32768}
            step={512}
            value={maxRam}
            style={{ ['--fill' as string]: `${((maxRam - 1024) / (32768 - 1024)) * 100}%` }}
            onChange={(event) => setMaxRam(Number(event.target.value))}
          />
        </Field>
        <Field label="JVM arguments" hint="Applied on top of the launcher defaults">
          <textarea className="textarea mono" style={{ fontSize: 11.5 }} value={javaArgs} onChange={(event) => setJavaArgs(event.target.value)} />
        </Field>
        <div className="row gap-8">
          <button
            className="btn btn-primary"
            disabled={saving}
            onClick={async () => {
              setSaving(true)
              try {
                await api.instances.update(instance.id, { maxRam, javaArgs })
                toast('Instance settings saved', 'success')
                await onSaved()
              } catch (error) {
                toast((error as Error).message, 'error')
              } finally {
                setSaving(false)
              }
            }}
          >
            {saving ? <Spinner size={14} /> : <Save size={14} />} Save
          </button>
        </div>
      </div>

      <div className="col gap-12">
        <h2>Optimisation profiles</h2>
        <div className="card-grid">
          {profiles.map((profile) => (
            <div key={profile.id} className="card profile-card">
              <div className="row between">
                <span className="strong">{profile.name}</span>
                <span className="badge accent">{profile.ram} MB</span>
              </div>
              <p className="muted small grow">{profile.description}</p>
              <button
                className="btn btn-sm btn-soft"
                disabled={applying === profile.id}
                onClick={async () => {
                  setApplying(profile.id)
                  try {
                    const result = await api.performance.apply(instance.id, profile.id)
                    toast(
                      result.installed.length
                        ? `Installed ${result.installed.length} optimisation mods`
                        : 'Profile applied',
                      'success'
                    )
                    if (result.warnings.length) toast(result.warnings[0], 'info')
                    setMaxRam(profile.ram)
                    await onSaved()
                  } catch (error) {
                    toast((error as Error).message, 'error')
                  } finally {
                    setApplying('')
                  }
                }}
              >
                {applying === profile.id ? <Spinner size={13} /> : <Gauge size={13} />} Apply profile
              </button>
            </div>
          ))}
        </div>
      </div>

      <Monitor />
    </div>
  )
}

function ScreenshotsTab({ instance }: { instance: Instance }): JSX.Element {
  const toast = useApp((s) => s.toast)
  const [data, setData] = useState<ScreenshotList | null>(null)
  const [loading, setLoading] = useState(true)
  const [image, setImage] = useState<string[]>([])
  const [index, setIndex] = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ScreenshotEntry | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api.screenshots.list(instance.id))
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [instance.id, toast])

  useEffect(() => {
    void load()
  }, [load])

  const open = async (shot: ScreenshotEntry): Promise<void> => {
    try {
      // Full-resolution data URL only for the shot being viewed: the grid keeps
      // 480px thumbnails so a folder of 4K captures stays cheap to render.
      setImage([await api.screenshots.read(instance.id, shot.name)])
      setIndex(0)
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }


  const shots = data?.shots ?? []

  return (
    <div className="col gap-16">
      <div className="row between wrap gap-8">
        <div className="row gap-8">
          <span className="badge">
            {shots.length} screenshot{shots.length === 1 ? '' : 's'}
          </span>
          {data?.dir && <span className="muted tiny truncate">{data.dir}</span>}
        </div>
        <div className="row gap-8">
          <button className="btn btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button
            className="btn btn-sm"
            disabled={!data?.dir}
            onClick={async () => {
              if (!data?.dir) return
              try {
                await api.app.openPath(data.dir)
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            <FolderOpen size={13} /> Open folder
          </button>
        </div>
      </div>

      {loading ? (
        <div className="col gap-8" role="status" aria-live="polite">
          <span className="muted small">Reading screenshots…</span>
          <div className="screenshot-grid" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div className="screenshot-card" key={index}>
                <div className="skeleton" style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: 8 }} />
                <div className="screenshot-meta">
                  <span className="skeleton skeleton-line" style={{ display: 'block', width: '45%' }} />
                  <span className="skeleton skeleton-line" style={{ display: 'block', width: 64 }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : shots.length === 0 ? (
        <div className="empty">
          <Camera size={22} />
          <h3>No screenshots yet</h3>
          <p className="muted">
            Press <span className="mono">F2</span> in game and the shot lands here on your next visit.
          </p>
        </div>
      ) : (
        <div className="screenshot-grid">
          {shots.map((shot) => (
            <div key={shot.name} className="screenshot-card">
              <button
                type="button"
                className="screenshot-open"
                aria-label={`Open ${shot.name}`}
                onClick={() => void open(shot)}
              >
                {shot.thumb ? (
                  <img src={shot.thumb} alt="" loading="lazy" />
                ) : (
                  <span className="screenshot-broken">
                    <ImageIcon size={18} />
                  </span>
                )}
              </button>
              <button
                type="button"
                className="icon-btn tiny screenshot-delete"
                title="Move to recycle bin"
                aria-label={`Delete ${shot.name}`}
                onClick={() => setDeleteTarget(shot)}
              >
                <Trash2 size={13} />
              </button>
              <div className="screenshot-meta">
                <span className="truncate">{shot.name}</span>
                <span>
                  {shot.width} × {shot.height} · {formatBytes(shot.sizeBytes)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <Lightbox images={image} index={index} onChange={setIndex} onClose={() => setIndex(null)} />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Move screenshot to the recycle bin?"
        text={`${deleteTarget?.name ?? 'This screenshot'} will leave this folder. You can restore it from the Windows recycle bin.`}
        confirmLabel="Move to recycle bin"
        danger
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await api.screenshots.remove(instance.id, deleteTarget.name)
            toast('Screenshot moved to the recycle bin', 'success')
            await load()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
    </div>
  )
}

function LogsTab({ instance }: { instance: Instance }): JSX.Element {
  const toast = useApp((s) => s.toast)
  const navigate = useApp((s) => s.navigate)
  const [logs, setLogs] = useState<LogFile[]>([])
  const [content, setContent] = useState('')
  const [active, setActive] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [problemsOnly, setProblemsOnly] = useState(false)

  const load = useCallback(async () => {
    try {
      const list = await api.logs.list(instance.id)
      setLogs(list)
      if (list[0]) {
        setActive(list[0].path)
        setContent(await api.logs.read(list[0].path))
      }
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }, [instance.id, toast])

  useEffect(() => {
    void load()
  }, [load])

  const needle = query.trim().toLowerCase()
  const lines = content ? content.split('\n') : []
  const visible = lines.filter(
    (line) =>
      (!needle || line.toLowerCase().includes(needle)) &&
      (!problemsOnly || /\b(ERROR|FATAL|WARN)\b|Exception|Caused by:/.test(line))
  )
  const filtering = Boolean(needle) || problemsOnly

  return (
    <div className="col gap-16">
      <div className="row between wrap gap-8">
        <div className="row gap-8">
          <select
            className="select"
            style={{ width: 320 }}
            value={active}
            onChange={async (event) => {
              const path = event.target.value
              setActive(path)
              try {
                setContent(await api.logs.read(path))
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            {logs.map((log) => (
              <option key={log.path} value={log.path}>
                {log.name} · {formatBytes(log.sizeBytes)}
              </option>
            ))}
          </select>
          <button className="btn btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
        <div className="row gap-8">
          <button
            className="btn btn-sm"
            disabled={!active}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(content)
                toast('Log copied to clipboard', 'success')
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            Copy log
          </button>
          <button
            className="btn btn-sm"
            disabled={!active || busy}
            onClick={async () => {
              setBusy(true)
              try {
                const entry = await api.diagnostics.analyzeLog(active, instance.id)
                toast(entry.headline, 'info')
                navigate('diagnostics')
              } catch (error) {
                toast((error as Error).message, 'error')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? <Spinner size={13} /> : <AlertTriangle size={13} />} Analyse
          </button>
          <button
            className="btn btn-sm"
            onClick={async () => {
              try {
                await api.diagnostics.export(instance.id)
                toast('Diagnostic report created', 'success')
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            <Download size={13} /> Export report
          </button>
        </div>
      </div>

      {logs.length > 0 && (
        <div className="log-tools">
          <div className="library-search">
            <Search size={14} aria-hidden />
            <input
              className="input"
              placeholder="Filter lines — mod id, exception, block…"
              aria-label="Filter log lines"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button
            className={`btn btn-sm${problemsOnly ? ' btn-soft' : ''}`}
            aria-pressed={problemsOnly}
            onClick={() => setProblemsOnly((current) => !current)}
          >
            <AlertTriangle size={13} /> Warnings and errors
          </button>
          <span className="muted tiny library-count">
            {filtering ? `${visible.length} of ${lines.length} lines` : `${lines.length} lines`}
          </span>
        </div>
      )}

      {logs.length === 0 ? (
        <div className="empty">
          <Loader2 size={20} />
          <h3>No logs yet</h3>
          <p className="muted">Launch the game once and logs will appear here.</p>
        </div>
      ) : (
        <pre className="log-viewer">{visible.join('\n') || 'No lines match the filter.'}</pre>
      )}
    </div>
  )
}
