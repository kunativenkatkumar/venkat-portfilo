import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  FolderUp,
  MessageSquareText,
  PlusCircle,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/ui/state-blocks'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { formatCurrency, formatDate } from '@/lib/utils'

function DocumentRing({
  approved,
  review,
  rejected,
  total,
}: {
  approved: number
  review: number
  rejected: number
  total: number
}) {
  const radius = 36
  const circ = 2 * Math.PI * radius
  const safeTotal = Math.max(1, total)
  const approvedLen = (approved / safeTotal) * circ
  const reviewLen = (review / safeTotal) * circ
  const rejectedLen = (rejected / safeTotal) * circ
  const approvedPct = total > 0 ? Math.round((approved / total) * 100) : 0

  return (
    <div className="flex items-center gap-5">
      <div className="relative h-24 w-24 shrink-0">
        <svg viewBox="0 0 96 96" className="h-24 w-24 -rotate-90">
          <circle cx="48" cy="48" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="10" />
          {total > 0 && (
            <>
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke="#16A34A"
                strokeWidth="10"
                strokeDasharray={`${approvedLen} ${circ}`}
                strokeDashoffset={0}
              />
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke="#D97706"
                strokeWidth="10"
                strokeDasharray={`${reviewLen} ${circ}`}
                strokeDashoffset={-approvedLen}
              />
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke="#DC2626"
                strokeWidth="10"
                strokeDasharray={`${rejectedLen} ${circ}`}
                strokeDashoffset={-(approvedLen + reviewLen)}
              />
            </>
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold text-[#0F172A] tabular-nums">{approvedPct}%</span>
          <span className="text-[10px] text-[#64748B]">Verified</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 flex-1 text-xs">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[#64748B]">
            <span className="h-2 w-2 rounded-full bg-[#16A34A]" /> Approved
          </span>
          <span className="font-semibold text-[#0F172A] tabular-nums">{approved}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[#64748B]">
            <span className="h-2 w-2 rounded-full bg-[#D97706]" /> Under Review
          </span>
          <span className="font-semibold text-[#0F172A] tabular-nums">{review}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[#64748B]">
            <span className="h-2 w-2 rounded-full bg-[#DC2626]" /> Rejected
          </span>
          <span className="font-semibold text-[#0F172A] tabular-nums">{rejected}</span>
        </div>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { activeOrg, organizations } = useAuth()
  const navigate = useNavigate()

  const appsQuery = useQuery({
    queryKey: ['applications', activeOrg?.id],
    queryFn: () => api.listApplications(activeOrg?.id),
  })

  const grantsQuery = useQuery({
    queryKey: ['grants', 'active'],
    queryFn: () => api.listGrants({ status: 'active' }),
  })

  const docsQuery = useQuery({
    queryKey: ['documents'],
    queryFn: () => api.listDocuments(false),
  })

  const notifsQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.listNotifications(),
  })

  const applications = appsQuery.data || []
  const grants = grantsQuery.data?.items || []
  const documents = docsQuery.data || []
  const notifications = notifsQuery.data || []

  const totalApps = applications.length
  const inProgressCount = applications.filter((a) =>
    ['draft', 'in_progress', 'incomplete', 'needs_review'].includes(a.status)
  ).length
  const missingDocsCount = applications.reduce((acc, a) => acc + (a.missing_mandatory_count || 0), 0)
  const readyCount = applications.filter((a) =>
    ['ready_for_submission', 'submitted'].includes(a.status)
  ).length

  const totalDocs = documents.length
  const approvedDocs = documents.filter((d) => d.status === 'approved').length
  const reviewDocs = documents.filter((d) => d.status === 'under_review').length
  const rejectedDocs = documents.filter((d) => d.status === 'rejected').length

  return (
    <AppLayout
      title="Overview"
      subtitle={
        activeOrg
          ? `Active workspace: ${activeOrg.name}`
          : 'Create an organization to start preparing applications'
      }
      actions={
        <Button asChild variant="accent" size="sm">
          <Link to="/applications/new">
            <PlusCircle className="h-4 w-4" />
            New Application
          </Link>
        </Button>
      }
    >
      {organizations.length === 0 && (
        <Card className="mb-6 border-[#4F46E5]/30 bg-[#4F46E5]/[0.04] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#172554]">Set up your organization profile</h2>
            <p className="text-xs text-[#64748B]">
              Register your nonprofit, charity, or community organization to unlock personalized grant checklists.
            </p>
          </div>
          <Button asChild variant="default" size="sm">
            <Link to="/organization-setup">Set Up Organization</Link>
          </Button>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Total Applications</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[#172554]/5 text-[#172554]">
              <ClipboardList className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] tabular-nums">{totalApps}</p>
          <p className="mt-1 text-xs text-[#64748B]">Tracked across active grants</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>In Progress</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[#D97706]/10 text-[#D97706]">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] tabular-nums">{inProgressCount}</p>
          <p className="mt-1 text-xs text-[#64748B]">Pending analysis or attachments</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Missing Documents</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[#DC2626]/10 text-[#DC2626]">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#DC2626] tabular-nums">{missingDocsCount}</p>
          <p className="mt-1 text-xs text-[#64748B]">Mandatory checklist gaps</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Ready for Submission</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[#16A34A]/10 text-[#16A34A]">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#16A34A] tabular-nums">{readyCount}</p>
          <p className="mt-1 text-xs text-[#64748B]">100% verified compliance</p>
        </Card>
      </div>

      {/* Charts + Quick Actions */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Application Readiness Progress</h2>
              <p className="text-xs text-[#64748B]">Mandatory requirement completion per application</p>
            </div>
            <Badge variant="muted">Live DB Metrics</Badge>
          </div>
          {appsQuery.isLoading ? (
            <div className="mt-6"><LoadingState message="Loading progress..." /></div>
          ) : applications.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                title="No applications yet"
                description="Launch your first grant application to view real-time compliance progress."
                actionLabel="Create Application"
                onAction={() => navigate('/applications/new')}
              />
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {applications.slice(0, 5).map((app) => (
                <div key={app.id} className="rounded-[10px] border border-[#E2E8F0] p-3.5 hover:border-[#CBD5E1] transition-colors">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <div className="min-w-0 pr-3">
                      <Link to={`/applications/${app.id}`} className="font-semibold text-[#0F172A] hover:text-[#4F46E5] truncate block">
                        {app.title}
                      </Link>
                      <span className="text-[11px] text-[#64748B]">
                        {app.grant_title} • Step {app.current_step}/7
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {app.is_demo && <Badge variant="muted">Demo Data</Badge>}
                      <span className="text-sm font-bold text-[#172554] tabular-nums">
                        {Math.round(app.readiness_score)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        app.readiness_score >= 100
                          ? 'bg-[#16A34A]'
                          : app.readiness_score >= 50
                          ? 'bg-[#4F46E5]'
                          : 'bg-[#D97706]'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, app.readiness_score))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5 p-6 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">Document Completion Overview</h2>
                <p className="text-xs text-[#64748B]">Verification status across {totalDocs} private file(s)</p>
              </div>
            </div>
            <DocumentRing
              approved={approvedDocs}
              review={reviewDocs}
              rejected={rejectedDocs}
              total={totalDocs}
            />
          </div>

          <div className="border-t border-[#E2E8F0] pt-5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Quick Actions
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Button asChild variant="outline" size="sm" className="justify-start h-9">
                <Link to="/applications/new">
                  <PlusCircle className="h-3.5 w-3.5 text-[#4F46E5]" />
                  New Application
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="justify-start h-9">
                <Link to="/grants">
                  <FileText className="h-3.5 w-3.5 text-[#172554]" />
                  Browse Grants
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="justify-start h-9">
                <Link to="/documents">
                  <FolderUp className="h-3.5 w-3.5 text-[#16A34A]" />
                  Upload Document
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="justify-start h-9">
                <Link to="/assistant">
                  <MessageSquareText className="h-3.5 w-3.5 text-[#4F46E5]" />
                  Ask AI Assistant
                </Link>
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Recent Applications & Upcoming Deadlines */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Recent Applications</h2>
            <Link to="/applications" className="text-xs font-medium text-[#4F46E5] hover:underline">
              View all
            </Link>
          </div>
          {appsQuery.error ? (
            <div className="p-4"><ErrorState message={appsQuery.error.message} onRetry={() => appsQuery.refetch()} /></div>
          ) : applications.length === 0 ? (
            <div className="p-6 text-sm text-[#64748B]">No applications started yet.</div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {applications.slice(0, 5).map((app) => (
                <div key={app.id} className="flex items-center justify-between px-6 py-3.5 hover:bg-[#F8FAFC] transition-colors">
                  <div className="min-w-0 pr-4">
                    <Link to={`/applications/${app.id}`} className="text-sm font-medium text-[#0F172A] hover:text-[#4F46E5] block truncate">
                      {app.title}
                    </Link>
                    <p className="text-xs text-[#64748B] truncate">
                      {app.grant_title || 'Grant'} • Updated {formatDate(app.updated_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusBadge status={app.status} />
                    <Link to={`/applications/${app.id}`} className="text-[#64748B] hover:text-[#0F172A]">
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="lg:col-span-5 space-y-6">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">Upcoming Grant Deadlines</h2>
              <Calendar className="h-4 w-4 text-[#64748B]" />
            </div>
            <div className="divide-y divide-[#E2E8F0]">
              {grants.slice(0, 4).map((g) => (
                <Link key={g.id} to={`/grants/${g.id}`} className="block px-6 py-3.5 hover:bg-[#F8FAFC] transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#0F172A] truncate">{g.title}</p>
                    {g.is_demo && <Badge variant="muted">Demo Data</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                    Due {formatDate(g.application_deadline)} • {formatCurrency(g.min_funding)}–{formatCurrency(g.max_funding)}
                  </p>
                </Link>
              ))}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">Recent Activity</h2>
              <Link to="/notifications" className="text-xs font-medium text-[#4F46E5] hover:underline">
                Notifications
              </Link>
            </div>
            {notifications.length === 0 ? (
              <p className="p-6 text-xs text-[#64748B]">No recent compliance alerts.</p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {notifications.slice(0, 3).map((n) => (
                  <div key={n.id} className="px-6 py-3">
                    <p className="text-xs font-medium text-[#0F172A]">{n.title}</p>
                    <p className="text-xs text-[#64748B]">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppLayout>
  )
}
