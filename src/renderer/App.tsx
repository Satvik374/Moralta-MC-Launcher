import { useEffect, useState } from 'react'
import { useApp } from './store/app'
import type { PageName } from './store/app'
import { Rail, TopBar } from './components/Shell'
import LaunchDock from './components/LaunchDock'
import Toasts from './components/Toasts'
import Splash from './components/Splash'
import ProgressDock from './components/ProgressDock'
import OfflineGate from './components/OfflineGate'
import BootError from './components/BootError'
import ImportLaunchers from './components/ImportLaunchers'
import CommandPalette from './components/CommandPalette'
import UpdateDialog from './components/UpdateDialog'
import ErrorBoundary from './components/ErrorBoundary'
import Home from './pages/Home'
import Instances from './pages/Instances'
import InstanceDetail from './pages/InstanceDetail'
import Browse from './pages/Browse'
import Modpacks from './pages/Modpacks'
import Worlds from './pages/Worlds'
import Servers from './pages/Servers'
import Skins from './pages/Skins'
import Accounts from './pages/Accounts'
import Performance from './pages/Performance'
import Diagnostics from './pages/Diagnostics'
import Assistant from './pages/Assistant'
import Viewer from './pages/Viewer'
import Settings from './pages/Settings'
import { startAmbient, stopAmbient } from './lib/ambient'
import type { DownloadProgress } from '@shared/types'

function Background({ mode }: { mode: string }): JSX.Element {
  return (
    <div className="bg-layer" aria-hidden>
      {mode === 'landscape' ? (
        <div className="bg-landscape" />
      ) : mode === 'minimal' ? (
        <div className="bg-grid" />
      ) : (
        <div className="bg-aurora" />
      )}
    </div>
  )
}

const pageComponents: Record<PageName, () => JSX.Element> = {
  home: Home,
  instances: Instances,
  instance: InstanceDetail,
  browse: Browse,
  modpacks: Modpacks,
  worlds: Worlds,
  servers: Servers,
  skins: Skins,
  accounts: Accounts,
  performance: Performance,
  diagnostics: Diagnostics,
  assistant: Assistant,
  viewer: Viewer,
  settings: Settings
}

export default function App(): JSX.Element {
  const ready = useApp((s) => s.ready)
  const bootError = useApp((s) => s.bootError)
  const page = useApp((s) => s.page)
  const routeId = useApp((s) => s.routeId)
  const settings = useApp((s) => s.settings)
  const init = useApp((s) => s.init)
  const setProgress = useApp((s) => s.setProgress)
  const setLaunch = useApp((s) => s.setLaunch)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const refreshAccounts = useApp((s) => s.refreshAccounts)
  const toast = useApp((s) => s.toast)
  // The boot choreography needs a floor to play against: init can finish in 80ms.
  const [introDone, setIntroDone] = useState(false)
  const [splashGone, setSplashGone] = useState(false)
  const booted = ready && Boolean(settings)

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    const timer = window.setTimeout(() => setIntroDone(true), 1600)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!booted || !introDone) return
    const timer = window.setTimeout(() => setSplashGone(true), 240)
    return () => window.clearTimeout(timer)
  }, [booted, introDone])

  useEffect(() => {
    const offProgress = window.launcher.on('progress', (payload) => {
      const progress = payload as DownloadProgress
      setProgress(progress)
      if (progress.error) {
        toast(progress.error, 'error')
        window.setTimeout(() => setProgress(null), 2200)
      } else if (progress.done) {
        window.setTimeout(() => setProgress(null), 2500)
      }
    })
    const offExit = window.launcher.on('launch:exit', (payload) => {
      const data = payload as { instanceId: string; code: number | null; error?: string }
      setLaunch({ running: false })
      setProgress(null)
      void refreshInstances()
      void refreshAccounts()
      if (data.error) toast(data.error, 'error')
      else if (data.code !== 0 && data.code !== null) {
        toast('Minecraft closed unexpectedly — a crash report was created.', 'error')
      }
    })
    return () => {
      offProgress()
      offExit()
    }
  }, [setProgress, setLaunch, refreshInstances, refreshAccounts, toast])

  useEffect(() => {
    const root = document.documentElement
    if (!settings) return
    root.dataset.theme = settings.theme
    root.style.setProperty('--accent', settings.accent)
    // Pick dark or light ink for the accent button so every accent stays readable.
    const hex = settings.accent.replace('#', '')
    const rgb = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    const channel = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    const luminance = 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
    const darkInk = 0.2126 * channel(0.07) + 0.7152 * channel(0.06) + 0.0722 * channel(0.045)
    const contrastDark = (luminance + 0.05) / (darkInk + 0.05)
    const contrastLight = 1.05 / (luminance + 0.05)
    root.style.setProperty('--accent-ink', contrastDark >= contrastLight ? '#14110c' : '#fffdf8')
    root.dataset.flat = String(settings.reduceTransparency)
    root.classList.toggle('no-anim', !settings.animations)
  }, [settings])

  useEffect(() => {
    if (!settings) return
    if (settings.music) startAmbient()
    else stopAmbient()
  }, [settings?.music])

  // A failed boot must say so and offer a retry. Falling through to the splash
  // screen here left the window on the logo forever with nothing on it.
  if (bootError) {
    return <BootError message={bootError} onRetry={() => void init()} />
  }

  if (!booted || !settings || !introDone || !splashGone) {
    return <Splash exiting={booted && introDone} />
  }

  const Page = pageComponents[page] ?? Home

  return (
    <>
      <Background mode={settings.background} />
      <div className="app hz-app">
        <Rail />
        <div className="main hz-main">
          <TopBar />
          <main className="content hz-content" key={`${page}-${routeId ?? ''}`}>
            <ErrorBoundary key={`${page}-${routeId ?? ''}`}>
              <Page />
            </ErrorBoundary>
          </main>
        </div>
        <LaunchDock />
      </div>
      <ProgressDock />
      <ErrorBoundary variant="overlay" key={`offline-${page}`}>
        <OfflineGate />
      </ErrorBoundary>
      <ErrorBoundary variant="overlay" key={`import-${page}`}>
        <ImportLaunchers />
      </ErrorBoundary>
      <ErrorBoundary variant="overlay" key={`palette-${page}`}>
        <CommandPalette />
      </ErrorBoundary>
      <ErrorBoundary variant="overlay" key={`update-${page}`}>
        <UpdateDialog />
      </ErrorBoundary>
      <Toasts />
    </>
  )
}
