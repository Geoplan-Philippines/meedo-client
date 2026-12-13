# Sign in

Sign in lets a person enter an email and password, see a rejected password stay on the form, and land on Attendance with their name in the header.

## Sub-features

- `auth-redirect` sends a signed-out visit of the shell to the login form.
- `auth-reject` shows the rejected-password text and stays on the form.
- `auth-sign-in` accepts the seeded owner and opens Attendance.
- `auth-shell` shows the owner's name and the sidebar links an owner can open.

## How to get to it (user POV)

- Open `http://localhost:14200/auth/login`.
- Open any shell route while signed out, such as `http://localhost:14200/` or `http://localhost:14200/tickets`. The app redirects to `/auth/login`. `/` itself redirects to `/timekeeping` before that guard runs.
- `/auth/register` is not a route, and the login page has no account-creation link. This journey is only the login form.

## Driving it with Playwright

Preconditions:

- `doctor` reports `ok: true` and `url` `http://localhost:14200`.
- The Drive environment variables are set. `PLAYWRIGHT_EVIDENCE_DIR` and `PLAYWRIGHT_OUTPUT_DIR` are `.cursor/skills/verify-meedo-ui/artifacts/sign-in`. `E2E_EMAIL` is `admin@geoplanph.com`, `E2E_PASSWORD` is `admin123`, and `E2E_DISPLAY_NAME` is `Geoplan Admin`.
- The seeded owner exists (`admin@geoplanph.com` / `admin123`, name `Geoplan Admin`).
- Playwright starts a fresh context, so the browser is signed out. Do not reuse `storageState`.

The committed spec is `e2e/smoke.spec.ts`. Run `npx playwright test e2e/smoke.spec.ts`. It does the following:

- **Signed-out redirect.** Viewport is 1280×800. `await page.goto('/')`. The URL matches `/auth/login`, the title is `MeedoV3`, the heading is `Sign in`, and `getByRole('button', { name: 'Sign in', exact: true })` is disabled.
- **Reject a bad password.** `getByLabel('Email', { exact: true })` is filled with `admin@geoplanph.com`. `getByLabel('Password', { exact: true })` is filled with `not-the-seed-password`. Click the exact `Sign in` button. The page shows text matching `Invalid email or password`, the heading stays `Sign in`, and the URL stays on `/auth/login`.
- **Sign in.** Fill the password textbox with `admin123` and click `Sign in` again. The accessible name stays `Sign in` while a spinner may show. The URL then matches `/timekeeping/attendance` and the level-1 heading is `Attendance`.
- **Shell matches this owner.** `getByText('Geoplan Admin', { exact: true })` is visible. `getByRole('button', { name: 'Sign out', exact: true })` is visible. Inside `getByRole('complementary', { name: 'Main navigation' })`, these links are visible: `My tickets`, `Clients`, `Users`, `Teams`, `Audit log`, `Ticket overview`, `Tickets`, `Time overview`, `Attendance`, `Timesheet`, `Approvals`, `Leads`, `Subscribers`, `Campaigns`, `Developers`. `Newsletter` is a group label, not a link.
- **Proof.** The spec writes `artifacts/sign-in/rejected.png` after the rejection is visible, and `artifacts/sign-in/attendance.png` after Attendance and `Geoplan Admin` are visible. `rejected.png` shows the heading `Sign in` and `Invalid email or password`. `attendance.png` shows the Meedo logo, the heading `Attendance`, and `Geoplan Admin`, at 1280×800. `trace.zip` under `artifacts/sign-in/` contains both the rejected submit and the navigation to Attendance. The Playwright process exits 0.

## Gotchas

- The button `Sign in with Google` is visible and does not sign anyone in. Clicking it is not this journey.
- `Remember me` is on the form and is not sent. A checked box is not proof of a persistent session.
- Only the auth error text `Invalid email or password` is a rejected password. `Sign-in failed. Try again.` means the UI could not reach the API. That is a failed launch, not a rejected password.
- The accessible name stays `Sign in` during the request. Wait for the heading `Attendance`, not a label change. Match the button with `exact: true` so `Sign in with Google` is not clicked.
- Below the `lg` breakpoint the name `Geoplan Admin` is `display: none`. The spec uses a 1280×800 viewport. The logo's accessible name is `Meedo`. The sidebar's accessible name `Main navigation` is on the `<aside>` (`complementary`), not on the inner `<nav>`.
- A successful login always navigates to `/timekeeping/attendance`, including when the person opened `/tickets` while signed out.
- Password text is masked. Assert the error text and the shell, not the input's DOM value.
- Signing in writes a session in the throwaway database. It does not change tickets or teams.
