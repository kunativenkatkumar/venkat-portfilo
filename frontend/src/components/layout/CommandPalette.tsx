import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Bell,
  BookOpen,
  ClipboardList,
  FolderOpen,
  LayoutDashboard,
  MessageSquareText,
  PlusCircle,
  Search,
  Settings,
  Shield,
  Users,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'

interface CommandAction {
  id: string
  label: string
  group: string
  to: string
  icon: React.ComponentType<{ className?: string }>
  adminOnly?: boolean
}

const COMMANDS: CommandAction[] = [
  { id: 'dash', label: 'Overview Dashboard', group: 'Workspace', to: '/dashboard', icon: LayoutDashboard },
  { id: 'new-app', label: 'Create New Application', group: 'Quick Action', to: '/applications/new', icon: PlusCircle },
  { id: 'apps', label: 'My Applications', group: 'Workspace', to: '/applications', icon: ClipboardList },
  { id: 'grants', label: 'Grant Explorer', group: 'Workspace', to: '/grants', icon: BookOpen },
  { id: 'docs', label: 'Document Center', group: 'Workspace', to: '/documents', icon: FolderOpen },
  { id: 'ai', label: 'AI Compliance Assistant', group: 'Workspace', to: '/assistant', icon: MessageSquareText },
  { id: 'notifs', label: 'Notifications', group: 'Workspace', to: '/notifications', icon: Bell },
  { id: 'team', label: 'Team Management', group: 'Settings', to: '/team', icon: Users },
  { id: 'org', label: 'Organization Settings', group: 'Settings', to: '/settings/organization', icon: Settings },
  { id: 'admin', label: 'Admin Governance Console', group: 'Administration', to: '/admin', icon: Shield, adminOnly: true },
  { id: 'admin-rules', label: 'Rule Approvals & Conditions', group: 'Administration', to: '/admin/requirements', icon: Shield, adminOnly: true },
]

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const isAdmin = user?.role === 'super_admin' || user?.role === 'grant_reviewer'

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return COMMANDS.filter((item) => {
      if (item.adminOnly && !isAdmin) return false
      if (!q) return true
      return item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
    })
  }, [query, isAdmin])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0F172A]/45 px-4 pt-20 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-[14px] border border-[#E2E8F0] bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.25)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-4 py-3">
          <Search className="h-4 w-4 text-[#64748B]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              if (e.key === 'Enter' && filtered[0]) {
                navigate(filtered[0].to)
                onClose()
              }
            }}
            placeholder="Jump to workspace page, grant explorer, or action..."
            className="w-full bg-transparent text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <kbd className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">No matching navigation actions.</p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigate(item.to)
                    onClose()
                  }}
                  className="flex w-full items-center justify-between rounded-[10px] px-3 py-2.5 text-left text-sm text-[#0F172A] hover:bg-[#F8FAFC] transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-7 w-7 items-center justify-center rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] group-hover:border-[#4F46E5]/30 group-hover:text-[#4F46E5]">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{item.label}</p>
                      <p className="text-[11px] text-[#64748B]">{item.group}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-[#94A3B8] opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
