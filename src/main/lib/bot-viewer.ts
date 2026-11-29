import { createServer } from 'node:net'
import { createRequire } from 'node:module'
import type { Bot } from 'mineflayer'
import { broadcast } from './bus'
import type { BotConnectInput, BotLogLine, BotStatus } from '@shared/types'

/*
 * Hosts a headless mineflayer bot and attaches prismarine-viewer to it, so the
 * launcher can show where a bot is and what it is doing.
 *
 * prismarine-viewer's Node entry requires `canvas` at module scope (viewer/lib/
 * entities.js draws entity name labels). `canvas` is a native module and is not
 * even declared as a dependency, so a plain require throws MODULE_NOT_FOUND and
 * would drag an Electron rebuild of Cairo into the app. Only the browser
 * renderer reaches that label path, so one export is stubbed before the first
 * require instead.
 */

const nodeRequire = createRequire(__filename)

type ViewerModule = typeof import('prismarine-viewer')
type MineflayerModule = typeof import('mineflayer')

let viewerModule: ViewerModule | null = null
let mineflayerModule: MineflayerModule | null = null
let canvasStubbed = false

interface ModuleWithLoad {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown
}

function installCanvasStub(): void {
  if (canvasStubbed) return
  canvasStubbed = true
  const nodeModule = nodeRequire('node:module') as ModuleWithLoad
  if (typeof nodeModule._load !== 'function') return
  const original = nodeModule._load
  nodeModule._load = function patched(request: string, parent: unknown, isMain: boolean): unknown {
    if (request === 'canvas') {
      return {
        createCanvas: (): never => {
          throw new Error('canvas is not available in the launcher process')
        }
      }
    }
    return original.call(this, request, parent, isMain)
  }
}

function loadViewer(): ViewerModule {
  installCanvasStub()
  viewerModule ??= nodeRequire('prismarine-viewer') as ViewerModule
  return viewerModule
}

function loadMineflayer(): MineflayerModule {
  mineflayerModule ??= nodeRequire('mineflayer') as MineflayerModule
  return mineflayerModule
}

interface Session {
  bot: Bot
  timer: NodeJS.Timeout
  startedAt: number
  firstPerson: boolean
  viewDistance: number
  port?: number
  url?: string
}

const MAX_LOG = 80
const VIEWER_PORT_START = 3007

let session: Session | null = null
let status: BotStatus = { state: 'idle', log: [] }

function record(kind: BotLogLine['kind'], text: string): void {
  status.log = [...status.log, { at: Date.now(), kind, text }].slice(-MAX_LOG)
}

function publish(): void {
  broadcast('bot:status', botStatus())
}

