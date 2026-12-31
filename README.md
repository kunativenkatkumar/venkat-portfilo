# GrantReady AI

**Tagline:** *Every requirement. Every document. Every grant application ready.*

GrantReady AI is an enterprise AI-powered grant application preparation and compliance platform designed for community organizations, nonprofits, charities, local associations, and grant administrators. It ingests official grant guidelines into a page-cited RAG pipeline, evaluates organization eligibility and conditional attachment requirements using a deterministic Python rule engine and a 5-agent LangGraph workflow, verifies uploaded documents, and generates submission-readiness reports.

---

## Key Capabilities

- **Official Guideline RAG Pipeline**: PDF/DOCX extraction via PyMuPDF and `python-docx`, Tesseract OCR fallback for scanned PDFs/images, ~700-token chunks with 100-token overlap preserving page numbers and sections, `sentence-transformers/all-MiniLM-L6-v2` embeddings, ChromaDB vector search, and hybrid semantic + keyword retrieval strictly isolated per grant.
- **Deterministic Conditional Requirement Engine**: Evaluates `AND`, `OR`, `eq`, `neq`, `contains`, `in`, `gt`, `lt`, `date_gt`, `date_lt`, and `missing` predicates against organization, project, and venue context (`private`, `rented`, `public`, `community_center`, `school`, `other`), clearly separating requirement applicability from document upload status and verified rules from AI suggestions.
- **5-Agent LangGraph Compliance Orchestration**:
  `START -> Grant Analyzer -> Eligibility Agent -> Requirement Agent -> Deterministic Rule Engine -> Document Agent -> Compliance Agent -> Human Review -> Final Report -> END`
  with persistent run state, retry recovery, step logs, and evidence tracking.
- **Document Management & Verification**: Validates magic bytes, extensions, and file sizes; stores files in private Supabase Storage (or signed local private storage in dev); classifies documents; scores readability; detects expiration dates; tracks versions; and enforces human review before submission readiness.
- **35 Complete Web Screens**: 10 public marketing/auth pages, 15 authenticated workspace/wizard/assistant/readiness screens, and 10 governance/admin screens.
- **Security & Multi-Tenancy**: Supabase JWT verification (plus local HS256 JWT mode), organization membership enforcement, PostgreSQL Row Level Security (`infrastructure/postgres/rls_policies.sql`), prompt injection sanitization (`<untrusted_document>` isolation), rate limiting, and immutable audit logs.

---

## Project Structure

```text
grantready-ai/
├── frontend/                  # React + TypeScript + Vite + Tailwind + shadcn/ui
├── backend/
│   ├── app/
│   │   ├── api/v1/            # FastAPI REST endpoints (/api/v1)
│   │   ├── agents/            # LangGraph 5-agent workflow & grounded OpenAI client
│   │   ├── rag/               # ChromaDB + SentenceTransformer RAG & evaluation
│   │   ├── rules/             # Deterministic conditional rule engine & readiness math
│   │   ├── services/          # Extraction, storage, guideline ingestion, PDF report, seed
│   │   ├── database/          # SQLAlchemy 2.0 models (18 tables) & session management
│   │   ├── schemas/           # Pydantic v2 request/response schemas
│   │   ├── workers/           # Celery worker tasks
│   │   └── core/              # Config, security/RBAC, structured logging, audit logs
│   ├── alembic/               # Alembic database migrations
│   ├── tests/                 # Pytest unit, RAG, rule engine, security, and API tests
│   ├── requirements.txt
│   └── Dockerfile
├── workers/                   # Celery worker entrypoint
├── infrastructure/
│   ├── postgres/rls_policies.sql
│   └── render.yaml
├── docs/
│   └── DEPLOYMENT.md
├── docker-compose.yml
└── .env.example
```

---

## Quick Start (Local Development)

### 1. Environment Configuration
Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

> **External Credentials Notice:**
> - **OpenAI (`OPENAI_API_KEY`)**: Required for generative AI assistant synthesis and LLM-enhanced extraction. Without it, GrantReady AI safely returns retrieval-grounded guideline excerpts and deterministic rule evaluations without fabricating AI outputs.
> - **Supabase (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`) & PostgreSQL (`DATABASE_URL`)**: Required for production Supabase Auth, private Supabase Storage buckets, and PostgreSQL RLS. For local development without external credentials, the backend defaults to SQLite, local HS256 JWT authentication, and HMAC-signed private local storage.
> - **Tesseract OCR (`tesseract`)**: Required on the host PATH (included automatically in `backend/Dockerfile`) to OCR scanned PDFs and image uploads.

### 2. Backend Setup

```bash
cd backend
# Activate or create Python 3.12 environment
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

API documentation is available at `http://localhost:8000/docs` and `http://localhost:8000/redoc`.

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### 4. Development Demo Data & Credentials
When `DEMO_DATA_ENABLED=true` and the database is empty on startup, GrantReady AI seeds 3 clearly labeled fictional **Demo Data** grants (with real generated PDF guidelines indexed in ChromaDB) and two development test accounts:
- **Demo Applicant**: `demo@communityhub.org` / `DemoPass123!`
- **Demo Super Admin**: `admin@grantready.local` / `AdminPass123!`

Disable demo seeding in production by setting `DEMO_DATA_ENABLED=false`.

---

## Running Tests

### Backend (Pytest)
```bash
cd backend
pytest -v
```

### Frontend (Vitest + TypeScript + Build)
```bash
cd frontend
npm run build
npm test
```

### End-to-End (Playwright)
With backend (`:8000`) and frontend (`:5173`) running:
```bash
cd frontend
npx playwright test
```

---

## Docker Compose (PostgreSQL + Redis + Backend + Celery Worker)

```bash
docker compose up --build
```

Apply PostgreSQL Row Level Security policies after initial Alembic migration:
```bash
psql "$DATABASE_URL" -f infrastructure/postgres/rls_policies.sql
```
