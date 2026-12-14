# Time overview

Time overview lets an owner open a day, search the roster by name, and see that today has no seeded attendance.

## Sub-features

- `roster-seeded-day` shows Miguel Santos on the last seeded workday.
- `roster-search-miss` shows the empty roster for a name that is not in the seed.
- `roster-today-empty` shows the empty roster when the date is omitted.
- `roster-open` opens that employee's attendance from the roster row.

## How to get to it (user POV)

- Choose `Time overview` in the sidebar. Owners and admins see this link. It opens `/timekeeping/dashboard` on today.
- Open `http://localhost:14200/timekeeping/dashboard?date=<attendanceThrough>`. `date` is `YYYY-MM-DD`.
- Use the datepicker, `Previous day`, and `Next day`. `Next day` is disabled on today.
- Type in `Search roster`. The query is stored as `rosterQ`.

## Driving it with Playwright

Preconditions:

- `doctor` reports `ok: true`, `url` `http://localhost:14200`, and `attendanceThrough`.
- The Drive environment variables are set. `PLAYWRIGHT_EVIDENCE_DIR` and `PLAYWRIGHT_OUTPUT_DIR` are `.cursor/skills/verify-meedo-ui/artifacts/time-overview`.
- There is no committed spec yet. Add `e2e/time-overview.spec.ts` with the steps below, then run `npx playwright test e2e/time-overview.spec.ts`. Do not verify this feature by running `e2e/smoke.spec.ts`.
- Sign in first in that spec, as in [Sign in](./sign-in.md). A member who is not an owner or admin sees `Admins only` instead of the roster. These steps use the owner.
- Read `attendanceThrough` from the doctor JSON and put that `YYYY-MM-DD` in the path. Do not type today's date.

- **Seeded day.** `await page.goto('/timekeeping/dashboard?date=<attendanceThrough>')`, with the doctor date in place of `<attendanceThrough>`. The level-1 heading is `Time overview`. The roster heading `Employee status` is visible (`getByRole('heading', { name: 'Employee status' })`).
- **Name match.** `await page.getByRole('searchbox', { name: 'Search roster' }).fill('Miguel Santos')`. `await expect(page).toHaveURL(/rosterQ=Miguel%20Santos/)`. `getByRole('button', { name: 'View attendance for Miguel Santos' })` is visible, and the text `DEMO-SD-003` is visible.
- **Miss.** Fill that searchbox with `volcano`. The heading `No employees to show` is visible, with the text `No one matches "volcano". Try different keywords.`
- **Today.** `await page.goto('/timekeeping/dashboard')` with no `date`. The same empty heading is visible without a search query, because the seed does not write today's attendance. The text is `No employees are set up for attendance yet.`
- **Open the employee.** `goto` the seeded day again, fill `Search roster` with `Miguel Santos`, wait for `rosterQ=Miguel%20Santos`, then click `View attendance for Miguel Santos`. The URL matches `/timekeeping/attendance/`, and the level-1 heading is `Miguel Santos`.
- **Proof.** On the matched roster, before opening the employee, `page.screenshot` to `artifacts/time-overview/miguel.png`. It shows `Time overview`, `Miguel Santos`, and `DEMO-SD-003`. `trace.zip` under `artifacts/time-overview/` includes the `date=` query with the doctor date. The Playwright process exits 0.

## Gotchas

- Today is not a seeded attendance day. A roster with no rows on `/timekeeping/dashboard` is the expected current day, not a failed seed.
- `attendanceThrough` comes from `doctor`. Guessing a weekday, or using the attendance API's `{attendanceThrough}` token in the browser address, does not fill the date. Put the concrete `YYYY-MM-DD` in the URL.
- The roster search key is `rosterQ`, not `q`. `q` is not this box.
- The datepicker input is read-only. Change the day with the URL, `Previous day`, or `Next day`.
- `Attendance` in the sidebar is the personal summary. It does not list Miguel.
