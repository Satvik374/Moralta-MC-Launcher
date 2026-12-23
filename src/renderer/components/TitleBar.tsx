import { Minus, Square, X } from 'lucide-react'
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
  return (
    <header className="titlebar">
      <div className="titlebar-drag">
        <span className="titlebar-title">{pageTitles[page] ?? 'Moralta'}</span>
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
          onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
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
        <button className="window-btn" onClick={() => window.launcher.invoke('window:maximize')} aria-label="Maximize">
          <Square size={13} />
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
