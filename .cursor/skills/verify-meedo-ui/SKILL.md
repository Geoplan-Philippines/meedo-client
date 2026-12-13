---
name: verify-meedo-ui
description: Verify the Meedo Angular web UI by launching the isolated Meedo API from the meedo-server verification skill, serving this app on localhost:14200, and driving real sign-in, ticket, attendance, and team journeys with Playwright. Use when proving login, ticket search, the attendance page, time overview, or teams in meedo-client. Does not retest the HTTP API and does not drive AssetWise.
---

# Verify the Meedo web UI

This skill proves Meedo the way a person does: Playwright opens the Angular app, the login form sets the session cookie, and screens render from the live API. It is not a substitute for `bun run test`.

Primary surface: the web UI at `http://localhost:14200`. The HTTP API is a dependency, not a second surface to re-test here. There is no CLI. Socket.IO notifications, face recognition, Apptivo sync, and the Google button are not journeys in this map. The harness is `playwright.config.ts` and the specs in `e2e/`. Do not drive the Cursor IDE browser.

The backend skill on disk is `../meedo-server/.cursor/skills/verify-meedo-api/SKILL.md`. Follow that file's Launch section. Do not copy its database, migration, seed, or Nest steps into this repo.

One pair at a time. The backend skill refuses a second launch while its `run/state.json` exists. This UI always uses port `14200`. Do not attach to a developer's `ng serve` on port `4200` or to the API on port `8000`.

Run every command from the `meedo-client` repository root.

## Launch

Preconditions in this repo: `bun` is on `PATH` and `bun install` has been run. API preconditions (Postgres, `.env`, `bun install` in `meedo-server`) are the ones in the backend skill. This script does not start Postgres.

```text
node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs launch
```

The helper does two things, in order:

1. Runs the backend Launch command from the `meedo-server` root. If that skill already has a `run/state.json`, the helper runs its doctor instead of starting a second API. A failed doctor stops here; run cleanup, then launch again.

```text
node ../meedo-server/.cursor/skills/verify-meedo-api/scripts/verify-meedo-api.mjs launch
```

That command is the entire API startup. It creates database `meedo_verify_<runId>`, migrates, seeds, and listens on the first free port from `18080`. Its `ready` line is the only API origin this run may use.

2. Starts this app with the verification configuration:

```text
bun run start -- --configuration verify --host localhost --port 14200
```

