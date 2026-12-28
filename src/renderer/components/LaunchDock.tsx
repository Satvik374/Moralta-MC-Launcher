// LaunchDock: the always-there launch bar, in the shape Horizon and SKLauncher 4 use.
//
// One row at the bottom of the window: who you play as, which build you play,
// and one big button that says what will happen. The button never lies about
// state: Play, Preparing with a percent, Running with a Stop.
//
// Nothing here touches global.css. All classes start with "ld-", and the only
// file to add is styles/launch-dock.css. To wire it, put <LaunchDock /> as the
// last child of the app shell in App.tsx.
import { ChevronDown, Play, Square, UserRound } from 'lucide-react'
import { useApp } from '@/store/app'

export default function LaunchDock(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const accounts = useApp((s) => s.accounts)
  const launch = useApp((s) => s.launch)
  const launching = useApp((s) => s.launching)
  const progress = useApp((s) => s.progress)
  const startLaunch = useApp((s) => s.startLaunch)
  const stopGame = useApp((s) => s.stopGame)
  const navigate = useApp((s) => s.navigate)

  const instance = instances.find((item) => item.id === activeInstanceId) ?? instances[0]
  const account = accounts.find((item) => item.active)

  // The three states the button can be in. Running wins over busy, because a
  // game that is open must always be stoppable.
  const running = launch.running
  const busy = launching || Boolean(progress && !progress.done && !progress.error)

  const percent = (() => {
    if (!progress || !progress.total) return null
    const value = Math.round((progress.current / progress.total) * 100)
    return Math.max(0, Math.min(100, value))
  })()

  const label = running ? 'Stop' : launching ? 'Starting' : percent !== null ? `Preparing ${percent}%` : 'Play'

  const status = running
    ? `Running${instance ? ` ${instance.name}` : ''}`
    : launching
      ? 'Starting the game'
      : progress && !progress.done && !progress.error
        ? `${progress.label || 'Preparing'} · ${progress.stage || 'working'}`
        : instance
          ? `${instance.name}${instance.mcVersion ? ` · ${instance.mcVersion}` : ''}`
          : 'No build yet'

  const onPress = (): void => {
    if (running) {
      void stopGame()
      return
    }
    if (busy) return
    if (!account) {
      navigate('accounts')
      return
    }
    if (!instance) {
      navigate('instances')
      return
    }
    void startLaunch(instance.id)
  }

  return (
    <div className="ld-root">
      {percent !== null && !running && (
        <div className="ld-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span className="ld-progress-fill" style={{ width: `${percent}%` }} />
        </div>
      )}

      <button type="button" className="ld-account" onClick={() => navigate('accounts')} title="Change account">
        <span className="ld-account-face" aria-hidden="true">
          {account?.name ? account.name.slice(0, 1).toUpperCase() : <UserRound size={15} />}
        </span>
        <span className="ld-account-text">
          <span className="ld-account-name">{account?.name ?? 'No account'}</span>
          <span className="ld-account-kind">{account ? 'Ready' : 'Sign in'}</span>
        </span>
      </button>

      <div className="ld-pick">
        <select
          className="ld-select"
          aria-label="Build to launch"
          value={instance?.id ?? ''}
          onChange={(event) => setActiveInstance(event.target.value)}
          disabled={running || instances.length === 0}
        >
          {instances.length === 0 && <option value="">No build yet</option>}
          {instances.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <ChevronDown size={14} className="ld-chevron" aria-hidden="true" />
      </div>

      <span className="ld-status" aria-live="polite">
        {status}
      </span>

      <button
        type="button"
        className={`ld-play${running ? ' is-stop' : ''}${busy && !running ? ' is-busy' : ''}`}
        onClick={onPress}
        disabled={busy && !running}
      >
        {running ? <Square size={15} /> : <Play size={15} />}
        <span>{label}</span>
      </button>
    </div>
  )
}
