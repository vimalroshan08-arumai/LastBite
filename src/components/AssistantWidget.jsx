import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Copy,
  LoaderCircle,
  MessageCircle,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { useApp } from '../state/useApp.js'
import './AssistantWidget.css'

const WELCOME = "Hi, I'm the LastBite assistant. I can help you find surplus food, understand reservations, and manage listings. How can I help?"
const SUGGESTIONS = ['How do reservations work?', 'Find available food', 'How do I collect my order?']

function formatConversationTime(date) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(date))
}

export function AssistantWidget() {
  const { user, ready } = useApp()
  return <AssistantSession key={user?.id || 'guest'} user={user} ready={ready} />
}

function AssistantSession({ user, ready }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [conversations, setConversations] = useState([])
  const [showHistory, setShowHistory] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retryText, setRetryText] = useState('')
  const panelRef = useRef(null)
  const inputRef = useRef(null)
  const toggleRef = useRef(null)
  const endRef = useRef(null)
  const requestControllers = useRef(new Set())
  const generation = useRef(0)

  useLayoutEffect(() => {
    const controllers = requestControllers.current
    return () => {
      generation.current += 1
      for (const controller of controllers) controller.abort()
      controllers.clear()
    }
  }, [])

  useEffect(() => {
    if (open) inputRef.current?.focus()
    else toggleRef.current?.focus()
  }, [open])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  useEffect(() => {
    if (!open) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
      if (event.key === 'Tab') {
        const focusable = panelRef.current?.querySelectorAll('button:not(:disabled), textarea:not(:disabled)')
        if (!focusable?.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open])

  function createRequestController() {
    const controller = new AbortController()
    requestControllers.current.add(controller)
    return controller
  }

  function isStale(controller, requestGeneration) {
    return controller.signal.aborted || generation.current !== requestGeneration
  }

  async function loadConversation(id) {
    const requestGeneration = generation.current
    const controller = createRequestController()
    try {
      const result = await api.assistant.conversation(id, { signal: controller.signal })
      if (isStale(controller, requestGeneration)) return
      setConversationId(id)
      setMessages(result.messages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        pendingAction: message.toolMetadata?.pendingAction,
      })))
      setShowHistory(false)
      setError('')
    } catch (requestError) {
      if (isStale(controller, requestGeneration)) return
      setError(requestError.message)
    } finally {
      requestControllers.current.delete(controller)
    }
  }

  async function toggleHistory() {
    if (showHistory) {
      setShowHistory(false)
      return
    }
    const requestGeneration = generation.current
    const controller = createRequestController()
    try {
      const rows = await api.assistant.conversations({ signal: controller.signal })
      if (isStale(controller, requestGeneration)) return
      setConversations(rows)
      setShowHistory(true)
      setError('')
    } catch (requestError) {
      if (isStale(controller, requestGeneration)) return
      setError(requestError.message)
    } finally {
      requestControllers.current.delete(controller)
    }
  }

  function startNewConversation() {
    generation.current += 1
    for (const controller of requestControllers.current) controller.abort()
    requestControllers.current.clear()
    setBusy(false)
    setConversationId(null)
    setMessages([])
    setError('')
    setRetryText('')
    setConversations([])
    setShowHistory(false)
    inputRef.current?.focus()
  }

  async function sendMessage(value = text) {
    const message = value.trim()
    if (!message || busy) return
    if (!user) {
      setError('Sign in to chat with the LastBite assistant.')
      return
    }
    setText('')
    setError('')
    setRetryText('')
    setMessages((items) => [...items, { id: crypto.randomUUID(), role: 'user', content: message }])
    setBusy(true)
    const requestGeneration = generation.current
    const controller = createRequestController()
    try {
      const result = await api.assistant.chat(
        { message, ...(conversationId ? { conversationId } : {}) },
        { signal: controller.signal },
      )
      if (isStale(controller, requestGeneration)) return
      if (result.conversationId) setConversationId(result.conversationId)
      setMessages((items) => [...items, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: result.reply,
        pendingAction: result.pendingAction,
      }])
    } catch (requestError) {
      if (isStale(controller, requestGeneration)) return
      setError(requestError.message)
      setRetryText(message)
    } finally {
      requestControllers.current.delete(controller)
      if (!isStale(controller, requestGeneration)) {
        setBusy(false)
        inputRef.current?.focus()
      }
    }
  }

  async function confirmAction(actionId) {
    if (busy) return
    setBusy(true)
    setError('')
    const requestGeneration = generation.current
    const controller = createRequestController()
    try {
      const result = await api.assistant.confirm(actionId, { signal: controller.signal })
      if (isStale(controller, requestGeneration)) return
      setMessages((items) => [
        ...items.map((item) => item.pendingAction?.id === actionId ? { ...item, pendingAction: { ...item.pendingAction, completed: true } } : item),
        { id: crypto.randomUUID(), role: 'assistant', content: result.message },
      ])
    } catch (requestError) {
      if (isStale(controller, requestGeneration)) return
      setError(requestError.message)
    } finally {
      requestControllers.current.delete(controller)
      if (!isStale(controller, requestGeneration)) setBusy(false)
    }
  }

  async function clearConversation() {
    const requestGeneration = generation.current
    const controller = conversationId && user ? createRequestController() : null
    if (conversationId && user) {
      try {
        await api.assistant.deleteConversation(conversationId, { signal: controller.signal })
        if (isStale(controller, requestGeneration)) return
      } catch (requestError) {
        if (isStale(controller, requestGeneration)) return
        setError(requestError.message)
        return
      } finally {
        requestControllers.current.delete(controller)
      }
    }
    startNewConversation()
  }

  async function copyMessage(content) {
    try {
      await navigator.clipboard.writeText(content)
    } catch {
      setError('Could not copy this response. Select the text to copy it instead.')
    }
  }

  return (
    <>
      <button
        ref={toggleRef}
        className={`assistant-launcher${open ? ' assistant-launcher--hidden' : ''}`}
        type="button"
        aria-label="Open LastBite assistant"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <MessageCircle size={21} aria-hidden="true" />
        <span>Ask LastBite</span>
      </button>
      {open && (
        <section
          ref={panelRef}
          className="assistant-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="assistant-title"
        >
          <header className="assistant-header">
            <div className="assistant-heading">
              <span className="assistant-mark"><Sparkles size={18} aria-hidden="true" /></span>
              <span>
                <strong id="assistant-title">LastBite assistant</strong>
                <small>{user ? 'Here to help with your account' : 'Food rescue, made easier'}</small>
              </span>
            </div>
            <div className="assistant-header-actions">
              <button type="button" aria-label="Start a new conversation" title="New chat" onClick={startNewConversation}>
                <Plus size={18} aria-hidden="true" />
              </button>
              {user && (
                <>
                  <button type="button" aria-label="View conversation history" title="History" onClick={toggleHistory}>
                    <ChevronDown size={18} aria-hidden="true" />
                  </button>
                </>
              )}
              <button type="button" aria-label="Delete this conversation" title="Clear chat" onClick={clearConversation}>
                <Trash2 size={17} aria-hidden="true" />
              </button>
              <button type="button" aria-label="Close assistant" onClick={() => setOpen(false)}>
                <X size={19} aria-hidden="true" />
              </button>
            </div>
          </header>

          {showHistory && (
            <div className="assistant-history" aria-label="Conversation history">
              {conversations.length === 0
                ? <p>No saved conversations yet.</p>
                : conversations.map((item) => (
                  <button type="button" key={item.id} onClick={() => loadConversation(item.id)}>
                    Conversation · {formatConversationTime(item.updatedAt)}
                  </button>
                ))}
            </div>
          )}

          <div className="assistant-messages" role="log" aria-live="polite" aria-relevant="additions text">
            {messages.length === 0 && (
              <div className="assistant-welcome">
                <span className="assistant-welcome-mark"><Sparkles size={20} aria-hidden="true" /></span>
                <p>{WELCOME}</p>
                <div className="assistant-suggestions">
                  {SUGGESTIONS.map((suggestion) => (
                    <button type="button" key={suggestion} disabled={!user || !ready || busy} onClick={() => sendMessage(suggestion)}>
                      {suggestion}
                    </button>
                  ))}
                </div>
                {!user && <small><Link to="/sign-in">Sign in</Link> to chat with the LastBite assistant.</small>}
              </div>
            )}
            {messages.map((message) => (
              <article className={`assistant-message assistant-message--${message.role}`} key={message.id}>
                <p>{message.content}</p>
                {message.role === 'assistant' && (
                  <button
                    className="assistant-copy"
                    type="button"
                    aria-label="Copy response"
                    title="Copy response"
                    onClick={() => copyMessage(message.content)}
                  >
                    <Copy size={14} aria-hidden="true" />
                  </button>
                )}
                {message.pendingAction && !message.pendingAction.completed && (
                  <div className="assistant-confirm-card">
                    <strong>{message.pendingAction.title}</strong>
                    <dl>
                      {Object.entries(message.pendingAction.details || {}).map(([key, value]) => (
                        <div key={key}><dt>{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</dt><dd>{String(value)}</dd></div>
                      ))}
                    </dl>
                    <button type="button" disabled={busy} onClick={() => confirmAction(message.pendingAction.id)}>
                      <Check size={15} aria-hidden="true" /> Confirm
                    </button>
                  </div>
                )}
                {message.pendingAction?.completed && <small className="assistant-confirmed"><Check size={14} aria-hidden="true" /> Confirmed</small>}
              </article>
            ))}
            {busy && <div className="assistant-loading" role="status"><LoaderCircle size={17} className="assistant-spinner" /> Thinking…</div>}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="assistant-error" role="alert">
              <span>{error}</span>
              {retryText && (
                <button type="button" disabled={busy} onClick={() => sendMessage(retryText)}>
                  <RotateCcw size={14} aria-hidden="true" /> Retry
                </button>
              )}
            </div>
          )}

          <form
            className="assistant-composer"
            onSubmit={(event) => {
              event.preventDefault()
              void sendMessage()
            }}
          >
            <label className="sr-only" htmlFor="assistant-message">Message the LastBite assistant</label>
            <textarea
              ref={inputRef}
              id="assistant-message"
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void sendMessage()
                }
              }}
              maxLength={2000}
              rows={1}
              placeholder="Ask a question…"
              disabled={!user || !ready || busy}
            />
            <button type="submit" aria-label="Send message" disabled={!user || !ready || busy || !text.trim()}>
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
          <footer className="assistant-disclaimer">
            <strong>Provider: Cloudflare Workers AI.</strong> Messages are sent to Cloudflare Workers AI to generate responses. Do not share sensitive information. Check food details.
          </footer>
        </section>
      )}
    </>
  )
}
