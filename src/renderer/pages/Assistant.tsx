import { useEffect, useRef, useState } from 'react'
import { Bot, ImagePlus, Plus, Send, Sparkles, Trash2, UserRound, Wrench, X } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { Markdown } from '@/components/Markdown'
import { SectionHeader, Spinner } from '@/components/ui'
import { MAX_ATTACHMENTS, fileToAttachment, type AttachedImage } from '@/lib/images'
import type { AiAction, AiChat, AiChatMessage, AiChatSummary } from '@shared/types'

type ChatMessage = AiChatMessage

const suggestions = [
  'Why did my game crash? Explain the last crash log.',
  'Which mods should I add for better FPS on a low-end laptop?',
  'Recommend shaders that run well on my hardware',
  'Build me a lightweight survival modpack for 1.21',
  'How do I fix "Connection refused" when joining a server?'
]

function newChatId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function when(timestamp: number): string {
  const minutes = Math.round((Date.now() - timestamp) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Date(timestamp).toLocaleDateString()
}

export default function Assistant(): JSX.Element {
  const settings = useApp((s) => s.settings)
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const navigate = useApp((s) => s.navigate)
  const toast = useApp((s) => s.toast)

  const [chats, setChats] = useState<AiChatSummary[]>([])
  const [activeId, setActiveId] = useState<string>('')
  const [title, setTitle] = useState('New chat')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<AttachedImage[]>([])
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)

  const scroller = useRef<HTMLDivElement | null>(null)
  const filePicker = useRef<HTMLInputElement | null>(null)
  const createdAt = useRef(Date.now())
  const hydrated = useRef(false)
  const titled = useRef(false)
  const latest = useRef<AiChat | null>(null)

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  // Reopen the conversation the player used last.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const list = await api.ai.chats().catch(() => [] as AiChatSummary[])
      if (cancelled) return
      setChats(list)
      const recent = list[0]
      const chat = recent ? await api.ai.chatGet(recent.id).catch(() => null) : null
      if (cancelled) return
      if (chat) {
        setActiveId(chat.id)
        setTitle(chat.title)
        setMessages(chat.messages)
        createdAt.current = chat.createdAt
        titled.current = true
      } else {
        setActiveId(newChatId())
      }
      hydrated.current = true
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Save the conversation shortly after it changes, so nothing is lost on a crash either.
  useEffect(() => {
    if (!hydrated.current || !activeId || messages.length === 0) return
    const chat: AiChat = {
      id: activeId,
      title,
      createdAt: createdAt.current,
      updatedAt: Date.now(),
      instanceId: activeInstanceId,
      messageCount: messages.length,
      messages
    }
    latest.current = chat
    const timer = window.setTimeout(() => {
      void api.ai
        .saveChat(chat)
        .then(async () => setChats(await api.ai.chats().catch(() => [] as AiChatSummary[])))
        .catch(() => undefined)
    }, 600)
    return () => window.clearTimeout(timer)
  }, [messages, title, activeId, activeInstanceId])

  // Leaving the page mid-debounce should still keep the last message.
  useEffect(
    () => () => {
      if (latest.current && latest.current.messages.length) void api.ai.saveChat(latest.current).catch(() => undefined)
    },
    []
  )

  const startNewChat = (): void => {
    setActiveId(newChatId())
    setTitle('New chat')
    setMessages([])
    setAttachments([])
    setInput('')
    createdAt.current = Date.now()
    titled.current = false
    latest.current = null
    hydrated.current = true
  }

  const openChat = async (id: string): Promise<void> => {
    try {
      const chat = await api.ai.chatGet(id)
      if (!chat) {
        toast('That chat could not be opened.', 'error')
        return
      }
      setActiveId(chat.id)
      setTitle(chat.title)
      setMessages(chat.messages)
      setAttachments([])
      setInput('')
      createdAt.current = chat.createdAt
      titled.current = true
      hydrated.current = true
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }

  const removeChat = async (id: string): Promise<void> => {
    try {
      await api.ai.deleteChat(id)
    } catch (error) {
      toast((error as Error).message, 'error')
      return
    }
    setChats(await api.ai.chats().catch(() => [] as AiChatSummary[]))
    if (id === activeId) startNewChat()
  }

  const addFiles = async (files: File[]): Promise<void> => {
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (!images.length) return
    const room = MAX_ATTACHMENTS - attachments.length
    if (room <= 0) {
      toast(`You can attach up to ${MAX_ATTACHMENTS} images per message.`, 'error')
      return
    }
    const added: AttachedImage[] = []
    for (const [index, file] of images.slice(0, room).entries()) {
      try {
        added.push(await fileToAttachment(file, index))
      } catch (error) {
        toast((error as Error).message, 'error')
      }
    }
    if (added.length) setAttachments((current) => [...current, ...added].slice(0, MAX_ATTACHMENTS))
  }

  const removeAttachment = (id: string): void =>
    setAttachments((current) => current.filter((image) => image.id !== id))

  const send = async (text?: string): Promise<void> => {
    const content = (text ?? input).trim()
    const images = attachments.map((image) => image.dataUrl)
    if ((!content && !images.length) || busy) return
    const next: ChatMessage[] = [...messages, { role: 'user', content, images: images.length ? images : undefined }]
    setMessages(next)
    setInput('')
    setAttachments([])
    setBusy(true)
    try {
      const context = await api.ai.context(activeInstanceId)
      // Only the message being sent carries pixels; earlier images would be re-uploaded every turn.
      const history = next
        .filter((message) => message.role !== 'system')
        .slice(-12)
        .map((message, index, list) => (index === list.length - 1 ? message : { ...message, images: undefined }))
      const reply = await api.ai.chat(history, { ...context, crashLog: undefined })
      const answered: ChatMessage = { role: 'assistant', content: reply.content, actions: reply.actions }
      setMessages([...next, answered])
      if (reply.actions.some((action) => action.ok)) {
        await refreshInstances().catch(() => undefined)
        for (const action of reply.actions) {
          if (action.ok && (action.tool === 'install_modpack' || action.tool === 'install_project')) {
            toast(action.summary, 'success')
          }
        }
      }
      if (!titled.current) {
        titled.current = true
        void api.ai
          .title([...next, answered])
          .then((auto) => {
            if (auto) setTitle((current) => (current === 'New chat' ? auto : current))
          })
          .catch(() => undefined)
      }
    } catch (error) {
      toast((error as Error).message, 'error')
      setMessages([...next, { role: 'assistant', content: `I could not answer: ${(error as Error).message}` }])
    } finally {
      setBusy(false)
    }
  }

  const canSend = !busy && (Boolean(input.trim()) || attachments.length > 0)

  return (
    <div className="page">
      <SectionHeader
        title="AI assistant"
        subtitle="Ask about crashes, mods, shaders, performance or server problems — attach a screenshot and it will read it too."
        actions={
          <>
            <select
              className="select"
              style={{ width: 230 }}
              value={activeInstanceId ?? ''}
              onChange={(event) => setActiveInstance(event.target.value)}
            >
              <option value="">No instance context</option>
              {instances.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} · {i.mcVersion}
                </option>
              ))}
            </select>
            <button className="btn" onClick={startNewChat}>
              <Plus size={14} /> New chat
            </button>
          </>
        }
      />

      {!settings?.aiKey && (
        <div className="card card-pad mb-16 row between wrap gap-12" style={{ borderColor: 'rgba(251,191,36,.35)' }}>
          <div>
            <div className="strong">An API key is required</div>
            <p className="muted small">
              Add an OpenAI-compatible key in Settings → Integrations. The key stays on this computer and is sent only to
              the endpoint you choose.
            </p>
          </div>
          <button className="btn btn-primary" onClick={() => navigate('settings')}>
            Open settings
          </button>
        </div>
      )}

      <div className="ai-layout">
        <aside className="ai-chats" aria-label="Saved chats">
          <div className="ai-chats-head">
            <span className="panel-title">Saved chats</span>
            <button className="icon-btn" title="New chat" aria-label="New chat" onClick={startNewChat}>
              <Plus size={14} />
            </button>
          </div>
          <div className="ai-chats-list">
            {chats.length === 0 && (
              <p className="muted tiny">Conversations are saved automatically. The assistant names each one.</p>
            )}
            {chats.map((chat) => (
              <div key={chat.id} className={`ai-chat-item${chat.id === activeId ? ' active' : ''}`}>
                <button type="button" className="ai-chat-open" onClick={() => void openChat(chat.id)}>
                  <span className="ai-chat-title truncate">{chat.title}</span>
                  <span className="ai-chat-meta tiny">
                    {chat.messageCount} message{chat.messageCount === 1 ? '' : 's'} · {when(chat.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  className="ai-chat-delete"
                  aria-label={`Delete ${chat.title}`}
                  onClick={() => void removeChat(chat.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </aside>

        <div
          className={`chat${dragging ? ' dragging' : ''}`}
          onDragOver={(event) => {
            if (!Array.from(event.dataTransfer.types).includes('Files')) return
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
            setDragging(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void addFiles(Array.from(event.dataTransfer.files))
          }}
        >
          <div className="chat-messages" ref={scroller}>
            {messages.length === 0 && (
              <div className="col gap-16" style={{ margin: 'auto', maxWidth: 620, textAlign: 'center' }}>
                <div className="splash-logo" style={{ margin: '0 auto', width: 58, height: 58, fontSize: 24 }}>
                  <Sparkles size={24} />
                </div>
                <div>
                  <h2>What can I help with?</h2>
                  <p className="muted small mt-4">
                    I know your instances, mods, Java setup and hardware, and I can search Modrinth and install mods,
                    shaders and resource packs into the instance selected above. Attach an image — a crash dialog, a mod
                    list, a screenshot — and I will read it and answer from it.
                  </p>
                </div>
                <div className="row gap-8 wrap center">
                  {suggestions.map((suggestion) => (
                    <button key={suggestion} className="chip" onClick={() => void send(suggestion)}>
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <div key={index} className={`msg ${message.role === 'user' ? 'user' : 'assistant'}`}>
                <div className="row gap-8 mb-4" style={{ opacity: 0.7, fontSize: 11 }}>
                  {message.role === 'user' ? <UserRound size={12} /> : <Bot size={12} />}
                  {message.role === 'user' ? 'You' : 'Moralta AI'}
                </div>
                {message.images && message.images.length > 0 && (
                  <div className="msg-images">
                    {message.images.map((src, imageIndex) => (
                      <img key={imageIndex} src={src} alt={`Attachment ${imageIndex + 1}`} className="msg-image" />
                    ))}
                  </div>
                )}
                {message.role === 'assistant' ? <Markdown text={message.content} /> : message.content}
                {message.actions && message.actions.length > 0 && (
                  <div className="ai-actions">
                    {message.actions.map((action, actionIndex) => (
                      <span
                        key={actionIndex}
                        className={`ai-action ${action.ok ? 'ok' : 'fail'}`}
                        title={action.detail ?? action.tool}
                      >
                        <Wrench size={11} />
                        {action.summary}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div className="msg assistant">
                <div className="row gap-8">
                  <Spinner size={14} /> Thinking…
                </div>
              </div>
            )}
          </div>

          <div className="chat-input">
            <div className="chat-compose">
              {attachments.length > 0 && (
                <div className="chat-attachments">
                  {attachments.map((image) => (
                    <div key={image.id} className="chat-attachment" title={image.name}>
                      <img src={image.dataUrl} alt={image.name} />
                      <button
                        type="button"
                        className="chat-attachment-remove"
                        onClick={() => removeAttachment(image.id)}
                        aria-label={`Remove ${image.name}`}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                  <span className="muted tiny">
                    {attachments.length} of {MAX_ATTACHMENTS} attached
                  </span>
                </div>
              )}
              <div className="chat-compose-row">
                <input
                  ref={filePicker}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  hidden
                  onChange={(event) => {
                    void addFiles(Array.from(event.target.files ?? []))
                    event.target.value = ''
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm chat-attach"
                  title="Attach an image (or paste / drop one)"
                  aria-label="Attach an image"
                  disabled={busy || attachments.length >= MAX_ATTACHMENTS}
                  onClick={() => filePicker.current?.click()}
                >
                  <ImagePlus size={15} />
                </button>
                <textarea
                  className="textarea"
                  placeholder="Ask about crashes, mods, shaders… or paste a screenshot"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onPaste={(event) => {
                    const files = Array.from(event.clipboardData.files).filter((file) =>
                      file.type.startsWith('image/')
                    )
                    if (!files.length) return
                    event.preventDefault()
                    void addFiles(files)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      void send()
                    }
                  }}
                />
                <button className="btn btn-primary" disabled={!canSend} onClick={() => void send()}>
                  <Send size={15} />
                </button>
              </div>
              <span className="chat-compose-hint muted tiny">
                Enter sends · Shift+Enter adds a line · paste or drop screenshots to ask about them · saved automatically
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
