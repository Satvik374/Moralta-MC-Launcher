import { getSettings, getInstance } from './store'
import { listInstalledMods } from './mods'
import { detectJavaRuntimes } from './java'
import type { AiContext, AiMessage, Instance } from '@shared/types'
import os from 'node:os'

function buildSystemPrompt(context?: AiContext): string {
  const base = [
    'You are Moralta AI, the assistant built into the Moralta Minecraft launcher.',
    'You help players with Minecraft: Java Edition: crashes, mods, shaders, servers, performance and configuration.',
    'Be concrete and concise. Prefer short sections and numbered steps. Never invent mod names, file paths or version numbers.',
    'When a crash log is provided, quote the decisive line, explain what it means in plain language, and give an ordered fix plan.',
    'If the answer depends on information you do not have, say which detail is needed.'
  ].join(' ')
  const facts: string[] = [`OS: ${process.platform} ${process.arch}. CPU: ${os.cpus()[0]?.model ?? 'unknown'}. RAM: ${Math.round(os.totalmem() / 1024 ** 3)} GB.`]
  if (context?.instanceName) facts.push(`Instance: ${context.instanceName} (Minecraft ${context.mcVersion}, ${context.loader}).`)
  if (context?.mods?.length) facts.push(`Installed mods (${context.mods.length}): ${context.mods.slice(0, 60).join(', ')}.`)
  if (context?.crashLog) facts.push(`Crash/log excerpt:\n${context.crashLog.slice(0, 6000)}`)
  return `${base}\n\nSession context: ${facts.join(' ')}`
}

export async function chat(messages: AiMessage[], context?: AiContext): Promise<{ content: string }> {
  const settings = getSettings()
  if (!settings.aiKey) {
    throw new Error(
      'The AI assistant needs an API key. Add one in Settings → Integrations (any OpenAI-compatible endpoint works, including the Freebuff API).'
    )
  }
  const baseUrl = settings.aiBaseUrl.replace(/\/$/, '')
  const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.aiKey}`
    },
    body: JSON.stringify({
      model: settings.aiModel || 'gpt-5',
      messages: [{ role: 'system', content: buildSystemPrompt(context) }, ...messages],
      temperature: 0.4
    })
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`AI request failed (${res.status}). ${text.slice(0, 300)}`)
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[]
    output_text?: string
  }
  const content = data.choices?.[0]?.message?.content ?? data.output_text
  if (!content) throw new Error('The AI endpoint returned an empty response.')
  return { content }
}

export async function assistantContext(instanceId?: string): Promise<AiContext> {
  const java = await detectJavaRuntimes(false).catch(() => [])
  if (!instanceId) {
    return {
      mods: [],
      system: {
        os: `${process.platform} ${process.arch}`,
        totalRamMb: Math.round(os.totalmem() / 1024 / 1024),
        gpu: 'unknown',
        java
      }
    }
  }
  const instance = getInstance(instanceId) as Instance | undefined
  const mods = await listInstalledMods(instanceId).catch(() => [])
  return {
    instanceName: instance?.name,
    mcVersion: instance?.mcVersion,
    loader: instance?.loader,
    mods: mods.filter((m) => m.enabled).map((m) => `${m.name} ${m.version}`),
    system: {
      os: `${process.platform} ${process.arch}`,
      cpu: os.cpus()[0]?.model,
      totalRamMb: Math.round(os.totalmem() / 1024 / 1024),
      java
    }
  }
}

export const assistantPrompts = [
  'Why did my game crash?',
  'Which mods are worth adding for better FPS?',
  'Recommend shaders for my PC',
  'Explain this crash log',
  'How do I fix a connection refused error?',
  'Build me a lightweight survival modpack'
]
