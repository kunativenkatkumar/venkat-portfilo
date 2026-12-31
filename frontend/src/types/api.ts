export interface UserProfile {
  id: string
  email: string
  full_name: string
  role: 'super_admin' | 'organization_admin' | 'application_manager' | 'team_member' | 'grant_reviewer'
  email_verified: boolean
  is_active: boolean
  phone?: string | null
  job_title?: string | null
  avatar_url?: string | null
  created_at: string
}

export interface AuthTokenResponse {
  access_token: string
  token_type: string
  auth_provider: string
  user: UserProfile
}

export interface OrganizationMember {
  id: string
  organization_id: string
  user_id: string
  role: 'organization_admin' | 'application_manager' | 'team_member' | 'grant_reviewer'
  user_email?: string | null
  user_name?: string | null
  created_at: string
}

export interface Organization {
  id: string
  name: string
  organization_type: string
  registration_number: string
  contact_person: string
  email: string
  phone: string
  address: string
  country: string
  website?: string | null
  annual_budget?: number | null
  created_by?: string | null
  created_at: string
  updated_at: string
  members: OrganizationMember[]
}

export interface GrantGuideline {
  id: string
  grant_id: string
  version: string
  title: string
  upload_date: string
  effective_date?: string | null
  file_name: string
  file_size_bytes: number
  mime_type: string
  checksum_sha256: string
  processing_status: 'pending' | 'processing' | 'indexed' | 'failed'
  processing_error?: string | null
  approval_status: 'pending' | 'approved' | 'rejected' | 'superseded'
  approved_by?: string | null
  approved_at?: string | null
  page_count: number
  ocr_used: boolean
}

export interface RequirementCondition {
  id: string
  requirement_id: string
  rule_version: number
  logic_operator: 'AND' | 'OR'
  condition_expression: Record<string, unknown>
  description: string
  created_at: string
}

export interface Requirement {
  id: string
  grant_id: string
  guideline_id: string
  guideline_version: string
  name: string
  description: string
  document_type_code: string
  category: 'mandatory' | 'conditional' | 'optional'
  origin: 'admin_authoritative' | 'ai_proposed'
  approval_status: 'pending' | 'approved' | 'rejected'
  approved_by?: string | null
  approved_at?: string | null
  source_reference: string
  source_page?: number | null
  source_excerpt?: string | null
  rule_version: number
  is_active: boolean
  conditions: RequirementCondition[]
}

export interface Grant {
  id: string
  title: string
  funding_organization: string
  description: string
  funding_amount: number
  min_funding: number
  max_funding: number
  eligibility_criteria: Record<string, unknown>
  application_deadline?: string | null
  geographic_restrictions: string[]
  project_categories: string[]
  status: 'draft' | 'active' | 'closed' | 'archived'
  is_demo: boolean
  created_at: string
  updated_at: string
  guidelines: GrantGuideline[]
  requirements: Requirement[]
}

export interface ProjectData {
  id?: string
  application_id?: string
  title: string
  description: string
  category: string
  funding_requested: number
  duration_months: number
  target_beneficiaries: string
  estimated_beneficiary_count?: number | null
  involves_minors: boolean
  involves_food_or_health: boolean
  involves_construction_or_renovation: boolean
  extra_attributes?: Record<string, unknown>
}

export interface VenueData {
  id?: string
  application_id?: string
  venue_type: 'public' | 'private' | 'rented' | 'community_center' | 'school' | 'other'
  venue_name: string
  address: string
  owner_name?: string | null
  has_written_permission?: boolean | null
  lease_expires_at?: string | null
  capacity?: number | null
  requires_municipal_permit?: boolean | null
  extra_attributes?: Record<string, unknown>
}

export interface Application {
  id: string
  organization_id: string
  grant_id: string
  guideline_id?: string | null
  guideline_version?: string | null
  created_by?: string | null
  title: string
  current_step: number
  status: 'draft' | 'in_progress' | 'incomplete' | 'needs_review' | 'ready_for_submission' | 'submitted'
  eligibility_status: 'eligible' | 'ineligible' | 'needs_clarification' | 'pending'
  readiness_score: number
  total_mandatory_count: number
  approved_mandatory_count: number
  missing_mandatory_count: number
  under_review_count: number
  unresolved_conditions_count: number
  submitted_at?: string | null
  last_analyzed_at?: string | null
  is_demo: boolean
  created_at: string
  updated_at: string
  grant_title?: string | null
  organization_name?: string | null
  project?: ProjectData | null
  venue?: VenueData | null
}

