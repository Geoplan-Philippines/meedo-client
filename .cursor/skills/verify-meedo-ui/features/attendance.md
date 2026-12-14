# Attendance

Attendance shows the signed-in person today's first in, last out, and billable hours, and keeps Clock In disabled until the browser has a location.

## Sub-features

- `attendance-land` opens the personal summary after sign-in.
- `attendance-today` shows no punch for the owner on the current day.
- `attendance-clock-disabled` keeps Clock In and Clock Out disabled until the browser has a location.
- `attendance-roster-today` shows an empty In/Out roster for today.

## How to get to it (user POV)

- Sign in. The form navigates here on its own.
- Choose `Attendance` in the sidebar.
- Open `http://localhost:14200/timekeeping` or `http://localhost:14200/timekeeping/attendance`. `/timekeeping` redirects to `attendance`.

## Driving it with Playwright

Preconditions:

- `doctor` reports `ok: true` and `url` `http://localhost:14200`.
- The Drive environment variables are set. `PLAYWRIGHT_EVIDENCE_DIR` and `PLAYWRIGHT_OUTPUT_DIR` are `.cursor/skills/verify-meedo-ui/artifacts/attendance`.
- There is no committed spec yet. Add `e2e/attendance.spec.ts` with the steps below, then run `npx playwright test e2e/attendance.spec.ts`. Do not verify this feature by running `e2e/smoke.spec.ts`.
- Sign in first in that spec, as in [Sign in](./sign-in.md). `test.use({ viewport: { width: 1280, height: 800 } })`. Do not grant geolocation. Playwright's default context has no coordinates, so Clock In stays disabled.

- **Landing.** `await page.goto('/timekeeping/attendance')`. The level-1 heading is `Attendance`. The text `First in, last out, across office, field, and work-from-home.` is visible.
- **Today's summary.** `First In`, `Last Out`, and `Billable Hours` each show an em dash (`—`). The text `Not clocked in` is visible. `getByText('Geoplan Admin', { exact: true })` is visible. The date line is today. A Sunday in this seed can also show `Rest day`.
- **Clock In without a location.** `getByRole('button', { name: 'Clock In' })` and `getByRole('button', { name: 'Clock Out' })` are disabled. The location line is one of `Getting your location…`, `Location permission denied. Enable it to time in or out.`, or `Location unavailable. Punching is disabled until a location is found.` Wait until the pending line is gone before asserting the denied or unavailable line. A verification context usually shows the permission-denied line. Do not treat that as a failed page. Do not call `context.grantPermissions(['geolocation'])`.
- **Today's roster.** The heading `No attendance yet` is visible, with `No one has clocked in for this day yet.` The searchbox is `getByRole('searchbox', { name: 'Search employees' })`.
- **Sidebar entry.** `await page.goto('/settings/teams')`, then `await page.getByRole('complementary', { name: 'Main navigation' }).getByRole('link', { name: 'Attendance', exact: true }).click()`. The same heading and the same `Not clocked in` text return.
- **Proof.** `page.screenshot` to `artifacts/attendance/today.png` when `Attendance`, `Not clocked in`, and `Geoplan Admin` are visible. `trace.zip` under `artifacts/attendance/` includes that page. The Playwright process exits 0.

## Gotchas

- The seed writes employee attendance on past weekdays only. It does not punch `Geoplan Admin` today. Dashes and `Not clocked in` are the expected summary.
- `Clock In` and `Clock Out` need a browser location. A verification browser usually denies it, so the buttons stay disabled and no punch is stored. Granting a location and clocking in is a different run. Do not call the attendance API to invent a punch and then call this page verified.
- This page's `In/Out` roster is today's punches. `Time overview` is the graded board. Miguel is on `attendanceThrough` there, not in today's In/Out list.
- Face verification at `/timekeeping/attendance/recognition` is out of this map. Do not open it.
