-- Optional per-organization pilot. A membership uniquely identifies a user in an org.
CREATE TABLE IF NOT EXISTS activity_settings(
 org TEXT PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),
 timezone TEXT NOT NULL, retention_days INTEGER NOT NULL DEFAULT 30 CHECK(retention_days BETWEEN 1 AND 90)
);
CREATE TABLE IF NOT EXISTS activity_members(
 member TEXT PRIMARY KEY REFERENCES organization_members(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS device_pairings(
 secret TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, platform TEXT NOT NULL,
 expires INTEGER NOT NULL, member TEXT REFERENCES activity_members(member) ON DELETE CASCADE,
 source TEXT NOT NULL, polled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS pairing_limit ON device_pairings(source,expires);
CREATE TABLE IF NOT EXISTS activity_devices(
 id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
 platform TEXT NOT NULL, access TEXT UNIQUE, refresh TEXT UNIQUE,
 valid INTEGER NOT NULL, expires INTEGER NOT NULL, seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_member ON activity_devices(member);
CREATE TABLE IF NOT EXISTS work_sessions(
 id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
 device TEXT NOT NULL, started INTEGER NOT NULL, confirmed INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN('running','paused','stopped')),
 seq INTEGER NOT NULL DEFAULT 0, reason TEXT, CHECK(confirmed>=started)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open ON work_sessions(member) WHERE state!='stopped';
CREATE INDEX IF NOT EXISTS member_history ON work_sessions(member,started);
-- Each immutable ordered batch stores contiguous intervals up to its confirmed boundary.
CREATE TABLE IF NOT EXISTS work_events(
 session TEXT NOT NULL REFERENCES work_sessions(id) ON DELETE CASCADE,
 seq INTEGER NOT NULL, started INTEGER NOT NULL, ended INTEGER NOT NULL,
 payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(session,seq)
);
CREATE INDEX IF NOT EXISTS event_time ON work_events(ended);
