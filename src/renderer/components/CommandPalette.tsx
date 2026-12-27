import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Bot,
  Boxes,
  Compass,
  Cpu,
  Download,
  FolderOpen,
  Gauge,
  Globe2,
  Home,
  Moon,
  Package2,
  Play,
  Search,
  Settings as SettingsIcon,
  Shirt,
  ShieldAlert,
  Sparkles,
  Sun,
  UserRound
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useApp } from '@/store/app'
import type { PageName } from '@/store/app'
import { api } from '@/lib/api'
import { loaderLabel } from '@/lib/format'

interface Command {
  id: string
  label: string
  hint: string
  icon: LucideIcon
  keywords?: string
  run: () => void | Promise<void>
}

const pages: { id: PageName; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'instances', label: 'Instances', icon: Boxes },
  { id: 'browse', label: 'Browse mods and packs', icon: Compass },
  { id: 'modpacks', label: 'Modpacks', icon: Package2 },
  { id: 'worlds', label: 'Worlds', icon: Globe2 },
  { id: 'servers', label: 'Servers', icon: Sparkles },
  { id: 'skins', label: 'Skins', icon: Shirt },
  { id: 'accounts', label: 'Accounts', icon: UserRound },
  { id: 'performance', label: 'Performance profiles', icon: Gauge },
  { id: 'diagnostics', label: 'Crash reports', icon: ShieldAlert },
  { id: 'assistant', label: 'AI assistant', icon: Cpu },
  { id: 'viewer', label: 'Bot viewer', icon: Bot },
  { id: 'settings', label: 'Settings', icon: SettingsIcon }
]

