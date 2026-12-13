# Meedo web UI verification map

This directory is the maintained source for verifying the user-facing behavior of the Meedo Angular app. Read the index before driving the app, then use the matching feature file as the recipe.

The HTTP API, face recognition, Apptivo sync, and the notification socket are not entry points. Drive those only when a UI journey already shows their result.

## Baseline preconditions

- Launch with `node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs launch` from the `meedo-client` root. That command starts the isolated API via the backend skill (`verify-meedo-api` Launch) and the UI at `http://localhost:14200`.
- Open `http://localhost:14200` only. Do not open `127.0.0.1`, port `4200`, or port `8000`.
- `doctor` must report `ok: true`, an `apiUpstream` of `http://127.0.0.1:<port>` other than port `8000`, a `database` starting with `meedo_verify_`, and `attendanceThrough`.
- The seed owner is `Geoplan Admin` (`admin@geoplanph.com` / `admin123`). Ticket `910001` is `Implement attendance report filters` and is `Done`. `Miguel Santos` (`DEMO-SD-003`) has attendance on `attendanceThrough`. Team `System Developer` exists.
- Never drive an `ng serve` this run did not start, and never drive the API on port `8000`.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Drive with Playwright (`playwright.config.ts`, specs in `e2e/`). Set the environment variables in the skill's Drive section, with `PLAYWRIGHT_BASE_URL` `http://localhost:14200` and `PLAYWRIGHT_SKIP_WEBSERVER` `1`.
- Prefer `getByRole` and `getByLabel`. Use `getByTestId` only for an existing `data-testid`. Do not use CSS selectors, coordinates, or tab order.
- The sign-in spec sets a 1280×800 viewport. Match that in any new spec before reading the header name or sidebar labels.
- Wait with `expect(page).toHaveURL(...)` or `expect(locator).toBeVisible()`. Search waits 300ms and then updates the query string. The sign-in button's accessible name stays `Sign in` while the spinner shows.
- Do not remove proof artifacts during cleanup. The throwaway database is dropped by cleanup, so ticket and team rows do not need hand deletion.
- `e2e/smoke.spec.ts` covers sign-in only. A passing smoke spec does not cover the other feature files.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof is a Playwright screenshot of that state, with Meedo visible (title `MeedoV3`, the header logo, or the shell heading), plus the `trace.zip` Playwright writes under `PLAYWRIGHT_OUTPUT_DIR`.
- Record the feature id and entry point used with every artifact.
- Report an unreachable path with the attempted step and the unmet precondition.
- Do not report a skipped entry point as verified through a different path. A ticket title on the Attendance page does not verify ticket search. An API response does not verify a click.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with Playwright` starts with `Preconditions:` and uses labeled bullets that pair each user action with a Playwright step and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

## Features

- [Sign in](./sign-in.md) covers the login form, a rejected password, and landing on Attendance as Geoplan Admin.
- [Search tickets](./search-tickets.md) covers title search, the empty state, the Open view hiding the done seed ticket, and opening that ticket.
- [Attendance](./attendance.md) covers the personal attendance summary a signed-in owner sees today.
- [Time overview](./time-overview.md) covers the admin roster on the seeded workday, a name search, and today's empty roster.
- [Teams](./teams.md) covers finding System Developer and the empty state for an unknown name.
