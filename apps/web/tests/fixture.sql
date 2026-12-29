INSERT INTO organizations(id,name,slug) VALUES('pilot','Studio test','test');
INSERT INTO users(id,email,name) VALUES('tester','test@example.invalid','Test member');
INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('member','pilot','tester','admin');
INSERT INTO users(id,email,name) VALUES('newhire','employee@example.invalid','New member');
