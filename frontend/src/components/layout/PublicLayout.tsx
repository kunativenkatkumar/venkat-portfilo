import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Menu, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'

const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
]

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = React.useState(false)

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#172554] text-white shadow-[0_1px_2px_rgba(15,23,42,0.16)] transition-transform group-hover:scale-[1.03]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-tight text-[#172554]">
                GrantReady AI
              </span>
              <span className="hidden sm:inline-block rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
                Compliance OS
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => {
              const active = location.pathname === link.to
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#4F46E5]/10 text-[#4F46E5]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  {link.label}
                </Link>
              )
            })}
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            {user ? (
              <Button asChild variant="accent" size="sm">
                <Link to="/dashboard">
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/login">Sign In</Link>
                </Button>
                <Button asChild variant="default" size="sm">
                  <Link to="/register">Get Started</Link>
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle navigation"
            className="rounded-[10px] border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] md:hidden"
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-[#E2E8F0] bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col space-y-2">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-[8px] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  {link.label}
                </Link>
              ))}
              <div className="pt-2 flex gap-2">
                {user ? (
                  <Button asChild variant="accent" className="w-full">
                    <Link to="/dashboard">Open Workspace</Link>
                  </Button>
                ) : (
                  <>
                    <Button asChild variant="outline" className="w-1/2">
                      <Link to="/login">Sign In</Link>
                    </Button>
                    <Button asChild variant="default" className="w-1/2">
                      <Link to="/register">Get Started</Link>
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#E2E8F0] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-8 md:grid-cols-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#172554] text-white">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <span className="font-semibold tracking-tight text-[#172554]">GrantReady AI</span>
              </div>
              <p className="text-sm leading-relaxed text-[#64748B]">
                Every requirement. Every document. Every grant application ready.
              </p>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A]">Platform</h4>
              <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
                <li><Link to="/features" className="hover:text-[#0F172A] transition-colors">Features</Link></li>
                <li><Link to="/how-it-works" className="hover:text-[#0F172A] transition-colors">How It Works</Link></li>
                <li><Link to="/grants" className="hover:text-[#0F172A] transition-colors">Grant Explorer</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A]">Organization</h4>
              <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
                <li><Link to="/about" className="hover:text-[#0F172A] transition-colors">About</Link></li>
                <li><Link to="/contact" className="hover:text-[#0F172A] transition-colors">Contact</Link></li>
                <li><Link to="/register" className="hover:text-[#0F172A] transition-colors">Create Account</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A]">Legal</h4>
              <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
                <li><Link to="/privacy" className="hover:text-[#0F172A] transition-colors">Privacy Policy</Link></li>
                <li><Link to="/terms" className="hover:text-[#0F172A] transition-colors">Terms &amp; Conditions</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 border-t border-[#E2E8F0] pt-6 flex flex-col sm:flex-row justify-between items-center text-xs text-[#64748B]">
            <p>© {new Date().getFullYear()} GrantReady AI. Built for community compliance precision.</p>
            <p className="mt-2 sm:mt-0">Evidence-backed grant preparation platform</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
