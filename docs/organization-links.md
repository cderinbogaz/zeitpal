# Invite people with an organization link

In **Admin → Members** or **App activity**, select **Create invite link**, then **Copy link**. Only an active organization admin can create, copy, pause or resume the link from these controls. Both pages show the same address. It has no expiry and survives organization renames.

Share it privately. Anyone with the active address can sign in and join as a regular member. Use individual email invitations for specific roles or teams. A valid assignment for the same work email carries over when someone uses the shared link. A shared link alone never assigns desktop tracking.

Use **Pause new joins** to stop additional people from joining through the link. Existing members can still sign in. **Resume invite link** reopens the same address, including any copies already shared. If an address has been shared too widely, keep it paused and use personal invites. Removing a member leaves the membership inactive, so the person cannot rejoin through the link.

## First visit

1. Open the link and choose a work account. Sign-in creates an account if needed. The email sign-in option sends a private, single-use sign-in button.
2. Check the organization and email before selecting **Join organization**. Use **Use a different account** to switch. Leave balances are keyed by account, leave type and year. An account already active in another organization needs a different work email.
3. At **What would you like to track?**, select **Holiday tracking**, **Work time tracking** or both, then **Continue**. The available options follow your workspace settings. This personal choice never enables or disables an admin’s tracking assignment.
4. Holiday tracking explains the calendar and leave requests. Work time tracking shows assigned members the installers and timer controls. Other members see how to request access. Choose both to see both guides. When you finish, work-only users start in App activity and everyone else starts on the dashboard. An interrupted guide resumes on the next visit.
5. To update your choice later, open **Settings → Tracking preferences → Change what I track**.

## Returning after sign-in

If sign-in opens the dashboard or the onboarding page, ZeitPal checks for the shared link opened in this browser during the last hour. It also checks for personal invitations sent to the signed-in email. The shared link is rechecked on the server. **Dismiss this invitation** clears the browser reminder and keeps the organization link active. Joining still requires confirmation.

If you used a different browser or no longer see the organization, reopen the original link while signed in, or paste it into **Join your team** and select **Review invitation**. Only choose **Create a new workspace** if you intend to own a separate organization.

## Deployment and tests

Apply D1 migrations 0010 and 0011 before publishing the Worker. Existing members can choose their preference in Settings. Do not put a live join URL in documentation or example data.

From apps/web, run `pnpm exec tsx tests/join.ts`. For the browser test, start with a fresh local Worker database following the desktop pilot steps. Apply `tests/join-fixture.sql` after `tests/fixture.sql` in the same isolated store before starting the Worker on port 8794. Run `node tests/join.mjs` once per fresh fixture. It uses synthetic local accounts and simulates the provider handoff without sending mail. Run `node tests/enrollment.mjs` to check the desktop handoff.
