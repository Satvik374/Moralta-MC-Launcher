import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bot as BotIcon, Boxes, Compass, ExternalLink, Heart, MapPin, Plug, Radar, Square, Users, Utensils } from 'lucide-react'
import { api } from '@/lib/api'
import { useApp } from '@/store/app'
import { Field, SectionHeader, Spinner, Toggle } from '@/components/ui'
import type { BotConnectInput, BotLogLine, BotStatus } from '@shared/types'

const STORAGE_KEY = 'moralta.bot.connect'

interface FormState {
  host: string
  username: string
  version: string
  firstPerson: boolean
  viewDistance: number
}

const DEFAULT_FORM: FormState = {
  host: 'localhost:25565',
  username: 'MoraltaBot',
  version: '',
  firstPerson: true,
  viewDistance: 6
}

function readForm(): FormState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_FORM
    const parsed = JSON.parse(raw) as Partial<FormState>
    return {
      host: typeof parsed.host === 'string' ? parsed.host : DEFAULT_FORM.host,
      username: typeof parsed.username === 'string' ? parsed.username : DEFAULT_FORM.username,
      version: typeof parsed.version === 'string' ? parsed.version : '',
      firstPerson: typeof parsed.firstPerson === 'boolean' ? parsed.firstPerson : true,
      viewDistance:
        typeof parsed.viewDistance === 'number'
          ? Math.min(12, Math.max(2, parsed.viewDistance))
          : DEFAULT_FORM.viewDistance
    }
  } catch {
    return DEFAULT_FORM
  }
}

