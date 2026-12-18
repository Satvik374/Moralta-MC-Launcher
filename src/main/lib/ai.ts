import os from 'node:os'
import { getInstance, getSettings } from './store'
import { instances as listInstances } from './instances'
import { installProject, listInstalledMods, searchProjects, setModEnabled } from './mods'
import { installModpackFromModrinth } from './modpacks'
import { detectJavaRuntimes } from './java'
import type { AiAction, AiContext, AiMessage, AiReply, Instance } from '@shared/types'

/** How many tool round-trips one message may take before the model must answer. */
const MAX_STEPS = 4

type ProjectType = 'mod' | 'shader' | 'resourcepack' | 'modpack' | 'datapack'

const tools = [
  {
    type: 'function',
    function: {
      name: 'list_instances',
      description:
        'List every instance in the launcher with its id, name, Minecraft version and mod loader. Use this when you need to know which instances exist.',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_projects',
      description:
        'Search Modrinth (and CurseForge when the user enabled it) for mods, shaders, resource packs, modpacks or datapacks. Returns project ids that install_project accepts.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'What to look for, e.g. "sodium" or "complementary shaders".' },
          project_type: {
            type: 'string',
            enum: ['mod', 'shader', 'resourcepack', 'modpack', 'datapack'],
            description: 'What kind of project to search for.'
          },
          instance_id: {
            type: 'string',
            description: 'Optional instance whose Minecraft version and loader should filter the results.'
          }
        },
        required: ['query', 'project_type']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'install_project',
      description:
        'Install one mod, shader, resource pack, datapack or modpack project into an instance. Downloads the newest build that matches the instance, plus its required dependencies. Always call this instead of telling the user to install something manually.',
      parameters: {
        type: 'object',
        properties: {
          instance_id: {
            type: 'string',
            description: 'Instance id from list_instances, or the instance name when that is unambiguous.'
          },
          project_id: { type: 'string', description: 'Modrinth project id or slug from search_projects.' },
          project_type: {
            type: 'string',
            enum: ['mod', 'shader', 'resourcepack', 'datapack'],
            description: 'Where the file belongs: mods, shaderpacks, resourcepacks or datapacks.'
          },
          version_id: { type: 'string', description: 'Optional exact version id when the user pinned one.' }
        },
        required: ['instance_id', 'project_id', 'project_type']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_installed_mods',
      description: 'List the mod files inside an instance, including whether each one is enabled.',
      parameters: {
        type: 'object',
        properties: { instance_id: { type: 'string', description: 'Instance id or name.' } },
        required: ['instance_id']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'set_mod_enabled',
      description: 'Enable or disable an installed mod file in an instance.',
      parameters: {
        type: 'object',
        properties: {
          instance_id: { type: 'string', description: 'Instance id or name.' },
          file_name: { type: 'string', description: 'File name exactly as list_installed_mods reports it.' },
          enabled: { type: 'boolean', description: 'true to enable, false to disable.' }
        },
        required: ['instance_id', 'file_name', 'enabled']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'install_modpack',
      description:
        'Install a Modrinth modpack as a brand new instance. Use this when the user wants a whole pack instead of single mods.',
      parameters: {
        type: 'object',
        properties: {
          project_id: { type: 'string', description: 'Modrinth modpack project id or slug.' },
          version_id: { type: 'string', description: 'Optional exact pack version id.' }
        },
        required: ['project_id']
      }
    }
  }
]

interface ToolCall {
  id: string
  type?: string
  function: { name: string; arguments: string }
}

type WirePart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } }

interface WireMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null | WirePart[]
  tool_calls?: ToolCall[]
  tool_call_id?: string
  name?: string
}

interface AssistantMessage {
  content?: string | null
  tool_calls?: ToolCall[]
}

