/* Turns picked or pasted files into data URLs small enough to send to a vision model. */

export interface AttachedImage {
  id: string
  name: string
  dataUrl: string
  width: number
  height: number
  sizeBytes: number
}

export const MAX_ATTACHMENTS = 4

/** Longest edge sent to the model. Larger images are scaled down before encoding. */
const MAX_EDGE = 1568
const MAX_FILE_BYTES = 20 * 1024 * 1024
/** Below this a PNG is sent untouched, so transparent artwork keeps its alpha channel. */
const KEEP_PNG_BYTES = 900_000

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error(`Could not read ${file.name || 'that file'}.`))
    reader.readAsDataURL(file)
  })
}

function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return 0
  return Math.round(((dataUrl.length - comma - 1) * 3) / 4)
}

export async function fileToAttachment(file: File, index = 0): Promise<AttachedImage> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name || 'That file'} is not an image.`)
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name || 'That image'} is larger than 20 MB.`)

  const original = await readAsDataUrl(file)
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) {
    // A format Chromium cannot decode: hand the browser's own data URL to the model.
    return {
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name || 'image',
      dataUrl: original,
      width: 0,
      height: 0,
      sizeBytes: file.size
    }
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const keepPng = file.type === 'image/png' && scale === 1 && file.size < KEEP_PNG_BYTES

  let dataUrl = original
  if (!keepPng) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      // JPEG has no alpha; paint white so transparent logos do not turn black.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, width, height)
      dataUrl = canvas.toDataURL('image/jpeg', 0.86)
    }
  }
  bitmap.close?.()

  return {
    id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name || 'pasted-image',
    dataUrl,
    width,
    height,
    sizeBytes: keepPng ? file.size : dataUrlBytes(dataUrl)
  }
}
