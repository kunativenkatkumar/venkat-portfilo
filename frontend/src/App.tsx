import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { LoadingState } from '@/components/ui/state-blocks'
import { LandingPage } from '@/pages/public/LandingPage'
import {
  AboutPage,
  ContactPage,
  FeaturesPage,
  HowItWorksPage,
  PrivacyPage,
  TermsPage,
} from '@/pages/public/PublicInfoPages'
import { ForgotPasswordPage, LoginPage, RegisterPage } from '@/pages/public/AuthPages'
import { OnboardingPage, OrganizationSetupPage } from '@/pages/app/OnboardingPages'
import { DashboardPage } from '@/pages/app/DashboardPage'
import { GrantDetailsPage, GrantExplorerPage } from '@/pages/app/GrantsPages'
import { ApplicationWizardPage } from '@/pages/app/ApplicationWizardPage'
import {
  ApplicationReadinessPage,
  ApplicationsListPage,
  ApplicationWorkspacePage,
} from '@/pages/app/ApplicationWorkspacePage'
import { DocumentCenterPage } from '@/pages/app/DocumentCenterPage'
import { AssistantPage } from '@/pages/app/AssistantPage'
import {
  NotificationsPage,
  OrganizationSettingsPage,
  ProfileSettingsPage,
  TeamManagementPage,
} from '@/pages/app/AccountPages'
import {
  AdminDashboardPage,
  AdminGrantsPage,
  AdminGuidelinesPage,
  AdminOrganizationsPage,
  AdminUsersPage,
} from '@/pages/admin/AdminPages'
import {
  AdminAgentsPage,
  AdminAuditLogsPage,
  AdminRequirementsPage,
  AdminReviewPage,
  AdminSystemSettingsPage,
} from '@/pages/admin/AdminGovernancePages'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
})

function ProtectedRoute({
  children,
  adminOnly = false,
}: {
  children: React.ReactNode
  adminOnly?: boolean
}) {
  const { user, isLoading } = useAuth()
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
        <div className="w-full max-w-md">
          <LoadingState message="Verifying workspace session..." />
        </div>
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (adminOnly && user.role !== 'super_admin' && user.role !== 'grant_reviewer') {
    return <Navigate to="/dashboard" replace />
  }
  return <>{children}</>
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Website (1-10) */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/features" element={<FeaturesPage />} />
      <Route path="/how-it-works" element={<HowItWorksPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />

      {/* Authenticated Application (11-25) */}
      <Route path="/onboarding" element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
      <Route path="/organization-setup" element={<ProtectedRoute><OrganizationSetupPage /></ProtectedRoute>} />
      <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path="/grants" element={<ProtectedRoute><GrantExplorerPage /></ProtectedRoute>} />
      <Route path="/grants/:id" element={<ProtectedRoute><GrantDetailsPage /></ProtectedRoute>} />
      <Route path="/applications" element={<ProtectedRoute><ApplicationsListPage /></ProtectedRoute>} />
      <Route path="/applications/history" element={<ProtectedRoute><ApplicationsListPage /></ProtectedRoute>} />
      <Route path="/applications/new" element={<ProtectedRoute><ApplicationWizardPage /></ProtectedRoute>} />
      <Route path="/applications/:id" element={<ProtectedRoute><ApplicationWorkspacePage /></ProtectedRoute>} />
      <Route path="/applications/:id/readiness" element={<ProtectedRoute><ApplicationReadinessPage /></ProtectedRoute>} />
      <Route path="/documents" element={<ProtectedRoute><DocumentCenterPage /></ProtectedRoute>} />
      <Route path="/assistant" element={<ProtectedRoute><AssistantPage /></ProtectedRoute>} />
      <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
      <Route path="/team" element={<ProtectedRoute><TeamManagementPage /></ProtectedRoute>} />
      <Route path="/settings/profile" element={<ProtectedRoute><ProfileSettingsPage /></ProtectedRoute>} />
      <Route path="/settings/organization" element={<ProtectedRoute><OrganizationSettingsPage /></ProtectedRoute>} />

      {/* Administration (26-35) */}
      <Route path="/admin" element={<ProtectedRoute adminOnly><AdminDashboardPage /></ProtectedRoute>} />
      <Route path="/admin/users" element={<ProtectedRoute adminOnly><AdminUsersPage /></ProtectedRoute>} />
      <Route path="/admin/organizations" element={<ProtectedRoute adminOnly><AdminOrganizationsPage /></ProtectedRoute>} />
      <Route path="/admin/grants" element={<ProtectedRoute adminOnly><AdminGrantsPage /></ProtectedRoute>} />
      <Route path="/admin/guidelines" element={<ProtectedRoute adminOnly><AdminGuidelinesPage /></ProtectedRoute>} />
      <Route path="/admin/requirements" element={<ProtectedRoute adminOnly><AdminRequirementsPage /></ProtectedRoute>} />
      <Route path="/admin/agents" element={<ProtectedRoute adminOnly><AdminAgentsPage /></ProtectedRoute>} />
      <Route path="/admin/review" element={<ProtectedRoute adminOnly><AdminReviewPage /></ProtectedRoute>} />
      <Route path="/admin/audit-logs" element={<ProtectedRoute adminOnly><AdminAuditLogsPage /></ProtectedRoute>} />
      <Route path="/admin/settings" element={<ProtectedRoute adminOnly><AdminSystemSettingsPage /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
