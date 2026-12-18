import fs from 'node:fs'
import zlib from 'node:zlib'

/**
 * Minimal NBT reader/writer. Supports the subset needed for level.dat and
 * servers.dat (all standard tag types, gzip/zlib/raw containers).
 */

type TagType = number

const TAG_END = 0
const TAG_BYTE = 1
const TAG_SHORT = 2
const TAG_INT = 3
const TAG_LONG = 4
const TAG_FLOAT = 5
const TAG_DOUBLE = 6
const TAG_BYTE_ARRAY = 7
const TAG_STRING = 8
const TAG_LIST = 9
const TAG_COMPOUND = 10
const TAG_INT_ARRAY = 11
const TAG_LONG_ARRAY = 12

class Reader {
  private offset = 0
  constructor(private readonly buffer: Buffer) {}

  byte(): number {
    const v = this.buffer.readInt8(this.offset)
    this.offset += 1
    return v
  }

  short(): number {
    const v = this.buffer.readInt16BE(this.offset)
    this.offset += 2
    return v
  }

  ushort(): number {
    const v = this.buffer.readUInt16BE(this.offset)
    this.offset += 2
    return v
  }

  int(): number {
    const v = this.buffer.readInt32BE(this.offset)
    this.offset += 4
    return v
  }

  long(): bigint {
    const v = this.buffer.readBigInt64BE(this.offset)
    this.offset += 8
    return v
  }

  float(): number {
    const v = this.buffer.readFloatBE(this.offset)
    this.offset += 4
    return v
  }

  double(): number {
    const v = this.buffer.readDoubleBE(this.offset)
    this.offset += 8
    return v
  }

  string(): string {
    const length = this.ushort()
    const value = this.buffer.toString('utf8', this.offset, this.offset + length)
    this.offset += length
    return value
  }

  bytes(length: number): Buffer {
    const value = this.buffer.subarray(this.offset, this.offset + length)
    this.offset += length
    return value
  }

  readTag(type: TagType): unknown {
    switch (type) {
      case TAG_BYTE:
        return this.byte()
      case TAG_SHORT:
        return this.short()
      case TAG_INT:
        return this.int()
      case TAG_LONG:
        return this.long()
      case TAG_FLOAT:
        return this.float()
      case TAG_DOUBLE:
        return this.double()
      case TAG_BYTE_ARRAY: {
        const length = this.int()
        return Array.from(this.bytes(length))
      }
      case TAG_STRING:
        return this.string()
      case TAG_LIST: {
        const itemType = this.byte()
        const length = this.int()
        const items: unknown[] = []
        for (let i = 0; i < length; i += 1) items.push(this.readTag(itemType))
        return items
      }
      case TAG_COMPOUND: {
        const result: Record<string, unknown> = {}
        for (;;) {
          const childType = this.byte()
          if (childType === TAG_END) break
          const name = this.string()
          result[name] = this.readTag(childType)
        }
        return result
      }
      case TAG_INT_ARRAY: {
        const length = this.int()
        const values: number[] = []
        for (let i = 0; i < length; i += 1) values.push(this.int())
        return values
      }
      case TAG_LONG_ARRAY: {
        const length = this.int()
        const values: bigint[] = []
        for (let i = 0; i < length; i += 1) values.push(this.long())
        return values
      }
      default:
        return null
    }
  }
}

function decompress(buffer: Buffer): Buffer {
  if (buffer.length > 2 && buffer[0] === 0x1f && buffer[1] === 0x8b) return zlib.gunzipSync(buffer)
  try {
    return zlib.inflateSync(buffer)
  } catch {
    return buffer
  }
}

export function readNbtFile(file: string): Record<string, unknown> | null {
  try {
    const raw = fs.readFileSync(file)
    const data = decompress(raw)
    const reader = new Reader(data)
    const type = reader.byte()
    if (type !== TAG_COMPOUND) return null
    reader.string()
    return reader.readTag(TAG_COMPOUND) as Record<string, unknown>
  } catch {
    return null
  }
}

class Writer {
  private chunks: Buffer[] = []

  private push(buffer: Buffer): void {
    this.chunks.push(buffer)
  }

