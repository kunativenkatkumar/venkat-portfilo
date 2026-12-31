import type {
  AgentRun,
  Application,
  ApplicationRequirementItem,
  AssistantChatResponse,
  AuditLogItem,
  AuthTokenResponse,
  Grant,
  GrantGuideline,
  NotificationItem,
  Organization,
  OrganizationMember,
  PaginatedResponse,
  ReadinessReport,
  Requirement,
  UploadedDocument,
  UserProfile,
} from '@/types/api'

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000/api/v1'
const TOKEN_KEY = 'grantready_access_token'

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.status = status
    this.detail = detail
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers = new Headers(options.headers)
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const json = await res.json()
      detail = json.detail || json.message || detail
    } catch {
      // keep statusText
    }
    throw new ApiError(res.status, detail)
  }
  if (res.status === 204) {
    return undefined as T
  }
  return res.json() as Promise<T>
}

export const api = {
  baseUrl: API_BASE,

  health: () => request<{ status: string; openai_configured: boolean; supabase_configured: boolean; database_dialect: string; tesseract_available: boolean }>('/health'),

  // Auth
  register: (payload: { email: string; password: string; full_name: string; phone?: string; job_title?: string }) =>
    request<AuthTokenResponse>('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    request<AuthTokenResponse>('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  forgotPassword: (email: string) =>
    request<{ message: string; detail?: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (token: string, new_password: string) =>
    request<{ message: string }>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, new_password }) }),
  verifyEmail: () => request<UserProfile>('/auth/verify-email', { method: 'POST' }),
  getMe: () => request<UserProfile>('/auth/me'),
  updateMe: (payload: { full_name?: string; phone?: string; job_title?: string }) =>
    request<UserProfile>('/auth/me', { method: 'PUT', body: JSON.stringify(payload) }),

  // Organizations
  listOrganizations: () => request<Organization[]>('/organizations'),
  createOrganization: (payload: Record<string, unknown>) =>
    request<Organization>('/organizations', { method: 'POST', body: JSON.stringify(payload) }),
  getOrganization: (id: string) => request<Organization>(`/organizations/${id}`),
  updateOrganization: (id: string, payload: Record<string, unknown>) =>
    request<Organization>(`/organizations/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  inviteMember: (orgId: string, payload: { email: string; role: string }) =>
    request<OrganizationMember>(`/organizations/${orgId}/members`, { method: 'POST', body: JSON.stringify(payload) }),
  updateMemberRole: (orgId: string, memberId: string, role: string) =>
    request<OrganizationMember>(`/organizations/${orgId}/members/${memberId}`, { method: 'PUT', body: JSON.stringify({ role }) }),
  removeMember: (orgId: string, memberId: string) =>
    request<{ message: string }>(`/organizations/${orgId}/members/${memberId}`, { method: 'DELETE' }),

  // Grants & Guidelines
  listGrants: (params?: { status?: string; search?: string; category?: string }) => {
    const qs = new URLSearchParams()
    if (params?.status) qs.set('status', params.status)
    if (params?.search) qs.set('search', params.search)
    if (params?.category) qs.set('category', params.category)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return request<PaginatedResponse<Grant>>(`/grants${suffix}`)
  },
  getGrant: (id: string) => request<Grant>(`/grants/${id}`),
  createGrant: (payload: Record<string, unknown>) =>
    request<Grant>('/grants', { method: 'POST', body: JSON.stringify(payload) }),
  updateGrant: (id: string, payload: Record<string, unknown>) =>
    request<Grant>(`/grants/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  uploadGuideline: (grantId: string, formData: FormData) =>
    request<GrantGuideline>(`/grants/${grantId}/guidelines`, { method: 'POST', body: formData }),
  approveGuideline: (guidelineId: string) =>
    request<GrantGuideline>(`/guidelines/${guidelineId}/approve`, { method: 'POST' }),
  createRequirement: (grantId: string, payload: Record<string, unknown>) =>
    request<Requirement>(`/grants/${grantId}/requirements`, { method: 'POST', body: JSON.stringify(payload) }),
  updateRequirement: (reqId: string, payload: Record<string, unknown>) =>
    request<Requirement>(`/requirements/${reqId}`, { method: 'PUT', body: JSON.stringify(payload) }),

  // Applications
  listApplications: (organizationId?: string) =>
    request<Application[]>(organizationId ? `/applications?organization_id=${organizationId}` : '/applications'),
  createApplication: (payload: Record<string, unknown>) =>
    request<Application>('/applications', { method: 'POST', body: JSON.stringify(payload) }),
  getApplication: (id: string) => request<Application>(`/applications/${id}`),
  updateApplication: (id: string, payload: Record<string, unknown>) =>
    request<Application>(`/applications/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  analyzeApplication: (id: string) =>
    request<{ agent_run_id: string; job_id?: string; status: string; message: string }>(`/applications/${id}/analyze`, {
      method: 'POST',
    }),
  getApplicationRequirements: (id: string) =>
    request<ApplicationRequirementItem[]>(`/applications/${id}/requirements`),
  uploadApplicationDocument: (id: string, formData: FormData) =>
    request<UploadedDocument>(`/applications/${id}/documents`, { method: 'POST', body: formData }),
  listApplicationDocuments: (id: string) =>
    request<UploadedDocument[]>(`/applications/${id}/documents`),
  getReadinessReport: (id: string) => request<ReadinessReport>(`/applications/${id}/readiness`),
  downloadReadinessPdf: async (id: string, filename = 'readiness_report.pdf') => {
    const token = getStoredToken()
    const res = await fetch(`${API_BASE}/applications/${id}/readiness/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new ApiError(res.status, 'Failed to download PDF report.')
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  },
  reviewApplication: (id: string, decision: string, notes: string) =>
    request<Application>(`/applications/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, notes }) }),
  getApplicationHistory: (id: string) => request<AuditLogItem[]>(`/applications/${id}/history`),

  // Documents
  listDocuments: (includeHistory = false) =>
    request<UploadedDocument[]>(`/documents?include_history=${includeHistory}`),
  getSignedDownloadUrl: (docId: string) =>
    request<{ download_url: string; expires_in_seconds: number }>(`/documents/${docId}/download-url`),
  verifyDocument: (docId: string) =>
    request<UploadedDocument>(`/documents/${docId}/verify`, { method: 'POST' }),
  reviewDocument: (docId: string, decision: 'approved' | 'rejected' | 'needs_review', comments: string) =>
    request<UploadedDocument>(`/documents/${docId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, comments }),
    }),
  deleteDocument: (docId: string) =>
    request<{ message: string }>(`/documents/${docId}`, { method: 'DELETE' }),

  // Assistant
  chatAssistant: (payload: {
    grant_id?: string
    application_id?: string
    message: string
    history: Array<{ role: 'user' | 'assistant'; content: string }>
    stream?: boolean
  }) => request<AssistantChatResponse>('/assistant/chat', { method: 'POST', body: JSON.stringify(payload) }),

  streamAssistant: async (
    payload: {
      grant_id?: string
      application_id?: string
      message: string
      history: Array<{ role: 'user' | 'assistant'; content: string }>
    },
    onDelta: (chunk: string) => void
  ): Promise<AssistantChatResponse> => {
    const token = getStoredToken()
    const res = await fetch(`${API_BASE}/assistant/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ ...payload, stream: true }),
    })
    if (!res.ok || !res.body) {
      throw new ApiError(res.status, 'Failed to stream assistant response.')
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let finalPayload: AssistantChatResponse | null = null
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const events = buffer.split('\n\n')
      buffer = events.pop() || ''
      for (const evt of events) {
        if (!evt.startsWith('data: ')) continue
        const data = JSON.parse(evt.slice(6))
        if (data.type === 'delta') {
          onDelta(data.content)
        } else if (data.type === 'final') {
          finalPayload = data.payload as AssistantChatResponse
        }
      }
    }
    if (!finalPayload) throw new ApiError(500, 'Stream ended before final payload.')
    return finalPayload
  },

  // Agents & Notifications
  getAgentRun: (id: string) => request<AgentRun>(`/agent-runs/${id}`),
  retryAgentRun: (id: string) => request<AgentRun>(`/agent-runs/${id}/retry`, { method: 'POST' }),
  listNotifications: () => request<NotificationItem[]>('/notifications'),
  markNotificationRead: (id: string) => request<NotificationItem>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request<{ message: string }>('/notifications/read-all', { method: 'POST' }),

  // Admin
  adminOverview: () => request<Record<string, number>>('/admin/overview'),
  adminUsers: () => request<UserProfile[]>('/admin/users'),
  adminUpdateUser: (id: string, payload: { role: string; is_active?: boolean }) =>
    request<UserProfile>(`/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  adminOrganizations: () => request<Organization[]>('/admin/organizations'),
  adminGuidelines: () => request<GrantGuideline[]>('/admin/guidelines'),
  adminRequirements: () => request<Requirement[]>('/admin/requirements'),
  adminAgentRuns: () => request<AgentRun[]>('/admin/agent-runs'),
  adminAuditLogs: () => request<AuditLogItem[]>('/admin/audit-logs'),
  adminSystemSettings: () => request<Record<string, unknown>>('/admin/system-settings'),
}
