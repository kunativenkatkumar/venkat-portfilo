# GrantReady AI — REST API Reference (`/api/v1`)

Interactive OpenAPI / Swagger UI is served live at `/docs` and ReDoc at `/redoc`.

## Authentication & Profile
- `POST /api/v1/auth/register` — Register a new user account and return bearer token
- `POST /api/v1/auth/login` — Authenticate and receive JWT access token
- `POST /api/v1/auth/forgot-password` — Request a password reset token
- `POST /api/v1/auth/reset-password` — Reset password with token
- `POST /api/v1/auth/verify-email` — Mark authenticated user's email verified
- `GET /api/v1/auth/me` — Retrieve authenticated profile
- `PUT /api/v1/auth/me` — Update profile details

## Organizations & Team Members
- `POST /api/v1/organizations` — Create an organization (caller becomes `organization_admin`)
- `GET /api/v1/organizations` — List organizations accessible to authenticated user
- `GET /api/v1/organizations/{id}` — Retrieve organization (membership verified)
- `PUT /api/v1/organizations/{id}` — Update organization (org admin verified)
- `POST /api/v1/organizations/{id}/members` — Add registered user to organization
- `PUT /api/v1/organizations/{id}/members/{member_id}` — Update organization role
- `DELETE /api/v1/organizations/{id}/members/{member_id}` — Remove organization member

## Grants, Guidelines & Rules
- `GET /api/v1/grants` — List grants (supports `status`, `search`, `category`, pagination)
- `POST /api/v1/grants` — Create grant program (`super_admin` / `grant_reviewer`)
- `GET /api/v1/grants/{id}` — Retrieve grant with guideline versions and requirements
- `PUT /api/v1/grants/{id}` — Update grant metadata or lifecycle status
- `POST /api/v1/grants/{id}/guidelines` — Upload official PDF/DOCX guideline version & index RAG
- `GET /api/v1/guidelines/{id}/status` — Inspect guideline processing & approval status
- `POST /api/v1/guidelines/{id}/approve` — Approve guideline version (`super_admin` / `grant_reviewer`)
- `POST /api/v1/grants/{id}/requirements` — Create authoritative rule-backed requirement
- `PUT /api/v1/requirements/{id}` — Approve AI-proposed rule or update condition version

## Applications, Compliance & Readiness
- `POST /api/v1/applications` — Create draft application (auto-saves wizard progress)
- `GET /api/v1/applications` — List tenant-isolated applications
- `GET /api/v1/applications/{id}` — Fetch application with project and venue context
- `PUT /api/v1/applications/{id}` — Update wizard step, project, or venue information
- `POST /api/v1/applications/{id}/analyze` — Run LangGraph 5-agent compliance pipeline
- `GET /api/v1/applications/{id}/requirements` — Retrieve evaluated conditional checklist
- `POST /api/v1/applications/{id}/documents` — Upload supporting document (auto-versioned)
- `GET /api/v1/applications/{id}/documents` — List documents attached to application
- `GET /api/v1/applications/{id}/readiness` — Compute readiness metrics & citations
- `GET /api/v1/applications/{id}/readiness/pdf` — Download PDF Application Readiness Report
- `POST /api/v1/applications/{id}/review` — Approve readiness or submit application
- `GET /api/v1/applications/{id}/history` — Retrieve organization audit history

## Document Center & Verification
- `GET /api/v1/documents` — List tenant-accessible documents (`include_history=true` for all versions)
- `GET /api/v1/documents/{id}/download-url` — Issue time-limited signed private download URL
- `POST /api/v1/documents/{id}/verify` — Run Document Verification Agent check
- `POST /api/v1/documents/{id}/review` — Human reviewer approval/rejection with comments
- `DELETE /api/v1/documents/{id}` — Soft-delete document and recalculate readiness

## AI Assistant, Agent Monitoring & Admin
- `POST /api/v1/assistant/chat` — RAG-grounded assistant chat (`stream=true` for SSE)
- `GET /api/v1/agent-runs/{id}` — Inspect LangGraph run status, logs, and evidence
- `POST /api/v1/agent-runs/{id}/retry` — Retry failed or incomplete agent execution
- `GET /api/v1/notifications` & `POST /api/v1/notifications/{id}/read` — Notifications
- `GET /api/v1/admin/*` — Admin overview, users, organizations, guidelines, requirements, agent runs, audit logs, system settings
