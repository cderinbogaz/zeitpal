# ZeitPal desktop pilot

## First run

1. Sign in at https://zeitpal.com/home/activity as an admin and select the workspace. Enable tracking, confirm the timezone and review daily email settings. Enter up to 10 work addresses or choose **Assign & email** beside an existing member. Review collection and retention with staff first.
2. The email links to both installers. Install 0.4.0, open the desktop app, and select **Sign in & start tracking**. In the browser use the assigned email and choose the workspace. New invitees join it here. Sign-in must finish on the same computer within five minutes. Older clients need the new app to reconnect.
3. Recording starts automatically. Use **Hide window** to keep recording with the window hidden. Click the clock in the Mac menu bar or Windows notification area to see status, elapsed time and sync, start or pause the timer, resume, stop or open the report. Windows may put the icon under the hidden icons arrow. **Pause** suspends observation and **Stop** ends the session. Wait for sync before quitting. Reopening after quitting during recording starts another session.
4. Open **App activity** or the link from **Admin → Reports**. The latest personal session appears on the dashboard and App activity. The page checks for updates every 10 seconds while visible. Desktop 0.3 and later sync about every 10 seconds and queues changes right away on pause, resume or stop. Select a day and expand a member for daily totals across sessions. Employees see their own timer state and tracked total. Only active organization admins can view app names, per-app durations and focus comparisons. No activity changes leave balances.
5. A stranded session can be closed on the web at the last synced time. This rejects subsequent offline changes. Revoke individual devices or disable the pilot to close sessions and remove device access. Offline clients learn of revocation on reconnect. Recording pauses after eight hours without authorization.

## Project time

1. Inform assigned members before enabling filename tracking. In **App activity → Project time → Set up project tracking**, check **Track design filenames**. This option starts off for each workspace and requires Desktop 0.4 or later. On Mac, allow ZeitPal under **System Settings → Privacy & Security → Accessibility**. App totals still work without permission.
2. Add a filename fragment like `ZP42` and a project name like `Courtyard`. Save. Rules match anywhere in the filename, including its extension, ignoring case. The longest match wins, then the first rule. Several rules can share a project name. With no matching rule the file appears under **Unassigned files**. Selecting **Assign project** starts a rule with that filename.
3. Choose a report day and optionally a team member. Expand a project to see the filenames, apps, people and durations. The denominator for project percentages is time with a recognized file. This time is already part of application time. Admins see project reports. The owner’s team email shows up to ten project groups per person, without a file list. Personal emails still show only total time.
4. Changes to rules regroup retained events. Disabling filename tracking stops new names from being saved, preserves rules and leaves previously recorded activity subject to normal retention. A device checks the setting on session start and sync. It stops looking for filenames after 30 seconds without confirmation. Rules remain until edited or removed.

For the foreground design app, Windows uses the window caption. macOS uses the focused window’s document or title through Accessibility. The desktop app extracts only the basename locally. Supported extensions include AutoCAD DWG/DXF, Blender BLEND, Revit RVT/RFA, SketchUp SKP, Rhino 3DM and Archicad PLN/PLA. File identification depends on what the app exposes. Missing extensions, unsaved files, unusual punctuation or ambiguous titles can result in app time alone. Identical basenames in different folders cannot be distinguished. Filenames may contain confidential client information. Apply migration 0009 before deploying the Worker.

## Scope and limits

The timer samples the foreground process about every five seconds. Idle starts at five minutes without input. Pause and Stop take a final sample when recording. An unavailable foreground app may appear as Unknown. A lock or long sampling gap pauses recording. Sleep and lock behavior should be tested on each pilot device. Reports show confirmed intervals. Input inactivity includes time spent reading. Browsers appear as apps. The collector does not inspect browser tabs or capture screenshots, file contents or keystrokes. App names alone may disclose private information.

Encrypted pending events and credentials are stored in local SQLite. The key is held by Keychain or Windows Credential Manager. The Worker stores credential hashes, activity batches and access audit events. Daily cleanup at 02:17 UTC removes activity batches older than 30 days. The pilot uses a fixed 30-day setting. Assignments and reports share /home/activity and the CSRF-protected /api/activity route. Native clients use /api/desktop/{action} with device credentials. The static Tauri UI keeps credentials in Rust.

## Verification

From apps/web with Node 22 and workspace dependencies installed:

- Run `pnpm exec tsx tests/activity.ts` for in-memory migrations, authorization, replay, report and expiry tests.
- Build with the public environment variables from the deployment workflow using `pnpm build:cloudflare`.
- Run these commands for an isolated local database. The fixture secret is only for loopback testing. Never deploy it.

```sh
store=$(mktemp -d)
pnpm exec wrangler d1 migrations apply DB --local --persist-to "$store"
pnpm exec wrangler d1 execute DB --local --persist-to "$store" --file tests/fixture.sql
pnpm exec wrangler dev --local --port 8794 --persist-to "$store" --var AUTH_SECRET:isolated-test-only-zeitpal-fixture-secret --var AUTH_TRUST_HOST:true
```

In a second shell in apps/web run `node tests/preview.mjs` then `node tests/preview.mjs live` to verify dashboard refresh, `node tests/enrollment.mjs` (without Mailgun credentials), `node tests/onboarding.mjs` and `node tests/layout.mjs` with Chrome installed.

From apps/desktop run `cargo test --locked` and `pnpm dlx @tauri-apps/cli@2 build --bundles app` on macOS. GitHub Actions builds an unsigned Windows NSIS pilot installer with a SHA-256 checksum. Do not distribute unsigned builds to employees. Validate signing, installer/uninstaller, offline recovery, lock, sleep, multi-monitor focus, app aliases, browser login and the report on a test Windows PC before rollout.

## First login and daily email

A new owner chooses leave, app activity or both. Invitees follow the invitation flow. The activity option enables only the creator at setup. Tracking starts after desktop sign-in. Existing workspaces keep their current tracking state and begin with emails off. The migration assigns ownership from the creation audit or a sole active admin. No team message is sent if the owner is absent or no longer an active admin.

Get the pilot installers on the homepage under Downloads or inside App activity. The Mac ZIP is for Apple silicon. Unzip it and move ZeitPal to Applications. The Windows executable is for x64. Check the SHA-256 manifest and review the signing limitations above before installing.

On App activity, expand **Daily email reports**. The owner can toggle personal and team delivery separately, choose a whole hour in the workspace timezone, edit the subject and introduction, and preview either audience. Personal messages show total tracked time only and are opt-out. The team breakdown is sent only to the active admin owner. The owner can receive both a personal and a team message. Only enabled, active members appear. Configure focus apps by their exact displayed names, separated by commas. Matching ignores case. Set a target from 1 to 100 percent or use zero to turn off comparisons. An hour of named foreground time is required. A below-target flag is a prompt for context, never an assessment of performance.

Cloudflare checks for due messages every 15 minutes. Reports reflect the local day through the send time. Later uploads remain visible on the web. Each organization, date, recipient and audience has one delivery record. Failed deliveries can retry up to three attempts during that local day. A provider timeout after acceptance may cause a duplicate. Delivery records expire after 30 days. To stop sending, turn both recipient options off. Disabling tracking also clears the schedule.

Run `pnpm exec tsx tests/digest.ts` from apps/web for isolated delivery tests. The deliberate mock rejection tests retry handling. With the local preview running as above, run `node tests/onboarding.mjs` to walk all three setup paths using fresh local identities. Never use the fixture secret or test identities in production.