export default function CommandPalette(): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const input = useRef<HTMLInputElement | null>(null)
  const list = useRef<HTMLDivElement | null>(null)

  const instances = useApp((s) => s.instances)
  const settings = useApp((s) => s.settings)
  const navigate = useApp((s) => s.navigate)
  const patchSettings = useApp((s) => s.patchSettings)
  const startLaunch = useApp((s) => s.startLaunch)
  const toast = useApp((s) => s.toast)

  const commands = useMemo<Command[]>(() => {
    const fixed: Command[] = pages.map((page) => ({
      id: `page-${page.id}`,
      label: page.label,
      hint: 'Go to',
      icon: page.icon,
      keywords: 'open show page',
      run: () => navigate(page.id)
    }))

    const instanceCommands = instances.flatMap((instance) => [
      {
        id: `launch-${instance.id}`,
        label: `Play ${instance.name}`,
        hint: `${instance.mcVersion} · ${loaderLabel(instance.loader)}`,
        icon: Play,
        keywords: 'launch start run game',
        run: () => startLaunch(instance.id)
      },
      {
        id: `open-${instance.id}`,
        label: `Open ${instance.name}`,
        hint: 'Instance',
        icon: Boxes,
        keywords: 'details mods worlds logs',
        run: () => navigate('instance', instance.id)
      },
      {
        id: `folder-${instance.id}`,
        label: `Open ${instance.name} folder`,
        hint: 'Explorer',
        icon: FolderOpen,
        keywords: 'directory files explore',
        run: () => api.instances.openFolder(instance.id)
      }
    ])

    const tools: Command[] = [
      {
        id: 'action-theme',
        label: settings?.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        hint: 'Appearance',
        icon: settings?.theme === 'dark' ? Sun : Moon,
        keywords: 'theme dark light appearance colour',
        run: () => patchSettings({ theme: settings?.theme === 'dark' ? 'light' : 'dark' })
      },
      {
        id: 'action-data',
        label: 'Open launcher data folder',
        hint: 'Explorer',
        icon: FolderOpen,
        keywords: 'instances folder files disc',
        run: async () => api.app.openPath(await api.app.dataDir())
      },
      {
        id: 'action-updates',
        label: 'Check for launcher updates',
        hint: 'Launcher',
        icon: Download,
        keywords: 'update upgrade version latest install release',
        run: () => window.dispatchEvent(new Event('moralta:check-updates'))
      },
      {
        id: 'action-settings',
        label: 'Open settings',
        hint: 'Preferences',
        icon: SettingsIcon,
        keywords: 'options preferences',
        run: () => navigate('settings')
      }
    ]

    return [...fixed, ...instanceCommands, ...tools]
  }, [instances, navigate, patchSettings, settings?.theme, startLaunch])

  const needle = query.trim().toLowerCase()
  const matches = useMemo(() => {
    if (!needle) return commands
    return commands.filter((command) =>
      `${command.label} ${command.hint} ${command.keywords ?? ''}`.toLowerCase().includes(needle)
    )
  }, [commands, needle])

  useEffect(() => {
    setCursor(0)
  }, [needle])

  // Ctrl/Cmd+K anywhere in the window. Registered on window so it also works
  // while a page owns focus (the palette itself is portalled to <body>).
  // The titlebar button opens it through 'moralta:palette', so it does not
  // have to fake a keyboard event.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((current) => !current)
      }
    }
    const onOpen = (): void => setOpen((current) => !current)
    window.addEventListener('keydown', onKey)
    window.addEventListener('moralta:palette', onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('moralta:palette', onOpen)
    }
  }, [])

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    const timer = window.setTimeout(() => input.current?.focus(), 30)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.clearTimeout(timer)
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  // Keep the highlighted row inside the scroll viewport.
  useEffect(() => {
    const active = list.current?.querySelector<HTMLElement>('.palette-item.active')
    active?.scrollIntoView({ block: 'nearest' })
  }, [cursor, matches.length])

  const run = (command: Command): void => {
    setOpen(false)
    try {
      void Promise.resolve(command.run()).catch((error: Error) => toast(error.message, 'error'))
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }

  const onKeyDown = (event: ReactKeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setCursor((current) => (matches.length ? (current + 1) % matches.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setCursor((current) => (matches.length ? (current - 1 + matches.length) % matches.length : 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const command = matches[cursor]
      if (command) run(command)
    }
  }

  // The fade and the small drop are transform and opacity only. AnimatePresence
  // keeps the panel mounted for one short beat so closing is smooth too; the
  // exiting layer stops taking the pointer at once.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="palette-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.16, ease: [0.22, 0.61, 0.36, 1] }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false)
          }}
        >
          <motion.div
            className="palette"
            onKeyDown={onKeyDown}
            initial={{ opacity: 0, y: -8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.22, 0.61, 0.36, 1] }}
          >
            <div className="palette-search">
              <Search size={16} aria-hidden />
              <input
                ref={input}
                className="palette-input"
                placeholder="Search pages, instances and commands…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search commands"
                role="combobox"
                aria-expanded="true"
                aria-controls="palette-results"
                aria-activedescendant={matches[cursor] ? `palette-${matches[cursor].id}` : undefined}
              />
              <kbd className="palette-kbd">Esc</kbd>
            </div>

            <div className="palette-list" ref={list} id="palette-results" role="listbox" aria-label="Commands">
              {matches.length === 0 ? (
                <p className="palette-empty muted small">Nothing matches “{query}”.</p>
              ) : (
                matches.map((command, index) => (
                  <button
                    key={command.id}
                    id={`palette-${command.id}`}
                    type="button"
                    role="option"
                    aria-selected={index === cursor}
                    className={`palette-item${index === cursor ? ' active' : ''}`}
                    onMouseEnter={() => setCursor(index)}
                    onClick={() => run(command)}
                  >
                    <command.icon size={15} strokeWidth={1.8} aria-hidden />
                    <span className="palette-label truncate">{command.label}</span>
                    <span className="palette-hint">{command.hint}</span>
                  </button>
                ))
              )}
            </div>

            <div className="palette-foot">
              <span>
                <kbd className="palette-kbd">↑</kbd> <kbd className="palette-kbd">↓</kbd> navigate
              </span>
              <span>
                <kbd className="palette-kbd">Enter</kbd> run
              </span>
              <span>
                <kbd className="palette-kbd">Ctrl</kbd> + <kbd className="palette-kbd">K</kbd> open anywhere
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
