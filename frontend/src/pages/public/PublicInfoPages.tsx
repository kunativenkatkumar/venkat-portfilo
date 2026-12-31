import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileSearch,
  GitBranch,
  Layers,
  Lock,
  ShieldCheck,
} from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label, Textarea } from '@/components/ui/input'

export function AboutPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
        <Badge variant="accent">About GrantReady AI</Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#172554]">
          Built so community organizations never lose funding over paperwork.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-[#64748B]">
          Community groups, local associations, charities, and nonprofits spend disproportionate time
          decoding dense grant guidance documents. A single overlooked conditional attachment—such as
          a landlord permission letter for a rented venue or a safeguarding policy for youth
          programming—can disqualify a deserving initiative.
        </p>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <Card className="p-6">
            <h2 className="text-base font-semibold text-[#0F172A]">Evidence Over Guesswork</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
              GrantReady AI indexes official PDF and DOCX guidelines with page numbers and section
              metadata, ensuring every checklist obligation is grounded in citable source text.
            </p>
          </Card>
          <Card className="p-6">
            <h2 className="text-base font-semibold text-[#0F172A]">Deterministic Accountability</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
              AI agents propose candidate interpretations, while a transparent Python rule engine and
              administrator-approved rules enforce binding eligibility and compliance logic.
            </p>
          </Card>
        </div>
      </div>
    </PublicLayout>
  )
}

export function FeaturesPage() {
  const pillars = [
    {
      icon: FileSearch,
      title: 'Hybrid RAG Guideline Ingestion',
      desc: 'PyMuPDF, python-docx, and Tesseract OCR extract text across scanned and digital PDFs into ~700-token overlapping chunks stored in ChromaDB and PostgreSQL.',
    },
    {
      icon: GitBranch,
      title: 'Deterministic Conditional Rule Engine',
      desc: 'Evaluates AND/OR logic, list membership, numeric funding thresholds, date comparisons, and missing-information states without LLM nondeterminism.',
    },
    {
      icon: Cpu,
      title: '5-Agent LangGraph Orchestration',
      desc: 'Grant Analyzer, Eligibility Agent, Requirement Agent, Document Agent, and Compliance Agent run sequentially with persistent logs and retry recovery.',
    },
    {
      icon: Lock,
      title: 'Tenant-Isolated Private Storage',
      desc: 'Organization membership verification, PostgreSQL Row Level Security policies, magic-byte upload checks, and time-limited signed download URLs.',
    },
  ]

  return (
    <PublicLayout>
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <Badge variant="navy">Architecture &amp; Features</Badge>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#172554]">
            Enterprise compliance precision for grant preparation
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
            Explore how RAG retrieval, deterministic rules, and multi-agent verification work
            together inside GrantReady AI.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {pillars.map((p) => {
            const Icon = p.icon
            return (
              <Card key={p.title} className="p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#4F46E5]/10 text-[#4F46E5]">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-[#0F172A]">{p.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#64748B]">{p.desc}</p>
              </Card>
            )
          })}
        </div>

        <div className="mt-12 rounded-[14px] border border-[#E2E8F0] bg-white p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-[#172554]">Ready to prepare a complete application?</h3>
            <p className="text-sm text-[#64748B]">Create an organization workspace and analyze your first grant in minutes.</p>
          </div>
          <Button asChild variant="accent">
            <Link to="/register">
              Start Free Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>
    </PublicLayout>
  )
}

export function HowItWorksPage() {
  const stages = [
    {
      num: '1',
      title: 'Upload & Index Official Guidelines',
      detail: 'Grant administrators or applicants upload official PDF/DOCX guidelines. Each version is checksummed, extracted page-by-page, embedded with Sentence Transformers, and indexed into ChromaDB.',
    },
    {
      num: '2',
      title: 'Capture Organization, Project & Venue',
      detail: 'Applicants complete a 7-step auto-saving wizard covering registration details, requested funding, beneficiary demographics (such as minors), and venue type (public, private, rented, school, community center).',
    },
    {
      num: '3',
      title: 'LangGraph Compliance Pipeline',
      detail: 'START → Grant Analyzer → Eligibility Agent → Requirement Agent → Deterministic Rule Engine → Document Agent → Compliance Agent → Human Review → Final Report → END.',
    },
    {
      num: '4',
      title: 'Document Upload, Human Review & Readiness PDF',
      detail: 'Upload PDFs, DOCX, or images. Automated verification classifies and inspects readability and expiry dates, human reviewers approve attachments, and you export a formal PDF readiness report.',
    },
  ]

  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
        <Badge variant="accent">How It Works</Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#172554]">
          Transparent workflow from guideline PDF to readiness sign-off
        </h1>
        <div className="mt-10 space-y-4">
          {stages.map((s) => (
            <Card key={s.num} className="p-6 flex gap-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#172554] text-sm font-semibold text-white tabular-nums">
                {s.num}
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">{s.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">{s.detail}</p>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </PublicLayout>
  )
}

const contactSchema = z.object({
  name: z.string().min(2, 'Please enter your name'),
  email: z.string().email('Please enter a valid email address'),
  organization: z.string().min(2, 'Please enter your organization name'),
  message: z.string().min(10, 'Message must be at least 10 characters'),
})

export function ContactPage() {
  const [submitted, setSubmitted] = useState(false)
  const form = useForm<z.infer<typeof contactSchema>>({
    resolver: zodResolver(contactSchema),
  })

  const onSubmit = () => {
    setSubmitted(true)
    form.reset()
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <Badge variant="navy">Contact</Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#172554]">
          Talk with the GrantReady AI team
        </h1>
        <p className="mt-2 text-sm text-[#64748B]">
          Questions about municipal grant programs, nonprofit onboarding, or custom rule packs?
        </p>

        <Card className="mt-8 p-6">
          {submitted ? (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#16A34A]" />
              <h2 className="text-base font-semibold text-[#0F172A]">Inquiry recorded</h2>
              <p className="text-sm text-[#64748B]">
                Thank you for reaching out. Our grant compliance team will respond shortly.
              </p>
              <Button variant="outline" size="sm" onClick={() => setSubmitted(false)}>
                Send another message
              </Button>
            </div>
          ) : (
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="contact-name">Full Name</Label>
                <Input id="contact-name" className="mt-1.5" {...form.register('name')} />
                {form.formState.errors.name && (
                  <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.name.message}</p>
                )}
              </div>
              <div>
                <Label htmlFor="contact-email">Work Email</Label>
                <Input id="contact-email" type="email" className="mt-1.5" {...form.register('email')} />
                {form.formState.errors.email && (
                  <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.email.message}</p>
                )}
              </div>
              <div>
                <Label htmlFor="contact-org">Organization</Label>
                <Input id="contact-org" className="mt-1.5" {...form.register('organization')} />
                {form.formState.errors.organization && (
                  <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.organization.message}</p>
                )}
              </div>
              <div>
                <Label htmlFor="contact-msg">How can we help?</Label>
                <Textarea id="contact-msg" className="mt-1.5" {...form.register('message')} />
                {form.formState.errors.message && (
                  <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.message.message}</p>
                )}
              </div>
              <Button type="submit" variant="default" className="w-full">
                Send Message
              </Button>
            </form>
          )}
        </Card>
      </div>
    </PublicLayout>
  )
}

