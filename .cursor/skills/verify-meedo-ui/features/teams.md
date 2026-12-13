# Teams

Teams lets a signed-in owner find a seeded team by name and see a complete empty state for a name the seed does not contain.

## Sub-features

- `teams-match` shows System Developer for that name.
- `teams-empty` shows the empty state when nothing matches.
- `teams-admin` shows New team to the owner.

## How to get to it (user POV)

- Choose `Teams` in the sidebar. That opens `/settings/teams`.
- Open `http://localhost:14200/settings/teams?q=System%20Developer`. `q` is the search box.

## Driving it with Playwright

Preconditions:

- `doctor` reports `ok: true` and `url` `http://localhost:14200`.
- The Drive environment variables are set. `PLAYWRIGHT_EVIDENCE_DIR` and `PLAYWRIGHT_OUTPUT_DIR` are `.cursor/skills/verify-meedo-ui/artifacts/teams`.
- There is no committed spec yet. Add `e2e/teams.spec.ts` with the steps below, then run `npx playwright test e2e/teams.spec.ts`. Do not verify this feature by running `e2e/smoke.spec.ts`.
- Sign in first in that spec, as in [Sign in](./sign-in.md), with `test.use({ viewport: { width: 1280, height: 800 } })`.
- The seed includes the team `System Developer`.

- **Sidebar entry.** `await page.getByRole('complementary', { name: 'Main navigation' }).getByRole('link', { name: 'Teams', exact: true }).click()`. The level-1 heading is `Teams`. `getByRole('button', { name: 'New team' })` is visible.
- **Name match.** `await page.getByRole('searchbox', { name: 'Search teams by name' }).fill('System Developer')`. `await expect(page).toHaveURL(/q=System%20Developer/)`. The table shows `System Developer` and does not show `Marketing`.
- **Empty state.** Fill that searchbox with `volcano`. The heading `No teams found` is visible.
- **Proof.** Fill the searchbox with `System Developer` again and wait for `q=System%20Developer`. `page.screenshot` to `artifacts/teams/match.png`. It shows `Teams` and `System Developer`. `trace.zip` under `artifacts/teams/` includes that search. The Playwright process exits 0.

## Gotchas

- Search waits 300ms, then writes `q`. Wait for the URL or the team name.
- `New team` opens a dialog. Do not create a team in this recipe. Cleanup drops the database, but a half-saved dialog is not the proof.
- The owner sees `Edit team` and `Delete team` on each row. Do not choose them. Deleting `System Developer` removes a seeded row other recipes do not need, and the throwaway database is the only copy.
- `Users` is a separate sidebar link. A user named like a team is not this list.
