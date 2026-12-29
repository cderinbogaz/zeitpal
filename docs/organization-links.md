# Invite people with an organization link

In **Admin → Members** or **App activity**, select **Create invite link**, then **Copy link**. Only an active organization admin can create, copy, pause or resume the link from these controls. Both pages show the same address. It has no expiry and survives organization renames.

Share it privately. Anyone with the active address can sign in and join as a regular member. Use individual email invitations for specific roles or teams. A valid assignment for the same work email carries over when someone uses the shared link. A shared link alone never assigns desktop tracking.

Use **Pause new joins** to stop additional people from joining through the link. Existing members can still sign in. **Resume invite link** reopens the same address, including any copies already shared. If an address has been shared too widely, keep it paused and use personal invites. Removing a member leaves the membership inactive, so the person cannot rejoin through the link.

## First visit

1. Open the link and choose a work account. Sign-in creates an account if needed. The email sign-in option sends a private, single-use sign-in button.
2. Check the organization and email before selecting **Join organization**. Use **Use a different account** to switch. Leave balances are keyed by account, leave type and year. An account already active in another organization needs a different work email.
3. Follow the welcome guide. It explains leave and calendars when applicable. Assigned members get instructions for their work computer, downloads and recording controls. Finishing opens the dashboard or App activity. An interrupted guide resumes on the next visit.

## Deployment and tests

Apply D1 migration 0010 before publishing the Worker. Existing members are unaffected. Do not put a live join URL in documentation or example data.

From apps/web, run `pnpm exec tsx tests/join.ts`. For the browser test, start with a fresh local Worker database following the desktop pilot steps. Apply `tests/join-fixture.sql` after `tests/fixture.sql` in the same isolated store before starting the Worker on port 8794. Run `node tests/join.mjs` once per fresh fixture. It uses synthetic local accounts and simulates the provider handoff without sending mail. Run `node tests/enrollment.mjs` to check the desktop handoff.
