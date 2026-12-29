-- A pending assignment is only valid while its matching invitation exists.
CREATE TABLE IF NOT EXISTS activity_invitations (
 invite TEXT PRIMARY KEY REFERENCES organization_invites(id) ON DELETE CASCADE,
 created_here INTEGER NOT NULL DEFAULT 0,
 assigned INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_notices (
 org TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 email TEXT NOT NULL COLLATE NOCASE,
 sent_at INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('sending','sent','failed')),
 PRIMARY KEY(org,email)
);
