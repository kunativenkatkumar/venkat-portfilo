import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  BookCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  FileSearch,
  GitBranch,
  Lock,
  MessageSquareText,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const FEATURES = [
  {
    icon: FileSearch,
    title: 'Intelligent grant guideline analysis',
    description:
      'Ingests official PDF and DOCX guidelines with page-level OCR, semantic chunking, and verifiable page citations.',
  },
  {
    icon: GitBranch,
    title: 'Conditional document detection',
    description:
      'Deterministically resolves venue, project category, budget, and safeguarding conditions to expose hidden attachments.',
  },
  {
    icon: FileCheck2,
    title: 'AI document verification',
    description:
      'Classifies uploaded PDFs, DOCX, and images, checks readability and expiration dates, and routes sign-offs for human review.',
  },
  {
    icon: BookCheck,
    title: 'Smart application checklist',
    description:
      'Separates requirement applicability from document upload status and clearly marks verified rules vs AI suggestions.',
  },
  {
    icon: Scale,
    title: 'Grant eligibility analysis',
    description:
      'Evaluates organization type, registration, geography, funding limits, and deadlines before you invest hours writing.',
  },
  {
    icon: MessageSquareText,
    title: 'AI-powered assistance',
    description:
      'Ask guideline questions grounded strictly in the selected grant’s RAG index with exact page and section citations.',
  },
  {
    icon: ShieldCheck,
    title: 'Application readiness reports',
    description:
      'Computes mandatory completion percentages and exports citation-backed PDF compliance readiness reports.',
  },
]

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Onboard organization & select grant',
    desc: 'Capture legal registration, country, budget, and explore active grant guidelines.',
  },
  {
    step: '02',
    title: 'Describe project & venue context',
    desc: 'Answer targeted conditional questions on venue type, minors, permits, and funding.',
  },
  {
    step: '03',
    title: 'Run multi-agent & rule analysis',
    desc: 'Five LangGraph agents and a deterministic rule engine generate an evidence-backed checklist.',
  },
  {
    step: '04',
    title: 'Upload, verify & export report',
    desc: 'Upload attachments, resolve human review flags, and download a formal readiness PDF.',
  },
]

const PIPELINE_NODES = [
  'Grant Analyzer',
  'Eligibility Agent',
  'Requirement Agent',
  'Rule Engine',
  'Document Agent',
  'Compliance Agent',
  'Human Review',
  'Readiness Report',
]

const FAQS = [
  {
    q: 'How does GrantReady AI prevent hallucinated requirements?',
    a: 'Every requirement extracted from a grant guideline is linked to its exact guideline version, page number, and section excerpt. Authoritative rules approved by grant administrators are evaluated deterministically by our Python rule engine and separated from AI suggestions.',
  },
  {
    q: 'How are conditional attachments handled for private or rented venues?',
    a: 'When your project specifies a private or rented venue, the deterministic rule engine evaluates conditional predicates such as venue_type in ["private", "rented"] and automatically activates requirements like a Venue Permission Letter with its exact guideline page citation.',
  },
  {
    q: 'Does AI verification certify legal authenticity of uploaded PDFs?',
    a: 'No. GrantReady AI explicitly distinguishes automated classification, readability, and expiration checks from legal authenticity. All uploaded attachments require human reviewer approval before an application can be marked Ready for Submission.',
  },
  {
    q: 'Can we preserve previous versions of grant guidelines?',
    a: 'Yes. Every uploaded guideline receives an immutable version identifier, SHA-256 checksum, and effective date. Historical versions remain archived and applications retain the exact guideline version used during evaluation.',
  },
]

type PreviewVenue = 'rented' | 'public' | 'community_center'