`src/environments/environment.dev.ts` calls `http://localhost:8000/api/v1` (the developer's API). The verify build replaces it with `src/environments/environment.verify.ts`, which calls `http://localhost:14200/api/v1`. `proxy.verify.cjs` reads the backend `run/state.json` and forwards `/api` to that API. It rewrites `Origin` and `Referer` to the API origin, because the verification API trusts only its own origin. Opening `http://127.0.0.1:14200` is a different page origin from the one compiled into the app. Open `http://localhost:14200` only.

`notificationsSocketUrl` is `http://127.0.0.1:9`, a closed port. The notification bell will not connect. That keeps this run off the developer's socket on port `8000`. Journeys in the map do not require a live socket.

Ready means all of these, not merely an open port:

- The backend command printed `ready api=http://127.0.0.1:<port> pid=<pid> database=meedo_verify_<runId> attendanceThrough=<YYYY-MM-DD>`.
- `GET http://localhost:14200/` returns the Meedo shell (`<app-root>`, title `MeedoV3`).
- `GET http://localhost:14200/api/v1/health` returns JSON whose database check is `up`. An HTML document here means the dev server is an ordinary `ng serve` and is not proxying to the isolated API.

The helper writes `.cursor/skills/verify-meedo-ui/.run/instance.json` (`pid`, `port`, `url`, `apiUpstream`, `database`, `attendanceThrough`, `runId`). First `ng serve` compiles the app; the helper waits up to 360s. Launch is detached. Do not treat a still-running helper as "not ready" after the JSON result is printed.

Refuse to launch when port `14200` is taken by a pid outside the recorded verification tree. Do not change the UI port: `environment.verify.ts` is compiled with `http://localhost:14200`. Do not point the proxy at port `8000`.

Teardown is `cleanup`. After launch, run `doctor` before driving.

## Doctor

Read-only. Run it first whenever anything looks off, and before every feature recipe.

```text
node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs doctor
```

Require all of:

- Backend doctor passes: exit 0 and a `ready` line whose `api` matches this run's `apiUpstream`, whose `database` starts with `meedo_verify_`, and which includes `attendanceThrough`.
- Frontend `.run/instance.json` exists and its `pid` is alive.
- A process in that pid's tree owns port `14200`. The listener is the Angular dev server, not necessarily the bun pid in `instance.json`.
- `GET http://localhost:14200/` is the Meedo shell.
- `GET http://localhost:14200/api/v1/health` is JSON and the database check is `up`.
- JSON prints `ok: true`, `url` `http://localhost:14200`, `apiUpstream` `http://127.0.0.1:<port>` (not port `8000`), `database`, and `attendanceThrough`.

A healthy pair with nobody signed in is worth driving; sign in through the form. A port owned by a different pid is not. Do not attach to it.

`attendanceThrough` in this JSON is the last seeded workday. Time overview uses that date. Do not replace it with today.

## Drive

Harness: Playwright, via `playwright.config.ts` and the specs in `e2e/`. Feature recipes live in [features/](features/README.md). Read that index, then the matching feature file. A proof that uses one convenient route is incomplete when the map lists others.

`e2e/smoke.spec.ts` is the sign-in journey. The other features do not have specs yet. Add `e2e/<feature>.spec.ts` from that feature's recipe, then run that file. Do not report those features as verified because the smoke spec passed.

Do not drive the Cursor IDE browser, `bun run test`, component fixtures, or `verify-meedo-api.mjs request` as a stand-in for a click.

Run from the `meedo-client` root, after `doctor` passes. `@playwright/test` is already a devDependency. If Chromium is missing, install only that browser: `npx playwright install chromium`.

Playwright must attach to the verification UI. It must not start `npm run start` (that listens on port `4200` and proxies to port `8000`). `playwright.config.ts` skips `webServer` when `PLAYWRIGHT_SKIP_WEBSERVER` is `1` or when `PLAYWRIGHT_BASE_URL` is not `http://localhost:4200`. Set both. A non-default base URL alone is enough to skip the dev server; still set the flag so the intent is obvious.

PowerShell:

```text
$env:PLAYWRIGHT_BASE_URL = 'http://localhost:14200'
$env:PLAYWRIGHT_SKIP_WEBSERVER = '1'
$env:PLAYWRIGHT_EVIDENCE_DIR = '.cursor/skills/verify-meedo-ui/artifacts/<feature>'
$env:PLAYWRIGHT_OUTPUT_DIR = '.cursor/skills/verify-meedo-ui/artifacts/<feature>'
$env:E2E_EMAIL = 'admin@geoplanph.com'
$env:E2E_PASSWORD = 'admin123'
$env:E2E_DISPLAY_NAME = 'Geoplan Admin'
npx playwright test e2e/<spec>.spec.ts
```

On bash, `export` the same names. Shell variables override `.env.test`. `dotenv` does not replace them.

`<feature>` is the directory name from the feature file (`sign-in`, `search-tickets`, `attendance`, `time-overview`, `teams`). Point both directory variables at that feature folder, not at `artifacts/` itself. Playwright deletes `PLAYWRIGHT_OUTPUT_DIR` at the start of the run.

Sign-in:

```text
npx playwright test e2e/smoke.spec.ts
```

The spec uses a 1280×800 viewport. Below the `lg` breakpoint the signed-in name is `display: none`. `E2E_DISPLAY_NAME` is what makes the spec assert the owner shell. Without it, the spec still rejects a bad password and lands on Attendance, and it does not check the sidebar.

Selectors: `page.getByRole`, `page.getByLabel`, and `page.getByText`. Use `page.getByTestId` only where the template already has `data-testid`. Those ids today are `ticket-client` (ticket list and detail), `ticket-project-context` (board card), and `edit-ticket-project-context` (edit form). None of the mapped journeys need them. Do not use CSS selectors, coordinates, or tab order.

Stable handles:

| Handle | Playwright | Where |
|---|---|---|
| heading `Sign in` | `getByRole('heading', { level: 1, name: 'Sign in' })` | `/auth/login` |
| textbox `Email` | `getByLabel('Email', { exact: true })` | `#login-email` |
| textbox `Password` | `getByLabel('Password', { exact: true })` | `#login-password` |
| button `Sign in` | `getByRole('button', { name: 'Sign in', exact: true })` | login form. Disabled until both fields are valid. A spinner can show while the request is in flight. The accessible name stays `Sign in`. `Sign in with Google` is a different button |
| button `Show password` / `Hide password` | `getByRole('button', { name: 'Show password' })` | password visibility |
| heading `Attendance` | `getByRole('heading', { level: 1, name: 'Attendance' })` | `/timekeeping/attendance`, where a successful login lands |
| complementary `Main navigation` | `getByRole('complementary', { name: 'Main navigation' })` | the sidebar `<aside>`. The `<nav>` inside it has no accessible name. Each item is a link (`My tickets`, `Clients`, `Teams`, `Tickets`, `Attendance`, `Time overview`, `Audit log`, …). `Newsletter` is a group label, not a link |
| button `Sign out` | `getByRole('button', { name: 'Sign out', exact: true })` | header. Confirms in a dialog named `Sign out` |
| searchbox `Search tickets` | `getByRole('searchbox', { name: 'Search tickets' })` | `/tickets` |
| tab `All tickets`, tab `Open: Includes Backlog, Todo, In Progress, and In Review`, tab `Closed` | `getByRole('tab', { name: '…' })` | ticket views |
| button `Open ticket #910001: Implement attendance report filters` | `getByRole('button', { name: 'Open ticket #910001: Implement attendance report filters' })` | the seeded ticket row |
| textbox `Ticket title` | `getByRole('textbox', { name: 'Ticket title' })` | ticket detail, inside a heading whose accessible name is the title. Reading it is the proof. `fill` plus blur saves the title |
| heading `Time overview` | `getByRole('heading', { level: 1, name: 'Time overview' })` | `/timekeeping/dashboard` |
| searchbox `Search roster` | `getByRole('searchbox', { name: 'Search roster' })` | time overview. The query is stored as `rosterQ` |
| heading `Teams` | `getByRole('heading', { level: 1, name: 'Teams' })` | `/settings/teams` |
| button `New team` | `getByRole('button', { name: 'New team' })` | teams. The label is `New team`, not `New Team` |
| searchbox `Search teams by name` | `getByRole('searchbox', { name: 'Search teams by name' })` | teams |

Seeded owner: `admin@geoplanph.com` / `admin123`, display name `Geoplan Admin`, organization `Geoplan Philippines Inc.`, role owner. Ticket `910001` is titled `Implement attendance report filters` and its status is `Done`. Its id is `cf0a0b8a-beb1-5ca4-8d88-cd051f202c54`. Attendance for `Miguel Santos` (`DEMO-SD-003`) exists on `attendanceThrough`, not on today. Teams include `System Developer`.

Search boxes wait 300ms after the last keystroke, then write `q` (or `rosterQ` on the roster) into the URL. Wait with `expect(page).toHaveURL(...)` or `expect(locator).toBeVisible()`. Do not assert on a timer.

`page.goto` uses paths (`/auth/login`, `/tickets`). `baseURL` is `http://localhost:14200`. Do not open `http://127.0.0.1:14200`, port `4200`, or port `8000`.

## Evidence

Write proof under `.cursor/skills/verify-meedo-ui/artifacts/<feature>/`. Cleanup deletes `.run/` only. Artifacts stay.

Set `PLAYWRIGHT_EVIDENCE_DIR` and `PLAYWRIGHT_OUTPUT_DIR` to that same feature directory before `npx playwright test`. The config then uses `screenshot: 'on'` and `trace: 'on'`. Playwright empties `PLAYWRIGHT_OUTPUT_DIR` when the run starts. Specs that call `page.screenshot({ path })` write the named PNGs into `PLAYWRIGHT_EVIDENCE_DIR` during the test. Playwright also writes `trace.zip` in a subdirectory of that folder. The directory name is a shortened spec title plus `-chromium` (for sign-in, `smoke-signs-in-with-email--<hash>-ord-and-lands-on-Attendance-chromium/trace.zip`). Find it with a search for `trace.zip` under the feature folder. Do not hard-code the hash. Those PNGs and `trace.zip` are the proof. Leave them in place.

Capture the action and the resulting state:

- A screenshot of the screen the user just changed, with Meedo visible (the document title `MeedoV3`, the header logo, or the shell heading). The sign-in spec writes `rejected.png` while the form still shows the rejected password, then `attendance.png` after Attendance renders.
- `trace.zip` for that test, so the trace contains the click and the navigation, not only the last frame.
- The Playwright list reporter must exit 0. A failed test's screenshot is not a passing proof.
- For search: the query in the searchbox and the matching row or the empty heading, in the screenshot taken at that moment.
- For time overview: the seeded day in the URL and `Miguel Santos` in the roster. Put the doctor date in the `page.goto` path. The trace's final URL is the check that the date was the seeded day.

Do not:

- Call `http://127.0.0.1:18080` (or whichever API port this run chose) from the browser, or `localhost:8000`, and call that the UI journey.
- Open `http://127.0.0.1:14200` or `http://localhost:4200`.
- Run `npx playwright test` without `PLAYWRIGHT_SKIP_WEBSERVER=1` while a verification UI is up. That starts or reuses port `4200`.
- Point `PLAYWRIGHT_OUTPUT_DIR` at `artifacts/` or at `test-results/` and treat that as the kept proof. The next Playwright run deletes `outputDir`. `test-results/` is gitignored scratch.
- Query Postgres, or call `verify-meedo-api.mjs request`, as the proof of a click.
- Treat a loading skeleton (`Loading ticket…`, a table still spinning) as the end state.
- Mock the API. The proxy talks to the verification API and its throwaway database. That database is the production boundary for this app.
- Save an ARIA snapshot as the proof. Roles and names are how the spec finds controls. The evidence is the screenshot and the trace.

## Cleanup

```text
node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs cleanup
```

This:

- Kills the recorded UI pid as a tree (`taskkill /T` on Windows, SIGTERM then SIGKILL elsewhere). Never `taskkill /IM node.exe` or kill by process name.
- Deletes `.cursor/skills/verify-meedo-ui/.run/`.
- Runs the backend skill's `cleanup`, which stops the API pid it recorded and drops only that `meedo_verify_<runId>` database.
- Leaves `.cursor/skills/verify-meedo-ui/artifacts/` in place.

If launch or a recipe fails, run cleanup before the next launch so port `14200` and the verification database are not left behind. If no UI state file exists, cleanup still runs the backend cleanup. When the backend has nothing recorded, it prints that and exits 0.

## Helpers

All commands are from the `meedo-client` root. The helper is Node (`#!/usr/bin/env node`).

| Command | What it does |
| --- | --- |
| `node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs launch` | Runs the backend Launch command, then `bun run start -- --configuration verify --host localhost --port 14200`, and prints the ready JSON. |
| `node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs doctor` | Runs the backend doctor, then checks the UI process, the Meedo shell, and the `/api` proxy. |
| `node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs cleanup` | Stops the UI tree and then runs the backend cleanup. Keeps `artifacts/`. |

`launch` is the only supported way to start the pair.

## Maintenance

When routes, labels, seed data, or the login form change, update this skill and the feature map with `/maintain-verification-skill`.
