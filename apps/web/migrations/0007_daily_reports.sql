CREATE TABLE IF NOT EXISTS workspace_preferences (
 org TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
 owner TEXT REFERENCES organization_members(id) ON DELETE SET NULL,
 mode TEXT NOT NULL CHECK(mode IN ('leave','activity','both')),
 digest TEXT CHECK(digest IS NULL OR json_valid(digest)),
 changed INTEGER NOT NULL
);
-- Use an audited creator, or a sole active admin for a legacy workspace.
INSERT OR IGNORE INTO workspace_preferences(org,owner,mode,changed)
 SELECT o.id, COALESCE(
 (SELECT m.id FROM audit_logs a JOIN organization_members m ON m.organization_id=o.id AND m.user_id=a.user_id
 WHERE a.action='organization.created' AND a.organization_id=o.id AND m.status='active' AND m.role='admin' ORDER BY a.created_at LIMIT 1),
 (SELECT min(m.id) FROM organization_members m WHERE m.organization_id=o.id AND m.status='active' AND m.role='admin' HAVING count(*)=1)),
 CASE WHEN s.enabled=1 THEN 'both' ELSE 'leave' END,0
 FROM organizations o LEFT JOIN activity_settings s ON s.org=o.id;
CREATE TABLE IF NOT EXISTS digest_deliveries (
 org TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 day TEXT NOT NULL, member TEXT NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
 audience TEXT NOT NULL CHECK(audience IN ('personal','team')),
 state TEXT NOT NULL CHECK(state IN ('sending','sent','failed')),
 updated INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(org,day,member,audience)
);
CREATE INDEX IF NOT EXISTS digest_age ON digest_deliveries(updated);
CREATE TABLE IF NOT EXISTS digest_optouts (
 member TEXT PRIMARY KEY REFERENCES organization_members(id) ON DELETE CASCADE
);
