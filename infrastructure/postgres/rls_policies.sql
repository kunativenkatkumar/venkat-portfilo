-- GrantReady AI — PostgreSQL Row Level Security (RLS) & Backup Reference
-- Applied after Alembic schema migrations on PostgreSQL / Supabase Postgres.

-- Helper function to resolve current authenticated profile ID from Supabase JWT or session GUC
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid AS $$
BEGIN
  RETURN COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid,
    NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS boolean AS $$
DECLARE
  user_role text;
BEGIN
  SELECT role INTO user_role FROM profiles WHERE id = app_current_user_id();
  RETURN user_role = 'super_admin';
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION app_is_org_member(target_org_id uuid) RETURNS boolean AS $$
BEGIN
  IF app_is_super_admin() THEN
    RETURN TRUE;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM organization_members
    WHERE organization_id = target_org_id
      AND user_id = app_current_user_id()
      AND deleted_at IS NULL
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Enable RLS across tenant-scoped tables
ALTER TABLE IF EXISTS profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS application_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS uploaded_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS document_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS agent_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update their own profile; super_admin sees all
DROP POLICY IF EXISTS profiles_self_or_admin ON profiles;
CREATE POLICY profiles_self_or_admin ON profiles
  USING (id = app_current_user_id() OR app_is_super_admin());

-- Organizations: visible only to active members or super_admin
DROP POLICY IF EXISTS org_member_isolation ON organizations;
CREATE POLICY org_member_isolation ON organizations
  USING (app_is_org_member(id));

DROP POLICY IF EXISTS org_members_isolation ON organization_members;
CREATE POLICY org_members_isolation ON organization_members
  USING (app_is_org_member(organization_id));

-- Applications & downstream artifacts: strict organization multi-tenancy
DROP POLICY IF EXISTS applications_tenant_isolation ON applications;
CREATE POLICY applications_tenant_isolation ON applications
  USING (app_is_org_member(organization_id));

DROP POLICY IF EXISTS projects_tenant_isolation ON projects;
CREATE POLICY projects_tenant_isolation ON projects
  USING (
    EXISTS (
      SELECT 1 FROM applications a
      WHERE a.id = projects.application_id AND app_is_org_member(a.organization_id)
    )
  );

DROP POLICY IF EXISTS venues_tenant_isolation ON venues;
CREATE POLICY venues_tenant_isolation ON venues
  USING (
    EXISTS (
      SELECT 1 FROM applications a
      WHERE a.id = venues.application_id AND app_is_org_member(a.organization_id)
    )
  );

DROP POLICY IF EXISTS app_reqs_tenant_isolation ON application_requirements;
CREATE POLICY app_reqs_tenant_isolation ON application_requirements
  USING (
    EXISTS (
      SELECT 1 FROM applications a
      WHERE a.id = application_requirements.application_id AND app_is_org_member(a.organization_id)
    )
  );

DROP POLICY IF EXISTS uploaded_docs_tenant_isolation ON uploaded_documents;
CREATE POLICY uploaded_docs_tenant_isolation ON uploaded_documents
  USING (app_is_org_member(organization_id));

DROP POLICY IF EXISTS doc_reviews_tenant_isolation ON document_reviews;
CREATE POLICY doc_reviews_tenant_isolation ON document_reviews
  USING (
    EXISTS (
      SELECT 1 FROM uploaded_documents d
      WHERE d.id = document_reviews.document_id AND app_is_org_member(d.organization_id)
    )
  );

DROP POLICY IF EXISTS agent_runs_tenant_isolation ON agent_runs;
CREATE POLICY agent_runs_tenant_isolation ON agent_runs
  USING (organization_id IS NULL OR app_is_org_member(organization_id));

DROP POLICY IF EXISTS agent_evidence_tenant_isolation ON agent_evidence;
CREATE POLICY agent_evidence_tenant_isolation ON agent_evidence
  USING (
    EXISTS (
      SELECT 1 FROM agent_runs r
      WHERE r.id = agent_evidence.agent_run_id
        AND (r.organization_id IS NULL OR app_is_org_member(r.organization_id))
    )
  );

DROP POLICY IF EXISTS notifications_user_isolation ON notifications;
CREATE POLICY notifications_user_isolation ON notifications
  USING (user_id = app_current_user_id() OR app_is_super_admin());

DROP POLICY IF EXISTS audit_logs_tenant_isolation ON audit_logs;
CREATE POLICY audit_logs_tenant_isolation ON audit_logs
  USING (organization_id IS NULL AND app_is_super_admin() OR app_is_org_member(organization_id));
