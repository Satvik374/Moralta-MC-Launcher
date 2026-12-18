import fs from 'node:fs'
import path from 'node:path'
import { dirs, ensureDir, readJson, writeJson } from './paths'
import type { AiChat, AiChatSummary } from '@shared/types'

/** Chats live in their own files so a long conversation with screenshots never bloats launcher.json. */
const idPattern = /^[A-Za-z0-9-]{6,64}$/

function chatFile(id: string): string {
  if (!idPattern.test(id)) throw new Error('That chat id is not valid.')
  return path.join(dirs.chats(), `${id}.json`)
}

function clean(chat: AiChat): AiChat {
  const messages = (Array.isArray(chat.messages) ? chat.messages : []).slice(-200).map((message) => ({
    role: message.role,
    content: String(message.content ?? '').slice(0, 20000),
    ...(message.images?.length ? { images: message.images.slice(0, 4) } : {}),
    ...(message.actions?.length ? { actions: message.actions.slice(0, 20) } : {})
  }))
  return {
    id: chat.id,
    title: String(chat.title ?? '').trim().slice(0, 80) || 'New chat',
    createdAt: chat.createdAt || Date.now(),
    updatedAt: Date.now(),
    instanceId: chat.instanceId,
    messageCount: messages.length,
    messages
  }
}

export function listChats(): AiChatSummary[] {
  ensureDir(dirs.chats())
  const chats: AiChatSummary[] = []
  let entries: string[] = []
  try {
    entries = fs.readdirSync(dirs.chats()).filter((name) => name.endsWith('.json'))
  } catch {
    return chats
  }
  for (const name of entries) {
    const chat = readJson<AiChat | null>(path.join(dirs.chats(), name), null)
    if (!chat?.id) continue
    chats.push({
      id: chat.id,
      title: chat.title || 'New chat',
      createdAt: chat.createdAt ?? 0,
      updatedAt: chat.updatedAt ?? 0,
      instanceId: chat.instanceId,
      messageCount: chat.messages?.length ?? 0
    })
  }
  return chats.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function getChat(id: string): AiChat | null {
  return readJson<AiChat | null>(chatFile(id), null)
}

export function saveChat(chat: AiChat): AiChat {
  ensureDir(dirs.chats())
  const saved = clean(chat)
  writeJson(chatFile(saved.id), saved)
  return saved
}

export function deleteChat(id: string): void {
  fs.rmSync(chatFile(id), { force: true })
}