  byte(value: number): void {
    const b = Buffer.alloc(1)
    b.writeInt8(value)
    this.push(b)
  }

  short(value: number): void {
    const b = Buffer.alloc(2)
    b.writeInt16BE(value)
    this.push(b)
  }

  int(value: number): void {
    const b = Buffer.alloc(4)
    b.writeInt32BE(value)
    this.push(b)
  }

  long(value: number | bigint): void {
    const b = Buffer.alloc(8)
    b.writeBigInt64BE(BigInt(value))
    this.push(b)
  }

  string(value: string): void {
    const data = Buffer.from(value, 'utf8')
    this.short(data.length)
    this.push(data)
  }

  tag(type: TagType, name: string, value: unknown): void {
    this.byte(type)
    this.string(name)
    switch (type) {
      case TAG_BYTE:
        this.byte(Number(value) & 0xff)
        break
      case TAG_SHORT:
        this.short(Number(value))
        break
      case TAG_INT:
        this.int(Number(value))
        break
      case TAG_LONG:
        this.long(value as number)
        break
      case TAG_FLOAT: {
        const b = Buffer.alloc(4)
        b.writeFloatBE(Number(value))
        this.push(b)
        break
      }
      case TAG_DOUBLE: {
        const b = Buffer.alloc(8)
        b.writeDoubleBE(Number(value))
        this.push(b)
        break
      }
      case TAG_STRING:
        this.string(String(value))
        break
      case TAG_COMPOUND: {
        const record = value as Record<string, unknown>
        for (const [key, child] of Object.entries(record)) this.writeValue(key, child)
        this.byte(TAG_END)
        break
      }
      case TAG_LIST: {
        const list = value as unknown[]
        const itemType = list.length ? typeOf(list[0]) : TAG_END
        this.byte(itemType)
        this.int(list.length)
        for (const item of list) this.writePayload(itemType, item)
        break
      }
      default:
        break
    }
  }

  private writePayload(type: TagType, value: unknown): void {
    switch (type) {
      case TAG_COMPOUND: {
        const record = value as Record<string, unknown>
        for (const [key, child] of Object.entries(record)) this.writeValue(key, child)
        this.byte(TAG_END)
        break
      }
      case TAG_STRING:
        this.string(String(value))
        break
      case TAG_BYTE:
        this.byte(Number(value) & 0xff)
        break
      case TAG_INT:
        this.int(Number(value))
        break
      case TAG_LONG:
        this.long(value as number)
        break
      case TAG_SHORT:
        this.short(Number(value))
        break
      case TAG_FLOAT: {
        const b = Buffer.alloc(4)
        b.writeFloatBE(Number(value))
        this.push(b)
        break
      }
      case TAG_DOUBLE: {
        const b = Buffer.alloc(8)
        b.writeDoubleBE(Number(value))
        this.push(b)
        break
      }
      case TAG_LIST: {
        const list = value as unknown[]
        const itemType = list.length ? typeOf(list[0]) : TAG_END
        this.byte(itemType)
        this.int(list.length)
        for (const item of list) this.writePayload(itemType, item)
        break
      }
      default:
        break
    }
  }

  writeValue(name: string, value: unknown): void {
    const type = typeOf(value)
    if (type === TAG_END) return
    this.tag(type, name, value)
  }

  finish(): Buffer {
    return Buffer.concat(this.chunks)
  }
}

function typeOf(value: unknown): TagType {
  if (typeof value === 'string') return TAG_STRING
  if (typeof value === 'boolean') return TAG_BYTE
  if (typeof value === 'bigint') return TAG_LONG
  if (typeof value === 'number') return Number.isInteger(value) ? TAG_INT : TAG_DOUBLE
  if (Array.isArray(value)) {
    if (!value.length) return TAG_LIST
    return TAG_LIST
  }
  if (value && typeof value === 'object') return TAG_COMPOUND
  return TAG_END
}

export function writeNbtFile(file: string, root: Record<string, unknown>): void {
  const writer = new Writer()
  writer.tag(TAG_COMPOUND, '', root)
  const raw = writer.finish()
  fs.writeFileSync(file, zlib.gzipSync(raw))
}
