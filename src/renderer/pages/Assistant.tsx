import { useEffect, useRef, useState } from 'react'
import { Bot, Send, Sparkles, Trash2, UserRound, Wrench } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { Markdown } from '@/components/Markdown'
import { SectionHeader, Spinner } from '@/components/ui'
import type { AiAction, AiMessage } from '@shared/types'

type ChatMessage = AiMessage & { actions?: AiAction[] }

const suggestions = [
  'Why did my game crash? Explain the last crash log.',
  'Which mods should I add for better FPS on a low-end laptop?',
  'Recommend shaders that run well on my hardware',
  'Build me a lightweight survival modpack for 1.21',
  'How do I fix "Connection refused" when joining a server?'
]

export default function Assistant(): JSX.Element {
  const settings = useApp((s) => s.settings)
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const navigate = useApp((s) => s.navigate)
  const toast = useApp((s) => s.toast)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const scroller = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  const send = async (text?: string): Promise<void> => {
    const content = (text ?? input).trim()
    if (!content || busy) return
    const next: ChatMessage[] = [...messages, { role: 'user', content }]
    setMessages(next)
    setInput('')
    setBusy(true)
    try {
      const context = await api.ai.context(activeInstanceId)
      const reply = await api.ai.chat(
        next.filter((m) => m.role !== 'system').slice(-12),
        { ...context, crashLog: undefined }
      )
      setMessages([...next, { role: 'assistant', content: reply.content, actions: reply.actions }])
      if (reply.actions.some((action) => action.ok)) {
        await refreshInstances().catch(() => undefined)
        for (const action of reply.actions) {
          if (action.ok && (action.tool === 'install_modpack' || action.tool === 'install_project')) {
            toast(action.summary, 'success')
          }
        }
      }
    } catch (error) {
      toast((error as Error).message, 'error')
      setMessages([...next, { role: 'assistant', content: `I could not answer: ${(error as Error).message}` }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <SectionHeader
        title="AI assistant"
        subtitle="Ask about crashes, mods, shaders, performance or server problems — and let it install mods and shaders into the instance you pick."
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
            <button className="btn" onClick={() => setMessages([])}>
              <Trash2 size={14} /> Clear chat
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

      <div className="chat">
        <div className="chat-messages" ref={scroller}>
          {messages.length === 0 && (
            <div className="col gap-16" style={{ margin: 'auto', maxWidth: 620, textAlign: 'center' }}>
              <div className="splash-logo" style={{ margin: '0 auto', width: 58, height: 58, fontSize: 24 }}>
                <Sparkles size={24} />
              </div>
              <div>
                <h2>What can I help with?</h2>
                <p className="muted small mt-4">
                  I know your instances, mods, Java setup and hardware, and I can search Modrinth and install mods, shaders
                  and resource packs into the instance selected above.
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
          <textarea
            className="textarea"
            placeholder="Ask about crashes, mods, shaders, servers…"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send()
              }
            }}
          />
          <button className="btn btn-primary" disabled={busy || !input.trim()} onClick={() => void send()}>
            <Send size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
