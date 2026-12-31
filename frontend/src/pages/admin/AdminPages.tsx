import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Plus,
  Users,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, SelectInput, Textarea } from '@/components/ui/input'
import { ErrorState, LoadingState, StatusBadge } from '@/components/ui/state-blocks'
import { api } from '@/lib/api'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils'

export function AdminDashboardPage() {
  const query = useQuery({ queryKey: ['admin-overview'], queryFn: api.adminOverview })

  if (query.isLoading) return <AppLayout title="Admin Overview"><LoadingState /></AppLayout>
  if (query.error || !query.data) return <AppLayout title="Admin Overview"><ErrorState message={query.error?.message || 'Access denied'} /></AppLayout>

  const stats = query.data
  const cards = [
    { label: 'Users', value: stats.users_count, icon: Users, to: '/admin/users' },
    { label: 'Organizations', value: stats.organizations_count, icon: Building2, to: '/admin/organizations' },
    { label: 'Grant Programs', value: stats.grants_count, icon: BookOpen, to: '/admin/grants' },
    { label: 'Applications', value: stats.applications_count, icon: ClipboardList, to: '/admin/review' },
  ]

  return (
    <AppLayout title="Administration Overview" subtitle="Platform governance, rule approval, and agent monitoring">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        {cards.map((c) => {
          const Icon = c.icon
          return (
            <Link key={c.label} to={c.to}>
              <Card className="p-5 hover:border-[#4F46E5] transition-colors">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span>{c.label}</span>
                  <Icon className="h-4 w-4 text-[#172554]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">{c.value}</p>
              </Card>
            </Link>
          )
        })}
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs text-[#64748B]">Pending Guideline Approvals</p>
          <p className="mt-2 text-2xl font-bold text-[#D97706] tabular-nums">
            {stats.pending_guidelines_count}
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/admin/guidelines">Review Guidelines</Link>
          </Button>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-[#64748B]">Pending AI-Proposed Rules</p>
          <p className="mt-2 text-2xl font-bold text-[#D97706] tabular-nums">
            {stats.pending_requirements_count}
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/admin/requirements">Approve Rules</Link>
          </Button>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-[#64748B]">Failed Agent Jobs</p>
          <p className="mt-2 text-2xl font-bold text-[#DC2626] tabular-nums">
            {stats.failed_agent_runs_count}
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/admin/agents">Inspect Runs</Link>
          </Button>
        </Card>
      </div>
    </AppLayout>
  )
}

export function AdminUsersPage() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['admin-users'], queryFn: api.adminUsers })
  const updateMut = useMutation({
    mutationFn: ({ id, role, is_active }: { id: string; role: string; is_active?: boolean }) =>
      api.adminUpdateUser(id, { role, is_active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  })

  if (query.isLoading) return <AppLayout title="User Management"><LoadingState /></AppLayout>
  if (query.error) return <AppLayout title="User Management"><ErrorState message={query.error.message} /></AppLayout>

  return (
    <AppLayout title="User Management" subtitle="Manage platform accounts and RBAC roles">
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
            <tr>
              <th className="px-5 py-3">User</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3">Role</th>
              <th className="px-5 py-3">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(query.data || []).map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3.5">
                  <p className="font-medium text-[#0F172A]">{u.full_name}</p>
                  <p className="text-xs text-[#64748B]">{u.email}</p>
                </td>
                <td className="px-5 py-3.5">
                  <Badge variant={u.is_active ? 'success' : 'danger'}>
                    {u.is_active ? 'Active' : 'Suspended'}
                  </Badge>
                </td>
                <td className="px-5 py-3.5">
                  <SelectInput
                    value={u.role}
                    onChange={(e) =>
                      updateMut.mutate({ id: u.id, role: e.target.value, is_active: u.is_active })
                    }
                    className="h-8 w-44 text-xs"
                  >
                    <option value="super_admin">Super Admin</option>
                    <option value="grant_reviewer">Grant Reviewer</option>
                    <option value="organization_admin">Organization Admin</option>
                    <option value="application_manager">Application Manager</option>
                    <option value="team_member">Team Member</option>
                  </SelectInput>
                </td>
                <td className="px-5 py-3.5 text-xs text-[#64748B]">{formatDate(u.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppLayout>
  )
}

export function AdminOrganizationsPage() {
  const query = useQuery({ queryKey: ['admin-orgs'], queryFn: api.adminOrganizations })

  if (query.isLoading) return <AppLayout title="Organization Management"><LoadingState /></AppLayout>
  if (query.error) return <AppLayout title="Organization Management"><ErrorState message={query.error.message} /></AppLayout>

  return (
    <AppLayout title="Organization Management" subtitle="All registered tenant organizations">
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
            <tr>
              <th className="px-5 py-3">Organization</th>
              <th className="px-5 py-3">Type</th>
              <th className="px-5 py-3">Registration #</th>
              <th className="px-5 py-3">Country</th>
              <th className="px-5 py-3">Members</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(query.data || []).map((org) => (
              <tr key={org.id}>
                <td className="px-5 py-3.5">
                  <p className="font-medium text-[#0F172A]">{org.name}</p>
                  <p className="text-xs text-[#64748B]">{org.email}</p>
                </td>
                <td className="px-5 py-3.5 text-xs">{org.organization_type}</td>
                <td className="px-5 py-3.5 text-xs font-mono">{org.registration_number}</td>
                <td className="px-5 py-3.5 text-xs">{org.country}</td>
                <td className="px-5 py-3.5 text-xs tabular-nums">{org.members.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppLayout>
  )
}

export function AdminGrantsPage() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['admin-grants'], queryFn: () => api.listGrants({}) })
  const [title, setTitle] = useState('')
  const [funder, setFunder] = useState('')
  const [description, setDescription] = useState('')
  const [minFunding, setMinFunding] = useState(5000)
  const [maxFunding, setMaxFunding] = useState(50000)
  const [categories, setCategories] = useState('Community Infrastructure, Youth Education')
  const [regions, setRegions] = useState('United States, Canada')
  const [statusVal, setStatusVal] = useState('active')
  const [formErr, setFormErr] = useState<string | null>(null)

  const createMut = useMutation({
    mutationFn: () =>
      api.createGrant({
        title,
        funding_organization: funder,
        description,
        funding_amount: maxFunding * 10,
        min_funding: minFunding,
        max_funding: maxFunding,
        geographic_restrictions: regions.split(',').map((s) => s.trim()).filter(Boolean),
        project_categories: categories.split(',').map((s) => s.trim()).filter(Boolean),
        status: statusVal,
        eligibility_criteria: { requires_registration: true },
      }),
    onSuccess: () => {
      setTitle('')
      setFunder('')
      setDescription('')
      setFormErr(null)
      qc.invalidateQueries({ queryKey: ['admin-grants'] })
      qc.invalidateQueries({ queryKey: ['grants'] })
    },
    onError: (err) => setFormErr(err instanceof Error ? err.message : 'Failed to create grant'),
  })

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.updateGrant(id, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-grants'] }),
  })

  return (
    <AppLayout title="Grant Management" subtitle="Create grant programs and manage publication lifecycle">
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5 p-6 h-fit space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A]">Create Grant Program</h2>
          {formErr && (
            <div className="rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-2.5 text-xs text-[#DC2626]">
              {formErr}
            </div>
          )}
          <div>
            <Label>Grant Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label>Funding Organization</Label>
            <Input value={funder} onChange={(e) => setFunder(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Min Funding ($)</Label>
              <Input type="number" value={minFunding} onChange={(e) => setMinFunding(Number(e.target.value))} className="mt-1" />
            </div>
            <div>
              <Label>Max Funding ($)</Label>
              <Input type="number" value={maxFunding} onChange={(e) => setMaxFunding(Number(e.target.value))} className="mt-1" />
            </div>
          </div>
          <div>
            <Label>Categories (comma separated)</Label>
            <Input value={categories} onChange={(e) => setCategories(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label>Geographic Restrictions (comma separated)</Label>
            <Input value={regions} onChange={(e) => setRegions(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label>Status</Label>
            <SelectInput value={statusVal} onChange={(e) => setStatusVal(e.target.value)} className="mt-1">
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="closed">Closed</option>
              <option value="archived">Archived</option>
            </SelectInput>
          </div>
          <Button
            variant="accent"
            className="w-full"
            disabled={!title || !funder || description.length < 10 || createMut.isPending}
            onClick={() => createMut.mutate()}
          >
            {createMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Create Grant Program
          </Button>
        </Card>

        <Card className="lg:col-span-7 overflow-hidden h-fit">
          <div className="border-b border-[#E2E8F0] px-6 py-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Grant Catalog ({query.data?.items.length || 0})
            </h2>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {(query.data?.items || []).map((g) => (
              <div key={g.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Link to={`/grants/${g.id}`} className="text-sm font-semibold text-[#0F172A] hover:text-[#4F46E5]">
                      {g.title}
                    </Link>
                    {g.is_demo && <Badge variant="muted">Demo Data</Badge>}
                  </div>
                  <p className="text-xs text-[#64748B]">
                    {g.funding_organization} • {formatCurrency(g.min_funding)}–{formatCurrency(g.max_funding)}
                  </p>
                </div>
                <SelectInput
                  value={g.status}
                  onChange={(e) => statusMut.mutate({ id: g.id, status: e.target.value })}
                  className="h-8 w-32 text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="closed">Closed</option>
                  <option value="archived">Archived</option>
                </SelectInput>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppLayout>
  )
}

export function AdminGuidelinesPage() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['admin-guidelines'], queryFn: api.adminGuidelines })
  const approveMut = useMutation({
    mutationFn: (id: string) => api.approveGuideline(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-guidelines'] }),
  })

  if (query.isLoading) return <AppLayout title="Guideline Management"><LoadingState /></AppLayout>
  if (query.error) return <AppLayout title="Guideline Management"><ErrorState message={query.error.message} /></AppLayout>

  return (
    <AppLayout title="Guideline Version Management" subtitle="Preserve historical guideline versions and approve RAG indices">
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
            <tr>
              <th className="px-5 py-3">Guideline</th>
              <th className="px-5 py-3">Version</th>
              <th className="px-5 py-3">RAG Status</th>
              <th className="px-5 py-3">Approval</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(query.data || []).map((g) => (
              <tr key={g.id}>
                <td className="px-5 py-3.5">
                  <p className="font-medium text-[#0F172A]">{g.title}</p>
                  <p className="text-xs text-[#64748B]">
                    {g.file_name} • {g.page_count} page(s) • Uploaded {formatDateTime(g.upload_date)}
                  </p>
                </td>
                <td className="px-5 py-3.5 font-mono text-xs">v{g.version}</td>
                <td className="px-5 py-3.5"><StatusBadge status={g.processing_status} /></td>
                <td className="px-5 py-3.5"><StatusBadge status={g.approval_status} /></td>
                <td className="px-5 py-3.5 text-right">
                  {g.approval_status !== 'approved' && (
                    <Button variant="outline" size="sm" onClick={() => approveMut.mutate(g.id)}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                      Approve
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppLayout>
  )
}
