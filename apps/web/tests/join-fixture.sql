-- Apply once to a new isolated preview after fixture.sql.
INSERT INTO users(id,email,name) VALUES
 ('fresh','fresh@example.invalid','Fresh member'),
 ('assigned','assigned@example.invalid','Assigned member'),
 ('personal','personal@example.invalid','Personal invite');
INSERT INTO activity_settings(org,enabled,timezone) VALUES('pilot',1,'Europe/Istanbul');
INSERT INTO workspace_preferences(org,owner,mode,changed) VALUES('pilot','member','both',0);
INSERT INTO organization_invites(id,email,token,role,organization_id,expires_at,invited_by)
VALUES ('first','assigned@example.invalid','assigned-invite','employee','pilot',datetime('now','+7 days'),'tester'),
('personal','personal@example.invalid','personal-invite','member','pilot',datetime('now','+7 days'),'tester');
INSERT INTO activity_invitations(invite,assigned) VALUES('first',0);
