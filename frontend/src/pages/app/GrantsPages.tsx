import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Calendar,
  FileText,
  FileUp,
  Globe2,
  Loader2,
  PlusCircle,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, SelectInput } from '@/components/ui/input'
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/ui/state-blocks'
import { api } from '@/lib/api'
import { formatBytes, formatCurrency, formatDate } from '@/lib/utils'

export function GrantExplorerPage() {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('active')
  const [category, setCategory] = useState('')

  const grantsQuery = useQuery({
    queryKey: ['grants', statusFilter, search, category],
    queryFn: () =>
      api.listGrants({
        status: statusFilter || undefined,
        search: search || undefined,
        category: category || undefined,
      }),
  })

  const grants = grantsQuery.data?.items || []

  return (
    <AppLayout
      title="Grant Explorer"
      subtitle="Browse active grant opportunities, official guidelines, and eligibility rules"
    >
      <Card className="p-4 mb-6">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2 relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
            <Input
              placeholder="Search grant title, funder, or keywords..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <SelectInput value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="closed">Closed</option>
            <option value="archived">Archived</option>
          </SelectInput>
          <Input
            placeholder="Filter category (e.g. Youth)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
        </div>
      </Card>

      {grantsQuery.isLoading ? (
        <LoadingState message="Loading grant catalog..." />
      ) : grantsQuery.error ? (
        <ErrorState message={grantsQuery.error.message} onRetry={() => grantsQuery.refetch()} />
      ) : grants.length === 0 ? (
        <EmptyState
          title="No matching grants found"
          description="Try broadening your search filters or switching grant status."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {grants.map((grant) => (
            <Card key={grant.id} className="p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={grant.status} />
                    {grant.is_demo && <Badge variant="muted">Demo Data</Badge>}
                  </div>
                  <span className="text-xs font-medium text-[#64748B] tabular-nums">
                    {grant.guidelines.length} guideline(s)
                  </span>
                </div>
                <h2 className="mt-3 text-base font-semibold text-[#0F172A]">{grant.title}</h2>
                <p className="text-xs font-medium text-[#4F46E5]">{grant.funding_organization}</p>
                <p className="mt-2 text-sm text-[#64748B] line-clamp-3">{grant.description}</p>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                  <div>
                    <span className="text-[#64748B]">Award Range</span>
                    <p className="font-semibold text-[#0F172A] tabular-nums">
                      {formatCurrency(grant.min_funding)} – {formatCurrency(grant.max_funding)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Deadline</span>
                    <p className="font-semibold text-[#0F172A]">{formatDate(grant.application_deadline)}</p>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
                <Button asChild variant="outline" size="sm">
                  <Link to={`/grants/${grant.id}`}>View Details</Link>
                </Button>
                <Button asChild variant="accent" size="sm">
                  <Link to={`/applications/new?grantId=${grant.id}`}>
                    <PlusCircle className="h-3.5 w-3.5" />
                    Start Application
                  </Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </AppLayout>
  )
}

export function GrantDetailsPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [version, setVersion] = useState('')
  const [title, setTitle] = useState('Official Grant Guidelines')
  const [file, setFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const grantQuery = useQuery({
    queryKey: ['grant', id],
    queryFn: () => api.getGrant(id!),
    enabled: Boolean(id),
  })

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file || !id) throw new Error('Select a PDF or DOCX guideline file.')
      const fd = new FormData()
      fd.append('file', file)
      fd.append('title', title)
      if (version.trim()) fd.append('version', version.trim())
      return api.uploadGuideline(id, fd)
    },
    onSuccess: () => {
      setFile(null)
      setVersion('')
      setUploadError(null)
      qc.invalidateQueries({ queryKey: ['grant', id] })
    },
    onError: (err) => {
      setUploadError(err instanceof Error ? err.message : 'Guideline upload failed.')
    },
  })

  if (grantQuery.isLoading) return <AppLayout title="Grant Details"><LoadingState /></AppLayout>
  if (grantQuery.error || !grantQuery.data) {
    return (
      <AppLayout title="Grant Details">
        <ErrorState message={grantQuery.error?.message || 'Grant not found'} />
      </AppLayout>
    )
  }

  const grant = grantQuery.data

  return (
    <AppLayout
      title={grant.title}
      subtitle={grant.funding_organization}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/grants')}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>
          <Button asChild variant="accent" size="sm">
            <Link to={`/applications/new?grantId=${grant.id}`}>Start Application</Link>
          </Button>
        </div>
      }
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-6">
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={grant.status} />
              {grant.is_demo && <Badge variant="muted">Demo Data</Badge>}
              {grant.project_categories.map((cat) => (
                <Badge key={cat} variant="navy">{cat}</Badge>
              ))}
            </div>
            <p className="text-sm leading-relaxed text-[#0F172A]">{grant.description}</p>
            <div className="grid gap-4 sm:grid-cols-3 border-t border-[#E2E8F0] pt-4 text-xs">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#4F46E5]" />
                <div>
                  <p className="text-[#64748B]">Deadline</p>
                  <p className="font-semibold text-[#0F172A]">{formatDate(grant.application_deadline)}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                <div>
                  <p className="text-[#64748B]">Award Limits</p>
                  <p className="font-semibold text-[#0F172A] tabular-nums">
                    {formatCurrency(grant.min_funding)} – {formatCurrency(grant.max_funding)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-[#172554]" />
                <div>
                  <p className="text-[#64748B]">Eligible Regions</p>
                  <p className="font-semibold text-[#0F172A]">
                    {grant.geographic_restrictions.join(', ') || 'All Regions'}
                  </p>
                </div>
              </div>
            </div>
          </Card>

          {/* Guideline Versions */}
          <Card className="p-6">
            <h2 className="text-base font-semibold text-[#0F172A]">Official Guideline Versions</h2>
            <p className="text-xs text-[#64748B]">
              Historical versions are preserved with SHA-256 checksums and RAG indexing status.
            </p>
            <div className="mt-4 space-y-3">
              {grant.guidelines.length === 0 ? (
                <p className="text-sm text-[#64748B]">No guidelines uploaded yet.</p>
              ) : (
                grant.guidelines.map((g) => (
                  <div
                    key={g.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[10px] border border-[#E2E8F0] p-4"
                  >
                    <div className="flex items-start gap-3">
                      <FileText className="mt-0.5 h-4 w-4 text-[#4F46E5]" />
                      <div>
                        <p className="text-sm font-medium text-[#0F172A]">
                          {g.title} <span className="text-xs text-[#64748B]">(v{g.version})</span>
                        </p>
                        <p className="text-xs text-[#64748B]">
                          {g.file_name} • {formatBytes(g.file_size_bytes)} • {g.page_count} page(s) • Uploaded {formatDate(g.upload_date)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={g.processing_status} />
                      <StatusBadge status={g.approval_status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Requirements */}
          <Card className="p-6">
            <h2 className="text-base font-semibold text-[#0F172A]">
              Extracted &amp; Authoritative Requirements ({grant.requirements.length})
            </h2>
            <div className="mt-4 space-y-3">
              {grant.requirements.map((req) => (
                <div key={req.id} className="rounded-[10px] border border-[#E2E8F0] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#0F172A]">{req.name}</p>
                    <div className="flex items-center gap-2">
                      <Badge variant={req.origin === 'admin_authoritative' ? 'navy' : 'warning'}>
                        {req.origin === 'admin_authoritative' ? 'Verified Rule' : 'AI Proposal'}
                      </Badge>
                      <StatusBadge status={req.category} />
                      <StatusBadge status={req.approval_status} />
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-[#64748B]">{req.description}</p>
                  <p className="mt-2 text-[11px] font-medium text-[#4F46E5]">
                    Citation: {req.source_reference || 'Guideline'} (v{req.guideline_version})
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Upload Official Guideline Panel */}
        <div className="lg:col-span-4 space-y-6">
          <Card className="p-6">
            <h2 className="text-sm font-semibold text-[#0F172A]">Upload Official Guideline</h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Upload a PDF or DOCX guideline document to extract text, index chunks in ChromaDB, and detect conditional rules.
            </p>
            {uploadError && (
              <div className="mt-3 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-2.5 text-xs text-[#DC2626]">
                {uploadError}
              </div>
            )}
            <div className="mt-4 space-y-3">
              <div>
                <Label htmlFor="gl-title">Guideline Title</Label>
                <Input id="gl-title" value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="gl-ver">Version (Optional, e.g. 2.0)</Label>
                <Input id="gl-ver" placeholder="Auto-incremented if blank" value={version} onChange={(e) => setVersion(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="gl-file">Guideline File (PDF / DOCX)</Label>
                <Input
                  id="gl-file"
                  type="file"
                  accept=".pdf,.docx"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="mt-1"
                />
              </div>
              <Button
                variant="default"
                className="w-full"
                disabled={!file || uploadMutation.isPending}
                onClick={() => uploadMutation.mutate()}
              >
                {uploadMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                Upload &amp; Index Guideline
              </Button>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-semibold text-[#0F172A]">Need Clarity on Guidelines?</h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Ask the GrantReady AI Assistant questions scoped exclusively to this grant’s indexed guidelines.
            </p>
            <Button asChild variant="outline" className="mt-4 w-full">
              <Link to={`/assistant?grantId=${grant.id}`}>Ask Assistant About This Grant</Link>
            </Button>
          </Card>
        </div>
      </div>
    </AppLayout>
  )
}
