import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, Loader2, MessageSquareText, RotateCcw, Send, Sparkles } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, SelectInput } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import type { CitationRef } from '@/types/api'

const SUGGESTED_QUESTIONS = [
  'Which documents do I need?',
  'Why is this attachment required?',
  'Explain this grant guideline.',
  'What documents are missing?',
  'Is my application ready?',
  'Find requirements related to my venue.',
]

interface MessageEntry {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations?: CitationRef[]
  used_llm?: boolean
  warnings?: string[]
}

export function AssistantPage() {
  const { activeOrg } = useAuth()
  const [searchParams] = useSearchParams()
  const [selectedGrantId, setSelectedGrantId] = useState(searchParams.get('grantId') || '')
  const [selectedAppId, setSelectedAppId] = useState(searchParams.get('applicationId') || '')
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<MessageEntry[]>([])
  const [streaming, setStreaming] = useState(false)

  const grantsQuery = useQuery({
    queryKey: ['grants', 'all'],
    queryFn: () => api.listGrants({}),
  })
  const appsQuery = useQuery({
    queryKey: ['applications', activeOrg?.id],
    queryFn: () => api.listApplications(activeOrg?.id),
  })

  const grants = grantsQuery.data?.items || []
  const apps = appsQuery.data || []

  useEffect(() => {
    if (!selectedGrantId && grants.length > 0) {
      setSelectedGrantId(grants[0].id)
    }
  }, [grants, selectedGrantId])

  const sendMessage = async (questionText: string) => {
    const trimmed = questionText.trim()
    if (!trimmed || streaming) return
    const userMsg: MessageEntry = { id: `${Date.now()}_u`, role: 'user', content: trimmed }
    const assistantId = `${Date.now()}_a`
    const historyPayload = messages.map((m) => ({ role: m.role, content: m.content }))

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', content: '' },
    ])
    setInput('')
    setStreaming(true)

    try {
      const finalPayload = await api.streamAssistant(
        {
          grant_id: selectedGrantId || undefined,
          application_id: selectedAppId || undefined,
          message: trimmed,
          history: historyPayload,
        },
        (delta) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m))
          )
        }
      )
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: finalPayload.answer,
                citations: finalPayload.citations,
                used_llm: finalPayload.used_llm,
                warnings: finalPayload.warnings,
              }
            : m
        )
      )
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: err instanceof Error ? err.message : 'Unable to reach AI Assistant.',
              }
            : m
        )
      )
    } finally {
      setStreaming(false)
    }
  }

  return (
    <AppLayout
      title="AI Compliance Assistant"
      subtitle="Answers strictly grounded in your selected grant's RAG guideline index"
      actions={
        messages.length > 0 ? (
          <Button variant="outline" size="sm" onClick={() => setMessages([])}>
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Chat
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4 p-5 h-fit space-y-5">
          <div className="space-y-3">
            <div>
              <Label htmlFor="ai-grant">Grant Context (Isolated RAG Index)</Label>
              <SelectInput
                id="ai-grant"
                value={selectedGrantId}
                onChange={(e) => setSelectedGrantId(e.target.value)}
                className="mt-1.5"
              >
                <option value="">Select a grant...</option>
                {grants.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </SelectInput>
            </div>

            <div>
              <Label htmlFor="ai-app">Application Context (Optional)</Label>
              <SelectInput
                id="ai-app"
                value={selectedAppId}
                onChange={(e) => setSelectedAppId(e.target.value)}
                className="mt-1.5"
              >
                <option value="">None (Guideline only)</option>
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({Math.round(a.readiness_score)}%)
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          <div className="border-t border-[#E2E8F0] pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Suggested Questions
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="text-left rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-xs text-[#0F172A] hover:border-[#4F46E5] hover:bg-[#4F46E5]/5 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-8 flex flex-col min-h-[580px]">
          <div className="border-b border-[#E2E8F0] px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#4F46E5]" />
              <span className="text-sm font-semibold text-[#0F172A]">Evidence-Grounded Conversation</span>
            </div>
            <Badge variant="navy">Zero Fabrication Policy</Badge>
          </div>

          <div className="flex-1 p-6 space-y-5 overflow-y-auto max-h-[540px]">
            {messages.length === 0 ? (
              <div className="py-20 text-center space-y-2.5">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#4F46E5]">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-[#0F172A]">
                  Ask a compliance question about the selected grant
                </p>
                <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                  Every answer cites exact page numbers and guideline sections retrieved from ChromaDB.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-[12px] px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#172554] text-white'
                        : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]'
                    }`}
                  >
                    {msg.content || (streaming ? 'Retrieving guideline evidence...' : '')}
                  </div>

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 max-w-[85%] space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1">
                        <BookOpen className="h-3 w-3" />
                        Cited Guideline Passages ({msg.citations.length})
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {msg.citations.slice(0, 4).map((c) => (
                          <div
                            key={c.chunk_id}
                            className="rounded-[10px] border border-[#E2E8F0] bg-white p-2.5 text-[11px]"
                          >
                            <p className="font-semibold text-[#4F46E5]">
                              Page {c.page_number} • {c.section} (v{c.guideline_version})
                            </p>
                            <p className="mt-1 text-[#64748B] line-clamp-3">{c.original_text}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage(input)
            }}
            className="border-t border-[#E2E8F0] p-4 flex items-center gap-3 bg-[#F8FAFC]/60"
          >
            <Input
              placeholder="Ask which documents are required for your venue or project..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <Button type="submit" variant="accent" disabled={!input.trim() || streaming}>
              {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send
            </Button>
          </form>
        </Card>
      </div>
    </AppLayout>
  )
}
