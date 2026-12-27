import { Copy, Minus, Square, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useApp } from '@/store/app'
import type { PageName } from '@/store/app'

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

export default function TitleBar(): JSX.Element {
  const launch = useApp((s) => s.launch)
  const page = useApp((s) => s.page)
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
    <header className="titlebar">
      <div className="titlebar-drag">
        <span className="titlebar-title" key={page}>
          {pageTitles[page] ?? 'Moralta'}
        </span>
        {launch.running && (
          <span className="status-pill live">
            <span className="pulse-dot" /> Game running
          </span>
        )}
      </div>
      <div className="titlebar-hints">
        <button
          type="button"
          className="titlebar-palette"
          title="Open the command palette"
          onClick={() => window.dispatchEvent(new Event('moralta:palette'))}
        >
          <kbd>Ctrl</kbd>
          <kbd>K</kbd>
          <span>Command palette</span>
        </button>
      </div>
      <div className="window-controls">
        <button className="window-btn" onClick={() => window.launcher.invoke('window:minimize')} aria-label="Minimize">
          <Minus size={15} />
        </button>
        <button
          className="window-btn"
          onClick={() => void window.launcher.invoke('window:maximize')}
          aria-label={maximized ? 'Restore window' : 'Maximize window'}
          title={maximized ? 'Restore' : 'Maximize'}
        >
          {maximized ? <Copy size={13} /> : <Square size={13} />}
        </button>
        <button
          className="window-btn danger"
          onClick={() => window.launcher.invoke('window:close')}
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>
    </header>
  )
}
