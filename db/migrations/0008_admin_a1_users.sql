-- Admin A1 (Users): audit log, password reset links, and the roles.manage / audit.view permissions.
-- Run after 0007_drop_legacy_user_role.sql.

BEGIN;

-- Audit log (full page and export come in A8). Append-only.
CREATE TABLE audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id  integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     integer REFERENCES "user"(id) ON DELETE SET NULL,
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   text,
  old_values  jsonb,
  new_values  jsonb,
  ip          text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_company_created_idx ON audit_logs (company_id, created_at DESC);
CREATE INDEX audit_logs_company_action_idx ON audit_logs (company_id, action);

CREATE FUNCTION audit_logs_block_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_block_changes();

CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_block_changes();

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON audit_logs FROM anon, authenticated;

-- One-time password reset links. Only the SHA-256 hash of the token is stored.
CREATE TABLE password_reset_links (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id    integer NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_by integer REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX password_reset_links_user_idx ON password_reset_links (user_id);

ALTER TABLE password_reset_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON password_reset_links FROM anon, authenticated;

-- Administrator gets the two new permission keys. Owner already has '*'.
UPDATE roles
SET permissions = (
  SELECT array_agg(DISTINCT p) FROM unnest(permissions || ARRAY['roles.manage', 'audit.view']) AS p
)
WHERE name = 'Administrator';

COMMIT;
