# ZeitPal desktop time and application reporting

Implementation handoff · Windows first · Proposed for pilot · Reviewed against origin/main at d17b6a7

## Outcome

An employee signs in through ZeitPal, presses Play, works across apps, takes breaks and presses Stop. The same day, an organization admin opens ZeitPal Reports, selects a date and sees each employee's most-used foreground applications ranked by duration. Employees see their own breakdown and sync status. Leave management continues unchanged.

**Scope decision.** Ship a small Windows companion and extend the existing web app. No Chrome extension. Chrome, Edge and Firefox each count as one application. WhatsApp Web and YouTube count toward the browser. WhatsApp Desktop counts separately. Window focus and input inactivity cannot establish attention, research intent or video playback. Do not infer productivity. If research context matters, add an optional employee-selected work category later.

## What exists

| Verified integration point | Implementation decision |
| --- | --- |
| apps/web/wrangler.toml | Keep the OpenNext Worker zeitpal, D1 binding DB (zeitpal-db) and existing domain. No new backend or database service. R2 is optional for signed installer distribution only. |
| apps/web/lib/auth/auth.ts and auth.config.ts | Reuse Auth.js, its Google provider, JWT web session and D1 user records. Keep existing web logins working. |
| apps/web/app/api/members/route.ts and migrations/0001_initial_schema.sql | Reuse organization_members, users, status, roles and audit_logs. Require explicit organization selection and active membership. Avoid copying the first-membership LIMIT 1 lookup. |
| apps/web/app/home/admin/reports and app/api/reports | Extend existing reports with an application view. Keep leave endpoints, balances and report permissions intact. |
| apps/web/middleware.ts | Existing CSRF handling affects native POST requests. Cover browser and native request paths separately in tests. |

No work timer API or work-entry tables were found in main or in the remote D1 table inventory. The sessions table belongs to authentication. Add work sessions separately. Remote D1 includes projects and drawing-related tables outside the five recorded migrations. Before schema changes, compare live table definitions with migrations, confirm the deployed Worker and check for another timer service. If found, use its time record IDs and lifecycle. Leave unrelated tables untouched. Project assignment is deferred.

## Delivery sequence

### 1. Establish the feature boundary and data model

- [ ] Start from current main in a clean worktree. Follow docs/AGENTS.md. Create an isolated preview Worker and D1 with synthetic users in two organizations. Use a separate preview Auth.js configuration and registered Google callback. Check that preview cannot access production bindings.
- [ ] Add an idempotent migration under apps/web/migrations (next available number, currently 0006). Use UTC integer milliseconds for times and durations. Use membership keys tied to the organization, foreign keys, CHECK constraints and indexes for the queries below.
- [ ] Add a disabled-by-default organization setting, pilot member allowlist, explicit IANA reporting timezone and retention period. Confirm the timezone with the pilot admin. Do not derive the reporting day from the admin's browser.
- [ ] Add shared validation in apps/web/lib/schemas, D1 logic in lib/services and response helpers from lib/api/responses. Validate both device and browser access server-side.

| Proposed table | Essential fields and constraints |
| --- | --- |
| activity_settings | organization_id primary key, enabled, timezone, retention_days |
| activity_members | organization_id, membership_id, enabled, unique pair |
| device_pairings | hashed device secret and user code, expiry, approval state, approving membership, consumed_at |
| activity_devices | id, organization_id, membership_id, platform, display label, refresh credential hash, expiry, revoked_at, last_seen_at |
| work_sessions | id, organization_id, membership_id, device_id, started_at, ended_at, state, last_confirmed_at, next_sequence, close_reason. Partial unique index on organization and member for running or paused rows. |
| work_events | session_id, sequence, event_id, kind, occurred_at, payload_digest. Unique event_id and unique session/sequence for replay protection. |
| activity_intervals | session_id, source event, start, end, kind, normalized app key if foreground. Index session/start and sessions by organization/member/start. |

**Done when** a fresh local D1 and an upgraded fixture both pass migration and repeat-application tests, existing leave tests pass, and disabled organizations cannot pair, upload or read reports.

