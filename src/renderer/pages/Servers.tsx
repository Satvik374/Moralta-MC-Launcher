import { useCallback, useEffect, useState } from 'react'
import {
  Copy,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Save,
  Server,
  Star,
  Trash2,
  Users
} from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { ConfirmDialog, EmptyState, Field, Modal, SectionHeader, Spinner } from '@/components/ui'
import { relativeTime } from '@/lib/format'
import type { ServerEntry, ServerPing } from '@shared/types'

export default function Servers(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const launch = useApp((s) => s.launch)
  const startLaunch = useApp((s) => s.startLaunch)
  const toast = useApp((s) => s.toast)
  const [servers, setServers] = useState<ServerEntry[]>([])
  const [pings, setPings] = useState<Record<string, ServerPing>>({})
  const [loading, setLoading] = useState(true)
  const [pinging, setPinging] = useState(false)
  const [toRemove, setToRemove] = useState<ServerEntry | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState({ name: '', ip: '' })
  const [editing, setEditing] = useState<ServerEntry | null>(null)
  const [notes, setNotes] = useState('')
  const [lanScanning, setLanScanning] = useState(false)
  const [lan, setLan] = useState<{ motd: string; address: string }[]>([])

  const instance = instances.find((i) => i.id === activeInstanceId)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setServers(await api.servers.list())
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const pingAll = async (): Promise<void> => {
    if (!servers.length || pinging) return
    setPinging(true)
    try {
      const results = await api.servers.pingAll(servers)
      setPings(results)
      for (const server of servers) {
        const ping = results[server.id]
        if (ping) {
          await api.servers.update(server.id, {
            onlineFlag: ping.online,
            ping: ping.latency,
            motd: ping.motd,
            version: ping.version,
            players: ping.players ? { online: ping.players.online, max: ping.players.max } : undefined
          })
        }
      }
      toast('Server list refreshed', 'success')
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setPinging(false)
    }
  }

  const addServer = async (): Promise<void> => {
    if (!form.name.trim() || !form.ip.trim()) {
      toast('Enter a name and an address.', 'error')
      return
    }
    try {
      await api.servers.add({ name: form.name.trim(), ip: form.ip.trim(), addedAt: Date.now(), source: 'manual' })
      setForm({ name: '', ip: '' })
      setAddOpen(false)
      await load()
      toast('Server added', 'success')
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }

  return (
    <div className="page">
      <SectionHeader
        title="Servers"
        subtitle="Your address book, live status checks and quick join — no more typing IPs."
        actions={
          <>
            <button className="btn" disabled={lanScanning} onClick={async () => {
              setLanScanning(true)
              try {
                const found = await api.servers.lan()
                setLan(found)
                toast(found.length ? `${found.length} LAN world(s) found` : 'No LAN worlds found', found.length ? 'success' : 'info')
              } catch (error) {
                toast((error as Error).message, 'error')
              } finally {
                setLanScanning(false)
              }
            }}>
              {lanScanning ? <Spinner size={14} /> : <Radar size={14} />} Scan LAN
            </button>
            <button className="btn" disabled={pinging || !servers.length} onClick={() => void pingAll()}>
              {pinging ? <Spinner size={14} /> : <RefreshCw size={14} />} {pinging ? 'Checking…' : 'Refresh status'}
            </button>
            <button className="btn btn-primary" onClick={() => setAddOpen(true)}>
              <Plus size={15} /> Add server
            </button>
          </>
        }
      />

      {lan.length > 0 && (
        <div className="card card-pad mb-16">
          <div className="panel-title">LAN worlds</div>
          <div className="col gap-8">
            {lan.map((entry) => (
              <div key={entry.address} className="row between gap-12">
                <div className="row gap-8">
                  <span className="ping-dot online" />
                  <span className="small">{entry.motd}</span>
                  <span className="mono tiny muted">{entry.address}</span>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    try {
                      await api.servers.add({
                        name: entry.motd || 'LAN world',
                        ip: entry.address,
                        addedAt: Date.now(),
                        source: 'lan'
                      })
                      toast('LAN world saved', 'success')
                      await load()
                    } catch (error) {
                      toast((error as Error).message, 'error')
                    }
                  }}
                >
                  Save
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card card-pad server-tools row gap-8 mb-16 wrap">
        <select
          className="select"
          style={{ width: 250 }}
          value={activeInstanceId ?? ''}
          onChange={(event) => setActiveInstance(event.target.value)}
        >
          {instances.length === 0 && <option value="">No instance</option>}
          {instances.map((i) => (
            <option key={i.id} value={i.id}>
              Join with: {i.name}
            </option>
          ))}
        </select>
        <button
          className="btn btn-sm"
          disabled={!instance}
          onClick={async () => {
            if (!instance) return
            try {
              await api.servers.sync(instance.id)
              toast('Favourite servers written to servers.dat', 'success')
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          <Save size={13} /> Sync favourites to game
        </button>
        <button
          className="btn btn-sm"
          disabled={!instance}
          onClick={async () => {
            if (!instance) return
            try {
              const list = await api.servers.import(instance.id)
              setServers(list)
              toast('Imported servers from the instance', 'success')
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          Import from instance
        </button>
      </div>

      {loading ? (
        <div className="card list" role="status">
          <span className="sr-only">Loading servers</span>
          {Array.from({ length: 4 }, (_, index) => (
            <div className="list-row" key={index}>
              <div className="skeleton skeleton-icon" style={{ width: 34, height: 34 }} />
              <div className="col gap-8 grow">
                <div className="skeleton skeleton-line w-45" />
                <div className="skeleton skeleton-line w-70" />
              </div>
            </div>
          ))}
        </div>
      ) : servers.length === 0 ? (
        <EmptyState
          icon={<Server size={22} />}
          title="No servers saved"
          text="Add a server address to check its status, see who is online and join in one click."
          action={
            <button className="btn btn-primary mt-8" onClick={() => setAddOpen(true)}>
              <Plus size={14} /> Add your first server
            </button>
          }
        />
      ) : (
        <div className="card server-list">
          {servers.map((server) => {
            const known = pings[server.id] ??
              (server.onlineFlag === undefined
                ? undefined
                : {
                    online: server.onlineFlag,
                    latency: server.ping,
                    motd: server.motd,
                    version: server.version,
                    players: server.players
                  })
            const ping = known ?? { online: false, latency: undefined, motd: server.motd, version: server.version, players: server.players }
            const checking = pinging && !known
            return (
              <div key={server.id} className="server-row">
                <span className={`ping-dot ${checking ? 'checking' : ping.online ? 'online' : 'offline'}`} />
                {ping.favicon || server.icon ? (
                  <img src={ping.favicon ?? server.icon} alt="" className="server-icon" />
                ) : (
                  <div className="server-icon">{server.name.charAt(0).toUpperCase()}</div>
                )}
                <div className="grow min-w-0">
                  <div className="row gap-8">
                    <span className="strong truncate">{server.name}</span>
                    {server.favorite && <Star size={12} fill="currentColor" style={{ color: 'var(--amber)' }} />}
                    {checking ? (
                      <span className="badge">Checking…</span>
                    ) : ping.online ? (
                      <span className="badge green">
                        <Users size={10} /> {ping.players?.online ?? 0}/{ping.players?.max ?? 0}
                      </span>
                    ) : (
                      <span className="badge red">Offline</span>
                    )}
                    {ping.latency !== undefined && ping.online && <span className="badge">{ping.latency} ms</span>}
                    {ping.version && ping.online && <span className="badge">{ping.version}</span>}
                  </div>
                  <div className="motd">{ping.motd || 'No description from the server yet.'}</div>
                  <div className="server-address mono tiny">
                    {server.ip} <span className="muted">· added {relativeTime(server.addedAt)}</span>
                    {server.notes ? <span className="server-notes"> · {server.notes}</span> : null}
                  </div>
                </div>
                <div className="row gap-4 wrap">
                  <button
                    className="icon-btn"
                    title={server.favorite ? 'Remove favourite' : 'Mark favourite'}
                    onClick={async () => {
                      try {
                        await api.servers.update(server.id, { favorite: !server.favorite })
                        await load()
                      } catch (error) {
                        toast((error as Error).message, 'error')
                      }
                    }}
                  >
                    <Star size={15} fill={server.favorite ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    className="btn btn-primary btn-sm server-join"
                    disabled={!instance || launch.running}
                    onClick={async () => {
                      if (!instance) return
                      try {
                        await api.servers.update(server.id, {
                          lastJoined: Date.now(),
                          joinCount: (server.joinCount ?? 0) + 1
                        })
                        await startLaunch(instance.id, server.ip)
                      } catch (error) {
                        toast((error as Error).message, 'error')
                      }
                    }}
                  >
                    <Play size={12} fill="currentColor" /> Join
                  </button>
                  <details className="menu">
                    <summary className="icon-btn" title="More server actions" aria-label={`More actions for ${server.name}`}>
                      <MoreHorizontal size={16} />
                    </summary>
                    <div className="menu-panel">
                      <button
                        onClick={() => {
                          setEditing(server)
                          setNotes(server.notes ?? '')
                        }}
                      >
                        <Pencil size={14} /> Edit notes
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(server.ip)
                            toast('Address copied', 'success')
                          } catch (error) {
                            toast(`Could not copy: ${(error as Error).message}`, 'error')
                          }
                        }}
                      >
                        <Copy size={14} /> Copy address
                      </button>
                      <button className="danger" onClick={() => setToRemove(server)}>
                        <Trash2 size={14} /> Remove server
                      </button>
                    </div>
                  </details>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a server"
        subtitle="Use host:port, for example play.example.net:25565"
        footer={
          <>
            <button className="btn" onClick={() => setAddOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" onClick={() => void addServer()}>
              <Plus size={14} /> Add server
            </button>
          </>
        }
      >
        <div className="col gap-16">
          <Field label="Server name">
            <input
              className="input"
              placeholder="My favourite SMP"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </Field>
          <Field label="Address">
            <input
              className="input"
              placeholder="play.example.net:25565"
              value={form.ip}
              onChange={(event) => setForm({ ...form, ip: event.target.value })}
            />
          </Field>
          <button
            className="btn"
            onClick={async () => {
              if (!form.ip) return
              try {
                const ping = await api.servers.ping(form.ip)
                toast(
                  ping.online
                    ? `Online · ${ping.players?.online ?? 0}/${ping.players?.max ?? 0} players · ${ping.latency} ms`
                    : `Offline: ${ping.error ?? 'no response'}`,
                  ping.online ? 'success' : 'error'
                )
              } catch (error) {
                toast((error as Error).message, 'error')
              }
            }}
          >
            Test connection
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Notes — ${editing?.name ?? ''}`}
        footer={
          <>
            <button className="btn" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              onClick={async () => {
                if (!editing) return
                try {
                  await api.servers.update(editing.id, { notes })
                  setEditing(null)
                  await load()
                } catch (error) {
                  toast((error as Error).message, 'error')
                }
              }}
            >
              Save notes
            </button>
          </>
        }
      >
        <Field label="Private notes" hint="Kept locally — for coordinates, rules or friends.">
          <textarea className="textarea" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
      </Modal>

      <ConfirmDialog
        open={Boolean(toRemove)}
        title="Remove this server?"
        text={`“${toRemove?.name ?? 'This server'}” will be removed from your saved list. Its address and notes are deleted.`}
        confirmLabel="Remove server"
        danger
        onClose={() => setToRemove(null)}
        onConfirm={async () => {
          if (!toRemove) return
          try {
            await api.servers.remove(toRemove.id)
            toast('Server removed', 'success')
            await load()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
    </div>
  )
}
