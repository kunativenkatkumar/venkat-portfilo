import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowRight, Building2, CheckCircle2, ClipboardList, Compass, Loader2 } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, SelectInput, Textarea } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'

export function OnboardingPage() {
  const { user, organizations } = useAuth()
  const hasOrg = organizations.length > 0

  const steps = [
    {
      title: '1. Account verified & ready',
      desc: `Signed in as ${user?.email}`,
      done: true,
      actionLabel: 'Profile Settings',
      to: '/settings/profile',
    },
    {
      title: '2. Register your organization profile',
      desc: 'Add legal registration number, organization type, country, and contact details.',
      done: hasOrg,
      actionLabel: hasOrg ? 'Manage Organization' : 'Set Up Organization',
      to: '/organization-setup',
    },
    {
      title: '3. Explore active grants & start an application',
      desc: 'Pick a grant program, enter project & venue details, and generate a cited checklist.',
      done: false,
      actionLabel: 'Explore Grants',
      to: '/grants',
    },
  ]

  return (
    <AppLayout title="Welcome to GrantReady AI" subtitle="Complete onboarding to begin preparing applications">
      <div className="max-w-3xl space-y-6">
        <Card className="p-6">
          <h2 className="text-base font-semibold text-[#0F172A]">Organization Onboarding Checklist</h2>
          <p className="mt-1 text-sm text-[#64748B]">
            Your organization profile feeds directly into grant eligibility checks and conditional document rules.
          </p>
          <div className="mt-6 space-y-4">
            {steps.map((s) => (
              <div
                key={s.title}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[12px] border border-[#E2E8F0] p-4"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      s.done ? 'bg-[#16A34A]/10 text-[#16A34A]' : 'bg-[#4F46E5]/10 text-[#4F46E5]'
                    }`}
                  >
                    {s.done ? <CheckCircle2 className="h-4 w-4" /> : <Compass className="h-4 w-4" />}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">{s.title}</p>
                    <p className="text-xs text-[#64748B]">{s.desc}</p>
                  </div>
                </div>
                <Button asChild variant={s.done ? 'outline' : 'accent'} size="sm">
                  <Link to={s.to}>
                    {s.actionLabel}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        </Card>

        <div className="flex flex-wrap gap-3">
          <Button asChild variant="default">
            <Link to={hasOrg ? '/applications/new' : '/organization-setup'}>
              <ClipboardList className="h-4 w-4" />
              {hasOrg ? 'Start First Application' : 'Create Organization Profile'}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/dashboard">Go to Dashboard</Link>
          </Button>
        </div>
      </div>
    </AppLayout>
  )
}

const orgSchema = z.object({
  name: z.string().min(2, 'Organization name is required'),
  organization_type: z.string().min(2, 'Select organization type'),
  registration_number: z.string().min(2, 'Registration number is required'),
  contact_person: z.string().min(2, 'Contact person is required'),
  email: z.string().email('Valid email required'),
  phone: z.string().min(4, 'Phone number required'),
  address: z.string().min(4, 'Address is required'),
  country: z.string().min(2, 'Country is required'),
  website: z.string().optional(),
  annual_budget: z.string().optional(),
})

export function OrganizationSetupPage() {
  const { user, refreshAuth, setActiveOrgId } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  const form = useForm<z.infer<typeof orgSchema>>({
    resolver: zodResolver(orgSchema),
    defaultValues: {
      organization_type: 'nonprofit',
      contact_person: user?.full_name || '',
      email: user?.email || '',
      country: 'United States',
    },
  })

  const onSubmit = async (values: z.infer<typeof orgSchema>) => {
    setError(null)
    try {
      const budgetNum = values.annual_budget ? Number(values.annual_budget) : undefined
      const created = await api.createOrganization({
        ...values,
        website: values.website || undefined,
        annual_budget: Number.isFinite(budgetNum) ? budgetNum : undefined,
      })
      setActiveOrgId(created.id)
      await refreshAuth()
      navigate('/applications/new')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organization.')
    }
  }

  return (
    <AppLayout title="Organization Setup" subtitle="Create an organization profile to manage grant applications">
      <div className="max-w-2xl">
        <Card className="p-6">
          <div className="flex items-center gap-2.5 border-b border-[#E2E8F0] pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#172554]/10 text-[#172554]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Organization Registration Details</h2>
              <p className="text-xs text-[#64748B]">Used by the Eligibility Agent and multi-tenant isolation</p>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-3 text-xs text-[#DC2626]">
              {error}
            </div>
          )}

          <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="org-name">Organization Name</Label>
              <Input id="org-name" placeholder="Neighborhood Youth Coalition" className="mt-1.5" {...form.register('name')} />
              {form.formState.errors.name && <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.name.message}</p>}
            </div>

            <div>
              <Label htmlFor="org-type">Organization Type</Label>
              <SelectInput id="org-type" className="mt-1.5" {...form.register('organization_type')}>
                <option value="nonprofit">Nonprofit Organization</option>
                <option value="charity">Registered Charity</option>
                <option value="community_group">Community Group</option>
                <option value="local_association">Local Association</option>
                <option value="school_pta">School / PTA</option>
                <option value="other">Other</option>
              </SelectInput>
            </div>

            <div>
              <Label htmlFor="org-reg">Registration Number</Label>
              <Input id="org-reg" placeholder="501c3-123456" className="mt-1.5" {...form.register('registration_number')} />
              {form.formState.errors.registration_number && <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.registration_number.message}</p>}
            </div>

            <div>
              <Label htmlFor="org-contact">Contact Person</Label>
              <Input id="org-contact" className="mt-1.5" {...form.register('contact_person')} />
              {form.formState.errors.contact_person && <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.contact_person.message}</p>}
            </div>

            <div>
              <Label htmlFor="org-email">Official Email</Label>
              <Input id="org-email" type="email" className="mt-1.5" {...form.register('email')} />
              {form.formState.errors.email && <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.email.message}</p>}
            </div>

            <div>
              <Label htmlFor="org-phone">Phone</Label>
              <Input id="org-phone" placeholder="+1-555-0199" className="mt-1.5" {...form.register('phone')} />
              {form.formState.errors.phone && <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.phone.message}</p>}
            </div>

            <div>
              <Label htmlFor="org-country">Country</Label>
              <Input id="org-country" className="mt-1.5" {...form.register('country')} />
              {form.formState.errors.country && <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.country.message}</p>}
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="org-address">Mailing Address</Label>
              <Textarea id="org-address" placeholder="123 Main Street, Suite 200, City, State" className="mt-1.5" {...form.register('address')} />
              {form.formState.errors.address && <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.address.message}</p>}
            </div>

            <div>
              <Label htmlFor="org-website">Website (Optional)</Label>
              <Input id="org-website" placeholder="https://..." className="mt-1.5" {...form.register('website')} />
            </div>

            <div>
              <Label htmlFor="org-budget">Annual Budget USD (Optional)</Label>
              <Input id="org-budget" type="number" min={0} placeholder="150000" className="mt-1.5" {...form.register('annual_budget')} />
            </div>

            <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => navigate('/dashboard')}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Organization &amp; Continue
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </AppLayout>
  )
}
