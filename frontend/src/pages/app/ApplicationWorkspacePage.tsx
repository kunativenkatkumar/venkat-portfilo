import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Download,
  FileUp,
  History,
  Loader2,
  MessageSquareText,
  Play,
  PlusCircle,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/ui/state-blocks'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { formatBytes, formatDateTime } from '@/lib/utils'

export function ApplicationsListPage() {
  const { activeOrg } = useAuth()
  const navigate = useNavigate()
  const appsQuery = useQuery({
    queryKey: ['applications', activeOrg?.id],
    queryFn: () => api.listApplications(activeOrg?.id),
  })

  const apps = appsQuery.data || []

  return (
    <AppLayout
      title="My Applications"
      subtitle="Track active, historical, and submitted grant applications"
      actions={
        <Button asChild variant="accent" size="sm">
          <Link to="/applications/new">
            <PlusCircle className="h-4 w-4" />
            New Application
          </Link>
        </Button>
      }
    >
      {appsQuery.isLoading ? (
        <LoadingState message="Loading applications..." />
      ) : appsQuery.error ? (
        <ErrorState message={appsQuery.error.message} onRetry={() => appsQuery.refetch()} />
      ) : apps.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No grant applications yet"
          description="Start our 7-step application wizard to analyze eligibility and generate your document checklist."
          actionLabel="Create Application"
          onAction={() => navigate('/applications/new')}
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium uppercase text-[#64748B]">
              <tr>
                <th className="px-5 py-3.5">Application</th>
                <th className="px-5 py-3.5">Grant</th>
                <th className="px-5 py-3.5">Eligibility</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Readiness</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {apps.map((app) => (
                <tr key={app.id} className="hover:bg-[#F8FAFC] transition-colors">
                  <td className="px-5 py-4">
                    <Link to={`/applications/${app.id}`} className="font-semibold text-[#0F172A] hover:text-[#4F46E5]">
                      {app.title}
                    </Link>
                    <p className="text-xs text-[#64748B]">
                      Step {app.current_step}/7 • Guideline v{app.guideline_version || '1.0'}
                    </p>
                  </td>
                  <td className="px-5 py-4 text-xs text-[#64748B]">{app.grant_title}</td>
                  <td className="px-5 py-4"><StatusBadge status={app.eligibility_status} /></td>
                  <td className="px-5 py-4"><StatusBadge status={app.status} /></td>
                  <td className="px-5 py-4 font-semibold text-[#172554] tabular-nums">
                    {Math.round(app.readiness_score)}%
                  </td>
                  <td className="px-5 py-4 text-right space-x-2 whitespace-nowrap">
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/applications/${app.id}`}>Workspace</Link>
                    </Button>
                    <Button asChild variant="ghost" size="sm">
                      <Link to={`/applications/${app.id}/readiness`}>Readiness</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </AppLayout>
  )
}

export function ApplicationWorkspacePage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'checklist' | 'documents' | 'history'>('checklist')
  const [filter, setFilter] = useState<'all' | 'applicable' | 'missing' | 'not_applicable'>('all')
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null)
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [lastRunId, setLastRunId] = useState<string | null>(null)

  const appQuery = useQuery({
    queryKey: ['application', id],
    queryFn: () => api.getApplication(id!),
    enabled: Boolean(id),
  })

  const reqsQuery = useQuery({
    queryKey: ['application-requirements', id],
    queryFn: () => api.getApplicationRequirements(id!),
    enabled: Boolean(id),
  })

  const docsQuery = useQuery({
    queryKey: ['application-documents', id],
    queryFn: () => api.listApplicationDocuments(id!),
    enabled: Boolean(id),
  })

  const historyQuery = useQuery({
    queryKey: ['application-history', id],
    queryFn: () => api.getApplicationHistory(id!),
    enabled: Boolean(id) && tab === 'history',
  })

  const agentRunQuery = useQuery({
    queryKey: ['agent-run', lastRunId],
    queryFn: () => api.getAgentRun(lastRunId!),
    enabled: Boolean(lastRunId),
  })

  const analyzeMutation = useMutation({
    mutationFn: () => api.analyzeApplication(id!),
    onSuccess: (res) => {
      setLastRunId(res.agent_run_id)
      qc.invalidateQueries({ queryKey: ['application', id] })
      qc.invalidateQueries({ queryKey: ['application-requirements', id] })
      qc.invalidateQueries({ queryKey: ['application-documents', id] })
    },
  })

  const handleFileUpload = async (reqItemId: string | null, file: File) => {
    if (!id) return
    setUploadingId(reqItemId || 'general')
    try {
      const fd = new FormData()
      fd.append('file', file)
      if (reqItemId) fd.append('application_requirement_id', reqItemId)
      await api.uploadApplicationDocument(id, fd)
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['application', id] }),
        qc.invalidateQueries({ queryKey: ['application-requirements', id] }),
        qc.invalidateQueries({ queryKey: ['application-documents', id] }),
      ])
    } finally {
      setUploadingId(null)
    }
  }

  const handleReviewDoc = async (docId: string, decision: 'approved' | 'rejected') => {
    await api.reviewDocument(docId, decision, `Reviewed in workspace (${decision})`)
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['application', id] }),
      qc.invalidateQueries({ queryKey: ['application-requirements', id] }),
      qc.invalidateQueries({ queryKey: ['application-documents', id] }),
    ])
  }

  if (appQuery.isLoading) return <AppLayout title="Application Workspace"><LoadingState /></AppLayout>
  if (appQuery.error || !appQuery.data) {
    return <AppLayout title="Application Workspace"><ErrorState message={appQuery.error?.message || 'Not found'} /></AppLayout>
  }

  const app = appQuery.data
  const checklist = reqsQuery.data || []
  const docs = docsQuery.data || []

  const filteredChecklist = checklist.filter((item) => {
    if (filter === 'applicable') return item.applicability === 'applicable'
    if (filter === 'missing') return item.applicability === 'applicable' && item.document_status === 'missing'
    if (filter === 'not_applicable') return item.applicability === 'not_applicable'
    return true
  })

  return (
    <AppLayout
      title={app.title}
      subtitle={`${app.organization_name || 'Organization'} • ${app.grant_title || 'Grant'} (v${app.guideline_version || '1.0'})`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => analyzeMutation.mutate()} disabled={analyzeMutation.isPending}>
            {analyzeMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run Compliance Agents
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to={`/applications/new?applicationId=${app.id}`}>Edit Wizard</Link>
          </Button>
          <Button asChild variant="accent" size="sm">
            <Link to={`/applications/${app.id}/readiness`}>Readiness Report</Link>
          </Button>
        </div>
      }
    >
      {/* Top KPI summary */}
      <div className="grid gap-4 sm:grid-cols-4 mb-6">
        <Card className="p-4">
          <p className="text-xs text-[#64748B]">Mandatory Readiness</p>
          <p className="mt-1 text-2xl font-bold text-[#172554] tabular-nums">{Math.round(app.readiness_score)}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#64748B]">Eligibility</p>
          <div className="mt-2"><StatusBadge status={app.eligibility_status} /></div>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#64748B]">Missing Mandatory</p>
          <p className="mt-1 text-2xl font-bold text-[#DC2626] tabular-nums">{app.missing_mandatory_count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#64748B]">Under Review / Unresolved</p>
          <p className="mt-1 text-2xl font-bold text-[#D97706] tabular-nums">
            {app.under_review_count} / {app.unresolved_conditions_count}
          </p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
        <div className="flex gap-2">
          <Button variant={tab === 'checklist' ? 'default' : 'ghost'} size="sm" onClick={() => setTab('checklist')}>
            Conditional Checklist ({checklist.length})
          </Button>
          <Button variant={tab === 'documents' ? 'default' : 'ghost'} size="sm" onClick={() => setTab('documents')}>
            Uploaded Documents ({docs.length})
          </Button>
          <Button variant={tab === 'history' ? 'default' : 'ghost'} size="sm" onClick={() => setTab('history')}>
            <History className="h-3.5 w-3.5" />
            History
          </Button>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={`/assistant?grantId=${app.grant_id}&applicationId=${app.id}`}>
            <MessageSquareText className="h-3.5 w-3.5 text-[#4F46E5]" />
            Ask AI About This Application
          </Link>
        </Button>
      </div>

      {agentRunQuery.data && (
        <Card className="mb-6 p-4 border-[#4F46E5]/30 bg-[#4F46E5]/[0.03]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#172554]">
              Latest LangGraph Execution Trace ({agentRunQuery.data.status})
            </p>
            <Badge variant="accent">{agentRunQuery.data.agent_logs.length} steps</Badge>
          </div>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2 text-xs text-[#64748B]">
            {agentRunQuery.data.agent_logs.map((log, idx) => (
              <div key={idx}>
                <span className="font-medium text-[#0F172A]">{log.node}:</span> {log.message}
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'checklist' && (
        <div className="space-y-4">
          {checklist.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['all', `All (${checklist.length})`],
                  ['applicable', 'Applicable'],
                  ['missing', 'Missing'],
                  ['not_applicable', 'Not Applicable'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    filter === key
                      ? 'bg-[#172554] text-white'
                      : 'border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {checklist.length === 0 ? (
            <EmptyState
              title="Checklist not generated yet"
              description="Click 'Run Compliance Agents' above to evaluate grant rules against your project and venue."
              actionLabel="Run Compliance Agents"
              onAction={() => analyzeMutation.mutate()}
            />
          ) : (
            <div className="space-y-3">
              {filteredChecklist.map((item) => {
                const traceOpen = expandedTraceId === item.id
                return (
                  <Card key={item.id} className="p-5">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-[#0F172A]">
                            {item.requirement_name}
                          </h3>
                          <Badge variant={item.is_ai_suggestion ? 'warning' : 'navy'}>
                            {item.is_ai_suggestion ? 'AI Suggestion' : 'Verified Rule'}
                          </Badge>
                          <Badge variant="muted">{item.requirement_category}</Badge>
                        </div>
                        <p className="text-xs text-[#64748B]">{item.requirement_description}</p>
                        <div className="flex flex-wrap items-center gap-3 pt-0.5">
                          <p className="text-xs text-[#4F46E5] font-medium">
                            {item.source_reference} (v{item.guideline_version})
                          </p>
                          <button
                            type="button"
                            onClick={() => setExpandedTraceId(traceOpen ? null : item.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] hover:text-[#0F172A]"
                          >
                            <span>Rule trace</span>
                            <ChevronDown
                              className={`h-3 w-3 transition-transform ${traceOpen ? 'rotate-180' : ''}`}
                            />
                          </button>
                        </div>
                        {item.clarification_reason && (
                          <p className="text-xs text-[#D97706]">Clarification: {item.clarification_reason}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <div className="text-right space-y-1">
                          <div className="flex items-center gap-1.5 justify-end">
                            <span className="text-[11px] text-[#64748B]">Applicability:</span>
                            <StatusBadge status={item.applicability} />
                          </div>
                          <div className="flex items-center gap-1.5 justify-end">
                            <span className="text-[11px] text-[#64748B]">Document:</span>
                            <StatusBadge status={item.document_status} />
                          </div>
                        </div>

                        {item.applicability !== 'not_applicable' && (
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#172554] hover:border-[#4F46E5] transition-colors">
                            {uploadingId === item.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <FileUp className="h-3.5 w-3.5" />
                            )}
                            <span>Upload</span>
                            <input
                              type="file"
                              accept=".pdf,.docx,.doc,.jpg,.jpeg,.png"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0]
                                if (f) handleFileUpload(item.id, f)
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    {traceOpen && (
                      <div className="mt-4 border-t border-[#E2E8F0] pt-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                          Deterministic Rule Evaluation Trace
                        </p>
                        <pre className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#334155] overflow-x-auto">
                          {JSON.stringify(item.rule_evaluation_trace, null, 2)}
                        </pre>
                      </div>
                    )}
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'documents' && (
        <div className="space-y-4">
          {docs.length === 0 ? (
            <EmptyState
              title="No supporting documents uploaded"
              description="Upload documents directly from the Checklist tab or Document Center."
            />
          ) : (
            docs.map((doc) => (
              <Card key={doc.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#0F172A]">{doc.file_name}</p>
                    <Badge variant="muted">v{doc.version}</Badge>
                    <StatusBadge status={doc.status} />
                    {doc.predicted_category && (
                      <Badge variant="accent">AI Class: {doc.predicted_category}</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#64748B]">
                    {formatBytes(doc.file_size_bytes)} • Readability:{' '}
                    {doc.readability_score ? `${Math.round(doc.readability_score * 100)}%` : 'N/A'}
                  </p>
                  {doc.verification_notes && (
                    <p className="mt-1.5 text-xs text-[#64748B]">{doc.verification_notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleReviewDoc(doc.id, 'approved')}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleReviewDoc(doc.id, 'rejected')}
                  >
                    Reject
                  </Button>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <Card className="divide-y divide-[#E2E8F0]">
          {(historyQuery.data || []).map((entry) => (
            <div key={entry.id} className="px-5 py-3.5 flex items-center justify-between text-xs">
              <div>
                <p className="font-semibold text-[#0F172A]">{entry.action}</p>
                <p className="text-[#64748B]">{entry.actor_email || 'System'}</p>
              </div>
              <span className="text-[#64748B]">{formatDateTime(entry.created_at)}</span>
            </div>
          ))}
        </Card>
      )}
    </AppLayout>
  )
}

export function ApplicationReadinessPage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const [downloading, setDownloading] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)

  const reportQuery = useQuery({
    queryKey: ['readiness', id],
    queryFn: () => api.getReadinessReport(id!),
    enabled: Boolean(id),
  })

  const submitMutation = useMutation({
    mutationFn: () => api.reviewApplication(id!, 'submit', 'Submitted after full compliance check'),
    onSuccess: () => {
      setReviewError(null)
      qc.invalidateQueries({ queryKey: ['readiness', id] })
      qc.invalidateQueries({ queryKey: ['application', id] })
    },
    onError: (err) => {
      setReviewError(err instanceof Error ? err.message : 'Cannot submit application yet.')
    },
  })

  const handleDownloadPdf = async () => {
    if (!id) return
    setDownloading(true)
    try {
      await api.downloadReadinessPdf(id, `grantready_report_${id.slice(0, 8)}.pdf`)
    } finally {
      setDownloading(false)
    }
  }

  if (reportQuery.isLoading) return <AppLayout title="Application Readiness Report"><LoadingState /></AppLayout>
  if (reportQuery.error || !reportQuery.data) {
    return <AppLayout title="Application Readiness Report"><ErrorState message={reportQuery.error?.message || 'Unable to load report'} /></AppLayout>
  }

  const r = reportQuery.data
  const canSubmit =
    r.missing_documents_count === 0 &&
    r.under_review_count === 0 &&
    r.unresolved_conditions_count === 0 &&
    r.eligibility_status === 'eligible' &&
    r.readiness_status !== 'submitted'

  const radius = 44
  const circ = 2 * Math.PI * radius
  const progressLen = (Math.min(100, Math.max(0, r.completion_percentage)) / 100) * circ

  const submissionGates = [
    { label: 'Organization & Grant Eligibility Confirmed', passed: r.eligibility_status === 'eligible' },
    { label: 'Zero Missing Mandatory Documents', passed: r.missing_documents_count === 0 },
    { label: 'All Human Document Reviews Completed', passed: r.under_review_count === 0 },
    { label: 'Zero Unresolved Conditional Requirements', passed: r.unresolved_conditions_count === 0 },
  ]

  return (
    <AppLayout
      title="Application Readiness Report"
      subtitle={`${r.application_title} • ${r.grant_title} (Guideline v${r.guideline_version || '1.0'})`}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleDownloadPdf} disabled={downloading}>
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Download PDF Report
          </Button>
          <Button
            variant="accent"
            size="sm"
            disabled={!canSubmit || submitMutation.isPending}
            onClick={() => submitMutation.mutate()}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {r.readiness_status === 'submitted' ? 'Submitted' : 'Mark Submitted'}
          </Button>
        </div>
      }
    >
      {reviewError && (
        <div className="mb-4 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-3 text-xs text-[#DC2626]">
          {reviewError}
        </div>
      )}

      {/* Executive Gauge + Submission Gates */}
      <div className="grid gap-6 lg:grid-cols-12 mb-6">
        <Card className="lg:col-span-5 p-6 flex items-center gap-6">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 112 112" className="h-28 w-28 -rotate-90">
              <circle cx="56" cy="56" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="10" />
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke={r.completion_percentage >= 100 ? '#16A34A' : '#4F46E5'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${progressLen} ${circ}`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-[#172554] tabular-nums">
                {r.completion_percentage.toFixed(0)}%
              </span>
              <span className="text-[10px] text-[#64748B]">Mandatory</span>
            </div>
          </div>
          <div className="space-y-2">
            <StatusBadge status={r.readiness_status} />
            <p className="text-sm font-semibold text-[#0F172A]">
              {r.approved_documents_count} of {r.total_applicable_mandatory} mandatory verified
            </p>
            <p className="text-xs text-[#64748B]">
              Optional items ({r.optional_requirements_count}) never penalize mandatory compliance score.
            </p>
          </div>
        </Card>

        <Card className="lg:col-span-7 p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">Submission Readiness Gates</h2>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {submissionGates.map((g) => (
              <div
                key={g.label}
                className={`flex items-center gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-xs ${
                  g.passed
                    ? 'border-[#16A34A]/25 bg-[#16A34A]/[0.04] text-[#0F172A]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                }`}
              >
                {g.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 text-[#D97706] shrink-0" />
                )}
                <span className="font-medium">{g.label}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Compliance Metrics */}
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6 mb-6">
        <Card className="p-4">
          <p className="text-[11px] text-[#64748B]">Completion</p>
          <p className="mt-1 text-xl font-bold text-[#172554] tabular-nums">{r.completion_percentage.toFixed(0)}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-[#64748B]">Mandatory Total</p>
          <p className="mt-1 text-xl font-bold text-[#0F172A] tabular-nums">{r.total_applicable_mandatory}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-[#64748B]">Approved</p>
          <p className="mt-1 text-xl font-bold text-[#16A34A] tabular-nums">{r.approved_documents_count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-[#64748B]">Missing</p>
          <p className="mt-1 text-xl font-bold text-[#DC2626] tabular-nums">{r.missing_documents_count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-[#64748B]">Under Review</p>
          <p className="mt-1 text-xl font-bold text-[#D97706] tabular-nums">{r.under_review_count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-[#64748B]">Unresolved Rules</p>
          <p className="mt-1 text-xl font-bold text-[#D97706] tabular-nums">{r.unresolved_conditions_count}</p>
        </Card>
      </div>

      {!canSubmit && r.readiness_status !== 'submitted' && (
        <Card className="mb-6 border-[#D97706]/30 bg-[#D97706]/5 p-4 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-[#D97706] shrink-0" />
          <p className="text-xs text-[#0F172A]">
            <strong>Not Ready for Submission:</strong> All mandatory documents must be uploaded and
            approved, unresolved conditions clarified, and eligibility confirmed before submission.
          </p>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">Checklist &amp; Citation Breakdown</h2>
          <div className="mt-4 divide-y divide-[#E2E8F0]">
            {r.checklist.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-[#0F172A]">{item.requirement_name}</p>
                    {item.is_ai_suggestion && <Badge variant="warning">AI Suggestion</Badge>}
                  </div>
                  <p className="text-xs text-[#64748B]">
                    {item.source_reference} • {item.applicability}
                  </p>
                </div>
                <StatusBadge status={item.document_status} />
              </div>
            ))}
          </div>
        </Card>

        <div className="lg:col-span-5 space-y-6">
          <Card className="p-6">
            <h2 className="text-sm font-semibold text-[#0F172A]">Eligibility Findings</h2>
            <div className="mt-3 space-y-2.5">
              {r.eligibility_findings.length === 0 ? (
                <p className="text-xs text-[#64748B]">Run compliance analysis to populate eligibility findings.</p>
              ) : (
                r.eligibility_findings.map((f, i) => (
                  <div key={i} className="rounded-[10px] border border-[#E2E8F0] p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0F172A]">{f.criterion}</span>
                      <StatusBadge status={f.status} />
                    </div>
                    <p className="mt-1 text-[#64748B]">{f.detail}</p>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-semibold text-[#0F172A]">Guideline Evidence Citations</h2>
            <div className="mt-3 space-y-2.5">
              {r.citations.slice(0, 6).map((c, idx) => (
                <div key={idx} className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                  <p className="font-medium text-[#172554]">
                    Page {c.page_number || '?'} — {c.section || 'Guideline'} (v{c.guideline_version || '1.0'})
                  </p>
                  <p className="mt-1 text-[#64748B]">{c.finding}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </AppLayout>
  )
}
