-- ============================================================================
-- TAX & AUDIT WORKSPACES SCALE FOUNDATION (1,000+ Clients Multi-Tenant)
-- Replaces flat JSON file store with indexed Postgres JSONB persistence.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tax_workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_id uuid NOT NULL,
  client_id text NOT NULL,
  assessment_year text NOT NULL,
  version_state text NOT NULL DEFAULT 'DRAFT',
  udin_number text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_tax_workspaces_firm_client_ay UNIQUE (firm_id, client_id, assessment_year)
);

CREATE INDEX IF NOT EXISTS idx_tax_workspaces_firm_ay
  ON public.tax_workspaces (firm_id, assessment_year);

CREATE INDEX IF NOT EXISTS idx_tax_workspaces_version
  ON public.tax_workspaces (firm_id, version_state);

ALTER TABLE public.tax_workspaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tax_workspaces_scoped ON public.tax_workspaces;
CREATE POLICY tax_workspaces_scoped ON public.tax_workspaces FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.auth_user_id = auth.uid() AND u.is_active = true AND u.firm_id = tax_workspaces.firm_id
      AND (u.role IN ('SUPER_ADMIN', 'PARTNER', 'PAID_CA_MANAGER', 'ARTICLE_TRAINEE')
        OR (u.role IN ('CLIENT_PROMOTER', 'CLIENT_ACCOUNTANT') AND u.client_entity_id::text = tax_workspaces.client_id))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.auth_user_id = auth.uid() AND u.is_active = true AND u.firm_id = tax_workspaces.firm_id
      AND u.role IN ('SUPER_ADMIN', 'PARTNER', 'PAID_CA_MANAGER', 'ARTICLE_TRAINEE')
  ));
