import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck, Loader2, Trash2, UserPlus } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, SelectInput, Textarea } from '@/components/ui/input'
import { EmptyState, LoadingState } from '@/components/ui/state-blocks'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'

export function NotificationsPage() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['notifications'], queryFn: api.listNotifications })

  const readOne = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })

  const readAll = useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })

  const items = query.data || []

  return (
    <AppLayout
      title="Notifications"
      subtitle="Compliance updates, agent completions, and document review alerts"
      actions={
        items.some((n) => !n.is_read) ? (
          <Button variant="outline" size="sm" onClick={() => readAll.mutate()}>
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        ) : undefined
      }
    >
      {query.isLoading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="You will see compliance check completions and document review updates here."
        />
      ) : (
        <Card className="divide-y divide-[#E2E8F0]">
          {items.map((n) => (
            <div
              key={n.id}
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 ${
                !n.is_read ? 'bg-[#4F46E5]/[0.03]' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-[#0F172A]">{n.title}</p>
                  {!n.is_read && <Badge variant="accent">Unread</Badge>}
                </div>
                <p className="text-sm text-[#64748B]">{n.message}</p>
                <p className="text-xs text-[#94A3B8]">{formatDateTime(n.created_at)}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.link && (
                  <Button asChild variant="outline" size="sm">
                    <Link to={n.link}>Inspect</Link>
                  </Button>
                )}
                {!n.is_read && (
                  <Button variant="ghost" size="sm" onClick={() => readOne.mutate(n.id)}>
                    Mark read
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}
    </AppLayout>
  )
}

export function TeamManagementPage() {
  const { activeOrg, refreshAuth } = useAuth()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('team_member')
  const [error, setError] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeOrg) return
    setError(null)
    setInviting(true)
    try {
      await api.inviteMember(activeOrg.id, { email, role })
      setEmail('')
      await refreshAuth()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add team member.')
    } finally {
      setInviting(false)
    }
  }

  const handleRoleChange = async (memberId: string, newRole: string) => {
    if (!activeOrg) return
    try {
      await api.updateMemberRole(activeOrg.id, memberId, newRole)
      await refreshAuth()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.')
    }
  }

  const handleRemove = async (memberId: string) => {
    if (!activeOrg) return
    try {
      await api.removeMember(activeOrg.id, memberId)
      await refreshAuth()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove member.')
    }
  }

  return (
    <AppLayout title="Team Management" subtitle={activeOrg ? `Members for ${activeOrg.name}` : 'Select an organization'}>
      {!activeOrg ? (
        <EmptyState
          title="No organization selected"
          description="Set up an organization first to invite team members."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-8 overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-6 py-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Organization Members ({activeOrg.members.length})
              </h2>
            </div>
            <div className="divide-y divide-[#E2E8F0]">
              {activeOrg.members.map((m) => (
                <div key={m.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4">
                  <div>
                    <p className="text-sm font-medium text-[#0F172A]">{m.user_name || m.user_email}</p>
                    <p className="text-xs text-[#64748B]">{m.user_email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <SelectInput
                      value={m.role}
                      onChange={(e) => handleRoleChange(m.id, e.target.value)}
                      className="h-8 w-44 text-xs"
                    >
                      <option value="organization_admin">Organization Admin</option>
                      <option value="application_manager">Application Manager</option>
                      <option value="team_member">Team Member</option>
                      <option value="grant_reviewer">Grant Reviewer</option>
                    </SelectInput>
                    <Button variant="ghost" size="icon" onClick={() => handleRemove(m.id)} title="Remove member">
                      <Trash2 className="h-4 w-4 text-[#DC2626]" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="lg:col-span-4 p-6 h-fit">
            <h2 className="text-sm font-semibold text-[#0F172A]">Add Registered Member</h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Add a colleague who already has a GrantReady AI account.
            </p>
            {error && (
              <div className="mt-3 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-2.5 text-xs text-[#DC2626]">
                {error}
              </div>
            )}
            <form onSubmit={handleInvite} className="mt-4 space-y-3">
              <div>
                <Label htmlFor="invite-email">Member Email</Label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="invite-role">Role</Label>
                <SelectInput
                  id="invite-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="mt-1"
                >
                  <option value="team_member">Team Member</option>
                  <option value="application_manager">Application Manager</option>
                  <option value="organization_admin">Organization Admin</option>
                  <option value="grant_reviewer">Grant Reviewer</option>
                </SelectInput>
              </div>
              <Button type="submit" variant="accent" className="w-full" disabled={inviting}>
                {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                Add Member
              </Button>
            </form>
          </Card>
        </div>
      )}
    </AppLayout>
  )
}

export function ProfileSettingsPage() {
  const { user, refreshAuth } = useAuth()
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [jobTitle, setJobTitle] = useState(user?.job_title || '')
  const [saved, setSaved] = useState(false)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    await api.updateMe({ full_name: fullName, phone, job_title: jobTitle })
    await refreshAuth()
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  return (
    <AppLayout title="Profile Settings" subtitle="Manage your personal details and account verification">
      <div className="max-w-2xl space-y-6">
        <div className="flex gap-2">
          <Button asChild variant="default" size="sm">
            <Link to="/settings/profile">Profile Settings</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/settings/organization">Organization Settings</Link>
          </Button>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <Label>Email</Label>
              <Input value={user?.email || ''} disabled className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="prof-name">Full Name</Label>
              <Input id="prof-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1.5" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="prof-phone">Phone</Label>
                <Input id="prof-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="prof-title">Job Title</Label>
                <Input id="prof-title" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className="mt-1.5" />
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              <div className="text-xs text-[#64748B]">
                Email status:{' '}
                <span className={user?.email_verified ? 'text-[#16A34A] font-medium' : 'text-[#D97706] font-medium'}>
                  {user?.email_verified ? 'Verified' : 'Pending verification'}
                </span>
              </div>
              <Button type="submit" variant="accent">
                {saved ? 'Saved' : 'Save Profile'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </AppLayout>
  )
}

export function OrganizationSettingsPage() {
  const { activeOrg, refreshAuth } = useAuth()
  const [name, setName] = useState(activeOrg?.name || '')
  const [reg, setReg] = useState(activeOrg?.registration_number || '')
  const [contact, setContact] = useState(activeOrg?.contact_person || '')
  const [email, setEmail] = useState(activeOrg?.email || '')
  const [phone, setPhone] = useState(activeOrg?.phone || '')
  const [address, setAddress] = useState(activeOrg?.address || '')
  const [country, setCountry] = useState(activeOrg?.country || '')
  const [website, setWebsite] = useState(activeOrg?.website || '')
  const [saved, setSaved] = useState(false)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeOrg) return
    await api.updateOrganization(activeOrg.id, {
      name,
      registration_number: reg,
      contact_person: contact,
      email,
      phone,
      address,
      country,
      website: website || null,
    })
    await refreshAuth()
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  return (
    <AppLayout title="Organization Settings" subtitle="Update legal registration and contact information">
      <div className="max-w-2xl space-y-6">
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/settings/profile">Profile Settings</Link>
          </Button>
          <Button asChild variant="default" size="sm">
            <Link to="/settings/organization">Organization Settings</Link>
          </Button>
        </div>

        {!activeOrg ? (
          <EmptyState
            title="No organization configured"
            description="Create an organization profile first."
          />
        ) : (
          <Card className="p-6">
            <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label>Organization Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Registration Number</Label>
                <Input value={reg} onChange={(e) => setReg(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Contact Person</Label>
                <Input value={contact} onChange={(e) => setContact(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Email</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Country</Label>
                <Input value={country} onChange={(e) => setCountry(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label>Website</Label>
                <Input value={website} onChange={(e) => setWebsite(e.target.value)} className="mt-1.5" />
              </div>
              <div className="sm:col-span-2">
                <Label>Address</Label>
                <Textarea value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1.5" />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" variant="accent">
                  {saved ? 'Changes Saved' : 'Save Organization'}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </AppLayout>
  )
}
