import { Copy, Minus, Square, X } from 'lucide-react'
import {
  Bot,
  Boxes,
  Compass,
  Cpu,
  Gauge,
  Globe2,
  Home,
  Package2,
  Server,
  Settings as SettingsIcon,
  Shirt,
  ShieldAlert,
  UserRound
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useApp } from '@/store/app'
import type { PageName } from '@/store/app'

/* The shell for the Horizon / SKLauncher 4 look: a 76px rail on the left and a
   52px glass bar on top. It reads the same store as the old Sidebar and
   TitleBar, so nothing else in the app has to change. Styles live in
   styles/shell.css, all under .hz- */

const railItems: { id: PageName; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'instances', label: 'Instances', icon: Boxes },
  { id: 'browse', label: 'Browse', icon: Compass },
  { id: 'modpacks', label: 'Modpacks', icon: Package2 },
  { id: 'worlds', label: 'Worlds', icon: Globe2 },
  { id: 'servers', label: 'Servers', icon: Server },
  { id: 'skins', label: 'Skins', icon: Shirt },
  { id: 'accounts', label: 'Accounts', icon: UserRound },
  { id: 'performance', label: 'Performance', icon: Gauge },
  { id: 'assistant', label: 'Assistant', icon: Cpu },
  { id: 'viewer', label: 'Bot view', icon: Bot },
  { id: 'diagnostics', label: 'Crashes', icon: ShieldAlert },
  { id: 'settings', label: 'Settings', icon: SettingsIcon }
]

export function Rail(): JSX.Element {
  const page = useApp((s) => s.page)
  const navigate = useApp((s) => s.navigate)
  const accounts = useApp((s) => s.accounts)
  const active = accounts.find((a) => a.active)

  return (
    <aside className="hz-rail" aria-label="Moralta">
      <div className="hz-brand" aria-hidden>
        M
      </div>
      <nav className="hz-rail-nav" aria-label="Main">
        {railItems.map((item) => {
          const current = page === item.id || (page === 'instance' && item.id === 'instances')
          return (
            <button
              key={item.id}
              type="button"
              className={`hz-rail-item ${current ? 'active' : ''}`}
              aria-current={current ? 'page' : undefined}
              title={item.label}
              onClick={() => navigate(item.id)}
            >
              <item.icon size={19} strokeWidth={1.8} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
      <div className="hz-rail-spacer" />
      <button
        type="button"
        className="hz-rail-avatar"
        title={active ? `${active.name} — change account` : 'Add an account'}
        aria-label={active ? `Account: ${active.name}` : 'Add an account'}
        onClick={() => navigate('accounts')}
        style={active?.skinUrl ? { backgroundImage: `url(${active.skinUrl})` } : undefined}
      >
        {!active?.skinUrl && (active?.name ?? '+').charAt(0).toUpperCase()}
      </button>
    </aside>
  )
}

const pageTitles: Record<PageName, string> = {
  home: 'Home',
  instances: 'Instances',
  instance: 'Instances',
  browse: 'Browse',
  modpacks: 'Modpacks',
  worlds: 'Worlds',
  servers: 'Servers',
  skins: 'Skins',
  accounts: 'Accounts',
  performance: 'Performance',
  diagnostics: 'Crash reports',
  assistant: 'AI assistant',
  viewer: 'Bot viewer',
  settings: 'Settings'
}

export function TopBar(): JSX.Element {
  const launch = useApp((s) => s.launch)
  const page = useApp((s) => s.page)
  const navigate = useApp((s) => s.navigate)
  const accounts = useApp((s) => s.accounts)
  const active = accounts.find((a) => a.active)
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    let alive = true
    void window.launcher.invoke('window:isMaximized').then((value) => {
      if (alive) setMaximized(Boolean(value))
    })
    const off = window.launcher.on('window:state', (payload) => setMaximized(Boolean(payload)))
    return () => {
      alive = false
      off()
    }
  }, [])

  return (
    <header className="hz-bar">
      <span className="hz-bar-title" key={page}>
        {pageTitles[page] ?? 'Moralta'}
      </span>
      {launch.running && (
        <span className="hz-live">
          <i />
          Game running
        </span>
      )}
      <div className="hz-bar-grow" />
      <button
        type="button"
        className="hz-palette"
        title="Open the command palette"
        onClick={() => window.dispatchEvent(new Event('moralta:palette'))}
      >
        <kbd>Ctrl</kbd>
        <kbd>K</kbd>
        <span>Search</span>
      </button>
      <button
        type="button"
        className="hz-account"
        title={active ? 'Switch account' : 'Add an account'}
        onClick={() => navigate('accounts')}
      >
        <span
          className="hz-account-face"
          style={active?.skinUrl ? { backgroundImage: `url(${active.skinUrl})` } : undefined}
        >
          {!active?.skinUrl && (active?.name ?? '?').charAt(0).toUpperCase()}
        </span>
        <span className="hz-account-name">{active?.name ?? 'Add account'}</span>
      </button>
      <div className="hz-window">
        <button type="button" onClick={() => void window.launcher.invoke('window:minimize')} aria-label="Minimize">
          <Minus size={15} />
        </button>
        <button
          type="button"
          onClick={() => void window.launcher.invoke('window:maximize')}
          aria-label={maximized ? 'Restore window' : 'Maximize window'}
          title={maximized ? 'Restore' : 'Maximize'}
        >
          {maximized ? <Copy size={13} /> : <Square size={13} />}
        </button>
        <button
          type="button"
          className="hz-close"
          onClick={() => void window.launcher.invoke('window:close')}
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>
    </header>
  )
}
