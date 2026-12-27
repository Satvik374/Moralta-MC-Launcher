import { useEffect, useState } from 'react'
import { Cpu, Download, Gauge, Rocket, Save, Zap } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import Monitor from '@/components/Monitor'
import { Field, SectionHeader, Spinner, Toggle } from '@/components/ui'
import type { JavaRuntime, PerformanceProfile } from '@shared/types'

export default function Performance(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const settings = useApp((s) => s.settings)
  const patchSettings = useApp((s) => s.patchSettings)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const toast = useApp((s) => s.toast)
  const system = useApp((s) => s.system)

  const [profiles, setProfiles] = useState<PerformanceProfile[]>([])
  const [comparison, setComparison] = useState<
    { id: string; name: string; score: number; estimatedFpsGain: number; ram: number }[]
  >([])
  const [java, setJava] = useState<JavaRuntime[]>([])
  const [applying, setApplying] = useState('')
  const [maxRam, setMaxRam] = useState(settings?.ramMax ?? 4096)
  const [javaArgs, setJavaArgs] = useState(settings?.javaArgs ?? '')
  const [downloading, setDownloading] = useState(false)
  const instance = instances.find((i) => i.id === activeInstanceId)

  useEffect(() => {
    api.performance.profiles().then(setProfiles).catch(() => undefined)
    api.performance.compare().then(setComparison).catch(() => undefined)
    api.java.list().then(setJava).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (settings) {
      setMaxRam(settings.ramMax)
      setJavaArgs(settings.javaArgs)
    }
  }, [settings?.ramMax, settings?.javaArgs])

  const recommended = system && system.totalRamMb <= 8192 ? 'low-end' : 'balanced'

  return (
    <div className="page">
      <SectionHeader
        title="Performance"
        subtitle="One-click optimisation mods, tuned JVM arguments and live resource monitoring."
        actions={
          <select
            className="select"
            style={{ width: 250 }}
            value={activeInstanceId ?? ''}
            onChange={(event) => setActiveInstance(event.target.value)}
          >
            {instances.length === 0 && <option value="">No instance</option>}
            {instances.map((i) => (
              <option key={i.id} value={i.id}>
                Tune: {i.name} · {i.mcVersion}
              </option>
            ))}
          </select>
        }
      />

      {system && (
        <div className="callout good row gap-16 wrap mb-20 performance-recommend">
          <div className="row gap-12 grow">
            <Zap size={18} className="callout-icon" />
            <div>
              <div className="strong">Recommended for your PC: {profiles.find((p) => p.id === recommended)?.name ?? 'Balanced'}</div>
              <div className="muted small">
                {system.cpu} · {Math.round(system.totalRamMb / 1024)} GB RAM · {system.gpu}
              </div>
            </div>
          </div>
          <button
            className="btn btn-primary"
            disabled={!instance || applying !== ''}
            onClick={async () => {
              if (!instance) return
              setApplying(recommended)
              try {
                const result = await api.performance.apply(instance.id, recommended)
                toast(
                  result.installed.length ? `Installed ${result.installed.length} mods` : 'Profile applied',
                  'success'
                )
                if (result.warnings.length) toast(result.warnings[0], 'info')
                await refreshInstances()
              } catch (error) {
                toast((error as Error).message, 'error')
              } finally {
                setApplying('')
              }
            }}
          >
            {applying === recommended ? <Spinner size={14} /> : <Rocket size={14} />} Apply recommended
          </button>
        </div>
      )}

      <div className="card-grid">
        {profiles.map((profile) => (
          <div key={profile.id} className={`card profile-card${profile.id === recommended ? ' is-recommended' : ''}`}>
            <div className="row between">
              <span className="strong">{profile.name}</span>
              <div className="score-ring" style={{ ['--score' as string]: `${profile.score}%` }}>
                <span>{profile.score}</span>
              </div>
            </div>
            <p className="muted small grow">{profile.description}</p>
            <div className="row gap-4 wrap">
              <span className="badge accent">{profile.ram} MB</span>
              <span className="badge">{profile.mods.length} mods</span>
              <span className="badge">{profile.target}</span>
            </div>
            <button
              className="btn btn-soft btn-sm"
              disabled={!instance || applying !== ''}
              onClick={async () => {
                if (!instance) {
                  toast('Create or select an instance first.', 'error')
                  return
                }
                setApplying(profile.id)
                try {
                  const result = await api.performance.apply(instance.id, profile.id)
                  toast(
                    result.installed.length
                      ? `Installed ${result.installed.join(', ')}`
                      : 'Profile already applied',
                    'success'
                  )
                  if (result.warnings.length) toast(result.warnings[0], 'info')
                  await refreshInstances()
                } catch (error) {
                  toast((error as Error).message, 'error')
                } finally {
                  setApplying('')
                }
              }}
            >
              {applying === profile.id ? <Spinner size={13} /> : <Gauge size={13} />} Apply
            </button>
          </div>
        ))}
      </div>

      <div className="row gap-16 mt-24 wrap" style={{ alignItems: 'flex-start' }}>
        <div className="card card-pad col gap-16 grow" style={{ flexBasis: 460 }}>
          <div className="panel-title">Global defaults</div>
          <Field label={`Default maximum RAM — ${maxRam} MB`} hint="Instances can override this individually.">
            <input
              type="range"
              min={1024}
              max={32768}
              step={512}
              value={maxRam}
              style={{ ['--fill' as string]: `${((maxRam - 1024) / (32768 - 1024)) * 100}%` }}
              onChange={(event) => setMaxRam(Number(event.target.value))}
            />
          </Field>
          <Field label="JVM arguments" hint="Sodium/Lithium do most of the work; these flags reduce GC stalls.">
            <textarea
              className="textarea mono"
              style={{ fontSize: 11.5 }}
              value={javaArgs}
              onChange={(event) => setJavaArgs(event.target.value)}
            />
          </Field>
          <div className="row gap-8 wrap">
            <button
              className="btn btn-primary"
              onClick={async () => {
                try {
                  await patchSettings({ ramMax: maxRam, javaArgs })
                  toast('Defaults saved', 'success')
                } catch (error) {
                  toast((error as Error).message, 'error')
                }
              }}
            >
              <Save size={14} /> Save defaults
            </button>
            <button
              className="btn"
              onClick={() => {
                setJavaArgs(
                  '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC'
                )
              }}
            >
              Reset arguments
            </button>
          </div>
        </div>

        <div className="grow" style={{ flexBasis: 380 }}>
          <Monitor />
        </div>
      </div>

      <div className="card card-pad mt-20 col gap-16">
        <div className="panel-title">Java runtime</div>
        <div className="row gap-8 wrap">
          {java.length === 0 && <span className="muted small">No Java installation detected.</span>}
          {java.map((runtime) => (
            <button
              key={runtime.path}
              className={`chip ${settings?.javaPath === runtime.path ? 'active' : ''}`}
              onClick={() => void patchSettings({ javaPath: runtime.path, autoJava: false })}
              title={runtime.path}
            >
              Java {runtime.major} · {runtime.vendor} · {runtime.source}
            </button>
          ))}
        </div>
        <div className="row gap-8 wrap">
          <button
            className="btn btn-sm"
            disabled={downloading}
            onClick={async () => {
              setDownloading(true)
              try {
                const runtime = await api.java.download(21)
                toast(`Java ${runtime.major} downloaded`, 'success')
                setJava(await api.java.list())
              } catch (error) {
                toast((error as Error).message, 'error')
              } finally {
                setDownloading(false)
              }
            }}
          >
            {downloading ? <Spinner size={13} /> : <Download size={13} />} Download Java 21
          </button>
          <div className="row gap-10 grow">
            <span className="small muted">Automatically download a matching Java runtime</span>
            <Toggle
              checked={settings?.autoDownloadJava ?? false}
              onChange={(value) => void patchSettings({ autoDownloadJava: value })}
            />
          </div>
        </div>
      </div>

      <div className="card mt-20">
        <div className="card-pad profile-compare-head">
          <div className="panel-title">Profile comparison</div>
          <p className="muted tiny">
            Scores are estimates based on the mods each profile installs and typical frame-time gains. Real results depend
            on your hardware, world and render distance.
          </p>
        </div>
        <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Profile</th>
              <th>Memory</th>
              <th>Estimated frame gain</th>
              <th>Impact score</th>
            </tr>
          </thead>
          <tbody>
            {comparison.map((row) => (
              <tr key={row.id}>
                <td className="strong">{row.name}</td>
                <td>{row.ram} MB</td>
                <td>
                  <span className="badge green">+{row.estimatedFpsGain}%</span>
                </td>
                <td>
                  <div className="row gap-8">
                    <div className="progress-track" style={{ width: 120 }}>
                      <div className="progress-fill" style={{ width: `${row.score}%` }} />
                    </div>
                    <span className="muted tiny">{row.score}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      <div className="card card-pad mt-20 col gap-10">
        <div className="row gap-8">
          <Cpu size={16} className="muted" />
          <span className="strong">What the profiles install</span>
        </div>
        <p className="muted small">
          Sodium, Lithium, FerriteCore, Entity Culling, ImmediatelyFast, ModernFix, Dynamic FPS and C2ME (or their
          Forge/NeoForge equivalents) are fetched from Modrinth with their dependencies. Iris is included in the shaders
          profile.
        </p>
      </div>
    </div>
  )
}
