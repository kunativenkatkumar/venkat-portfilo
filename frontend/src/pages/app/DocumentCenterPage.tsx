import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FileUp,
  FolderOpen,
  History,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, SelectInput } from '@/components/ui/input'
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@/components/ui/state-blocks'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { formatBytes, formatDateTime } from '@/lib/utils'
import type { UploadedDocument } from '@/types/api'

export function DocumentCenterPage() {
  const { activeOrg } = useAuth()
  const qc = useQueryClient()
  const [showHistory, setShowHistory] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [selectedAppId, setSelectedAppId] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [previewDoc, setPreviewDoc] = useState<UploadedDocument | null>(null)

  const appsQuery = useQuery({
    queryKey: ['applications', activeOrg?.id],
    queryFn: () => api.listApplications(activeOrg?.id),
  })

  const docsQuery = useQuery({
    queryKey: ['documents', showHistory],
    queryFn: () => api.listDocuments(showHistory),
  })

  const apps = appsQuery.data || []
  const docs = docsQuery.data || []
  const targetAppId = selectedAppId || apps[0]?.id || ''

  const filteredDocs = docs.filter((d) => {
    if (statusFilter !== 'all' && d.status !== statusFilter) return false
    if (search.trim()) {
      const q = search.toLowerCase()
      return (
        d.file_name.toLowerCase().includes(q) ||
        (d.predicted_category || '').toLowerCase().includes(q)
      )
    }
    return true
  })

  const handleUpload = async (file: File) => {
    if (!targetAppId) {
      setUploadError('Create or select an application first before uploading documents.')
      return
    }
    setUploadError(null)
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      await api.uploadApplicationDocument(targetAppId, fd)
      qc.invalidateQueries({ queryKey: ['documents'] })
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const verifyMutation = useMutation({
    mutationFn: (docId: string) => api.verifyDocument(docId),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['documents'] })
      if (previewDoc?.id === updated.id) setPreviewDoc(updated)
    },
  })

  const reviewMutation = useMutation({
    mutationFn: ({ docId, decision }: { docId: string; decision: 'approved' | 'rejected' }) =>
      api.reviewDocument(docId, decision, `Document ${decision} via Document Center`),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['documents'] })
      if (previewDoc?.id === updated.id) setPreviewDoc(updated)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (docId: string) => api.deleteDocument(docId),
    onSuccess: () => {
      setPreviewDoc(null)
      qc.invalidateQueries({ queryKey: ['documents'] })
    },
  })

  const handleDownload = async (docId: string) => {
    const res = await api.getSignedDownloadUrl(docId)
    window.open(res.download_url, '_blank', 'noopener,noreferrer')
  }

  return (
    <AppLayout
      title="Document Center"
      subtitle="Upload, classify, preview, and manage supporting documents in private storage"
      actions={
        <Button variant="outline" size="sm" onClick={() => setShowHistory((v) => !v)}>
          <History className="h-3.5 w-3.5" />
          {showHistory ? 'Latest Versions Only' : 'Show Version History'}
        </Button>
      }
    >
      {/* Drag & Drop Upload Box */}
      <Card
        onDragOver={(e) => {
          e.preventDefault()
          setDragActive(true)
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragActive(false)
          const f = e.dataTransfer.files?.[0]
          if (f) handleUpload(f)
        }}
        className={`mb-6 border-2 border-dashed p-6 transition-colors ${
          dragActive ? 'border-[#4F46E5] bg-[#4F46E5]/5' : 'border-[#CBD5E1] bg-white'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#4F46E5]/10 text-[#4F46E5]">
              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileUp className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Drag and drop supporting documents here
              </h2>
              <p className="text-xs text-[#64748B]">
                Supported: PDF, DOCX, DOC, JPG, JPEG, PNG (max 25 MB, magic-byte verified)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {apps.length > 0 && (
              <div className="w-56">
                <Label className="sr-only">Target Application</Label>
                <SelectInput
                  value={targetAppId}
                  onChange={(e) => setSelectedAppId(e.target.value)}
                  className="h-9 text-xs"
                >
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </SelectInput>
              </div>
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] bg-[#172554] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A] transition-colors">
              <FileUp className="h-3.5 w-3.5" />
              <span>Select File</span>
              <Input
                type="file"
                accept=".pdf,.docx,.doc,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleUpload(f)
                }}
              />
            </label>
          </div>
        </div>
        {uploadError && <p className="mt-3 text-xs text-[#DC2626]">{uploadError}</p>}
      </Card>

      {/* Filter Bar */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'All'],
              ['under_review', 'Under Review'],
              ['approved', 'Approved'],
              ['rejected', 'Rejected'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === val
                  ? 'bg-[#172554] text-white'
                  : 'border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <Input
            placeholder="Filter documents..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 pl-9 text-xs"
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className={previewDoc ? 'lg:col-span-7' : 'lg:col-span-12'}>
          {docsQuery.isLoading ? (
            <LoadingState message="Loading documents..." />
          ) : docsQuery.error ? (
            <ErrorState message={docsQuery.error.message} onRetry={() => docsQuery.refetch()} />
          ) : filteredDocs.length === 0 ? (
            <EmptyState
              icon={FolderOpen}
              title="No matching documents"
              description="Upload supporting PDFs, Word documents, or scanned images to run automated verification."
            />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">File</th>
                    <th className="px-4 py-3">Classification</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredDocs.map((doc) => (
                    <tr
                      key={doc.id}
                      className={`hover:bg-[#F8FAFC] transition-colors ${
                        previewDoc?.id === doc.id ? 'bg-[#4F46E5]/[0.04]' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="flex items-center gap-2 text-left"
                        >
                          <FileText className="h-4 w-4 text-[#4F46E5] shrink-0" />
                          <div>
                            <p className="font-medium text-[#0F172A] hover:text-[#4F46E5]">{doc.file_name}</p>
                            <p className="text-xs text-[#64748B]">
                              v{doc.version} • {formatBytes(doc.file_size_bytes)}
                            </p>
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {doc.predicted_category ? (
                          <Badge variant="accent">
                            {doc.predicted_category} ({Math.round((doc.classification_confidence || 0) * 100)}%)
                          </Badge>
                        ) : (
                          <span className="text-[#64748B]">Pending</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5"><StatusBadge status={doc.status} /></td>
                      <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                        <Button variant="ghost" size="icon" onClick={() => setPreviewDoc(doc)} title="Inspect">
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDownload(doc.id)} title="Signed Download">
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => verifyMutation.mutate(doc.id)} title="Re-verify">
                          <RefreshCw className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => deleteMutation.mutate(doc.id)} title="Delete">
                          <Trash2 className="h-4 w-4 text-[#DC2626]" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        {previewDoc && (
          <Card className="lg:col-span-5 p-6 h-fit sticky top-20 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">{previewDoc.file_name}</h3>
                <p className="text-xs text-[#64748B]">
                  Uploaded {formatDateTime(previewDoc.created_at)} • v{previewDoc.version}
                </p>
              </div>
              <StatusBadge status={previewDoc.status} />
            </div>

            <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[#64748B]">Predicted Type</span>
                <span className="font-semibold text-[#0F172A]">{previewDoc.predicted_category || 'Unknown'}</span>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[#64748B]">Readability Score</span>
                  <span className="font-semibold text-[#0F172A] tabular-nums">
                    {previewDoc.readability_score ? `${Math.round(previewDoc.readability_score * 100)}%` : 'N/A'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                  <div
                    className="h-1.5 rounded-full bg-[#4F46E5]"
                    style={{ width: `${Math.round((previewDoc.readability_score || 0) * 100)}%` }}
                  />
                </div>
              </div>
              <p className="text-[#64748B] leading-relaxed">{previewDoc.verification_notes}</p>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#0F172A]">Extracted Text Preview</p>
              <pre className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#334155]">
                {previewDoc.extracted_text_preview || 'No preview text extracted.'}
              </pre>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E2E8F0]">
              <Button
                variant="outline"
                size="sm"
                onClick={() => reviewMutation.mutate({ docId: previewDoc.id, decision: 'approved' })}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                Approve Document
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => reviewMutation.mutate({ docId: previewDoc.id, decision: 'rejected' })}
              >
                Reject
              </Button>
            </div>
          </Card>
        )}
      </div>
    </AppLayout>
  )
}
