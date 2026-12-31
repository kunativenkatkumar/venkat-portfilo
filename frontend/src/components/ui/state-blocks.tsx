import React from 'react'
import { AlertCircle, CheckCircle2, Clock, FileQuestion, ShieldAlert, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { humanizeSlug } from '@/lib/utils'

export function LoadingState({ message = 'Loading workspace data...' }: { message?: string }) {
  return (
    <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-4 w-44 animate-pulse rounded-[6px] bg-[#E2E8F0]" />
          <div className="h-3 w-64 animate-pulse rounded-[6px] bg-[#F1F5F9]" />
        </div>
        <div className="h-7 w-20 animate-pulse rounded-full bg-[#F1F5F9]" />
      </div>
      <div className="space-y-2.5 pt-2">
        <div className="h-12 w-full animate-pulse rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]" />
        <div className="h-12 w-full animate-pulse rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]" />
        <div className="h-12 w-5/6 animate-pulse rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]" />
      </div>
      <p className="text-xs text-[#64748B]">{message}</p>
    </div>
  )
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[12px] border border-[#DC2626]/20 bg-white px-6 py-12 text-center shadow-subtle">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DC2626]/10 text-[#DC2626]">
        <AlertCircle className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#64748B]">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function EmptyState({
  icon: Icon = FileQuestion,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ComponentType<{ className?: string }>
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-[#0F172A]">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-[#64748B]">{description}</p>
      {actionLabel && onAction && (
        <Button variant="accent" size="sm" className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const norm = status.toLowerCase()
  if (
    [
      'approved',
      'ready_for_submission',
      'submitted',
      'eligible',
      'indexed',
      'completed',
      'active',
      'applicable',
      'passed',
    ].includes(norm)
  ) {
    return (
      <Badge variant="success">
        <CheckCircle2 className="h-3 w-3" />
        {humanizeSlug(status)}
      </Badge>
    )
  }
  if (
    [
      'under_review',
      'needs_review',
      'needs_clarification',
      'in_progress',
      'pending',
      'processing',
      'waiting_human_review',
      'conditional',
      'uploaded',
    ].includes(norm)
  ) {
    return (
      <Badge variant="warning">
        <Clock className="h-3 w-3" />
        {humanizeSlug(status)}
      </Badge>
    )
  }
  if (['missing', 'rejected', 'ineligible', 'failed', 'incomplete', 'closed'].includes(norm)) {
    return (
      <Badge variant="danger">
        {norm === 'missing' ? (
          <ShieldAlert className="h-3 w-3" />
        ) : (
          <XCircle className="h-3 w-3" />
        )}
        {humanizeSlug(status)}
      </Badge>
    )
  }
  return <Badge variant="muted">{humanizeSlug(status)}</Badge>
}
