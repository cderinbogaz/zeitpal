# ZeitPal onboarding and app activity review

30 December 2026 · Functional and permissions review

## What changed

- Shared invitations previously depended on returning to the original URL after authentication. If sign-in returned through the dashboard, only personal invitations were recovered by email. A shared invitation now survives that detour for an hour in the same browser. The server checks the link again and the person confirms the organization before joining.
- A first login without a matching invitation now opens **Join your team**. New owners must select **Create a new workspace**. The previous owner form cannot submit without that choice.
- The dashboard now keeps membership and latest-session queries separate by account or membership and role. It discards unused activity results and hides privileged data on failed permission refreshes. Activity API responses instruct browsers not to store them.
- Removed sign-in diagnostics that printed verification data and environment metadata. The login adapter still handles the same verification and session flow.

## Results

Tests used disposable accounts, local Cloudflare D1 databases, Chrome, the macOS desktop test build and a clean Windows runner. All cases in the table passed.

| Area | Evidence |
| --- | --- |
| Owner signup | Created workspaces for holiday tracking, work time tracking and both. Checked time zones, conditional fields, Back, landing pages and duplicate creation guards. All 23 onboarding API tests passed. |
| Invitation | Created, copied, paused and resumed one link. Checked mismatched accounts, personal invites, an interrupted guide, a lost return URL and recovery by pasting the link. A shared link alone assigned a regular member. |
| Sign-in | Ran the real email callback on a local HTTPS Worker with Mailgun delivery intercepted. Opening the generated URL in a separate browser context and forcing a same-browser return through the dashboard both led to the organization confirmation. |
| Desktop assignment | Checked the installation links, failed delivery, wrong account, browser handoff, device credentials, revocation and assignment removal. Tested phone and desktop widths in English, German and Spanish on the landing page. |
| Installers | Both public downloads matched the published v0.4.0 checksums. The [Windows test](https://github.com/cderinbogaz/zeitpal/actions/runs/52701452824) installed the app, started browser sign-in, verified the callback listener, relaunched it and uninstalled it. |
| Recording | Checked the Mac foreground sampler, menu bar state, pause, lock, resume, 10-second batching, final stop upload, drawing changes and filename extraction from a simulated window. |
| Metrics | An admin saw 2 seconds in AutoCAD and 4 seconds in Revit, with 3 paused seconds excluded from the 6-second tracked total. The expanded daily report updated without a reload. Separate tests covered duplicate uploads, sequence gaps, local midnight, daylight saving, project grouping and reassignment. |
| Permissions | Members, employees, managers and HR received time totals without apps or projects. Individual and team report requests were denied. Tests covered other organizations, inactive accounts and an admin demoted while the dashboard was open. |
| Email | The active organization owner received the team breakdown. Personal text and HTML contained totals only. Tests covered owner demotion, opt-out, local delivery time, retries and duplicate suppression. |

## What the checks establish

Admin rights are checked in the requested organization for each report request. A visible tab normally refreshes permissions every ten seconds. An already displayed page can show its previous contents until it refreshes. Revocation cannot recall a report already delivered to an authorized recipient.

No production employee was enrolled or sent test mail. The OAuth handoff was simulated. Live Google and Microsoft sign-in, inbox delivery, actual CAD installations, Windows interactive prompts and a signed-in Windows recording remain separate acceptance checks. The desktop tests used local samples and synthetic uploads. They did not collect a real employee's workday.

## Repeat the checks

Follow [the desktop pilot](desktop-pilot.md) and [organization link setup](organization-links.md) for the isolated Worker database. Run the browser suites against localhost with synthetic sessions only. Recreate the database before repeating invitation or enrollment tests.

- Web tests in `apps/web` include `pnpm exec vitest run`, `pnpm typecheck` and `pnpm exec tsx tests/<suite>.ts` for join, activity and digest.
- Browser tests include `node tests/onboarding.mjs`, `node tests/join.mjs`, `node tests/preview.mjs live`, `node tests/enrollment.mjs` and `node tests/layout.mjs`.
- Run `cargo test --offline --locked` in `apps/desktop`. The additional macOS window check needs an accessible synthetic window named `ZP42 Courtyard.blend`. Set `ZP_BLENDER_PID` to that fixture's process ID and run `cargo test --offline --locked blender_fixture -- --ignored`.
