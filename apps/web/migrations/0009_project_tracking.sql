-- Opt in explicitly. Historical events remain under normal activity retention.
CREATE TABLE IF NOT EXISTS activity_projects (
  org TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  rules TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(rules)),
  revision TEXT NOT NULL
);