function buildSystemPrompt(context?: AiContext): string {
  const base = [
    'You are Moralta AI, the assistant built into the Moralta Minecraft launcher.',
    'You help players with Minecraft: Java Edition: crashes, mods, shaders, servers, performance and configuration.',
    'Be concrete and concise. Prefer short sections and numbered steps. Never invent mod names, file paths or version numbers.',
    'When a crash log is provided, quote the decisive line, explain what it means in plain language, and give an ordered fix plan.',
    'If the answer depends on information you do not have, say which detail is needed.',
    'You can act inside the launcher through tools: list_instances, search_projects, install_project, list_installed_mods, set_mod_enabled and install_modpack.',
    'When the user asks to add, install or remove mods, shaders, resource packs, datapacks or a modpack, call the matching tool instead of only describing the steps.',
    'Search first so you use real project ids, then install into the instance the user named. If no instance is named and the context names one, use it; if it is still ambiguous, ask which instance.',
    'Never claim something was installed unless a tool call confirmed it, and report warnings from the tool result.',
    'The player can attach screenshots or photos (a crash dialog, a mod list, in-game settings, an error page): read the image itself, say briefly what it shows, and answer from what is visible in it. Never describe details you cannot actually see.',
    'Reply in Markdown: short headings, bullet or numbered lists, `inline code` for file names and commands, and fenced code blocks for logs or snippets.'
  ].join(' ')
  const facts: string[] = [`OS: ${process.platform} ${process.arch}. CPU: ${os.cpus()[0]?.model ?? 'unknown'}. RAM: ${Math.round(os.totalmem() / 1024 ** 3)} GB.`]
  if (context?.instanceId) facts.push(`Selected instance id: ${context.instanceId}.`)
  if (context?.instanceName) facts.push(`Instance: ${context.instanceName} (Minecraft ${context.mcVersion}, ${context.loader}).`)
  if (context?.mods?.length) facts.push(`Installed mods (${context.mods.length}): ${context.mods.slice(0, 60).join(', ')}.`)
  if (context?.crashLog) facts.push(`Crash/log excerpt:\n${context.crashLog.slice(0, 6000)}`)
  return `${base}\n\nSession context: ${facts.join(' ')}`
}

async function requestChat(messages: WireMessage[], withTools: boolean): Promise<AssistantMessage> {
  const settings = getSettings()
  if (!settings.aiKey) {
    throw new Error(
      'The AI assistant needs an API key. Add one in Settings → Integrations (any OpenAI-compatible endpoint works, including the Freebuff API).'
    )
  }
  const baseUrl = settings.aiBaseUrl.replace(/\/$/, '')
  const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`
  const body: Record<string, unknown> = {
    model: settings.aiModel || 'gpt-5',
    messages,
    temperature: 0.4
  }
  if (withTools) {
    body.tools = tools
    body.tool_choice = 'auto'
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.aiKey}`
    },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const error = new Error(`AI request failed (${res.status}). ${text.slice(0, 300)}`) as Error & { status?: number }
    error.status = res.status
    throw error
  }
  const data = (await res.json()) as {
    choices?: { message?: AssistantMessage }[]
    output_text?: string
  }
  return data.choices?.[0]?.message ?? { content: data.output_text ?? '' }
}

/** Accepts an instance id, an exact name, or a unique part of a name. */
function resolveInstance(reference?: string): Instance {
  const list = listInstances()
  if (!list.length) throw new Error('There are no instances yet. Create one first.')
  const wanted = (reference ?? '').trim().toLowerCase()
  if (!wanted) {
    if (list.length === 1) return list[0]
    throw new Error(`Which instance? Available: ${list.map((i) => `${i.name} (${i.id})`).join(', ')}`)
  }
  const exactId = list.find((i) => i.id === reference)
  if (exactId) return exactId
  const exactName = list.find((i) => i.name.toLowerCase() === wanted)
  if (exactName) return exactName
  const partial = list.filter((i) => i.name.toLowerCase().includes(wanted))
  if (partial.length === 1) return partial[0]
  if (partial.length > 1) {
    throw new Error(`"${reference}" matches several instances: ${partial.map((i) => i.name).join(', ')}. Ask the user which one.`)
  }
  throw new Error(`No instance matches "${reference}". Available: ${list.map((i) => i.name).join(', ')}`)
}