export function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [previewVenue, setPreviewVenue] = useState<PreviewVenue>('rented')
  const [previewMinors, setPreviewMinors] = useState(true)

  const previewItems = [
    {
      name: 'Tax-Exempt Registration Certificate',
      meta: 'Verified Rule • Page 1, Section 1.3',
      badge: 'Approved' as const,
      variant: 'success' as const,
    },
    ...(previewVenue === 'rented'
      ? [
          {
            name: 'Venue Permission Letter',
            meta: 'Triggered: venue_type = rented • Page 2, Section 2.1',
            badge: 'Missing' as const,
            variant: 'danger' as const,
          },
        ]
      : previewVenue === 'public'
      ? [
          {
            name: 'Municipal Public Space Permit',
            meta: 'Triggered: venue_type = public • Page 2, Section 2.2',
            badge: 'Under Review' as const,
            variant: 'warning' as const,
          },
        ]
      : []),
    ...(previewMinors
      ? [
          {
            name: 'Youth Safeguarding Policy',
            meta: 'Triggered: involves_minors = true • Page 2, Section 2.3',
            badge: 'Under Review' as const,
            variant: 'warning' as const,
          },
        ]
      : []),
    {
      name: 'Itemized Project Budget',
      meta: 'Verified Rule • Page 1, Section 1.3',
      badge: 'Approved' as const,
      variant: 'success' as const,
    },
  ]

  const approvedCount = previewItems.filter((i) => i.variant === 'success').length
  const readinessPct = Math.round((approvedCount / previewItems.length) * 100)

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="relative border-b border-[#E2E8F0] bg-white overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-architectural-grid opacity-50 [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 space-y-6"
            >
              <Badge variant="accent" className="px-3 py-1">
                <Sparkles className="h-3.5 w-3.5" />
                Enterprise Grant Compliance Platform
              </Badge>
              <h1 className="text-4xl font-bold tracking-[-0.03em] text-[#172554] sm:text-5xl lg:text-[52px] leading-[1.08]">
                Never miss a grant requirement again.
              </h1>
              <p className="text-base sm:text-lg leading-relaxed text-[#64748B] max-w-xl">
                AI-powered grant preparation that identifies every required document, understands
                conditional requirements, and helps your organization submit complete applications.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button asChild variant="default" size="lg">
                  <Link to="/register">
                    Get Started
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link to="/features">Explore Features</Link>
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-4 border-t border-[#E2E8F0] pt-6 text-xs text-[#64748B]">
                <div>
                  <p className="text-base font-semibold text-[#0F172A] tabular-nums">5-Agent</p>
                  <p>LangGraph compliance</p>
                </div>
                <div>
                  <p className="text-base font-semibold text-[#0F172A] tabular-nums">Page-Cited</p>
                  <p>RAG guideline evidence</p>
                </div>
                <div>
                  <p className="text-base font-semibold text-[#0F172A] tabular-nums">100%</p>
                  <p>Deterministic rule checks</p>
                </div>
              </div>
            </motion.div>

            {/* Interactive Enterprise Dashboard Simulator */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08 }}
              className="lg:col-span-6"
            >
              <Card className="overflow-hidden border-[#E2E8F0] shadow-[0_12px_36px_-12px_rgba(15,23,42,0.12)]">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#CBD5E1]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#CBD5E1]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#CBD5E1]" />
                    <span className="ml-2 text-xs font-medium text-[#64748B]">
                      Interactive Compliance Preview
                    </span>
                  </div>
                  <Badge variant="navy">Guideline v1.0</Badge>
                </div>

                {/* Interactive Simulator Controls */}
                <div className="border-b border-[#E2E8F0] bg-[#F8FAFC]/60 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[#64748B] mr-1">Venue:</span>
                    {(
                      [
                        ['rented', 'Rented Hall'],
                        ['public', 'Public Park'],
                        ['community_center', 'Owned Hub'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setPreviewVenue(val)}
                        className={`rounded-[8px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          previewVenue === val
                            ? 'bg-[#172554] text-white'
                            : 'border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewMinors((v) => !v)}
                    className={`rounded-[8px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      previewMinors
                        ? 'border border-[#4F46E5]/30 bg-[#4F46E5]/10 text-[#4F46E5]'
                        : 'border border-[#E2E8F0] bg-white text-[#64748B]'
                    }`}
                  >
                    Youth / Minors: {previewMinors ? 'Yes' : 'No'}
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-[#64748B]">Neighborhood Spaces Grant</p>
                      <h3 className="text-base font-semibold text-[#0F172A]">
                        Oakridge Youth Center Renovation
                      </h3>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-[#172554] tabular-nums">{readinessPct}%</p>
                      <p className="text-[11px] text-[#64748B]">Mandatory complete</p>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all duration-300 ${
                        readinessPct === 100 ? 'bg-[#16A34A]' : 'bg-[#4F46E5]'
                      }`}
                      style={{ width: `${readinessPct}%` }}
                    />
                  </div>
                  <div className="space-y-2">
                    {previewItems.map((item) => (
                      <div
                        key={item.name}
                        className={`flex items-center justify-between rounded-[10px] border px-3.5 py-2.5 transition-colors ${
                          item.variant === 'danger'
                            ? 'border-[#DC2626]/30 bg-[#DC2626]/[0.03]'
                            : 'border-[#E2E8F0] bg-white'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-medium text-[#0F172A]">{item.name}</p>
                          <p className="text-xs text-[#64748B]">{item.meta}</p>
                        </div>
                        <Badge variant={item.variant}>{item.badge}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            </motion.div>
          </div>
        </div>
      </section>

      {/* LangGraph Architecture Strip */}
      <section className="border-b border-[#E2E8F0] bg-[#F8FAFC] py-6">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2 shrink-0">
              <Lock className="h-4 w-4 text-[#4F46E5]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[#172554]">
                LangGraph Verification Chain
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {PIPELINE_NODES.map((node, idx) => (
                <div key={node} className="flex items-center gap-2">
                  <span className="rounded-[8px] border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]">
                    {node}
                  </span>
                  {idx < PIPELINE_NODES.length - 1 && (
                    <ArrowRight className="h-3 w-3 text-[#94A3B8]" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">
            Platform Capabilities
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-[#172554] sm:text-3xl">
            Every requirement. Every document. Every grant application ready.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
            Built for nonprofits, community organizations, and grant coordinators who need audit-grade
            certainty instead of guesswork.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon
            return (
              <Card key={feat.title} className="p-6 hover:border-[#CBD5E1] transition-colors">
                <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[#4F46E5]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#0F172A]">{feat.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#64748B]">{feat.description}</p>
              </Card>
            )
          })}
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y border-[#E2E8F0] bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">Workflow</p>
            <h2 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-[#172554]">
              From raw PDF guidelines to submission-ready compliance
            </h2>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-5">
                <span className="text-xs font-semibold text-[#4F46E5] tabular-nums">STEP {item.step}</span>
                <h3 className="mt-2 text-sm font-semibold text-[#0F172A]">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[#64748B]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison & Benefits */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#4F46E5]">
              Why Organizations Switch
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-[#172554]">
              Verified requirements separated from AI suggestions
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#64748B]">
              Traditional checklists miss conditional rules buried inside 40-page PDFs. GrantReady AI
              combines RAG retrieval with deterministic rule evaluation and human review gates.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-[#0F172A]">
              {[
                'Zero fabricated mandatory rules — every item cites exact guideline pages',
                'Separate tracking for requirement applicability vs document approval',
                'Historical guideline versions preserved for audit defensibility',
                'Organization-isolated private storage with signed download links',
              ].map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[#0F172A]">Feature Comparison</h3>
            </div>
            <div className="divide-y divide-[#E2E8F0] text-sm">
              {[
                ['Conditional venue & minor rules', 'Manual reading', 'Deterministic engine'],
                ['Guideline version history', 'Ad-hoc folders', 'Immutable checksums'],
                ['Document readability & expiry scan', 'Manual check', 'Automated pre-screen'],
                ['Readiness report with citations', 'Hours of prep', '1-click PDF export'],
              ].map(([label, manual, gr]) => (
                <div key={label} className="grid grid-cols-3 items-center px-5 py-3.5">
                  <span className="font-medium text-[#0F172A]">{label}</span>
                  <span className="text-xs text-[#64748B]">{manual}</span>
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[#16A34A]">
                    <Check className="h-3.5 w-3.5" />
                    {gr}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-[#E2E8F0] bg-white py-16">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[#172554]">
            Frequently Asked Questions
          </h2>
          <div className="mt-6 space-y-3">
            {FAQS.map((item, idx) => (
              <div key={item.q} className="rounded-[12px] border border-[#E2E8F0] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#64748B] transition-transform duration-150 ${
                      openFaq === idx ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openFaq === idx && (
                  <div className="border-t border-[#E2E8F0] bg-[#F8FAFC]/50 px-5 py-4 text-sm leading-relaxed text-[#64748B]">
                    {item.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  )
}