### 2. Pair the companion through ZeitPal

- [ ] Implement a device authorization flow following [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628). Desktop requests a short-lived pairing via POST /api/desktop/pair. Display a short code and open https://zeitpal.com/home/devices in the default browser. Keep the high-entropy device secret on the computer.
- [ ] Use existing Google sign-in if needed. On /home/devices, enter the code, select an eligible organization, review device and collection details and explicitly approve or deny. Require authenticated, CSRF-protected POST for approval. Expire pending codes after five minutes, throttle attempts and polling, and consume approval atomically.
- [ ] Desktop polls POST /api/desktop/token with the device secret. Issue short-lived device access and rotating refresh credentials scoped to the approved membership and device. Store secrets in Windows Credential Manager. Never ship Google secrets or copy web cookies. Support sign-out and revocation by the employee or organization admin.
- [ ] For native routes use only device credentials or the specific pairing grant. Reject cookie-only authorization. Narrow any CSRF middleware exception to these exact native handlers. Keep approval and all other web mutations protected. Recheck device, membership, pilot and organization status on every call. Redact credentials, codes and payloads from logs.

**Done when** a Windows user pairs using the existing Google identity, a second device cannot redeem the same approval, and revocation or membership removal blocks refresh and ingestion.

### 3. Build the session API and prove it with a simulated client

Under apps/web/app/api/desktop implement the following contract. Derive identity from the credential. Never trust submitted user IDs, organization IDs or role claims.

| Route | Behavior |
| --- | --- |
| POST /sessions | Play requires connectivity for the pilot. Accept a client request UUID for idempotency. Return session ID, server time and next sequence. Return 409 for a different open session. |
| GET /sessions/current | Return authoritative state and acknowledged sequence for recovery. Never expose another device's activity. |
| POST /sessions/{id}/events | Accept a bounded ordered batch of activity intervals and pause, resume or stop transitions. Return highest contiguous acknowledged sequence and state. |
| POST /token and /revoke | Refresh credentials or disconnect the current device. |

