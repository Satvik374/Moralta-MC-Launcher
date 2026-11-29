import { useCallback, useEffect, useState } from 'react'
import { Archive, Download, Globe2, HardDrive, RefreshCw, Save, Trash2, Upload } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { EmptyState, SectionHeader, Spinner } from '@/components/ui'
import { formatBytes, relativeTime } from '@/lib/format'
import type { BackupInfo, WorldInfo } from '@shared/types'

export default function Worlds(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const navigate = useApp((s) => s.navigate)
  const toast = useApp((s) => s.toast)
  const [worlds, setWorlds] = useState<WorldInfo[]>([])
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')

  const instance = instances.find((i) => i.id === activeInstanceId)

  const load = useCallback(async () => {
    if (!instance) {
      setWorlds([])
      return
    }
    setLoading(true)
    try {
      const [list, all] = await Promise.all([api.worlds.list(instance.id), api.worlds.backups()])
      setWorlds(list)
      setBackups(all.filter((b) => b.instanceId === instance.id))
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [instance?.id, toast])

  useEffect(() => {
    void load()
  }, [load])

  const totalSize = worlds.reduce((sum, world) => sum + world.sizeBytes, 0)

  return (
    <div className="page">
      <SectionHeader
        title="Worlds"
        subtitle="Browse, back up and restore singleplayer worlds for every instance."
        actions={
          <>
            <select
              className="select"
              style={{ width: 240 }}
              value={activeInstanceId ?? ''}
              onChange={(event) => setActiveInstance(event.target.value)}
            >
              {instances.length === 0 && <option value="">No instances</option>}
              {instances.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} · {i.mcVersion}
                </option>
              ))}
            </select>
            <button className="btn" onClick={() => void load()}>
              <RefreshCw size={14} /> Refresh
            </button>
          </>
        }
      />

      {!instance ? (
        <EmptyState
          icon={<Globe2 size={22} />}
          title="No instance selected"
          text="Create an instance first — each instance keeps its own worlds."
          action={
            <button className="btn btn-primary mt-8" onClick={() => navigate('instances')}>
              Go to instances
            </button>
          }
        />
      ) : (
        <>
          <div className="stats-grid mb-20">
            <div className="stat">
              <div className="stat-label">Worlds</div>
              <div className="stat-value">{worlds.length}</div>
              <div className="stat-note">in {instance.name}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Storage used</div>
              <div className="stat-value">{formatBytes(totalSize)}</div>
              <div className="stat-note">across all saves</div>
            </div>
            <div className="stat">
              <div className="stat-label">Backups</div>
              <div className="stat-value">{backups.length}</div>
              <div className="stat-note">automatic and manual</div>
            </div>
          </div>

          <div className="row gap-8 mb-16 wrap">
            <button
              className="btn"
              disabled={busy === 'backup'}
              onClick={async () => {
                setBusy('backup')
                try {
                  const created = await api.worlds.backup(instance.id)
                  toast(`Backed up ${created.length} world${created.length === 1 ? '' : 's'}`, 'success')
                  await load()
                } catch (error) {
                  toast((error as Error).message, 'error')
                } finally {
                  setBusy('')
                }
              }}
            >
              {busy === 'backup' ? <Spinner size={14} /> : <Save size={14} />} Back up all worlds
            </button>
            <button
              className="btn"
              onClick={async () => {
                const imported = await api.worlds.import(instance.id)
                if (imported) {
                  toast('World imported', 'success')
                  await load()
                }
              }}
            >
              <Upload size={14} /> Import world (.zip)
            </button>
            <button className="btn" onClick={() => void api.instances.openFolder(instance.id)}>
              <HardDrive size={14} /> Open saves folder
            </button>
          </div>

          {loading ? (
            <div className="row gap-8 muted" style={{ padding: 32, justifyContent: 'center' }}>
              <Spinner /> Reading world metadata…
            </div>
          ) : worlds.length === 0 ? (
            <EmptyState
              icon={<Globe2 size={22} />}
              title="No worlds yet"
              text="Start the game and create a world, or import an existing save."
            />
          ) : (
            <div className="col gap-12">
              {worlds.map((world) => {
                const worldBackups = backups.filter((b) => b.worldFolder === world.folder)
                return (
                  <div key={world.folder} className="card">
                    <div className="world-card">
                      <div className="world-thumb">
                        <Globe2 size={24} />
                      </div>
                      <div className="grow min-w-0">
                        <div className="row gap-8">
                          <span className="strong truncate">{world.name}</span>
                          {world.hardcore && <span className="badge red">Hardcore</span>}
                          {world.version && <span className="badge">{world.version}</span>}
                        </div>
                        <div className="row gap-12 muted tiny mt-4 wrap">
                          <span>{formatBytes(world.sizeBytes)}</span>
                          <span>{world.gameType}</span>
                          <span>{world.difficulty}</span>
                          <span>Seed {world.seed ?? 'hidden'}</span>
                          <span>Last played {relativeTime(world.lastPlayed)}</span>
                          <span className="mono">{world.folder}</span>
                        </div>
                      </div>
                      <div className="row gap-4 wrap">
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            try {
                              await api.worlds.backup(instance.id, world.folder)
                              toast('World backed up', 'success')
                              await load()
                            } catch (error) {
                              toast((error as Error).message, 'error')
                            }
                          }}
                        >
                          Backup
                        </button>
                        {worldBackups[0] && (
                          <button
                            className="btn btn-sm"
                            onClick={async () => {
                              if (!window.confirm('Restore the newest backup? The current world is saved first.')) return
                              try {
                                await api.worlds.restore(instance.id, worldBackups[0].id)
                                toast('World restored', 'success')
                                await load()
                              } catch (error) {
                                toast((error as Error).message, 'error')
                              }
                            }}
                          >
                            Restore
                          </button>
                        )}
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            const name = window.prompt('Rename world', world.name)
                            if (name) {
                              await api.worlds.rename(instance.id, world.folder, name)
                              await load()
                            }
                          }}
                        >
                          Rename
                        </button>
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            await api.worlds.duplicate(instance.id, world.folder)
                            toast('World duplicated', 'success')
                            await load()
                          }}
                        >
                          Duplicate
                        </button>
                        <button className="btn btn-sm" onClick={() => void api.worlds.export(instance.id, world.folder)}>
                          <Download size={13} /> Export
                        </button>
                        <button
                          className="icon-btn danger"
                          onClick={async () => {
                            if (!window.confirm(`Delete "${world.name}"? This cannot be undone.`)) return
                            await api.worlds.remove(instance.id, world.folder)
                            await load()
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    {worldBackups.length > 0 && (
                      <div className="list" style={{ borderTop: '1px solid var(--border)' }}>
                        {worldBackups.slice(0, 4).map((backup) => (
                          <div key={backup.id} className="list-row" style={{ paddingLeft: 24 }}>
                            <Archive size={14} className="muted" />
                            <span className="small grow truncate">
                              {backup.label ?? 'manual'} — {new Date(backup.createdAt).toLocaleString()} · {formatBytes(backup.sizeBytes)}
                            </span>
                            <button
                              className="btn btn-sm btn-ghost"
                              onClick={async () => {
                                await api.worlds.deleteBackup(backup.id)
                                await load()
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
