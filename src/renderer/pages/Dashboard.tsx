import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Clock,
  Gamepad2,
  Newspaper,
  Play,
  Plus,
  Server,
  Shirt,
  Settings2,
  Square,
  Sparkles,
  Users
} from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import InstanceCard from '@/components/InstanceCard'
import Monitor from '@/components/Monitor'
import { EmptyState } from '@/components/ui'
import { formatDate, loaderLabel, playtime } from '@/lib/format'
import type { ServerEntry, ServerPing } from '@shared/types'

export default function Dashboard(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const navigate = useApp((s) => s.navigate)
  const news = useApp((s) => s.news)
  const launch = useApp((s) => s.launch)
  const launching = useApp((s) => s.launching)
  const startLaunch = useApp((s) => s.startLaunch)
  const stopGame = useApp((s) => s.stopGame)
  const accounts = useApp((s) => s.accounts)
  const system = useApp((s) => s.system)
  const [servers, setServers] = useState<ServerEntry[]>([])
  const [pings, setPings] = useState<Record<string, ServerPing>>({})
  const [pinging, setPinging] = useState(true)

  const instance = instances.find((i) => i.id === activeInstanceId)
  const activeAccount = accounts.find((a) => a.active)
  const running = launch.running && (!instance || launch.instanceId === instance.id)
  const totalPlaytime = instances.reduce((sum, i) => sum + i.playTimeMs, 0)

  useEffect(() => {
    api.servers
      .list()
      .then((list) => {
        const top = list.slice(0, 4)
        setServers(top)
        if (top.length) {
          void api.servers
            .pingAll(top)
            .then(setPings)
            .catch(() => undefined)
            .finally(() => setPinging(false))
        } else {
          setPinging(false)
        }
      })
      .catch(() => setPinging(false))
  }, [])

  return (
    <div className="page dashboard-page">
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-kicker">
            <span className={`hero-kicker-dot ${instance?.installed ? 'ready' : ''}`} />
            {instance ? (instance.installed ? 'Ready when you are' : 'First launch setup') : 'Your next adventure starts here'}
          </div>
          {instance ? (
            <>
              <h1 className="hero-title">{instance.name}</h1>
              <div className="hero-version">
                <span className="badge accent">{instance.mcVersion}</span>
                <span className="badge">{loaderLabel(instance.loader)}</span>
                {instance.loaderVersion && <span className="badge">{instance.loaderVersion}</span>}
                <span className="badge">{instance.maxRam} MB RAM</span>
              </div>
              <p className="hero-sub mt-12">
                {instance.installed
                  ? `${playtime(instance.playTimeMs)} played on this instance.`
                  : 'Game files are missing — the first launch downloads them, then starts the game.'}
              </p>
            </>
          ) : (
            <>
              <h1 className="hero-title">No instance yet</h1>
              <p className="hero-sub mt-12">
                Create one for vanilla, Fabric, Forge, NeoForge or Quilt. Mods, shaders and resource packs install from
                the built-in browser.
              </p>
            </>
          )}

          <div className="hero-actions">
            {instance ? (
              running ? (
                <button className="play-button stop" onClick={() => void stopGame()}>
                  <Square size={17} /> Stop game
                </button>
              ) : (
                <button
                  className={`play-button${launching ? ' is-launching' : ''}`}
                  disabled={launching || launch.running}
                  onClick={() => void startLaunch(instance.id)}
                >
                  <Play size={18} fill="currentColor" />
                  {launching ? 'Launching…' : activeAccount ? 'Play' : 'Play offline'}
                </button>
              )
            ) : (
              <button className="play-button" onClick={() => navigate('instances')}>
                <Plus size={18} /> Create your first instance
              </button>
            )}
            {instance && (
              <button className="btn btn-lg" onClick={() => navigate('instance', instance.id)}>
                <Settings2 size={16} /> Manage
              </button>
            )}
            {instances.length > 1 && (
              <select
                className="select"
                style={{ width: 220 }}
                value={activeInstanceId ?? ''}
                onChange={(event) => setActiveInstance(event.target.value)}
              >
                {instances.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} · {i.mcVersion}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="hero-side" aria-label="System usage">
          <div className="hero-world" aria-hidden="true">
            <span className="hero-world-star star-one" />
            <span className="hero-world-star star-two" />
            <span className="hero-world-cloud cloud-one" />
            <span className="hero-world-cloud cloud-two" />
            <span className="hero-world-island" />
            <span className="hero-world-cube cube-one" />
            <span className="hero-world-cube cube-two" />
            <span className="hero-world-tree"><i /></span>
          </div>
          <Monitor compact />
        </div>
      </section>

      <div className="stats-grid home-stats mt-20">
        <div className="stat home-stat">
          <div className="stat-label">Instances</div>
          <div className="stat-value">
            <span className="stat-pop" key={instances.length}>
              {instances.length}
            </span>
          </div>
          <div className="stat-note">{instances.filter((i) => i.installed).length} ready to play</div>
        </div>
        <div className="stat home-stat">
          <div className="stat-label">Total playtime</div>
          <div className="stat-value">
            <span className="stat-pop" key={totalPlaytime}>
              {playtime(totalPlaytime)}
            </span>
          </div>
          <div className="stat-note">Across all instances</div>
        </div>
        <div className="stat home-stat">
          <div className="stat-label">Accounts</div>
          <div className="stat-value">
            <span className="stat-pop" key={accounts.length}>
              {accounts.length}
            </span>
          </div>
          <div className="stat-note">{accounts.find((a) => a.active)?.name ?? 'None active'}</div>
        </div>
        <div className="stat home-stat">
          <div className="stat-label">System memory</div>
          <div className="stat-value">
            <span className="stat-pop" key={Math.round((system?.totalRamMb ?? 0) / 1024)}>
              {Math.round((system?.totalRamMb ?? 0) / 1024)} GB
            </span>
          </div>
          <div className="stat-note">{system?.gpu ?? 'Detecting GPU…'}</div>
        </div>
      </div>

      <div className="row between mt-24 mb-16 dashboard-section-head">
        <div className="row gap-8">
          <Clock size={16} className="muted" />
          <h2>Jump back in</h2>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('instances')}>
          All instances <ArrowUpRight size={14} />
        </button>
      </div>

      {instances.length ? (
        <div className="instance-grid">
          {instances.slice(0, 4).map((instance) => (
            <InstanceCard key={instance.id} instance={instance} onOpen={(i) => navigate('instance', i.id)} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Gamepad2 size={22} />}
          title="No instances yet"
          text="Instances keep their own mods, worlds and settings. Create one to get started."
          action={
            <button className="btn btn-primary mt-8" onClick={() => navigate('instances')}>
              <Plus size={15} /> New instance
            </button>
          }
        />
      )}

      <div className="dashboard-split mt-24">
        <div className="min-w-0">
          <div className="row between mb-16 dashboard-section-head">
            <div className="row gap-8">
              <Newspaper size={16} className="muted" />
              <h2>Minecraft news</h2>
            </div>
            <span className="muted tiny">Live from Mojang</span>
          </div>
          {news.length ? (
            <div className="col gap-12">
              {news.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  className="card card-hover news-card row gap-16"
                  onClick={() => item.url && void api.app.openExternal(item.url)}
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt=""
                      className="news-thumb"
                    />
                  ) : (
                    <div className="browse-icon" style={{ width: 104, height: 64, flexShrink: 0 }}>
                      <Newspaper size={18} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="row gap-8">
                      <span className="badge accent">{item.category}</span>
                      <span className="muted tiny">{formatDate(item.date)}</span>
                    </div>
                    <div className="strong news-title mt-4">{item.title}</div>
                    <div className="muted small" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {item.summary}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title="No news available" text="The launcher could not reach the Minecraft news feed." />
          )}
        </div>

        <div className="min-w-0">
          <div className="row between mb-16 dashboard-section-head">
            <div className="row gap-8">
              <Server size={16} className="muted" />
              <h2>Servers</h2>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('servers')}>
              Manage
            </button>
          </div>
          {servers.length ? (
            <div className="card list">
              {servers.map((server) => {
                const ping = pings[server.id]
                return (
                  <div key={server.id} className="list-row">
                    <span className={`ping-dot ${ping ? (ping.online ? 'online' : 'offline') : ''}`} />
                    {server.icon ? (
                      <img src={server.icon} alt="" className="server-icon" style={{ width: 34, height: 34 }} />
                    ) : (
                      <div className="server-icon" style={{ width: 34, height: 34, fontSize: 12 }}>
                        {server.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 grow">
                      <div className="strong truncate small">{server.name}</div>
                      <div className="muted tiny truncate">
                        {ping?.online ? ping.motd || server.ip : server.ip}
                      </div>
                    </div>
                    {ping?.online ? (
                      <span className="badge green">
                        <Users size={10} /> {ping.players?.online ?? 0}/{ping.players?.max ?? 0}
                      </span>
                    ) : pinging ? (
                      <span className="badge">Checking…</span>
                    ) : (
                      <span className="badge red">Offline</span>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <EmptyState
              icon={<Server size={20} />}
              title="No servers saved"
              text="Add your favourite servers and check them without leaving the launcher."
              action={
                <button className="btn btn-primary btn-sm mt-8" onClick={() => navigate('servers')}>
                  <Plus size={14} /> Add server
                </button>
              }
            />
          )}
        </div>
      </div>

      <section className="dashboard-tools mb-20">
        <div className="dashboard-tools-heading">
          <div>
            <h2>Make the game yours</h2>
            <p>Shortcuts to the tools you use most.</p>
          </div>
        </div>
        <div className="dashboard-tools-grid">
          <button className="dashboard-tool" onClick={() => navigate('browse')}>
            <span className="dashboard-tool-icon mods"><Sparkles size={18} /></span>
            <span className="dashboard-tool-copy"><strong>Find mods</strong><small>New ideas for your next world</small></span>
            <ArrowUpRight className="dashboard-tool-arrow" size={16} />
          </button>
          <button className="dashboard-tool" onClick={() => navigate('modpacks')}>
            <span className="dashboard-tool-icon packs"><Gamepad2 size={18} /></span>
            <span className="dashboard-tool-copy"><strong>Try a modpack</strong><small>A whole new way to play</small></span>
            <ArrowUpRight className="dashboard-tool-arrow" size={16} />
          </button>
          <button className="dashboard-tool" onClick={() => navigate('performance')}>
            <span className="dashboard-tool-icon performance"><Settings2 size={18} /></span>
            <span className="dashboard-tool-copy"><strong>Tune performance</strong><small>Get more from your system</small></span>
            <ArrowUpRight className="dashboard-tool-arrow" size={16} />
          </button>
          <button className="dashboard-tool" onClick={() => navigate('skins')}>
            <span className="dashboard-tool-icon skins"><Shirt size={18} /></span>
            <span className="dashboard-tool-copy"><strong>Change your skin</strong><small>Show up as yourself</small></span>
            <ArrowUpRight className="dashboard-tool-arrow" size={16} />
          </button>
        </div>
      </section>
    </div>
  )
}
