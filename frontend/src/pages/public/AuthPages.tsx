import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, CheckCircle2, Loader2, Lock, ShieldCheck } from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Label } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
})

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  })

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    setError(null)
    try {
      const user = await login(values.email, values.password)
      if (user.role === 'super_admin') {
        navigate('/admin')
      } else {
        navigate('/dashboard')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="hidden lg:block lg:col-span-5 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-xs font-medium text-[#172554]">
              <Lock className="h-3.5 w-3.5 text-[#4F46E5]" />
              Tenant-Isolated Compliance Workspace
            </div>
            <h2 className="text-2xl font-bold tracking-[-0.02em] text-[#172554]">
              Every requirement. Every document. Every grant application ready.
            </h2>
            <p className="text-sm leading-relaxed text-[#64748B]">
              Sign in to track conditional document checklists, review agent findings with exact
              guideline page citations, and export submission-ready compliance reports.
            </p>
            <div className="space-y-2.5 pt-2 text-xs text-[#64748B]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                <span>Private organization storage &amp; signed download links</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                <span>Immutable guideline versions &amp; audit logs</span>
              </div>
            </div>
          </div>

          <Card className="lg:col-span-7 p-7 sm:p-8 shadow-[0_10px_30px_-10px_rgba(15,23,42,0.08)]">
            <div className="flex items-center gap-2 text-[#172554]">
              <ShieldCheck className="h-5 w-5" />
              <span className="text-sm font-semibold">GrantReady AI</span>
            </div>
            <h1 className="mt-4 text-xl font-bold tracking-tight text-[#0F172A]">
              Sign in to your workspace
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Access your grant applications, document center, and compliance reports.
            </p>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-3 text-xs text-[#DC2626]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 space-y-4">
              <div>
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  placeholder="you@organization.org"
                  className="mt-1.5"
                  {...form.register('email')}
                />
                {form.formState.errors.email && (
                  <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.email.message}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="login-password">Password</Label>
                  <Link to="/forgot-password" className="text-xs font-medium text-[#4F46E5] hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="login-password"
                  type="password"
                  className="mt-1.5"
                  {...form.register('password')}
                />
                {form.formState.errors.password && (
                  <p className="mt-1 text-xs text-[#DC2626]">
                    {form.formState.errors.password.message}
                  </p>
                )}
              </div>

              <Button type="submit" variant="default" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Sign In
              </Button>
            </form>

            <div className="mt-5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs text-[#64748B]">
              <p className="font-semibold text-[#0F172A]">Development Demo Credentials</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    form.setValue('email', 'demo@communityhub.org')
                    form.setValue('password', 'DemoPass123!')
                  }}
                  className="rounded-[8px] border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#172554] hover:border-[#4F46E5] transition-colors"
                >
                  Fill Demo Applicant
                </button>
                <button
                  type="button"
                  onClick={() => {
                    form.setValue('email', 'admin@grantready.local')
                    form.setValue('password', 'AdminPass123!')
                  }}
                  className="rounded-[8px] border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#172554] hover:border-[#4F46E5] transition-colors"
                >
                  Fill Demo Admin
                </button>
              </div>
            </div>

            <p className="mt-5 text-center text-xs text-[#64748B]">
              New organization?{' '}
              <Link to="/register" className="font-medium text-[#4F46E5] hover:underline">
                Create an account
              </Link>
            </p>
          </Card>
        </div>
      </div>
    </PublicLayout>
  )
}

const registerSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  job_title: z.string().optional(),
})

export function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  })

  const onSubmit = async (values: z.infer<typeof registerSchema>) => {
    setError(null)
    try {
      await register(values)
      navigate('/onboarding')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.')
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <Card className="p-7 shadow-[0_10px_30px_-10px_rgba(15,23,42,0.08)]">
          <div className="flex items-center gap-2 text-[#172554]">
            <ShieldCheck className="h-5 w-5" />
            <span className="text-sm font-semibold">GrantReady AI</span>
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-tight text-[#0F172A]">
            Create your GrantReady AI account
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Start preparing compliant, citation-backed grant applications.
          </p>

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-3 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 space-y-4">
            <div>
              <Label htmlFor="reg-name">Full Name</Label>
              <Input id="reg-name" placeholder="Alex Rivera" className="mt-1.5" {...form.register('full_name')} />
              {form.formState.errors.full_name && (
                <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.full_name.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="reg-email">Work Email</Label>
              <Input id="reg-email" type="email" placeholder="alex@nonprofit.org" className="mt-1.5" {...form.register('email')} />
              {form.formState.errors.email && (
                <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="reg-role">Job Title (Optional)</Label>
              <Input id="reg-role" placeholder="Grant Manager" className="mt-1.5" {...form.register('job_title')} />
            </div>
            <div>
              <Label htmlFor="reg-password">Password</Label>
              <Input id="reg-password" type="password" placeholder="At least 8 characters" className="mt-1.5" {...form.register('password')} />
              {form.formState.errors.password && (
                <p className="mt-1 text-xs text-[#DC2626]">{form.formState.errors.password.message}</p>
              )}
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Account
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-[#64748B]">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-[#4F46E5] hover:underline">
              Sign in
            </Link>
          </p>
        </Card>
      </div>
    </PublicLayout>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [stage, setStage] = useState<'request' | 'reset' | 'done'>('request')
  const [info, setInfo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      const res = await api.forgotPassword(email)
      setInfo(res.detail || res.message)
      setStage('reset')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.')
    }
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      await api.resetPassword(token, newPassword)
      setStage('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.')
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <Card className="p-7 shadow-[0_10px_30px_-10px_rgba(15,23,42,0.08)]">
          <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">Reset your password</h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Request a recovery token and choose a new password.
          </p>

          {error && (
            <div className="mt-4 rounded-[10px] border border-[#DC2626]/25 bg-[#DC2626]/5 p-3 text-xs text-[#DC2626]">
              {error}
            </div>
          )}
          {info && (
            <div className="mt-4 rounded-[10px] border border-[#4F46E5]/25 bg-[#4F46E5]/5 p-3 text-xs text-[#172554] break-all">
              {info}
            </div>
          )}

          {stage === 'request' && (
            <form onSubmit={handleRequest} className="mt-5 space-y-4">
              <div>
                <Label htmlFor="fp-email">Account Email</Label>
                <Input
                  id="fp-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <Button type="submit" variant="default" className="w-full">
                Request Reset Token
              </Button>
            </form>
          )}

          {stage === 'reset' && (
            <form onSubmit={handleReset} className="mt-5 space-y-4">
              <div>
                <Label htmlFor="fp-token">Reset Token</Label>
                <Input
                  id="fp-token"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="fp-pw">New Password</Label>
                <Input
                  id="fp-pw"
                  type="password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <Button type="submit" variant="accent" className="w-full">
                Set New Password
              </Button>
            </form>
          )}

          {stage === 'done' && (
            <div className="mt-6 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#16A34A]" />
              <p className="text-sm font-medium text-[#0F172A]">Password updated successfully.</p>
              <Button asChild variant="default" className="w-full">
                <Link to="/login">Return to Sign In</Link>
              </Button>
            </div>
          )}
        </Card>
      </div>
    </PublicLayout>
  )
}
