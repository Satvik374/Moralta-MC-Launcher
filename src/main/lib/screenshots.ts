import { nativeImage, shell } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { Instance, ScreenshotEntry, ScreenshotList } from '@shared/types'

/* Screenshots saved by the game live in <instance>/screenshots. They are never
   served from disk into the renderer, so each one is read here and handed over
   as a data URL: thumbnails for the grid, the full file only when it is opened. */

const IMAGE = /\.(png|jpe?g|webp)$/i
const THUMB_WIDTH = 480

function screenshotsDir(instance: Instance): string {
  return path.join(instance.path, 'screenshots')
}

function resolveScreenshot(instance: Instance, name: string): string {
  const root = path.resolve(screenshotsDir(instance))
  const file = path.resolve(root, name)
  if (!file.startsWith(root + path.sep)) throw new Error('That file is outside this instance.')
  return file
}

export async function listScreenshots(instance: Instance): Promise<ScreenshotList> {
  const dir = screenshotsDir(instance)
  let names: string[] = []
  try {
    names = await fs.readdir(dir)
  } catch {
    return { dir, shots: [] }
  }

  const shots: ScreenshotEntry[] = []
  for (const name of names.filter((entry) => IMAGE.test(entry))) {
    try {
      const file = path.join(dir, name)
      const stat = await fs.stat(file)
      if (!stat.isFile()) continue
      const image = nativeImage.createFromPath(file)
      const size = image.isEmpty() ? { width: 0, height: 0 } : image.getSize()
      const thumb = image.isEmpty()
        ? ''
        : size.width > THUMB_WIDTH
          ? image.resize({ width: THUMB_WIDTH, quality: 'good' }).toDataURL()
          : image.toDataURL()
      shots.push({ name, sizeBytes: stat.size, modified: stat.mtimeMs, width: size.width, height: size.height, thumb })
    } catch {
      /* unreadable or half-written file: keep scanning */
    }
  }

  return { dir, shots: shots.sort((a, b) => b.modified - a.modified) }
}

export async function readScreenshot(instance: Instance, name: string): Promise<string> {
  const file = resolveScreenshot(instance, name)
  const image = nativeImage.createFromPath(file)
  if (image.isEmpty()) throw new Error('That screenshot could not be read.')
  return image.toDataURL()
}

export async function deleteScreenshot(instance: Instance, name: string): Promise<void> {
  // Recycle bin rather than unlink: a deleted screenshot cannot be regenerated.
  await shell.trashItem(resolveScreenshot(instance, name))
}