export function PrivacyPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 space-y-5">
        <div className="flex items-center gap-2 text-[#172554]">
          <ShieldCheck className="h-5 w-5" />
          <h1 className="text-2xl font-bold">Privacy Policy</h1>
        </div>
        <p className="text-sm leading-relaxed text-[#64748B]">
          GrantReady AI enforces strict organization-level multi-tenancy and private storage
          isolation. Uploaded supporting documents are accessible only to verified members of the
          owning organization and authorized grant reviewers via time-limited signed URLs.
        </p>
        <p className="text-sm leading-relaxed text-[#64748B]">
          Uploaded document content is treated strictly as untrusted data and isolated from system
          instructions. Audit logs record authentication events, document uploads, rule updates, and
          compliance reviews.
        </p>
      </div>
    </PublicLayout>
  )
}

export function TermsPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 space-y-5">
        <div className="flex items-center gap-2 text-[#172554]">
          <Layers className="h-5 w-5" />
          <h1 className="text-2xl font-bold">Terms &amp; Conditions</h1>
        </div>
        <p className="text-sm leading-relaxed text-[#64748B]">
          GrantReady AI assists organizations in preparing grant applications against official
          guidelines. Automated AI extractions and document classification notes are decision-support
          aids and do not replace official legal verification or funder determinations.
        </p>
        <p className="text-sm leading-relaxed text-[#64748B]">
          Authoritative compliance checklists require administrator-approved rules and human
          document verification sign-off before submission readiness is granted.
        </p>
      </div>
    </PublicLayout>
  )
}