function clock(at: number): string {
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(
    date.getSeconds()
  ).padStart(2, '0')}`
}

const STATE_COPY: Record<BotStatus['state'], string> = {
  idle: 'Not connected',
  connecting: 'Connecting',
  online: 'Streaming',
  error: 'Failed'
}

const BOT_STATES: BotStatus['state'][] = ['idle', 'connecting', 'online', 'error']
const LOG_KINDS: BotLogLine['kind'][] = ['info', 'chat', 'event', 'error']

// Anything can arrive here: the bridge on launch, a partial test payload, or a
// status from an older build. Trust nothing, so one bad field can never throw in
// render and blank the whole window (the app has no error boundary).
function normaliseStatus(raw: unknown): BotStatus {
  const source = (raw ?? {}) as Partial<BotStatus>
  const state = BOT_STATES.includes(source.state as BotStatus['state'])
    ? (source.state as BotStatus['state'])
    : 'idle'

  const log: BotLogLine[] = Array.isArray(source.log)
    ? source.log
        .filter((line): line is BotLogLine => Boolean(line) && typeof line.text === 'string')
        .map((line) => ({
          at: typeof line.at === 'number' && Number.isFinite(line.at) ? line.at : Date.now(),
          kind: LOG_KINDS.includes(line.kind) ? line.kind : 'info',
          text: line.text
        }))
    : []

  const players = Array.isArray(source.players)
    ? source.players.filter((name): name is string => typeof name === 'string')
    : undefined

  return { ...source, state, log, players }
}

export default function Viewer(): JSX.Element {
  const toast = useApp((s) => s.toast)
  const [form, setForm] = useState<FormState>(() => readForm())
  const [status, setStatus] = useState<BotStatus>({ state: 'idle', log: [] })
  const [busy, setBusy] = useState(false)

  const patch = useCallback((next: Partial<FormState>) => {
    setForm((current) => {
      const merged = { ...current, ...next }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
      return merged
    })
  }, [])

  useEffect(() => {
    void api.bot
      .status()
      .then((next) => setStatus(normaliseStatus(next)))
      .catch(() => undefined)
    return window.launcher.on('bot:status', (payload) => {
      setStatus(normaliseStatus(payload))
    })
  }, [])

  const connect = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const input: BotConnectInput = {
        host: form.host,
        username: form.username,
        version: form.version.trim() || undefined,
        firstPerson: form.firstPerson,
        viewDistance: form.viewDistance
      }
      setStatus(normaliseStatus(await api.bot.start(input)))
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async (): Promise<void> => {
    try {
      setStatus(normaliseStatus(await api.bot.stop()))
      toast('Bot disconnected.', 'info')
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }

  const live = status.state === 'online' || status.state === 'connecting'
  const logLines = useMemo(() => status.log.slice(-40).reverse(), [status.log])
  const players = status.players ?? []

  const hud = [
    {
      label: 'Position',
      icon: MapPin,
      value: status.position
        ? `${status.position.x} / ${status.position.y} / ${status.position.z}`
        : '—'
    },
    { label: 'Dimension', icon: Compass, value: status.dimension ? status.dimension.replace(/^minecraft:/, '') : '—' },
    { label: 'Health', icon: Heart, value: status.health === undefined ? '—' : String(status.health) },
    { label: 'Food', icon: Utensils, value: status.food === undefined ? '—' : String(status.food) },
    { label: 'Players', icon: Users, value: status.state === 'online' ? String(players.length) : '—' },
    { label: 'Entities', icon: Boxes, value: status.entities === undefined ? '—' : String(status.entities) }
  ]

  return (
    <div className="page">
      <SectionHeader
        title="Bot viewer"
        subtitle="Run a headless bot on a server and watch what it sees. prismarine-viewer streams the world it is standing in straight into this window."
        actions={
          <>
            <span className={`viewer-state ${status.state}`}>
              <span className="dot" />
              {STATE_COPY[status.state]}
            </span>
            {status.viewerUrl && (
              <button
                className="btn btn-soft btn-sm"
                onClick={() => void api.app.openExternal(status.viewerUrl as string)}
              >
                <ExternalLink size={15} /> Open in browser
              </button>
            )}
            {live ? (
              <button className="btn btn-danger btn-sm" onClick={() => void disconnect()} disabled={busy}>
                <Square size={14} /> Disconnect
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={() => void connect()} disabled={busy}>
                {busy ? <Spinner size={14} /> : <Plug size={15} />} Connect bot
              </button>
            )}
          </>
        }
      />

      <div className="viewer-grid">
        <div className="card card-pad viewer-form">
          <Field label="Server" hint="A hostname, IP, or host:port. Default port is 25565.">
            <input
              className="input"
              value={form.host}
              placeholder="play.example.net:25565"
              spellCheck={false}
              onChange={(event) => patch({ host: event.target.value })}
            />
          </Field>

          <Field label="Bot username" hint="3–16 characters. Offline mode: the name is not verified.">
            <input
              className="input"
              value={form.username}
              placeholder="MoraltaBot"
              spellCheck={false}
              onChange={(event) => patch({ username: event.target.value })}
            />
          </Field>

          <Field label="Minecraft version" hint="Leave blank to detect it from the server.">
            <input
              className="input"
              value={form.version}
              placeholder="1.21.4"
              spellCheck={false}
              onChange={(event) => patch({ version: event.target.value })}
            />
          </Field>

          <Field label={`View distance · ${form.viewDistance} chunks`}>
            <input
              type="range"
              min={2}
              max={12}
              step={1}
              value={form.viewDistance}
              onChange={(event) => patch({ viewDistance: Number(event.target.value) })}
            />
          </Field>

          <div className="field">
            <span className="field-label">Camera</span>
            <div className="row gap-8" style={{ alignItems: 'center' }}>
              <Toggle
                checked={form.firstPerson}
                onChange={(value) => patch({ firstPerson: value })}
                label="First person camera"
              />
              <span className="small muted">{form.firstPerson ? 'First person' : 'Bird’s eye'}</span>
            </div>
          </div>

          <p className="viewer-note">
            The bot connects in offline mode, so it only joins servers that allow it (LAN, a local test server, or an
            online-mode-off server). The viewer is served on a local port by this machine.
          </p>
        </div>

        <div>
          {status.error && status.state === 'error' && (
            <div className="viewer-error">
              <strong>Connection failed.</strong> {status.error}
            </div>
          )}

          <div className="viewer-hud">
            {hud.map((cell) => (
              <div className="hud-cell" key={cell.label}>
                <div className="hud-label">
                  <cell.icon size={12} strokeWidth={1.9} /> {cell.label}
                </div>
                <div className="hud-value">{cell.value}</div>
              </div>
            ))}
          </div>

          <div className="viewer-stage">
            {status.state === 'online' && status.viewerUrl ? (
              <>
                <iframe
                  key={status.viewerUrl}
                  className="viewer-frame"
                  src={status.viewerUrl}
                  title="Minecraft bot view"
                  allow="fullscreen"
                />
                <div className="viewer-overlay">
                  <Radar size={13} />
                  <span>
                    {status.username} · {status.host}:{status.port}
                    {status.version ? ` · ${status.version}` : ''}
                  </span>
                </div>
              </>
            ) : status.state === 'connecting' ? (
              <div className="viewer-empty" role="status" aria-live="polite">
                <div
                  className="skeleton"
                  style={{ width: '100%', minHeight: 300, borderRadius: 12 }}
                  aria-hidden="true"
                />
                <h3>Joining the server…</h3>
                <p className="muted small">Waiting for spawn. The viewer opens as soon as the bot is in a world.</p>
              </div>
            ) : (
              <div className="viewer-empty">
                <div className="viewer-empty-icon">
                  <BotIcon size={30} strokeWidth={1.6} />
                </div>
                <h3>No bot connected</h3>
                <p className="muted small">
                  Point the form at a server the bot can join. Once it spawns, the world renders here with its position and
                  inventory state alongside.
                </p>
              </div>
            )}
          </div>

          <div className="viewer-players">
            <Users size={14} />
            <span className="muted small">
              {status.state === 'online'
                ? players.length
                  ? players.join(', ')
                  : 'No other players visible'
                : 'Player list appears once the bot is online'}
            </span>
          </div>

          <div className="bot-log-head">
            <span>Activity log</span>
            <span className="muted tiny">{logLines.length ? `Latest ${logLines.length}` : 'Empty'}</span>
          </div>
          <div className="bot-log">
            {logLines.length === 0 ? (
              <div className="bot-log-line info">
                <span className="bot-log-text muted">Nothing logged yet.</span>
              </div>
            ) : (
              logLines.map((line, index) => (
                <div className={`bot-log-line ${line.kind}`} key={`${line.at}-${index}`}>
                  <span className="bot-log-time">{clock(line.at)}</span>
                  <span className="bot-log-text">{line.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
