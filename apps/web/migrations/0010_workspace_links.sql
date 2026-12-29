-- A paused link keeps its address. Repeated creates never replace it.
CREATE TABLE IF NOT EXISTS organization_join_links (
 org TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
 token TEXT NOT NULL UNIQUE,
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Only new members enter the guide. Delete on completion so refreshes resume it.
CREATE TABLE IF NOT EXISTS member_welcome (
 member TEXT PRIMARY KEY REFERENCES organization_members(id) ON DELETE CASCADE
);