export interface ApplicationRequirementItem {
  id: string
  application_id: string
  requirement_id: string
  guideline_version: string
  applicability: 'applicable' | 'not_applicable' | 'needs_clarification'
  document_status: 'missing' | 'uploaded' | 'under_review' | 'approved' | 'rejected'
  is_mandatory_effective: boolean
  evidence_summary: string
  source_reference: string
  clarification_reason?: string | null
  rule_evaluation_trace: Record<string, unknown>
  is_ai_suggestion: boolean
  evaluated_at: string
  requirement_name?: string | null
  requirement_description?: string | null
  requirement_category?: string | null
  document_type_code?: string | null
  approval_status?: string | null
}

export interface DocumentReview {
  id: string
  document_id: string
  reviewer_id?: string | null
  reviewer_type: 'human' | 'ai_agent'
  decision: string
  comments: string
  findings: Record<string, unknown>
  created_at: string
}

export interface UploadedDocument {
  id: string
  organization_id: string
  application_id: string
  application_requirement_id?: string | null
  uploaded_by?: string | null
  file_name: string
  mime_type: string
  file_size_bytes: number
  checksum_sha256: string
  version: number
  parent_document_id?: string | null
  is_latest: boolean
  status: 'uploaded' | 'processing' | 'under_review' | 'approved' | 'rejected'
  predicted_category?: string | null
  classification_confidence?: number | null
  extracted_text_preview?: string | null
  readability_score?: number | null
  detected_expiry_date?: string | null
  needs_human_review: boolean
  verification_notes?: string | null
  created_at: string
  updated_at: string
  reviews: DocumentReview[]
}

export interface ReadinessReport {
  application_id: string
  application_title: string
  organization_name: string
  grant_title: string
  guideline_version?: string | null
  readiness_status: string
  eligibility_status: string
  completion_percentage: number
  total_applicable_mandatory: number
  uploaded_documents_count: number
  missing_documents_count: number
  under_review_count: number
  approved_documents_count: number
  unresolved_conditions_count: number
  optional_requirements_count: number
  missing_items: ApplicationRequirementItem[]
  unresolved_items: ApplicationRequirementItem[]
  checklist: ApplicationRequirementItem[]
  eligibility_findings: Array<{ criterion: string; status: string; detail: string }>
  citations: Array<{
    agent_name: string
    claim_type: string
    finding: string
    page_number?: number | null
    section?: string | null
    guideline_version?: string | null
    is_verified_rule: boolean
  }>
  generated_at: string
}

export interface CitationRef {
  grant_id: string
  guideline_id: string
  guideline_version: string
  page_number: number
  section: string
  chunk_id: string
  original_text: string
  score?: number | null
}

export interface AssistantChatResponse {
  answer: string
  used_llm: boolean
  evidence_status: string
  citations: CitationRef[]
  suggested_questions: string[]
  warnings: string[]
}

export interface AgentEvidence {
  id: string
  agent_run_id: string
  agent_name: string
  claim_type: string
  finding: string
  confidence: number
  page_number?: number | null
  section?: string | null
  guideline_version?: string | null
  source_excerpt?: string | null
  is_verified_rule: boolean
  created_at: string
}

export interface AgentRun {
  id: string
  organization_id?: string | null
  application_id?: string | null
  grant_id?: string | null
  workflow_name: string
  celery_task_id?: string | null
  status: string
  current_node?: string | null
  attempt_count: number
  output_state: Record<string, unknown>
  agent_logs: Array<{ timestamp: string; node: string; message: string }>
  error_message?: string | null
  started_at?: string | null
  completed_at?: string | null
  created_at: string
  evidences: AgentEvidence[]
}

export interface NotificationItem {
  id: string
  user_id: string
  organization_id?: string | null
  title: string
  message: string
  category: string
  link?: string | null
  is_read: boolean
  created_at: string
}

export interface AuditLogItem {
  id: string
  organization_id?: string | null
  actor_id?: string | null
  actor_email?: string | null
  action: string
  resource_type: string
  resource_id?: string | null
  details: Record<string, unknown>
  ip_address?: string | null
  created_at: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}
