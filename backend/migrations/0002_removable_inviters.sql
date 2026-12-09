-- Removing a member (#6 follow-up): a former partner can be demoted and then
-- removed, and the invites they sent must not block that. Their pending
-- invites are revoked at removal; the history keeps the invite, without the
-- inviter.
ALTER TABLE invites ALTER COLUMN invited_by DROP NOT NULL;
ALTER TABLE invites DROP CONSTRAINT invites_invited_by_fkey;
ALTER TABLE invites ADD CONSTRAINT invites_invited_by_fkey
  FOREIGN KEY (invited_by) REFERENCES members (id) ON DELETE SET NULL;
