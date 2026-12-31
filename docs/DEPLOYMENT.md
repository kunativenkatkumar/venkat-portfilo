# GrantReady AI — Deployment & Operations Guide

## 1. Architecture Overview

| Component | Recommended Host | Key Requirements |
|---|---|---|
| Frontend (`frontend/`) | Vercel | `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| Backend API (`backend/`) | Render / Cloud Run / Container | `backend/Dockerfile`, port `8000`, `alembic upgrade head` |
| Celery Worker (`workers/`) | Render Background Worker | `celery -A app.workers.celery_app worker --loglevel=info` |
| Database & Auth & Storage | Supabase (PostgreSQL 16) | Private storage bucket `grantready-documents`, RLS SQL applied |
| Broker / Cache | Managed Redis / Upstash | `REDIS_URL`, `CELERY_TASK_ALWAYS_EAGER=false` |

## 2. Database Migrations & PostgreSQL Row Level Security

1. Run Alembic migrations against PostgreSQL:
   ```bash
   cd backend
   alembic upgrade head
   ```
2. Apply Row Level Security policies:
   ```bash
   psql "$DATABASE_URL" -f ../infrastructure/postgres/rls_policies.sql
   ```
3. **Database Backup Strategy**:
   - Enable daily automated Point-in-Time Recovery (PITR) snapshots in Supabase / managed PostgreSQL.
   - Schedule nightly `pg_dump --format=custom --no-owner` exports to encrypted object storage with 30-day retention.
   - Preserve `grant_guidelines` and `guideline_chunks` immutably; never overwrite historical guideline versions.

## 3. Supabase Private Storage Setup

1. Create a **private** storage bucket named `grantready-documents` (not public).
2. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, and `SUPABASE_JWT_SECRET` in backend environment variables.
3. Never expose `SUPABASE_SERVICE_ROLE_KEY` or `OPENAI_API_KEY` to frontend `VITE_*` variables.

## 4. Vercel Frontend Deployment

1. Import `grantready-ai/frontend` in Vercel (`frontend/vercel.json` handles SPA routing).
2. Set environment variables:
   - `VITE_API_BASE_URL=https://api.your-domain.com/api/v1`
   - `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<anon-key>`
3. Build command: `npm run build`, Output directory: `dist`.

## 5. Render Backend & Celery Worker Deployment

Use `infrastructure/render.yaml` Blueprint or configure two Docker services from `backend/Dockerfile`:
- **Web API**: `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000`
- **Worker**: `celery -A app.workers.celery_app worker --loglevel=info --concurrency=2`
- Set `CELERY_TASK_ALWAYS_EAGER=false`, `ENVIRONMENT=production`, `DEMO_DATA_ENABLED=false`, and strict `CORS_ORIGINS`.
