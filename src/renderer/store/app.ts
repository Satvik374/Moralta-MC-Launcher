import { create } from 'zustand'
import { api } from '@/lib/api'
import type {
  Account,
  DownloadProgress,
  Instance,
  LaunchStatus,
  NewsItem,
  Settings,
  SettingsPatch,
  SystemInfo,
  SystemStats
} from '@shared/types'

export type PageName =
  | 'home'
  | 'instances'
  | 'instance'
  | 'browse'
  | 'modpacks'
  | 'worlds'
  | 'servers'
  | 'skins'
  | 'accounts'
  | 'performance'
  | 'diagnostics'
  | 'assistant'
  | 'viewer'
  | 'settings'

export interface ToastItem {
  id: string
  message: string
  kind: 'info' | 'success' | 'error'
}

interface AppState {
  ready: boolean
  bootError: string | null
  page: PageName
  routeId?: string
  settings: Settings | null
  instances: Instance[]
  accounts: Account[]
  system: SystemInfo | null
  stats: SystemStats | null
  news: NewsItem[]
  launch: LaunchStatus
  progress: DownloadProgress | null
  toasts: ToastItem[]
  activeInstanceId?: string
  launching: boolean
  pendingLaunch: { instanceId: string; server?: string } | null
  init: () => Promise<void>
  navigate: (page: PageName, id?: string) => void
  setActiveInstance: (id: string) => void
  refreshInstances: () => Promise<void>
  refreshAccounts: () => Promise<void>
  patchSettings: (patch: SettingsPatch) => Promise<void>
  toast: (message: string, kind?: ToastItem['kind']) => void
  dismissToast: (id: string) => void
  setProgress: (progress: DownloadProgress | null) => void
  setLaunch: (status: LaunchStatus) => void
  startLaunch: (id: string, server?: string) => Promise<void>
  cancelPendingLaunch: () => void
  stopGame: () => Promise<void>
  refreshStats: () => Promise<void>
}

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  bootError: null,
  page: 'home',
  settings: null,
  instances: [],
  accounts: [],
  system: null,
  stats: null,
  news: [],
  launch: { running: false },
  progress: null,
  toasts: [],
  launching: false,
  pendingLaunch: null,

  init: async () => {
    set({ ready: false, bootError: null })
    // Each call is settled on its own. One slow or broken part (system info on an
    // odd machine, a locked database) must not leave the window on the splash
    // screen with no message, which is what a single Promise.all did before.
    const failures: string[] = []
    const settle = async <T,>(promise: Promise<T>, fallback: T, what: string): Promise<T> => {
      try {
        return await promise
      } catch (error) {
        failures.push(`${what}: ${(error as Error).message}`)
        return fallback
      }
    }
    const [settings, instances, accounts, system, launch, news] = await Promise.all([
      settle<Settings | null>(api.settings.get(), null, 'Settings'),
      settle<Instance[]>(api.instances.list(), [], 'Instances'),
      settle<Account[]>(api.accounts.list(), [], 'Accounts'),
      settle<SystemInfo | null>(api.system.info(), null, 'System info'),
      settle<LaunchStatus>(api.launch.status(), { running: false }, 'Launch status'),
      settle<NewsItem[]>(api.news.list(), [], 'News')
    ])
    // Without settings the whole window is styled by nothing, so that is the one
    // failure worth a screen of its own with a retry.
    if (!settings) {
      set({ bootError: failures.join('\n') || 'The launcher could not read its settings.', ready: true })
      return
    }
    const activeInstanceId =
      instances.find((i) => i.id === settings.lastInstanceId)?.id ?? instances[0]?.id
    set({ settings, instances, accounts, system, launch, news, activeInstanceId, ready: true })
    if (failures.length) get().toast(failures[0], 'error')
    void get().refreshStats()
  },

  navigate: (page, id) => set({ page, routeId: id }),

  setActiveInstance: (id) => {
    set({ activeInstanceId: id })
    void api.settings.update({ lastInstanceId: id }).catch(() => undefined)
  },

  refreshInstances: async () => {
    // Called from timers and event handlers with void: a rejection here used to
    // surface as an unhandled promise and leave the old list on screen.
    try {
      const instances = await api.instances.list()
      const current = get().activeInstanceId
      set({
        instances,
        activeInstanceId: instances.some((i) => i.id === current) ? current : instances[0]?.id
      })
    } catch (error) {
      get().toast((error as Error).message, 'error')
    }
  },

  refreshAccounts: async () => {
    set({ accounts: await api.accounts.list() })
  },

  patchSettings: async (patch) => {
    const previous = get().settings
    if (previous) set({ settings: { ...previous, ...patch } })
    try {
      const settings = await api.settings.update(patch)
      set({ settings })
    } catch (error) {
      if (previous) set({ settings: previous })
      get().toast((error as Error).message, 'error')
    }
  },

  toast: (message, kind = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    set({ toasts: [...get().toasts, { id, message, kind }] })
    window.setTimeout(() => get().dismissToast(id), kind === 'error' ? 9000 : 4500)
  },

  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

  setProgress: (progress) => set({ progress }),

  setLaunch: (status) => set({ launch: status }),

  startLaunch: async (id, server) => {
    if (get().launching) return
    // Every launch path funnels through here: without an account we collect the
    // username first (OfflineGate) instead of failing with "No account selected".
    if (!get().accounts.some((account) => account.active)) {
      set({ pendingLaunch: { instanceId: id, server } })
      return
    }
    set({ launching: true })
    try {
      const status = await api.launch.start(id, server)
      // The launch path sends install progress and never a payload with done or
      // error, so the download dock used to sit there at its last percentage for
      // the whole session. The downloads are finished once the game has started.
      set({ launch: status, launching: false, progress: null })
      get().toast('Launching Minecraft…', 'success')
      await get().refreshInstances()
    } catch (error) {
      // Same on a failed download: the toast explains it, and the dock clears too.
      set({ launching: false, progress: null })
      get().toast((error as Error).message, 'error')
    }
  },

  cancelPendingLaunch: () => set({ pendingLaunch: null }),

  stopGame: async () => {
    try {
      await api.launch.stop()
    } catch (error) {
      get().toast((error as Error).message, 'error')
      return
    }
    // The kill is only a signal: the main process keeps the run marked as running
    // until the game process reports closed, and a launch in that gap is refused
    // with "A game is already running". Keep the running state until the exit is
    // real, so Play cannot be pressed while the old game is still closing.
    const deadline = Date.now() + 10000
    let running = true
    while (running && Date.now() < deadline) {
      try {
        running = (await api.launch.status()).running
      } catch {
        running = false
      }
      if (running) await new Promise((resolve) => setTimeout(resolve, 250))
    }
    set({ launch: { running: false } })
  },

  refreshStats: async () => {
    try {
      const stats = await api.system.stats()
      set({ stats })
    } catch {
      /* stats are best effort */
    }
  }
}))
