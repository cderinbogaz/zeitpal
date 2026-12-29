# ZeitPal desktop pilot

## First run

1. Sign in at https://zeitpal.com/home/activity using your existing account. Select the organization. An admin must enable the pilot, confirm an IANA timezone (for example Europe/Istanbul), then select each participant including themselves if testing. Review collection and retention with staff first.
2. Open the desktop app and select **Connect with ZeitPal**. Type the eight characters into the Activity page and confirm the organization. Codes expire in five minutes. Only approve your own computer.
3. Press **Play** online. Keep the app open or minimized. **Pause** ends observation and **Resume** restarts it. **Stop** ends the session. Wait for sync before quitting. If you quit with unsent changes, relaunch to finish uploading.
4. Open **App activity** or the link from **Admin → Reports**. Select a day, refresh, then expand the member. Employees see themselves. Only admins see the team. No activity changes leave balances.
5. A stranded session can be closed on the web at the last synced time. This rejects subsequent offline changes. Revoke individual devices or disable the pilot to close sessions and remove device access. Offline clients learn of revocation on reconnect. Recording pauses after eight hours without authorization.

## Scope and limits

The timer samples the foreground process about every five seconds. Idle starts at five minutes without input. Time between the last sample and clicking Pause or Stop may appear as Unknown. A lock or long sampling gap pauses recording. Sleep and lock behavior should be tested on each pilot device. Reports show confirmed intervals. Input inactivity includes time spent reading. Browsers appear as apps. The collector does not read window titles, URLs, screenshots, files or keystrokes. App names alone may disclose private information.

Encrypted pending events and credentials are stored in local SQLite. The key is held by Keychain or Windows Credential Manager. The Worker stores credential hashes, activity batches and access audit events. Daily cleanup at 02:17 UTC removes activity batches older than 30 days. The pilot uses a fixed 30-day setting. Device approval and reports share /home/activity and the CSRF-protected /api/activity route. Native clients use /api/desktop/{action} with device credentials. The static Tauri UI keeps credentials in Rust.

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

In a second shell in apps/web run `node tests/preview.mjs` then `node tests/layout.mjs` with Chrome installed.

From apps/desktop run `cargo test --locked` and `pnpm dlx @tauri-apps/cli@2 build --bundles app` on macOS. GitHub Actions builds an unsigned Windows NSIS pilot installer with a SHA-256 checksum. Do not distribute unsigned builds to employees. Validate signing, installer/uninstaller, offline recovery, lock, sleep, multi-monitor focus, app aliases, browser login and the report on a test Windows PC before rollout.