async function runTool(
  call: ToolCall,
  context?: AiContext
): Promise<{ result: unknown; action: AiAction }> {
  const name = call.function.name
  let args: Record<string, unknown> = {}
  try {
    args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>
  } catch {
    /* an unparsable argument object is handled by the empty default */
  }
  const asString = (value: unknown): string => (typeof value === 'string' ? value : '')
  const asProjectType = (value: unknown, fallback: ProjectType): ProjectType =>
    ['mod', 'shader', 'resourcepack', 'modpack', 'datapack'].includes(String(value)) ? (value as ProjectType) : fallback

  try {
    switch (name) {
      case 'list_instances': {
        const list = listInstances().map((i) => ({
          id: i.id,
          name: i.name,
          mcVersion: i.mcVersion,
          loader: i.loader,
          installed: i.installed
        }))
        return {
          result: list,
          action: {
            tool: name,
            summary: `Read ${list.length} instance${list.length === 1 ? '' : 's'}`,
            ok: true
          }
        }
      }

      case 'search_projects': {
        const reference = asString(args.instance_id) || context?.instanceId
        let instance: Instance | undefined
        try {
          instance = reference ? resolveInstance(reference) : undefined
        } catch {
          instance = undefined
        }
        const projectType = asProjectType(args.project_type, 'mod')
        const page = await searchProjects({
          query: asString(args.query),
          projectType: projectType === 'modpack' ? 'modpack' : projectType,
          gameVersion: instance?.mcVersion,
          loader: projectType === 'mod' ? instance?.loader : undefined,
          limit: 8
        })
        const hits = page.hits.map((hit) => ({
          id: hit.id,
          slug: hit.slug,
          title: hit.title,
          description: hit.description.slice(0, 160),
          downloads: hit.downloads,
          type: hit.projectType
        }))
        return {
          result: { total: page.total, hits, warning: page.warning, filteredFor: instance ? `${instance.name} (${instance.mcVersion})` : null },
          action: {
            tool: name,
            summary: `Searched ${projectType}s for "${asString(args.query)}"`,
            ok: true,
            detail: hits.map((h) => h.title).join(', ')
          }
        }
      }

      case 'install_project': {
        const instance = resolveInstance(asString(args.instance_id) || context?.instanceId)
        const projectType = asProjectType(args.project_type, 'mod')
        if (projectType === 'modpack') {
          throw new Error('Use install_modpack for modpacks, it creates a new instance.')
        }
        const result = await installProject({
          instanceId: instance.id,
          source: 'modrinth',
          projectId: asString(args.project_id),
          versionId: asString(args.version_id) || undefined,
          projectType
        })
        const names = result.installed.map((file) => file.name)
        return {
          result: { instance: instance.name, installed: result.installed, warnings: result.warnings },
          action: {
            tool: name,
            summary: `Installed ${names.join(', ') || 'nothing'} into ${instance.name}`,
            ok: result.installed.length > 0,
            detail: result.warnings.join(' ')
          }
        }
      }

      case 'list_installed_mods': {
        const instance = resolveInstance(asString(args.instance_id) || context?.instanceId)
        const mods = await listInstalledMods(instance.id)
        return {
          result: {
            instance: instance.name,
            mods: mods.map((mod) => ({ fileName: mod.fileName, name: mod.name, version: mod.version, enabled: mod.enabled }))
          },
          action: {
            tool: name,
            summary: `Listed ${mods.length} mod${mods.length === 1 ? '' : 's'} in ${instance.name}`,
            ok: true
          }
        }
      }

      case 'set_mod_enabled': {
        const instance = resolveInstance(asString(args.instance_id) || context?.instanceId)
        const fileName = asString(args.file_name)
        const enabled = args.enabled === true
        const renamed = setModEnabled(instance.id, fileName, enabled)
        return {
          result: { instance: instance.name, file: renamed, enabled },
          action: {
            tool: name,
            summary: `${enabled ? 'Enabled' : 'Disabled'} ${fileName} in ${instance.name}`,
            ok: true
          }
        }
      }

      case 'install_modpack': {
        const instance = await installModpackFromModrinth(asString(args.project_id), asString(args.version_id) || undefined)
        return {
          result: { instance: instance.name, id: instance.id, mcVersion: instance.mcVersion, loader: instance.loader },
          action: {
            tool: name,
            summary: `Created instance ${instance.name} from a modpack`,
            ok: true
          }
        }
      }

      default:
        throw new Error(`Unknown tool "${name}".`)
    }
  } catch (error) {
    const message = (error as Error).message
    return {
      result: { error: message },
      action: { tool: name, summary: `Could not ${name.replace(/_/g, ' ')}`, ok: false, detail: message }
    }
  }
}