- [ ] Running accepts intervals, pause or stop. Paused accepts resume or stop. Stopped is terminal. Treat intervals as half-open. Reject overlaps, data outside running spans, malformed app keys, future clock skew and writes from a different device. Return 409 with expected sequence for gaps or conflicting replays. Return the original acknowledgment for identical retries.
- [ ] Use conditional state/version updates and database constraints inside [D1 batch operations](https://developers.cloudflare.com/d1/worker-api/d1-database/). Guard every write against stale state. A zero-row update must never leave orphan intervals. Race two starts and two uploads in integration tests.
- [ ] Maintain confirmed coverage only. Mark stale sessions after missing two expected syncs. Allow the employee to close a stranded session at the last confirmed boundary from the web, with audit history and a warning about pending offline data. Reject subsequent conflicting uploads visibly.

**Done when** a simulated day survives a lost response, duplicate upload, concurrent device and network outage with identical final totals.

### 4. Ship the Windows companion

- [ ] Create apps/desktop using Tauri 2, React, TypeScript and Rust. Keep platform-specific foreground, idle, lock, sleep and credential providers behind interfaces for a later macOS implementation. Run as the signed-in user. Build and test on Windows.
- [ ] Show the organization's tracking policy before first Play. Provide Play, Pause, Resume, Stop, elapsed time, visible tray state, sync status and a link to today's report. Launch stopped. Closing the window may minimize to tray with clear notice. Explicit Quit stops tracking.
- [ ] While running, sample the [foreground window](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getforegroundwindow) every five seconds, resolve its process locally and map to a stable app key. Examples include acad.exe, Revit.exe, chrome.exe and WhatsApp. Handle packaged apps and inaccessible processes. Use a sanitized executable basename for unknown apps or Unknown if unavailable. Never transmit paths, titles, document names, URLs, screenshots, typed text or message content.
- [ ] Use [last input time](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getlastinputinfo) without recording keys. After five minutes without input, count subsequent time as idle until input resumes. Show idle separately. Lock or suspend immediately pauses collection and requires explicit Resume. Reset timing after sleep. Use a monotonic clock for elapsed time and mark unexplained gaps unobserved.
- [ ] Merge adjacent identical samples locally. Flush at transitions and every minute. Persist an encrypted, per-account SQLite outbox with stable IDs and ordered retries. Pause and Stop must halt sampling immediately even offline. Persist Stop before updating the UI. Only sync already queued events after Stop. Clear acknowledged data. On restart, reconcile before allowing Play and never restart sampling silently.
- [ ] Proposed offline limit is eight hours since last authorization. Pause visibly at expiry. On revocation stop on next contact, discard unauthorized pending data and require new pairing. Document the offline revocation delay. Keep queues isolated across account changes.

**Done when** a signed Windows installer works on a clean standard-user machine, an offline Stop syncs exactly once, and no foreground queries occur before Play, during pause or after Stop.

### 5. Deliver daily reports

- [ ] Add /home/activity for the employee and an Applications tab under /home/admin/reports. Add GET /api/reports/activity with organization, date and optional member filter. Default to self. Require active admin membership for other members and team totals. Test direct requests by employee, manager, HR and foreign admin. Audit admin report access.
- [ ] Query intervals overlapping the selected local day, split at local midnight and clip to running spans. Sum milliseconds before rounding. Rank foreground apps by duration. Show paused, idle, unknown foreground, unobserved gaps, open sessions and last sync separately. No double counting. Do not deduct idle from timesheets or change leave records.
- [ ] Show the team list with tracked duration, top app and coverage. Drill into each employee's ranked apps and percentage of foreground time. Distinguish no data from zero time. Use existing React Query, UI and localization conventions. Include loading, empty, error and partial-sync states.
- [ ] Compute on demand for the pilot. Check indexed query plans and measure D1 reads and writes before adding rollups. No daily report scheduler required.

**Acceptance fixture** — Play at 09:00, AutoCAD for 40 minutes, Chrome for 20, pause for 10, resume with WhatsApp Desktop for 10, then 10 minutes classified idle and Stop at 10:30. Expect 80 tracked minutes, 70 foreground, 10 idle and 10 paused. AutoCAD ranks first at 57.1% of foreground time. Also test midnight, daylight-saving transitions, missing intervals and late retries.

## Release and rollback

1. Run existing web typecheck, lint, relevant E2E tests and build:cloudflare. Exercise the built Worker against isolated D1. Test desktop capture with simulated providers and real Windows apps. Verify Google login, leave submission, approval and existing reports still work.
2. Review employee notice, access, local employment/privacy requirements and retention with the company before enabling collection. Proposed default is 30 days for activity details, separate from approved time record retention. Implement and test scheduled deletion of expired intervals, replay metadata, expired pairings and credentials. Verify logs contain no activity payloads.
3. Review .github/workflows/deploy.yml before merging. It deploys the Worker on push to main. Verify the D1 recovery point, apply the additive migration separately before enabling dependent code, then deploy with collection disabled. Verify scheduled cleanup is wired to the deployed Worker or a dedicated maintenance Worker.
4. Sign the Windows installer and publish a versioned download with checksum. Pilot with 3–5 volunteers for one working week. Compare a scripted hour against measured totals, allowing one sample interval per app switch. Require zero cross-organization disclosures, duplicated time or samples outside running sessions.
5. To roll back, disable the organization setting, revoke device access and stop local clients. Offline clients observe the authorization expiry above. Restore the previous Worker if necessary. Preserve additive tables for recovery and apply the agreed deletion policy. Do not roll back unrelated leave data.
6. After Windows acceptance, implement macOS foreground and idle providers, Keychain storage, signing and notarization. Reuse the session API, Google pairing and reporting tests.

**First pull request** — schema, access checks, disabled feature flag and synthetic two-organization tests. Follow with pairing, session ingestion, Windows client and reports as separately reviewable changes. No production rollout is part of this planning task.
