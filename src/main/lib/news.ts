import { fetchJson } from './http'
import type { NewsItem } from '@shared/types'

interface PatchNotesResponse {
  entries: {
    title: string
    version: string
    type: string
    image?: { url: string; title?: string }
    body: string
    date: string
    shortText?: string
  }[]
}

interface LauncherNewsResponse {
  entries: {
    title: string
    tag?: string
    category?: string
    date: string
    text?: string
    readMoreLink?: string
    image?: { url: string; title?: string }
  }[]
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

let cache: { items: NewsItem[]; at: number } | null = null

export async function fetchNews(): Promise<NewsItem[]> {
  if (cache && Date.now() - cache.at < 1000 * 60 * 15) return cache.items
  const items: NewsItem[] = []
  try {
    const patches = await fetchJson<PatchNotesResponse>('https://launchercontent.mojang.com/v2/javaPatchNotes.json')
    for (const entry of patches.entries.slice(0, 8)) {
      items.push({
        id: `patch-${entry.version}`,
        title: entry.title || `Minecraft ${entry.version}`,
        summary: stripHtml(entry.shortText ?? entry.body ?? '').slice(0, 260),
        date: entry.date,
        image: entry.image?.url ? `https://launchercontent.mojang.com${entry.image.url}` : undefined,
        category: 'update',
        url: 'https://www.minecraft.net/en-us/article/minecraft-java-edition'
      })
    }
  } catch {
    /* the patch note feed is optional */
  }
  try {
    const news = await fetchJson<LauncherNewsResponse>('https://launchercontent.mojang.com/v2/news.json')
    for (const entry of news.entries.slice(0, 6)) {
      items.push({
        id: `news-${entry.title.slice(0, 24)}`,
        title: entry.title,
        summary: stripHtml(entry.text ?? ''),
        date: entry.date,
        image: entry.image?.url ? `https://launchercontent.mojang.com${entry.image.url}` : undefined,
        category: entry.category ?? 'news',
        url: entry.readMoreLink ?? 'https://www.minecraft.net'
      })
    }
  } catch {
    /* the news feed is optional */
  }
  items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const trimmed = items.slice(0, 12)
  if (trimmed.length) cache = { items: trimmed, at: Date.now() }
  return trimmed
}
