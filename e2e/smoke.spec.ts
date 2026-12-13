/**
 * Smoke test: a signed-out visit lands on the login form, a bad password stays
 * there, and the seeded (or .env.test) user reaches Attendance.
 *
 * Login calls the real Meedo API. Nothing is mocked.
 *
 * Developer run (`npx playwright test`): playwright.config.ts starts
 * `npm run start` on http://localhost:4200, which proxies `/api` to
 * http://localhost:8000 (proxy.conf.json). Start that API first. Credentials
 * come from .env.test (gitignored):
 *
 *   E2E_EMAIL=admin@geoplanph.com
 *   E2E_PASSWORD=admin123
 *
 * Verification run: the verify-meedo-ui skill has already launched the
 * isolated UI on http://localhost:14200. Set PLAYWRIGHT_SKIP_WEBSERVER=1 and
 * PLAYWRIGHT_BASE_URL=http://localhost:14200 so Playwright does not start
 * port 4200. Set PLAYWRIGHT_EVIDENCE_DIR and PLAYWRIGHT_OUTPUT_DIR to
 * `.cursor/skills/verify-meedo-ui/artifacts/sign-in` to keep screenshots and
 * the trace. Set E2E_DISPLAY_NAME=Geoplan Admin to assert the owner shell.
 * Shell variables override .env.test.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const evidenceDir = process.env['PLAYWRIGHT_EVIDENCE_DIR'];

const ownerLinks = [
  'My tickets',
  'Clients',
  'Users',
  'Teams',
  'Audit log',
  'Ticket overview',
  'Tickets',
  'Time overview',
  'Attendance',
  'Timesheet',
  'Approvals',
  'Leads',
  'Subscribers',
  'Campaigns',
  'Developers',
];

async function capture(page: Page, name: string): Promise<void> {
  if (!evidenceDir) return;
  mkdirSync(evidenceDir, { recursive: true });
  await page.screenshot({ path: path.join(evidenceDir, name) });
}

test.use({ viewport: { width: 1280, height: 800 } });

test('signs in with email and password and lands on Attendance', async ({ page }) => {
  const email = process.env['E2E_EMAIL'];
  const password = process.env['E2E_PASSWORD'];
  const displayName = process.env['E2E_DISPLAY_NAME'];
  if (!email || !password) {
    throw new Error('Set E2E_EMAIL and E2E_PASSWORD in .env.test (see the header of e2e/smoke.spec.ts).');
  }

  await page.goto('/');
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page).toHaveTitle('MeedoV3');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();

  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('not-the-seed-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(/Invalid email or password/)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/login$/);
  await capture(page, 'rejected.png');

  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page).toHaveURL(/\/timekeeping\/attendance$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Attendance' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Meedo' })).toBeVisible();

  if (displayName) {
    await expect(page.getByText(displayName, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    const nav = page.getByRole('complementary', { name: 'Main navigation' });
    await expect(nav).toBeVisible();
    for (const label of ownerLinks) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
  }

  await capture(page, 'attendance.png');
});
