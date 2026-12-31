import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Bell,
  BookOpen,
  Building2,
  ClipboardList,
  Command,
  FileCheck2,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  PlusCircle,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'
import { CommandPalette } from '@/components/layout/CommandPalette'
import { Badge } from '@/components/ui/badge'
import { SelectInput } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/applications', label: 'My Applications', icon: ClipboardList },
  { to: '/applications/new', label: 'Create Application', icon: PlusCircle },
  { to: '/grants', label: 'Grant Explorer', icon: BookOpen },
  { to: '/documents', label: 'Document Center', icon: FolderOpen },
  { to: '/assistant', label: 'AI Assistant', icon: MessageSquareText },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/team', label: 'Team', icon: Users },
  { to: '/settings/profile', label: 'Settings', icon: Settings },
]

const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Admin Overview', icon: Shield },
  { to: '/admin/grants', label: 'Grant Management', icon: BookOpen },
  { to: '/admin/guidelines', label: 'Guideline Versions', icon: FileCheck2 },
  { to: '/admin/requirements', label: 'Rule Approvals', icon: ShieldCheck },
  { to: '/admin/agents', label: 'Agent Monitoring', icon: MessageSquareText },
  { to: '/admin/review', label: 'Application Review', icon: ClipboardList },
  { to: '/admin/users', label: 'User Management', icon: Users },
  { to: '/admin/organizations', label: 'Organizations', icon: Building2 },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: FolderOpen },
  { to: '/admin/settings', label: 'System Settings', icon: Settings },
]

function getInitials(name?: string | null): string {
  if (!name) return 'GR'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function AppLayout({
  children,
  title,
  subtitle,
  actions,
}: {
  children: React.ReactNode
  title?: string
  subtitle?: string
  actions?: React.ReactNode
}) {
  const { user, organizations, activeOrg, setActiveOrgId, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)

  const notifsQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.listNotifications(),
    enabled: Boolean(user),
    staleTime: 30_000,
  })
  const unreadCount = (notifsQuery.data || []).filter((n) => !n.is_read).length

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const isAdmin = user?.role === 'super_admin' || user?.role === 'grant_reviewer'
  const isAdminRoute = location.pathname.startsWith('/admin')

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-[#E2E8F0]">
      <div className="p-4 space-y-5 overflow-y-auto">
        <Link to="/dashboard" className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#172554] text-white shadow-subtle">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#172554]">GrantReady AI</span>
          </div>
        </Link>

        {organizations.length > 0 && (
          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
            <p className="mb-1.5 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Organization
            </p>
            <SelectInput
              aria-label="Active Organization"
              value={activeOrg?.id || ''}
              onChange={(e) => setActiveOrgId(e.target.value)}
              className="h-8 text-xs bg-white"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </SelectInput>
          </div>
        )}

        <nav className="space-y-0.5">
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Workspace
          </p>
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon
            const active =
              location.pathname === item.to ||
              (item.to !== '/dashboard' &&
                item.to !== '/applications/new' &&
                location.pathname.startsWith(item.to) &&
                !(item.to === '/applications' && location.pathname === '/applications/new'))
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between rounded-[10px] px-3 py-2 text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#4F46E5]/10 text-[#4F46E5]'
                    : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.to === '/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-[#4F46E5] px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>

        {isAdmin && (
          <nav className="space-y-0.5 border-t border-[#E2E8F0] pt-4">
            <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              Administration
            </p>
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const active = location.pathname === item.to
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-[#172554] text-white'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              )
            })}
          </nav>
        )}
      </div>

      <div className="border-t border-[#E2E8F0] p-4 bg-[#F8FAFC]/60">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#172554] text-[11px] font-semibold text-white">
              {getInitials(user?.full_name)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#0F172A]">{user?.full_name}</p>
              <p className="truncate text-[11px] text-[#64748B]">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="rounded-[8px] p-1.5 text-[#64748B] hover:bg-white hover:text-[#DC2626] transition-colors"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2.5 flex items-center gap-1.5">
          <Badge variant={isAdminRoute ? 'navy' : 'accent'} className="text-[10px]">
            {user?.role.replace(/_/g, ' ')}
          </Badge>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen flex bg-[#F8FAFC]">
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />

      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <div className="relative w-72 max-w-full bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-[10px] p-1.5 text-[#64748B]"
            >
              <X className="h-5 w-5" />
            </button>
            {navContent}
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white/90 px-4 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-[10px] border border-[#E2E8F0] p-2 text-[#64748B] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              {title && (
                <h1 className="truncate text-base sm:text-lg font-semibold tracking-tight text-[#0F172A]">
                  {title}
                </h1>
              )}
              {subtitle && <p className="truncate text-xs text-[#64748B]">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden md:inline-flex items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F172A] transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Quick jump</span>
              <span className="inline-flex items-center gap-0.5 rounded-[5px] border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-medium">
                <Command className="h-2.5 w-2.5" />K
              </span>
            </button>
            {actions}
            <Link
              to="/settings/organization"
              className="hidden xl:inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A] transition-colors"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span className="max-w-[140px] truncate">{activeOrg?.name || 'Setup Org'}</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  )
}
