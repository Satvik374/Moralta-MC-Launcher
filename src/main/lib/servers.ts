import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import dgram from 'node:dgram'
import crypto from 'node:crypto'
import { readNbtFile, writeNbtFile } from './nbt'
import { getInstance, getSettings } from './store'
import type { ServerEntry, ServerPing } from '@shared/types'

const PROTOCOL = 769

function writeVarInt(value: number): Buffer {
  const bytes: number[] = []
  let v = value
  do {
    let temp = v & 0x7f
    v >>>= 7
    if (v !== 0) temp |= 0x80
    bytes.push(temp)
  } while (v !== 0)
  return Buffer.from(bytes)
}

function readVarInt(buffer: Buffer, offset: number): { value: number; size: number } | null {
  let value = 0
  let shift = 0
  let position = offset
  while (position < buffer.length) {
    const byte = buffer[position]
    value |= (byte & 0x7f) << shift
    position += 1
    if ((byte & 0x80) === 0) return { value, size: position - offset }
    shift += 7
    if (shift > 35) return null
  }
  return null
}

function flattenMotd(description: unknown): string {
  if (typeof description === 'string') return description.replace(/§./g, '')
  if (description && typeof description === 'object') {
    const node = description as { text?: string; extra?: unknown[] }
    let text = node.text ?? ''
    if (Array.isArray(node.extra)) text += node.extra.map(flattenMotd).join('')
    return text.replace(/§./g, '')
  }
  return ''
}

export function parseAddress(address: string): { host: string; port: number } {
  const trimmed = address.trim().replace(/^minecraft:\/\//, '')
  const [hostPart, portPart] = trimmed.includes(':') ? trimmed.split(':') : [trimmed, '25565']
  return { host: hostPart, port: Number(portPart) || 25565 }
}

export function pingServer(address: string, timeoutMs = 6000): Promise<ServerPing> {
  const { host, port } = parseAddress(address)
  return new Promise((resolve) => {
    const started = Date.now()
    const socket = new net.Socket()
    let buffer = Buffer.alloc(0)
    let settled = false
    const finish = (result: ServerPing): void => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(result)
    }
    socket.setTimeout(timeoutMs)
    socket.on('timeout', () => finish({ online: false, error: 'Connection timed out' }))
    socket.on('error', (error) => finish({ online: false, error: error.message }))
    socket.on('connect', () => {
      const hostBuffer = Buffer.from(host, 'utf8')
      const portBuffer = Buffer.alloc(2)
      portBuffer.writeUInt16BE(port)
      const handshake = Buffer.concat([
        writeVarInt(0x00),
        writeVarInt(PROTOCOL),
        writeVarInt(hostBuffer.length),
        hostBuffer,
        portBuffer,
        writeVarInt(1)
      ])
      socket.write(Buffer.concat([writeVarInt(handshake.length), handshake]))
      socket.write(Buffer.from([0x01, 0x00]))
    })
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk])
      const length = readVarInt(buffer, 0)
      if (!length) return
      if (buffer.length < length.size + length.value) return
      let offset = length.size
      const packetId = readVarInt(buffer, offset)
      if (!packetId) return
      offset += packetId.size
      const jsonLength = readVarInt(buffer, offset)
      if (!jsonLength) return
      offset += jsonLength.size
      const jsonText = buffer.toString('utf8', offset, offset + jsonLength.value)
      try {
        const data = JSON.parse(jsonText) as {
          version?: { name?: string; protocol?: number }
          players?: { online?: number; max?: number; sample?: { name: string; id: string }[] }
          description?: unknown
          favicon?: string
        }
        finish({
          online: true,
          latency: Date.now() - started,
          version: data.version?.name,
          protocol: data.version?.protocol,
          players: data.players
            ? { online: data.players.online ?? 0, max: data.players.max ?? 0, sample: data.players.sample }
            : undefined,
          motd: flattenMotd(data.description),
          favicon: data.favicon
        })
      } catch {
        finish({ online: false, error: 'The server returned an unreadable status response' })
      }
    })
    socket.connect(port, host)
  })
}

export function readServersDat(instanceId: string): ServerEntry[] {
  const instance = getInstance(instanceId)
  if (!instance) return []
  const file = path.join(instance.path, 'servers.dat')
  if (!fs.existsSync(file)) return []
  const root = readNbtFile(file)
  const list = (root?.servers as Record<string, unknown>[] | undefined) ?? []
  return list.map((entry) => ({
    id: crypto.randomUUID(),
    name: String(entry.name ?? 'Server'),
    ip: String(entry.ip ?? ''),
    icon: typeof entry.icon === 'string' ? `data:image/png;base64,${entry.icon}` : undefined,
    addedAt: Date.now(),
    source: 'import' as const
  }))
}

export function writeServersDat(instanceId: string, servers: ServerEntry[]): void {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const payload = servers.map((server) => ({
    name: server.name,
    ip: server.ip,
    icon: server.icon?.replace(/^data:image\/png;base64,/, '') ?? '',
    acceptTextures: 1
  }))
  writeNbtFile(path.join(instance.path, 'servers.dat'), { servers: payload })
}

export function discoverLanServers(durationMs = 5000): Promise<{ motd: string; address: string }[]> {
  return new Promise((resolve) => {
    const found = new Map<string, { motd: string; address: string }>()
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    const cleanup = (): void => {
      try {
        socket.close()
      } catch {
        /* already closed */
      }
      resolve(Array.from(found.values()))
    }
    socket.on('error', cleanup)
    socket.on('message', (message, rinfo) => {
      const text = message.toString('utf8')
      const motd = text.match(/\[MOTD\]([\s\S]*?)\[\/MOTD\]/)?.[1]?.trim() ?? 'LAN world'
      const port = text.match(/\[AD\](\d+)\[\/AD\]/)?.[1]
      if (!port) return
      const address = `${rinfo.address}:${port}`
      found.set(address, { motd: motd.replace(/§./g, ''), address })
    })
    try {
      socket.bind(4445, () => {
        try {
          socket.addMembership('224.0.2.60')
        } catch {
          /* multicast may be unavailable */
        }
      })
    } catch {
      cleanup()
      return
    }
    setTimeout(cleanup, durationMs)
  })
}

export async function pingMany(
  servers: ServerEntry[]
): Promise<Record<string, ServerPing>> {
  const results: Record<string, ServerPing> = {}
  const settings = getSettings()
  void settings
  await Promise.all(
    servers.map(async (server) => {
      results[server.id] = await pingServer(server.ip)
    })
  )
  return results
}