function summarize(actions: AiAction[]): string {
  if (!actions.length) return 'I could not produce an answer. Try rephrasing the question.'
  return actions.map((action) => `${action.ok ? '✅' : '⚠️'} ${action.summary}${action.detail ? ` — ${action.detail}` : ''}`).join('\n')
}

export async function chat(messages: AiMessage[], context?: AiContext): Promise<AiReply> {
  const wire: WireMessage[] = [
    { role: 'system', content: buildSystemPrompt(context) },
    ...messages.map((message): WireMessage => {
      const images = (message.images ?? [])
        .filter((url) => /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(url))
        .slice(0, 4)
      if (message.role === 'user' && images.length) {
        return {
          role: 'user',
          content: [
            { type: 'text', text: message.content || 'What do you see in this image?' },
            ...images.map((url) => ({ type: 'image_url' as const, image_url: { url, detail: 'auto' as const } }))
          ]
        }
      }
      return { role: message.role, content: message.content }
    })
  ]
  const actions: AiAction[] = []
  let toolsEnabled = true

  for (let step = 0; step < MAX_STEPS; step += 1) {
    let message: AssistantMessage
    try {
      message = await requestChat(wire, toolsEnabled)
    } catch (error) {
      const status = (error as { status?: number }).status
      // Local or older endpoints may reject the tools parameter; answer without them instead of failing.
      const toolsUnsupported = toolsEnabled && !actions.length && status !== undefined && [400, 404, 405, 422, 500, 501].includes(status)
      if (!toolsUnsupported) throw error
      toolsEnabled = false
      message = await requestChat(wire, false)
    }

    const calls = message.tool_calls ?? []
    if (!calls.length) {
      const content = (message.content ?? '').trim()
      return { content: content || summarize(actions), actions }
    }

    wire.push({ role: 'assistant', content: message.content ?? '', tool_calls: calls })
    for (const call of calls) {
      const { result, action } = await runTool(call, context)
      actions.push(action)
      wire.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.function.name,
        content: JSON.stringify(result).slice(0, 6000)
      })
    }
  }

  const closing = await requestChat(
    [
      ...wire,
      {
        role: 'user',
        content: 'Summarise what you just did in a short Markdown answer. Do not call any more tools.'
      }
    ],
    false
  )
  return { content: (closing.content ?? '').trim() || summarize(actions), actions }
}

const FALLBACK_TITLE = 'New chat'

/** Asks the model to name the conversation; falls back to the first question. */
export async function suggestChatTitle(messages: AiMessage[]): Promise<string> {
  const transcript = messages
    .filter((message) => message.role !== 'system' && message.content?.trim())
    .slice(0, 4)
    .map((message) => `${message.role === 'user' ? 'Player' : 'Assistant'}: ${message.content.slice(0, 600)}`)
    .join('\n')
  try {
    const reply = await requestChat(
      [
        {
          role: 'system',
          content:
            'You name support chats in a Minecraft launcher. Reply with a title of at most five words that says what the conversation is about. No quotes, no markdown, no trailing punctuation, title case.'
        },
        { role: 'user', content: `Name this conversation:\n\n${transcript}` }
      ],
      false
    )
    const title = (reply.content ?? '')
      .split('\n')[0]
      .replace(/^[\s"'#*-]+|[\s"'.*]+$/g, '')
      .slice(0, 60)
      .trim()
    if (title && title.toLowerCase() !== FALLBACK_TITLE.toLowerCase()) return title
  } catch {
    /* no key or endpoint down: the first question still makes a usable title */
  }
  const first = messages.find((message) => message.role === 'user')?.content?.trim() ?? ''
  return first ? first.replace(/\s+/g, ' ').slice(0, 50) : FALLBACK_TITLE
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
    instanceId: instance?.id,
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
