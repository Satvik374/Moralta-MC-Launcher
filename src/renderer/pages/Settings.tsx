import { useEffect, useState } from 'react'
import {
  Download,
  ExternalLink,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Info,
  KeyRound,
  Palette,
  Plug,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { Field, SectionHeader, Segmented, Toggle } from '@/components/ui'
import type { JavaRuntime } from '@shared/types'

const sections = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'game', label: 'Game & Java', icon: Gamepad2 },
  { id: 'downloads', label: 'Downloads & backups', icon: Download },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'about', label: 'About', icon: Info }
] as const

const accents = ['#7AA2F7', '#e08a44', '#b9622a', '#93b98c', '#6f8f8a', '#d8a54a', '#d9776a', '#8f9bb3', '#c9c0ae']

export default function Settings(): JSX.Element {
  const settings = useApp((s) => s.settings)
  const patch = useApp((s) => s.patchSettings)
  const toast = useApp((s) => s.toast)
  const system = useApp((s) => s.system)
  const [section, setSection] = useState<(typeof sections)[number]['id']>('appearance')
  const [java, setJava] = useState<JavaRuntime[]>([])
  const [path, setPath] = useState('')

  useEffect(() => {
    api.java.list().then(setJava).catch(() => undefined)
    api.app.dataDir().then(setPath).catch(() => undefined)
  }, [])

  if (!settings) return <div className="page" />

  return (
    <div className="page">
      <SectionHeader title="Settings" subtitle="Everything is stored locally. Changes apply immediately." />

      <div className="settings-layout">
        <div className="settings-nav">
          {sections.map((entry) => (
            <button
              key={entry.id}
              className={section === entry.id ? 'active' : ''}
              onClick={() => setSection(entry.id)}
            >
              <entry.icon size={15} strokeWidth={1.8} />
              <span>{entry.label}</span>
            </button>
          ))}
        </div>

        <div className="col gap-16">
          {section === 'appearance' && (
            <>
              <div className="card card-pad">
                <div className="panel-title">
                  <Palette size={13} style={{ marginRight: 6, verticalAlign: -2 }} /> Theme
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Colour scheme</div>
                    <div className="setting-row-desc">Dark keeps the focus on the game art.</div>
                  </div>
                  <div className="setting-control">
                    <Segmented
                      options={[
                        { id: 'dark', label: 'Dark' },
                        { id: 'light', label: 'Light' }
                      ]}
                      value={settings.theme}
                      onChange={(id) => void patch({ theme: id as 'dark' | 'light' })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Accent colour</div>
                    <div className="setting-row-desc">Used for buttons, highlights and charts.</div>
                  </div>
                  <div className="setting-control">
                    <div className="accent-swatches">
                      {accents.map((accent) => (
                        <button
                          key={accent}
                          className={`swatch ${settings.accent === accent ? 'active' : ''}`}
                          style={{ background: accent }}
                          aria-label={`Accent ${accent}`}
                          onClick={() => void patch({ accent })}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Background</div>
                    <div className="setting-row-desc">A flat charcoal backdrop, a static dusk horizon, or a bare canvas.</div>
                  </div>
                  <div className="setting-control">
                    <Segmented
                      options={[
                        { id: 'aurora', label: 'Charcoal' },
                        { id: 'landscape', label: 'Horizon' },
                        { id: 'minimal', label: 'Bare' }
                      ]}
                      value={settings.background === 'custom' ? 'aurora' : settings.background}
                      onChange={(id) => void patch({ background: id as 'aurora' | 'landscape' | 'minimal' })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Animations</div>
                    <div className="setting-row-desc">Page transitions and control feedback.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle checked={settings.animations} onChange={(value) => void patch({ animations: value })} />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Reduce transparency</div>
                    <div className="setting-row-desc">Keeps every overlay fully opaque for lower GPU usage.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle
                      checked={settings.reduceTransparency}
                      onChange={(value) => void patch({ reduceTransparency: value })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Background music</div>
                    <div className="setting-row-desc">A generated ambient pad — no downloads, very low volume.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle checked={settings.music} onChange={(value) => void patch({ music: value })} />
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'game' && (
            <>
              <div className="card card-pad">
                <div className="panel-title">Memory</div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Minimum RAM (MB)</div>
                    <div className="setting-row-desc">Allocated at start. Keep it modest.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input"
                      type="number"
                      value={settings.ramMin}
                      min={512}
                      step={256}
                      onChange={(event) => void patch({ ramMin: Number(event.target.value) })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Maximum RAM (MB)</div>
                    <div className="setting-row-desc">Leave at least 2 GB for Windows. Instances can override this.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input"
                      type="number"
                      value={settings.ramMax}
                      min={1024}
                      step={512}
                      onChange={(event) => void patch({ ramMax: Number(event.target.value) })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">JVM arguments</div>
                    <div className="setting-row-desc">Applied to every launch before extra instance arguments.</div>
                  </div>
                  <div className="setting-control">
                    <textarea
                      className="textarea mono"
                      style={{ fontSize: 11 }}
                      value={settings.javaArgs}
                      onChange={(event) => void patch({ javaArgs: event.target.value })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Extra game arguments</div>
                    <div className="setting-row-desc">For example --fullscreen or custom width and height.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input"
                      value={settings.extraArgs}
                      placeholder="--fullscreen"
                      onChange={(event) => void patch({ extraArgs: event.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="card card-pad">
                <div className="panel-title">Java</div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Preferred runtime</div>
                    <div className="setting-row-desc">{java.length} runtimes detected on this computer.</div>
                  </div>
                  <div className="setting-control">
                    <select
                      className="select"
                      value={settings.javaPath}
                      onChange={(event) => void patch({ javaPath: event.target.value })}
                    >
                      <option value="">Select automatically per version</option>
                      {java.map((runtime) => (
                        <option key={runtime.path} value={runtime.path}>
                          Java {runtime.major} · {runtime.vendor}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Download a matching Java runtime</div>
                    <div className="setting-row-desc">Mojang's official JRE is fetched when nothing suitable is installed.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle
                      checked={settings.autoDownloadJava}
                      onChange={(value) => void patch({ autoDownloadJava: value })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Show snapshots</div>
                    <div className="setting-row-desc">Adds weekly snapshots and old beta/alpha builds to version lists.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle checked={settings.showSnapshots} onChange={(value) => void patch({ showSnapshots: value })} />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Keep the launcher open while playing</div>
                    <div className="setting-row-desc">Needed for playtime tracking and crash analysis.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle
                      checked={settings.keepLauncherOpen}
                      onChange={(value) => void patch({ keepLauncherOpen: value })}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'downloads' && (
            <>
              <div className="card card-pad">
                <div className="panel-title">Downloads</div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Parallel downloads — {settings.downloadConcurrency}</div>
                    <div className="setting-row-desc">Higher is faster on good connections; lower if the network struggles.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      type="range"
                      min={4}
                      max={32}
                      step={2}
                      value={settings.downloadConcurrency}
                      style={{ ['--fill' as string]: `${((settings.downloadConcurrency - 4) / 28) * 100}%` }}
                      onChange={(event) => void patch({ downloadConcurrency: Number(event.target.value) })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Launcher data folder</div>
                    <div className="setting-row-desc mono tiny">{path}</div>
                  </div>
                  <div className="setting-control">
                    <button className="btn btn-sm" onClick={() => void api.app.openPath(path)}>
                      <FolderOpen size={13} /> Open
                    </button>
                  </div>
                </div>
              </div>

              <div className="card card-pad">
                <div className="panel-title">
                  <HardDrive size={13} style={{ marginRight: 6, verticalAlign: -2 }} /> Backups
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Automatic world backups</div>
                    <div className="setting-row-desc">Runs while the launcher is open, only when no game is running.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle checked={settings.autoBackup} onChange={(value) => void patch({ autoBackup: value })} />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Backup interval</div>
                    <div className="setting-row-desc">Hours between automatic backups.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={168}
                      value={settings.backupIntervalHours}
                      onChange={(event) => void patch({ backupIntervalHours: Number(event.target.value) })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Backups to keep</div>
                    <div className="setting-row-desc">Oldest archives are deleted beyond this limit.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={100}
                      value={settings.maxBackups}
                      onChange={(event) => void patch({ maxBackups: Number(event.target.value) })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Back up before every launch</div>
                    <div className="setting-row-desc">Protects worlds before risky mod or version changes.</div>
                  </div>
                  <div className="setting-control">
                    <Toggle
                      checked={settings.backupBeforeLaunch}
                      onChange={(value) => void patch({ backupBeforeLaunch: value })}
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {section === 'integrations' && (
            <>
              <div className="card card-pad">
                <div className="panel-title">
                  <ShieldCheck size={13} style={{ marginRight: 6, verticalAlign: -2 }} /> CurseForge
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Search CurseForge</div>
                    <div className="setting-row-desc">
                      Requires a free CurseForge for Studios API key. Without one, browsing stays on Modrinth.
                    </div>
                  </div>
                  <div className="setting-control">
                    <Toggle
                      checked={settings.curseforgeEnabled}
                      onChange={(value) => void patch({ curseforgeEnabled: value })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">API key</div>
                    <div className="setting-row-desc">Stored locally and sent only to api.curseforge.com.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input mono"
                      type="password"
                      value={settings.curseforgeKey}
                      placeholder="$2a$10$…"
                      onChange={(event) => void patch({ curseforgeKey: event.target.value })}
                    />
                  </div>
                </div>
                {settings.curseforgeEnabled && !settings.curseforgeKey.trim() && (
                  <p className="muted tiny mb-12">
                    No key yet — searches fall back to Modrinth until you add one below. CurseForge returns 403 for
                    missing or invalid keys.
                  </p>
                )}
                <div className="row gap-8">
                  <button className="btn btn-sm" onClick={() => void api.app.openExternal('https://console.curseforge.com/')}>
                    <ExternalLink size={13} /> Get a key
                  </button>
                </div>
              </div>

              <div className="card card-pad">
                <div className="panel-title">
                  <Sparkles size={13} style={{ marginRight: 6, verticalAlign: -2 }} /> AI assistant
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">API endpoint</div>
                    <div className="setting-row-desc">Any OpenAI-compatible base URL.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input mono"
                      value={settings.aiBaseUrl}
                      onChange={(event) => void patch({ aiBaseUrl: event.target.value })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">Model</div>
                    <div className="setting-row-desc">Must exist on the endpoint above.</div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input mono"
                      value={settings.aiModel}
                      onChange={(event) => void patch({ aiModel: event.target.value })}
                    />
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-row-info">
                    <div className="setting-row-title">API key</div>
                    <div className="setting-row-desc">
                      Create one at freebuff.com/account/api. The key never leaves this computer except to the endpoint.
                    </div>
                  </div>
                  <div className="setting-control">
                    <input
                      className="input mono"
                      type="password"
                      value={settings.aiKey}
                      placeholder="sk-…"
                      onChange={(event) => void patch({ aiKey: event.target.value })}
                    />
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => void api.app.openExternal('https://freebuff.com/account/api')}>
                  <KeyRound size={13} /> Open API dashboard
                </button>
              </div>
            </>
          )}

          {section === 'about' && (
            <div className="card card-pad col gap-12">
              <div className="row gap-12">
                <div className="brand-mark">M</div>
                <div>
                  <h2>Moralta</h2>
                  <p className="muted small">Version {system?.appVersion ?? '1.0.0'}</p>
                </div>
              </div>
              <p className="muted small">
                A Minecraft: Java Edition launcher with instance management, Modrinth and CurseForge browsing, world
                backups, skin tools, crash analysis and an AI assistant.
              </p>
              <div className="divider" />
              <div className="setting-row">
                <div className="setting-row-info">
                  <div className="setting-row-title">Launcher updates</div>
                  <div className="setting-row-desc">
                    Downloads the newest installer and restarts Moralta once it is installed.
                  </div>
                </div>
                <div className="setting-control">
                  <button
                    className="btn btn-sm"
                    onClick={() => window.dispatchEvent(new Event('moralta:check-updates'))}
                  >
                    <RefreshCw size={13} /> Check for updates
                  </button>
                </div>
              </div>
              <div className="setting-row">
                <div className="setting-row-info">
                  <div className="setting-row-title">Check automatically on start-up</div>
                  <div className="setting-row-desc">A new release is downloaded in the background; you choose when to install.</div>
                </div>
                <div className="setting-control">
                  <Toggle
                    checked={settings.autoUpdateCheck}
                    onChange={(value) => void patch({ autoUpdateCheck: value })}
                  />
                </div>
              </div>
              <div className="divider" />
              <div className="row gap-8 wrap">
                <button className="btn btn-sm" onClick={() => void api.app.openPath(path)}>
                  <FolderOpen size={13} /> Data folder
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => void api.app.openExternal('https://github.com/CaffeineMC/sodium')}
                >
                  <ExternalLink size={13} /> Performance mods
                </button>
              </div>
              <p className="muted tiny">
                Not affiliated with Mojang or Microsoft. Minecraft is a trademark of Mojang Synergies AB. Accounts are
                authenticated directly with Microsoft; the launcher never sees your password.
              </p>
              <div className="row gap-8">
                <Save size={13} className="muted" />
                <span className="muted tiny">
                  Settings are written to {path}/launcher.json. Tokens use OS-level encryption.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
