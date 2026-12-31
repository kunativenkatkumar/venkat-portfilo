import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Cpu,
  FileCheck2,
  FileUp,
  Info,
  Loader2,
  MapPin,
  Sparkles,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, SelectInput, Textarea } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/state-blocks'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import { formatCurrency } from '@/lib/utils'
import type { Application, ApplicationRequirementItem, ProjectData, VenueData } from '@/types/api'

const STEPS = [
  'Organization',
  'Project',
  'Venue',
  'Grant',
  'AI Analysis',
  'Documents',
  'Review',
]

export function ApplicationWizardPage() {
  const { activeOrg, organizations } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const preselectedGrantId = searchParams.get('grantId') || ''
  const resumeId = searchParams.get('applicationId') || ''

  const [step, setStep] = useState(1)
  const [application, setApplication] = useState<Application | null>(null)
  const [selectedOrgId, setSelectedOrgId] = useState(activeOrg?.id || '')
  const [selectedGrantId, setSelectedGrantId] = useState(preselectedGrantId)
  const [appTitle, setAppTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [uploadingReqId, setUploadingReqId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checklist, setChecklist] = useState<ApplicationRequirementItem[]>([])

  const [project, setProject] = useState<ProjectData>({
    title: '',
    description: '',
    category: 'Youth Education',
    funding_requested: 15000,
    duration_months: 12,
    target_beneficiaries: 'Local neighborhood youth and families',
    estimated_beneficiary_count: 150,
    involves_minors: false,
    involves_food_or_health: false,
    involves_construction_or_renovation: false,
  })

  const [venue, setVenue] = useState<VenueData>({
    venue_type: 'rented',
    venue_name: '',
    address: '',
    owner_name: '',
    has_written_permission: false,
    lease_expires_at: '',
    capacity: 80,
    requires_municipal_permit: false,
  })

  const grantsQuery = useQuery({
    queryKey: ['grants', 'active'],
    queryFn: () => api.listGrants({ status: 'active' }),
  })
  const grants = grantsQuery.data?.items || []

  useEffect(() => {
    if (!selectedOrgId && activeOrg?.id) {
      setSelectedOrgId(activeOrg.id)
    }
  }, [activeOrg, selectedOrgId])

  useEffect(() => {
    if (!selectedGrantId && grants.length > 0) {
      setSelectedGrantId(preselectedGrantId || grants[0].id)
    }
  }, [grants, preselectedGrantId, selectedGrantId])

  useEffect(() => {
    if (!resumeId) return
    api
      .getApplication(resumeId)
      .then(async (app) => {
        setApplication(app)
        setSelectedOrgId(app.organization_id)
        setSelectedGrantId(app.grant_id)
        setAppTitle(app.title)
        setStep(app.current_step || 1)
        if (app.project) setProject(app.project)
        if (app.venue) {
          setVenue({
            ...app.venue,
            lease_expires_at: app.venue.lease_expires_at ? app.venue.lease_expires_at.slice(0, 10) : '',
          })
        }
        const reqs = await api.getApplicationRequirements(app.id)
        setChecklist(reqs)
      })
      .catch((err) => setError(err.message))
  }, [resumeId])

  const persistProgress = async (nextStep: number) => {
    setError(null)
    if (!selectedOrgId) {
      setError('Please select or create an organization first.')
      return false
    }
    if (!selectedGrantId) {
      setError('Please select a grant program.')
      return false
    }

    setSaving(true)
    try {
      const resolvedTitle =
        appTitle.trim() || project.title.trim() || 'Community Grant Application'
      const normalizedVenue: VenueData | undefined =
        nextStep >= 3 && venue.venue_name.trim() && venue.address.trim()
          ? {
              ...venue,
              lease_expires_at: venue.lease_expires_at
                ? new Date(venue.lease_expires_at).toISOString()
                : null,
            }
          : undefined
      const normalizedProject: ProjectData | undefined =
        nextStep >= 2 && project.title.trim() && project.description.trim().length >= 10
          ? project
          : undefined

      let updated: Application
      if (!application) {
        updated = await api.createApplication({
          organization_id: selectedOrgId,
          grant_id: selectedGrantId,
          title: resolvedTitle,
          current_step: nextStep,
          project: normalizedProject,
          venue: normalizedVenue,
        })
      } else {
        updated = await api.updateApplication(application.id, {
          title: resolvedTitle,
          grant_id: selectedGrantId,
          current_step: nextStep,
          project: normalizedProject,
          venue: normalizedVenue,
        })
      }
      setApplication(updated)
      setStep(nextStep)
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save progress.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleRunAnalysis = async () => {
    setError(null)
    const saved = await persistProgress(5)
    if (!saved) return
    const currentApp = application
    if (!currentApp) return
    setAnalyzing(true)
    try {
      await api.analyzeApplication(currentApp.id)
      const [refreshed, reqs] = await Promise.all([
        api.getApplication(currentApp.id),
        api.getApplicationRequirements(currentApp.id),
      ])
      setApplication(refreshed)
      setChecklist(reqs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compliance analysis failed.')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleUploadSlot = async (reqItemId: string, file: File) => {
    if (!application) return
    setUploadingReqId(reqItemId)
    setError(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('application_requirement_id', reqItemId)
      await api.uploadApplicationDocument(application.id, fd)
      const [refreshed, reqs] = await Promise.all([
        api.getApplication(application.id),
        api.getApplicationRequirements(application.id),
      ])
      setApplication(refreshed)
      setChecklist(reqs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.')
    } finally {
      setUploadingReqId(null)
    }
  }

  const selectedOrgObj = organizations.find((o) => o.id === selectedOrgId)
  const selectedGrantObj = grants.find((g) => g.id === selectedGrantId)

  const conditionalAlerts: string[] = []
  if (venue.venue_type === 'private' || venue.venue_type === 'rented') {
    conditionalAlerts.push('Private/rented venue triggers a Venue Permission Letter requirement.')
  }
  if (venue.venue_type === 'public') {
    conditionalAlerts.push('Public venue triggers a Municipal Public Space Permit check.')
  }
  if (project.involves_minors) {
    conditionalAlerts.push('Serving minors triggers a Youth Safeguarding Policy requirement.')
  }
  if (project.funding_requested > 25000) {
    conditionalAlerts.push('Funding > $25,000 may trigger Annual Financial Statements.')
  }

  return (
    <AppLayout
      title={application ? `Wizard: ${application.title}` : 'Create Grant Application'}
      subtitle="Progress is automatically saved between steps so you can resume anytime"
      actions={
        lastSavedAt ? (
          <Badge variant="success">Saved at {lastSavedAt}</Badge>
        ) : saving ? (
          <Badge variant="muted">Saving...</Badge>
        ) : undefined
      }
    >
      {/* Architectural Stepper */}
      <Card className="p-4 mb-6 overflow-x-auto">
        <div className="flex items-center justify-between min-w-[680px] gap-2">
          {STEPS.map((label, index) => {
            const num = index + 1
            const active = step === num
            const completed = step > num
            return (
              <button
                key={label}
                type="button"
                onClick={() => application && setStep(num)}
                className={`flex items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#172554] text-white shadow-subtle'
                    : completed
                    ? 'bg-[#16A34A]/10 text-[#16A34A]'
                    : 'bg-[#F8FAFC] text-[#64748B]'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                    active
                      ? 'bg-white/20 text-white'
                      : completed
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#E2E8F0] text-[#64748B]'
                  }`}
                >
                  {completed ? <Check className="h-3 w-3" /> : num}
                </span>
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </Card>

      {error && (
        <div className="mb-6 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-3.5 text-sm text-[#DC2626]">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <Card className="lg:col-span-8 p-6">
          {/* STEP 1: Organization */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-[#172554]">
                <Building2 className="h-5 w-5" />
                <h2 className="text-base font-semibold">Step 1: Organization Information</h2>
              </div>

              {organizations.length === 0 ? (
                <div className="rounded-[10px] border border-dashed border-[#CBD5E1] p-6 text-center space-y-3">
                  <p className="text-sm font-medium text-[#0F172A]">No organization profile found yet</p>
                  <p className="text-xs text-[#64748B]">
                    Create your organization record first so eligibility and multi-tenant controls apply.
                  </p>
                  <Button asChild variant="accent" size="sm">
                    <Link to="/organization-setup">Set Up Organization</Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="wiz-org">Applicant Organization</Label>
                    <SelectInput
                      id="wiz-org"
                      value={selectedOrgId}
                      onChange={(e) => setSelectedOrgId(e.target.value)}
                      className="mt-1.5"
                    >
                      {organizations.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.registration_number})
                        </option>
                      ))}
                    </SelectInput>
                  </div>

                  {selectedOrgObj && (
                    <div className="grid gap-3 sm:grid-cols-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
                      <div>
                        <span className="text-[#64748B]">Type</span>
                        <p className="font-semibold text-[#0F172A]">{selectedOrgObj.organization_type}</p>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Country</span>
                        <p className="font-semibold text-[#0F172A]">{selectedOrgObj.country}</p>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Contact</span>
                        <p className="font-semibold text-[#0F172A]">{selectedOrgObj.contact_person}</p>
                      </div>
                    </div>
                  )}

                  <div>
                    <Label htmlFor="wiz-app-title">Application Workspace Name</Label>
                    <Input
                      id="wiz-app-title"
                      placeholder="e.g. Oakridge Youth Center Spring Initiative"
                      value={appTitle}
                      onChange={(e) => setAppTitle(e.target.value)}
                      className="mt-1.5"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-4 border-t border-[#E2E8F0]">
                <Button
                  variant="accent"
                  disabled={organizations.length === 0 || saving}
                  onClick={() => persistProgress(2)}
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save &amp; Continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: Project Information */}
          {step === 2 && (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-[#172554]">Step 2: Project Information</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="proj-title">Project Title</Label>
                  <Input
                    id="proj-title"
                    placeholder="After-School Digital & Community Workshop Series"
                    value={project.title}
                    onChange={(e) => setProject({ ...project, title: e.target.value })}
                    className="mt-1.5"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Label htmlFor="proj-desc">Project Description</Label>
                  <Textarea
                    id="proj-desc"
                    placeholder="Describe objectives, activities, staffing, and community impact (min 10 characters)..."
                    value={project.description}
                    onChange={(e) => setProject({ ...project, description: e.target.value })}
                    className="mt-1.5"
                  />
                </div>

                <div>
                  <Label htmlFor="proj-cat">Project Category</Label>
                  <SelectInput
                    id="proj-cat"
                    value={project.category}
                    onChange={(e) => setProject({ ...project, category: e.target.value })}
                    className="mt-1.5"
                  >
                    <option value="Youth Education">Youth Education</option>
                    <option value="Community Infrastructure">Community Infrastructure</option>
                    <option value="Environmental Sustainability">Environmental Sustainability</option>
                    <option value="Digital Literacy">Digital Literacy</option>
                    <option value="Arts & Culture">Arts &amp; Culture</option>
                    <option value="Health & Wellness">Health &amp; Wellness</option>
                  </SelectInput>
                </div>

                <div>
                  <Label htmlFor="proj-funding">Funding Requested (USD)</Label>
                  <Input
                    id="proj-funding"
                    type="number"
                    min={0}
                    value={project.funding_requested}
                    onChange={(e) =>
                      setProject({ ...project, funding_requested: Number(e.target.value) })
                    }
                    className="mt-1.5"
                  />
                </div>

                <div>
                  <Label htmlFor="proj-dur">Project Duration (Months)</Label>
                  <Input
                    id="proj-dur"
                    type="number"
                    min={1}
                    max={120}
                    value={project.duration_months}
                    onChange={(e) =>
                      setProject({ ...project, duration_months: Number(e.target.value) })
                    }
                    className="mt-1.5"
                  />
                </div>

                <div>
                  <Label htmlFor="proj-ben">Target Beneficiaries</Label>
                  <Input
                    id="proj-ben"
                    value={project.target_beneficiaries}
                    onChange={(e) =>
                      setProject({ ...project, target_beneficiaries: e.target.value })
                    }
                    className="mt-1.5"
                  />
                </div>
              </div>

              <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#0F172A]">Conditional Compliance Indicators</p>
                <label className="flex items-center gap-2.5 text-sm text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={project.involves_minors}
                    onChange={(e) => setProject({ ...project, involves_minors: e.target.checked })}
                    className="rounded border-[#CBD5E1]"
                  />
                  Project serves minors or youth under age 18 (may trigger Safeguarding Policy)
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={project.involves_food_or_health}
                    onChange={(e) =>
                      setProject({ ...project, involves_food_or_health: e.target.checked })
                    }
                    className="rounded border-[#CBD5E1]"
                  />
                  Includes food service or public health activities
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={project.involves_construction_or_renovation}
                    onChange={(e) =>
                      setProject({
                        ...project,
                        involves_construction_or_renovation: e.target.checked,
                      })
                    }
                    className="rounded border-[#CBD5E1]"
                  />
                  Includes physical renovation or structural work
                </label>
              </div>

              <div className="flex justify-between pt-4 border-t border-[#E2E8F0]">
                <Button variant="outline" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button
                  variant="accent"
                  disabled={
                    !project.title.trim() || project.description.trim().length < 10 || saving
                  }
                  onClick={() => persistProgress(3)}
                >
                  Save &amp; Continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: Venue Information */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-[#172554]">
                <MapPin className="h-5 w-5" />
                <h2 className="text-base font-semibold">Step 3: Venue Information</h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="venue-type">Venue Type</Label>
                  <SelectInput
                    id="venue-type"
                    value={venue.venue_type}
                    onChange={(e) =>
                      setVenue({ ...venue, venue_type: e.target.value as VenueData['venue_type'] })
                    }
                    className="mt-1.5"
                  >
                    <option value="public">Public Space / Park</option>
                    <option value="private">Private Property</option>
                    <option value="rented">Rented / Leased Space</option>
                    <option value="community_center">Community Center</option>
                    <option value="school">School Campus</option>
                    <option value="other">Other</option>
                  </SelectInput>
                </div>

                <div>
                  <Label htmlFor="venue-name">Venue Name</Label>
                  <Input
                    id="venue-name"
                    placeholder="Eastside Community Annex"
                    value={venue.venue_name}
                    onChange={(e) => setVenue({ ...venue, venue_name: e.target.value })}
                    className="mt-1.5"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Label htmlFor="venue-addr">Venue Address</Label>
                  <Input
                    id="venue-addr"
                    placeholder="742 Evergreen Terrace, City"
                    value={venue.address}
                    onChange={(e) => setVenue({ ...venue, address: e.target.value })}
                    className="mt-1.5"
                  />
                </div>

                {(venue.venue_type === 'private' || venue.venue_type === 'rented') && (
                  <>
                    <div>
                      <Label htmlFor="venue-owner">Property Owner / Landlord Name</Label>
                      <Input
                        id="venue-owner"
                        placeholder="Property Holdings LLC"
                        value={venue.owner_name || ''}
                        onChange={(e) => setVenue({ ...venue, owner_name: e.target.value })}
                        className="mt-1.5"
                      />
                    </div>
                    <div>
                      <Label htmlFor="venue-lease">Lease / Agreement End Date</Label>
                      <Input
                        id="venue-lease"
                        type="date"
                        value={venue.lease_expires_at || ''}
                        onChange={(e) => setVenue({ ...venue, lease_expires_at: e.target.value })}
                        className="mt-1.5"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="flex items-center gap-2.5 text-sm text-[#0F172A]">
                        <input
                          type="checkbox"
                          checked={Boolean(venue.has_written_permission)}
                          onChange={(e) =>
                            setVenue({ ...venue, has_written_permission: e.target.checked })
                          }
                        />
                        We have obtained written owner consent (Venue Permission Letter required)
                      </label>
                    </div>
                  </>
                )}

                {venue.venue_type === 'public' && (
                  <div className="sm:col-span-2">
                    <label className="flex items-center gap-2.5 text-sm text-[#0F172A]">
                      <input
                        type="checkbox"
                        checked={Boolean(venue.requires_municipal_permit)}
                        onChange={(e) =>
                          setVenue({ ...venue, requires_municipal_permit: e.target.checked })
                        }
                      />
                      Public space booking requires municipal permit clearance
                    </label>
                  </div>
                )}
              </div>

              <div className="flex justify-between pt-4 border-t border-[#E2E8F0]">
                <Button variant="outline" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button
                  variant="accent"
                  disabled={!venue.venue_name.trim() || !venue.address.trim() || saving}
                  onClick={() => persistProgress(4)}
                >
                  Save &amp; Continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 4: Grant Selection */}
          {step === 4 && (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-[#172554]">Step 4: Grant Selection</h2>
              <div className="space-y-3">
                {grants.map((g) => (
                  <label
                    key={g.id}
                    className={`flex cursor-pointer items-start justify-between gap-4 rounded-[12px] border p-4 transition-colors ${
                      selectedGrantId === g.id
                        ? 'border-[#4F46E5] bg-[#4F46E5]/[0.04]'
                        : 'border-[#E2E8F0] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="grantId"
                        checked={selectedGrantId === g.id}
                        onChange={() => setSelectedGrantId(g.id)}
                        className="mt-1"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#0F172A]">{g.title}</span>
                          {g.is_demo && <Badge variant="muted">Demo Data</Badge>}
                        </div>
                        <p className="text-xs text-[#64748B]">{g.funding_organization}</p>
                        <p className="mt-1 text-xs text-[#64748B]">{g.description}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 text-xs">
                      <p className="font-semibold text-[#172554] tabular-nums">
                        {formatCurrency(g.min_funding)}–{formatCurrency(g.max_funding)}
                      </p>
                      <p className="text-[#64748B]">{g.guidelines.length} guideline(s)</p>
                    </div>
                  </label>
                ))}
              </div>

              {selectedGrantObj && (
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#64748B]">
                  Selected guideline version: v{selectedGrantObj.guidelines[0]?.version || '1.0'}
                </div>
              )}

              <div className="flex justify-between pt-4 border-t border-[#E2E8F0]">
                <Button variant="outline" onClick={() => setStep(3)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button variant="accent" disabled={!selectedGrantId || saving} onClick={handleRunAnalysis}>
                  <Sparkles className="h-4 w-4" />
                  Run AI &amp; Rule Analysis
                </Button>
              </div>
            </div>
          )}

          {/* STEP 5: AI Requirement Analysis */}
          {step === 5 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#172554]">
                  <Cpu className="h-5 w-5" />
                  <h2 className="text-base font-semibold">Step 5: AI &amp; Deterministic Requirement Analysis</h2>
                </div>
                <Button variant="outline" size="sm" onClick={handleRunAnalysis} disabled={analyzing}>
                  {analyzing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Re-Run Pipeline
                </Button>
              </div>

              {analyzing ? (
                <div className="py-12 text-center">
                  <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#4F46E5]" />
                  <p className="mt-3 text-sm font-medium text-[#0F172A]">
                    Executing LangGraph 5-agent compliance workflow...
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Grant Analyzer → Eligibility → Requirements → Rule Engine → Document Check → Readiness
                  </p>
                </div>
              ) : (
                <>
                  {application && (
                    <div className="grid gap-3 sm:grid-cols-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-xs">
                      <div>
                        <span className="text-[#64748B]">Eligibility</span>
                        <div className="mt-1"><StatusBadge status={application.eligibility_status} /></div>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Mandatory Applicable</span>
                        <p className="mt-1 text-base font-bold text-[#0F172A] tabular-nums">
                          {application.total_mandatory_count}
                        </p>
                      </div>
                      <div>
                        <span className="text-[#64748B]">Guideline Version</span>
                        <p className="mt-1 text-sm font-semibold text-[#172554]">
                          v{application.guideline_version || '1.0'}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {checklist.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-[10px] border border-[#E2E8F0] p-3.5"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-[#0F172A]">
                              {item.requirement_name}
                            </span>
                            <Badge variant={item.is_ai_suggestion ? 'warning' : 'navy'}>
                              {item.is_ai_suggestion ? 'AI Suggestion' : 'Verified Requirement'}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-[#64748B]">
                            {item.source_reference} • {item.clarification_reason || item.evidence_summary}
                          </p>
                        </div>
                        <StatusBadge status={item.applicability} />
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="flex justify-between pt-4 border-t border-[#E2E8F0]">
                <Button variant="outline" onClick={() => setStep(4)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button variant="accent" onClick={() => persistProgress(6)}>
                  Continue to Document Upload
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 6: Document Upload */}
          {step === 6 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-[#172554]">
                <FileUp className="h-5 w-5" />
                <h2 className="text-base font-semibold">Step 6: Supporting Document Upload</h2>
              </div>
              <p className="text-xs text-[#64748B]">
                Upload PDF, DOCX, DOC, JPG, or PNG files directly against each applicable checklist item.
              </p>

              <div className="space-y-3">
                {checklist
                  .filter((c) => c.applicability !== 'not_applicable')
                  .map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[10px] border border-[#E2E8F0] p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-[#0F172A]">
                            {item.requirement_name}
                          </span>
                          <StatusBadge status={item.document_status} />
                        </div>
                        <p className="mt-1 text-xs text-[#64748B]">{item.source_reference}</p>
                      </div>

                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#172554] hover:border-[#4F46E5]">
                        {uploadingReqId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileUp className="h-3.5 w-3.5" />
                        )}
                        <span>{item.document_status === 'missing' ? 'Upload File' : 'Replace File'}</span>
                        <input
                          type="file"
                          accept=".pdf,.docx,.doc,.jpg,.jpeg,.png"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (f) handleUploadSlot(item.id, f)
                          }}
                        />
                      </label>
                    </div>
                  ))}
              </div>

              <div className="flex justify-between pt-4 border-t border-[#E2E8F0]">
                <Button variant="outline" onClick={() => setStep(5)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button variant="accent" onClick={() => persistProgress(7)}>
                  Continue to Final Review
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 7: Final Application Review */}
          {step === 7 && application && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 text-[#16A34A]">
                <FileCheck2 className="h-5 w-5" />
                <h2 className="text-base font-semibold text-[#0F172A]">Step 7: Final Application Review</h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-5">
                <div>
                  <p className="text-xs text-[#64748B]">Readiness Score</p>
                  <p className="mt-1 text-2xl font-bold text-[#172554] tabular-nums">
                    {Math.round(application.readiness_score)}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#64748B]">Status</p>
                  <div className="mt-1.5"><StatusBadge status={application.status} /></div>
                </div>
                <div>
                  <p className="text-xs text-[#64748B]">Missing Mandatory</p>
                  <p className="mt-1 text-2xl font-bold text-[#DC2626] tabular-nums">
                    {application.missing_mandatory_count}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <Button asChild variant="default">
                  <Link to={`/applications/${application.id}/readiness`}>
                    <CheckCircle2 className="h-4 w-4" />
                    Open Readiness Report &amp; Export PDF
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to={`/applications/${application.id}`}>Open Application Workspace</Link>
                </Button>
                <Button variant="ghost" onClick={() => navigate('/applications')}>
                  View All Applications
                </Button>
              </div>
            </div>
          )}
        </Card>

        {/* Live Conditional Context Side Panel */}
        <Card className="lg:col-span-4 p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#172554]">
            <Info className="h-4 w-4 text-[#4F46E5]" />
            <h3 className="text-sm font-semibold">Live Conditional Context</h3>
          </div>
          <p className="text-xs leading-relaxed text-[#64748B]">
            Answers you enter here determine which conditional attachments our deterministic rule
            engine activates against the selected grant guidelines.
          </p>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <span className="text-[#64748B]">Venue Type</span>
              <span className="font-semibold text-[#0F172A]">{venue.venue_type.replace('_', ' ')}</span>
            </div>
            <div className="flex items-center justify-between rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <span className="text-[#64748B]">Funding Requested</span>
              <span className="font-semibold text-[#0F172A] tabular-nums">
                {formatCurrency(project.funding_requested)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <span className="text-[#64748B]">Serves Minors</span>
              <span className="font-semibold text-[#0F172A]">
                {project.involves_minors ? 'Yes' : 'No'}
              </span>
            </div>
          </div>
          {conditionalAlerts.length > 0 && (
            <div className="border-t border-[#E2E8F0] pt-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4F46E5]">
                Predicted Rule Triggers
              </p>
              {conditionalAlerts.map((msg) => (
                <p key={msg} className="rounded-[8px] border border-[#4F46E5]/20 bg-[#4F46E5]/[0.04] p-2.5 text-xs text-[#172554]">
                  {msg}
                </p>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppLayout>
  )
}
