import type { CSSProperties } from 'react'
import { ArrowRight, Play, Plus, Settings2, Square } from 'lucide-react'
import { useApp } from '@/store/app'
import InstanceTile from '@/components/InstanceTile'
import { formatDate, loaderLabel, playtime } from '@/lib/format'
import type { Instance } from '@shared/types'

/* Home, in the Horizon / SKLauncher 4 shape:
   one large card for the instance you will launch, a compact switcher and
   patch notes on the right, and the rest of the instances under it. */
export default function Home(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const navigate = useApp((s) => s.navigate)
  const news = useApp((s) => s.news)
  const launch = useApp((s) => s.launch)
  const launching = useApp((s) => s.launching)
  const startLaunch = useApp((s) => s.startLaunch)
  const stopGame = useApp((s) => s.stopGame)

  const instance = instances.find((i) => i.id === activeInstanceId) ?? instances[0]
  const running = Boolean(instance && launch.running && launch.instanceId === instance.id)
  const recent = instances.filter((i) => i.id !== instance?.id).slice(0, 4)

  const openInstance = (item: Instance): void => navigate('instance', item.id)

  const heroStyle: CSSProperties = instance?.icon
    ? { backgroundImage: `url(${instance.icon})` }
    : {
        backgroundImage: `radial-gradient(120% 120% at 78% 18%, ${instance?.color ?? '#7d8f6e'} 0%, transparent 58%), linear-gradient(155deg, #3b4a37 0%, #1d2620 62%, #141a16 100%)`
      }

  return (
    <div className="hz-home">
      <div className="hz-home-top">
        <section className={`hz-hero ${instance ? '' : 'empty'}`} aria-label="Launch">
          <div className="hz-hero-art" style={heroStyle} aria-hidden />
          <div className="hz-hero-shade" aria-hidden />
          {instance ? (
            <>
              <div className="hz-kicker">
                <i className={instance.installed ? 'ready' : ''} />
                {running ? 'Game is running' : instance.installed ? 'Ready to play' : 'First launch sets it up'}
              </div>
              <h1 className="hz-hero-title">{instance.name}</h1>
              <div className="hz-chips">
                <span className="hz-chip solid">{instance.mcVersion}</span>
                <span className="hz-chip">{loaderLabel(instance.loader)}</span>
                {instance.loaderVersion && <span className="hz-chip">{instance.loaderVersion}</span>}
                <span className="hz-chip">{instance.maxRam} MB</span>
              </div>
              <p className="hz-hero-note">
                {instance.installed
                  ? `${playtime(instance.playTimeMs)} played on this instance.`
                  : 'Game files are missing. The first launch downloads them, then starts the game.'}
              </p>
              <div className="hz-hero-actions">
                <button
                  type="button"
                  className={`hz-play ${running ? 'danger' : ''}`}
                  disabled={launching}
                  onClick={() => (running ? void stopGame() : void startLaunch(instance.id))}
                >
                  {running ? <Square size={17} /> : <Play size={18} fill="currentColor" />}
                  {running ? 'Stop game' : launching ? 'Starting…' : 'Play'}
                </button>
                <button type="button" className="hz-ghost" onClick={() => openInstance(instance)}>
                  Instance settings <Settings2 size={15} />
                </button>
                <button type="button" className="hz-ghost" onClick={() => navigate('instances')}>
                  All instances <ArrowRight size={15} />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="hz-kicker">
                <i />
                Moralta
              </div>
              <h1 className="hz-hero-title">Make your first instance</h1>
              <p className="hz-hero-note">
                Pick a Minecraft version and a loader. Moralta downloads the game files and starts it for you.
              </p>
              <div className="hz-hero-actions">
                <button type="button" className="hz-play" onClick={() => navigate('instances')}>
                  <Plus size={18} />
                  New instance
                </button>
                <button type="button" className="hz-ghost" onClick={() => navigate('modpacks')}>
                  Browse modpacks <ArrowRight size={15} />
                </button>
              </div>
            </>
          )}
        </section>

        <div className="hz-side">
          <section className="hz-panel" aria-label="Your instances">
            <div className="hz-panel-head">
              <span className="hz-panel-title">Your instances</span>
              <button type="button" className="hz-panel-link" onClick={() => navigate('instances')}>
                See all
              </button>
            </div>
            <div className="hz-list">
              {instances.length ? (
                instances.slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`hz-row ${item.id === instance?.id ? 'active' : ''}`}
                    onClick={() => setActiveInstance(item.id)}
                    onDoubleClick={() => openInstance(item)}
                  >
                    <span
                      className="hz-row-mark"
                      style={
                        item.icon
                          ? { backgroundImage: `url(${item.icon})` }
                          : { background: item.color ?? 'var(--panel-strong)' }
                      }
                      aria-hidden
                    >
                      {!item.icon && item.name.charAt(0).toUpperCase()}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="hz-row-name" style={{ display: 'block' }}>
                        {item.name}
                      </span>
                      <span className="hz-row-sub" style={{ display: 'block' }}>
                        {item.mcVersion} · {loaderLabel(item.loader)}
                      </span>
                    </span>
                    <span className="hz-row-play" aria-hidden>
                      <Play size={13} fill="currentColor" />
                    </span>
                  </button>
                ))
              ) : (
                <div className="hz-row-sub" style={{ padding: '6px 8px' }}>
                  No instances yet.
                </div>
              )}
            </div>
          </section>

          {news.length > 0 && (
            <section className="hz-panel" aria-label="News">
              <div className="hz-panel-head">
                <span className="hz-panel-title">News</span>
              </div>
              <div className="hz-news">
                {news.slice(0, 3).map((item) => (
                  <article key={item.id} className="hz-news-item">
                    <span className="hz-news-title">{item.title}</span>
                    <span className="hz-news-date">
                      {item.category} · {formatDate(item.date)}
                    </span>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      <div className="hz-section-head">
        <span className="hz-section-title">Recently played</span>
        <button type="button" className="hz-panel-link" onClick={() => navigate('instances')}>
          Manage
        </button>
      </div>

      {recent.length ? (
        <div className="hz-grid">
          {recent.map((item) => (
            <InstanceTile key={item.id} instance={item} onOpen={openInstance} />
          ))}
        </div>
      ) : (
        <section className="hz-empty">
          <h3>{instances.length ? 'One instance is enough to start' : 'Nothing here yet'}</h3>
          <p>
            {instances.length
              ? 'Make a second instance to keep a clean vanilla world beside your modded one.'
              : 'A new instance is a clean folder for one version, its mods and its worlds.'}
          </p>
          <button type="button" className="hz-ghost" onClick={() => navigate('instances')}>
            <Plus size={15} /> New instance
          </button>
        </section>
      )}
    </div>
  )
}
