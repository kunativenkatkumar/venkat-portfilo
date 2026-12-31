import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { AuthProvider } from '@/context/AuthContext'
import { AppRoutes } from '@/App'

function renderAt(route: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={[route]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

describe('GrantReady AI Frontend', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('renders the hero headline, interactive compliance simulator, and switches rules cleanly', async () => {
    const user = userEvent.setup()
    renderAt('/')
    expect(screen.getByText('Never miss a grant requirement again.')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Get Started/i }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('link', { name: /Explore Features/i })).toBeInTheDocument()
    expect(screen.getByText('Venue Permission Letter')).toBeInTheDocument()
    expect(screen.getByText('Youth Safeguarding Policy')).toBeInTheDocument()

    // Switch simulator venue to Public Park
    await user.click(screen.getByRole('button', { name: /Public Park/i }))
    expect(screen.getByText('Municipal Public Space Permit')).toBeInTheDocument()
    expect(screen.queryByText('Venue Permission Letter')).not.toBeInTheDocument()

    // Toggle Youth / Minors off
    await user.click(screen.getByRole('button', { name: /Youth \/ Minors/i }))
    expect(screen.queryByText('Youth Safeguarding Policy')).not.toBeInTheDocument()
  })

  it('navigates public pages and toggles mobile navigation', async () => {
    const user = userEvent.setup()
    renderAt('/features')
    expect(screen.getByText(/Enterprise compliance precision/i)).toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: /Toggle navigation/i })
    await user.click(toggle)
    await user.click(screen.getAllByRole('link', { name: /How It Works/i })[0])
    expect(await screen.findByText(/Transparent workflow from guideline PDF/i)).toBeInTheDocument()
  })

  it('validates Contact form required fields', async () => {
    const user = userEvent.setup()
    renderAt('/contact')
    expect(screen.getByText('Talk with the GrantReady AI team')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Send Message/i }))
    expect(await screen.findByText(/Please enter your name/i)).toBeInTheDocument()
  })

  it('validates login form and redirects unauthenticated dashboard and admin access to login', async () => {
    const user = userEvent.setup()
    renderAt('/admin')
    expect(await screen.findByText('Sign in to your workspace')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Sign In$/i }))
    expect(await screen.findByText(/Enter a valid email address/i)).toBeInTheDocument()
  })

  it('validates registration form password length', async () => {
    const user = userEvent.setup()
    renderAt('/register')
    await user.type(screen.getByLabelText(/Full Name/i), 'Jordan Taylor')
    await user.type(screen.getByLabelText(/Work Email/i), 'jordan@org.org')
    await user.type(screen.getByLabelText(/^Password$/i), 'short')
    await user.click(screen.getByRole('button', { name: /Create Account/i }))

    await waitFor(() => {
      expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument()
    })
  })
})
