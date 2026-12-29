-- A personal guide and landing page choice. This never grants device access.
CREATE TABLE IF NOT EXISTS member_tracking_preferences (
  member TEXT PRIMARY KEY REFERENCES organization_members(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK(mode IN ('leave','activity','both'))
);
