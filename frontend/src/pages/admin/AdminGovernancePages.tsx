import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, RefreshCw, Shield, XCircle } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label, Textarea } from '@/components/ui/input'
import { ErrorState, LoadingState, StatusBadge } from '@/components/ui/state-blocks'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'

const RULE_TEMPLATES: Array<{ label: string; expr: Record<string, unknown> }> = [
  { label: 'Private / Rented Venue', expr: { venue_type: ['private', 'rented'] } },
  { label: 'Funding > $25,000', expr: { funding_requested: { gt: 25000 } } },
  { label: 'Involves Minors', expr: { involves_minors: true } },
]

export function AdminRequirementsPage() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['admin-requirements'], queryFn: api.adminRequirements })
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved'>('all')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [ruleJson, setRuleJson] = useState('{}')
  const [ruleError, setRuleError] = useState<string | null>(null)

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      api.updateRequirement(id, payload),
    onSuccess: () => {
      setEditingId(null)
      setRuleError(null)
      qc.invalidateQueries({ queryKey: ['admin-requirements'] })
    },
    onError: (err) => setRuleError(err instanceof Error ? err.message : 'Update failed'),
  })

  if (query.isLoading) return <AppLayout title="Requirement Rule Management"><LoadingState /></AppLayout>
  if (query.error) return <AppLayout title="Requirement Rule Management"><ErrorState message={query.error.message} /></AppLayout>

  const rows = (query.data || []).filter((r) => {
    if (filter === 'pending') return r.approval_status === 'pending'
    if (filter === 'approved') return r.approval_status === 'approved'
    return true
  })

  return (
    <AppLayout
      title="Requirement & Rule Management"
      subtitle="Approve AI-proposed requirements and maintain authoritative deterministic rules"
    >
      <div className="mb-5 flex flex-wrap gap-2">
        {(
          [
            ['all', `All (${(query.data || []).length})`],
            ['pending', 'Pending Approval'],
            ['approved', 'Approved'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setFilter(val)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              filter === val
                ? 'bg-[#172554] text-white'
                : 'border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {ruleError && (
        <div className="mb-4 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-3 text-xs text-[#DC2626]">
          {ruleError}
        </div>
      )}
      <div className="space-y-4">
        {rows.map((req) => (
          <Card key={req.id} className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#0F172A]">{req.name}</h3>
                  <Badge variant={req.origin === 'admin_authoritative' ? 'navy' : 'warning'}>
                    {req.origin === 'admin_authoritative' ? 'Authoritative' : 'AI Proposed'}
                  </Badge>
                  <StatusBadge status={req.approval_status} />
                  <Badge variant="muted">Rule v{req.rule_version}</Badge>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">{req.description}</p>
                <p className="mt-1 text-xs text-[#4F46E5]">
                  {req.source_reference} • Guideline v{req.guideline_version}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {req.approval_status !== 'approved' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => updateMut.mutate({ id: req.id, payload: { approval_status: 'approved' } })}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                    Approve Rule
                  </Button>
                )}
                {req.approval_status !== 'rejected' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => updateMut.mutate({ id: req.id, payload: { approval_status: 'rejected' } })}
                  >
                    <XCircle className="h-3.5 w-3.5 text-[#DC2626]" />
                    Reject
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditingId(editingId === req.id ? null : req.id)
                    const currentExpr = req.conditions[0]?.condition_expression || {}
                    setRuleJson(JSON.stringify(currentExpr, null, 2))
                  }}
                >
                  Edit Condition JSON
                </Button>
              </div>
            </div>

            {req.conditions.length > 0 && (
              <pre className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#334155] overflow-x-auto">
                {JSON.stringify(req.conditions[0].condition_expression, null, 2)}
              </pre>
            )}

            {editingId === req.id && (
              <div className="border-t border-[#E2E8F0] pt-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>Condition Expression JSON</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {RULE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => setRuleJson(JSON.stringify(tpl.expr, null, 2))}
                        className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] text-[#172554] hover:border-[#4F46E5]"
                      >
                        + {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
                <Textarea
                  value={ruleJson}
                  onChange={(e) => setRuleJson(e.target.value)}
                  className="font-mono text-xs"
                />
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => {
                    try {
                      const parsed = JSON.parse(ruleJson)
                      updateMut.mutate({
                        id: req.id,
                        payload: {
                          conditions: [
                            {
                              logic_operator: 'AND',
                              condition_expression: parsed,
                              description: 'Updated by administrator',
                            },
                          ],
                        },
                      })
                    } catch {
                      setRuleError('Invalid JSON syntax in condition expression.')
                    }
                  }}
                >
                  Save New Rule Version
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </AppLayout>
  )
}

export function AdminAgentsPage() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['admin-agents'], queryFn: api.adminAgentRuns })
  const retryMut = useMutation({
    mutationFn: (id: string) => api.retryAgentRun(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-agents'] }),
  })

  if (query.isLoading) return <AppLayout title="AI Agent Monitoring"><LoadingState /></AppLayout>
  if (query.error) return <AppLayout title="AI Agent Monitoring"><ErrorState message={query.error.message} /></AppLayout>

  return (
    <AppLayout title="AI Agent Execution Monitoring" subtitle="Inspect LangGraph runs, node checkpoints, and retry failed workflows">
      <div className="space-y-4">
        {(query.data || []).map((run) => (
          <Card key={run.id} className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#0F172A]">{run.workflow_name}</span>
                  <StatusBadge status={run.status} />
                  <Badge variant="muted">Attempt {run.attempt_count}</Badge>
                </div>
                <p className="text-xs text-[#64748B]">
                  Run ID: {run.id} • Node: {run.current_node || 'N/A'} • {formatDateTime(run.created_at)}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => retryMut.mutate(run.id)}>
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Workflow
              </Button>
            </div>
            {run.error_message && (
              <p className="text-xs text-[#DC2626] bg-[#DC2626]/5 p-2 rounded-[8px]">{run.error_message}</p>
            )}
            <div className="grid gap-1.5 sm:grid-cols-2 text-xs text-[#64748B]">
              {run.agent_logs.map((l, idx) => (
                <div key={idx}>
                  <strong className="text-[#0F172A]">{l.node}:</strong> {l.message}
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </AppLayout>
  )
}

export function AdminReviewPage() {
  const appsQuery = useQuery({ queryKey: ['all-apps-review'], queryFn: () => api.listApplications() })

  if (appsQuery.isLoading) return <AppLayout title="Application Review"><LoadingState /></AppLayout>
  if (appsQuery.error) return <AppLayout title="Application Review"><ErrorState message={appsQuery.error.message} /></AppLayout>

  return (
    <AppLayout title="Application Compliance Review" subtitle="Inspect organization applications and readiness reports">
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
            <tr>
              <th className="px-5 py-3">Application</th>
              <th className="px-5 py-3">Organization</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3">Readiness</th>
              <th className="px-5 py-3 text-right">Review</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(appsQuery.data || []).map((a) => (
              <tr key={a.id} className="hover:bg-[#F8FAFC] transition-colors">
                <td className="px-5 py-3.5 font-medium text-[#0F172A]">{a.title}</td>
                <td className="px-5 py-3.5 text-xs text-[#64748B]">{a.organization_name}</td>
                <td className="px-5 py-3.5"><StatusBadge status={a.status} /></td>
                <td className="px-5 py-3.5 font-semibold text-[#172554] tabular-nums">{Math.round(a.readiness_score)}%</td>
                <td className="px-5 py-3.5 text-right space-x-2">
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/applications/${a.id}`}>Inspect</Link>
                  </Button>
                  <Button asChild variant="accent" size="sm">
                    <Link to={`/applications/${a.id}/readiness`}>Readiness</Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppLayout>
  )
}

export function AdminAuditLogsPage() {
  const query = useQuery({ queryKey: ['admin-audit-logs'], queryFn: api.adminAuditLogs })

  if (query.isLoading) return <AppLayout title="Audit Logs"><LoadingState /></AppLayout>
  if (query.error) return <AppLayout title="Audit Logs"><ErrorState message={query.error.message} /></AppLayout>

  return (
    <AppLayout title="Security & Compliance Audit Logs" subtitle="Immutable trail of authentication, rule, document, and review events">
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] uppercase text-[#64748B]">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(query.data || []).map((log) => (
              <tr key={log.id} className="hover:bg-[#F8FAFC]">
                <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">{formatDateTime(log.created_at)}</td>
                <td className="px-4 py-3 font-mono font-medium text-[#0F172A]">{log.action}</td>
                <td className="px-4 py-3 text-[#64748B]">{log.actor_email || 'System'}</td>
                <td className="px-4 py-3 text-[#64748B]">{log.resource_type}</td>
                <td className="px-4 py-3 text-[#64748B]">{log.ip_address || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppLayout>
  )
}

export function AdminSystemSettingsPage() {
  const query = useQuery({ queryKey: ['admin-system-settings'], queryFn: api.adminSystemSettings })

  if (query.isLoading) return <AppLayout title="System Settings"><LoadingState /></AppLayout>
  if (query.error || !query.data) return <AppLayout title="System Settings"><ErrorState message={query.error?.message || 'Unable to load settings'} /></AppLayout>

  const entries = Object.entries(query.data)

  return (
    <AppLayout title="System Configuration Status" subtitle="Runtime diagnostics (sensitive credentials are never exposed)">
      <Card className="p-6 max-w-3xl">
        <div className="flex items-center gap-2 text-[#172554] mb-4">
          <Shield className="h-5 w-5" />
          <h2 className="text-sm font-semibold">Platform Health &amp; Integrations</h2>
        </div>
        <div className="divide-y divide-[#E2E8F0]">
          {entries.map(([key, val]) => (
            <div key={key} className="py-3 flex items-center justify-between text-sm">
              <span className="font-mono text-xs text-[#64748B]">{key}</span>
              <Badge variant={val === true ? 'success' : val === false ? 'warning' : 'default'}>
                {String(val)}
              </Badge>
            </div>
          ))}
        </div>
      </Card>
    </AppLayout>
  )
}