export function botStatus(): BotStatus {
  return { ...status, log: [...status.log] }
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function captureLive(): void {
  const bot = session?.bot
  if (!bot?.entity) return
  const position = bot.entity.position
  status.position = { x: round(position.x), y: round(position.y), z: round(position.z) }
  status.health = Math.round(bot.health)
  status.food = Math.round(bot.food)
  status.dimension = bot.game?.dimension
  status.players = Object.keys(bot.players ?? {})
  status.entities = Object.keys(bot.entities ?? {}).length
  status.version = bot.version ?? status.version
}

/**
 * The viewer binds every interface (its helper calls http.listen(port) with no
 * host), so pick a port that is actually free before handing it over.
 */
async function findFreePort(start: number, tries = 12): Promise<number> {
  for (let port = start; port < start + tries; port += 1) {
    const free = await new Promise<boolean>((resolve) => {
      const probe = createServer()
      probe.once('error', () => resolve(false))
      probe.once('listening', () => probe.close(() => resolve(true)))
      probe.listen(port, '127.0.0.1')
    })
    if (free) return port
  }
  throw new Error(`No free port between ${start} and ${start + tries} for the viewer.`)
}

function parseTarget(input: BotConnectInput): { host: string; port: number } {
  const raw = String(input.host ?? '')
    .trim()
    .replace(/^minecraft:\/\//i, '')
  if (!raw) throw new Error('Enter the server address the bot should join.')
  const [hostPart, portPart] = raw.split(':')
  const host = hostPart.trim()
  if (!host) throw new Error('Enter the server address the bot should join.')
  const port = input.port && input.port > 0 ? Math.round(input.port) : portPart ? Number(portPart) : 25565
  if (!Number.isFinite(port) || port <= 0 || port > 65535) throw new Error('That server port is not valid.')
  return { host, port }
}

function closeViewer(bot: Bot): void {
  const target = bot as Bot & { viewer?: { close?: () => void } }
  try {
    target.viewer?.close?.()
  } catch {
    /* the viewer was never attached */
  }
}

function teardown(): Session | null {
  const current = session
  session = null
  if (!current) return null
  clearInterval(current.timer)
  closeViewer(current.bot)
  try {
    current.bot.quit()
  } catch {
    /* socket already gone */
  }
  return current
}

async function openViewer(bot: Bot): Promise<void> {
  const current = session
  if (!current || current.bot !== bot) return
  try {
    const port = await findFreePort(VIEWER_PORT_START)
    const viewer = loadViewer()
    viewer.mineflayer(bot, {
      port,
      firstPerson: current.firstPerson,
      viewDistance: current.viewDistance
    })
    current.port = port
    current.url = `http://127.0.0.1:${port}`
    status.viewerUrl = current.url
    status.state = 'online'
    record('event', `Viewer streaming on ${current.url}`)
  } catch (error) {
    status.state = 'error'
    status.error = `Viewer failed to start: ${(error as Error).message}`
    record('error', status.error)
  }
  publish()
}

export function startBot(input: BotConnectInput): BotStatus {
  teardown()
  const { host, port } = parseTarget(input)
  const username = String(input.username ?? '').trim() || 'MoraltaBot'
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
    throw new Error('Bot usernames are 3–16 characters: letters, numbers and underscores.')
  }
  const version = String(input.version ?? '').trim()
  const firstPerson = Boolean(input.firstPerson)
  const viewDistance = Math.min(12, Math.max(2, Math.round(input.viewDistance || 6)))

  status = {
    state: 'connecting',
    host,
    port,
    username,
    version: version || undefined,
    firstPerson,
    startedAt: Date.now(),
    log: []
  }
  record('info', `Connecting to ${host}:${port} as ${username}${version ? ` (${version})` : ''}`)
  publish()

  const mineflayer = loadMineflayer()
  const bot = mineflayer.createBot({
    host,
    port,
    username,
    auth: 'offline',
    ...(version ? { version } : {})
  })

  const timer = setInterval(() => {
    if (!session) return
    captureLive()
    publish()
  }, 1000)

  session = { bot, timer, startedAt: Date.now(), firstPerson, viewDistance }

  bot.once('login', () => {
    record('event', `Logged in as ${bot.username}`)
    publish()
  })

  bot.once('spawn', () => {
    record('event', `Spawned in ${bot.version} — starting the viewer`)
    void openViewer(bot)
  })

  bot.on('messagestr', (message: string) => {
    record('chat', message)
  })

  bot.on('death', () => {
    record('event', 'The bot died — respawning')
    try {
      bot.respawn()
    } catch {
      /* the server may have closed the connection instead */
    }
  })

  bot.on('error', (error: Error) => {
    record('error', error.message)
    if (status.state === 'connecting') {
      status.state = 'error'
      status.error = error.message
    }
    publish()
  })

  bot.on('kicked', (reason: unknown) => {
    const detail = typeof reason === 'string' ? reason : JSON.stringify(reason)
    record('error', `Kicked: ${detail}`)
    status.state = 'error'
    status.error = 'The server kicked the bot.'
    const closed = teardown()
    if (closed) closeViewer(closed.bot)
    publish()
  })

  bot.on('end', (reason: unknown) => {
    record('info', `Disconnected${reason ? `: ${String(reason)}` : ''}`)
    if (session?.bot === bot) {
      clearInterval(session.timer)
      session = null
    }
    if (status.state !== 'error') {
      status.state = 'idle'
      status.viewerUrl = undefined
      status.error = undefined
    }
    publish()
  })

  return botStatus()
}

export function stopBot(): BotStatus {
  const current = teardown()
  if (current) record('info', 'Bot stopped.')
  status = { state: 'idle', log: status.log }
  publish()
  return botStatus()
}
