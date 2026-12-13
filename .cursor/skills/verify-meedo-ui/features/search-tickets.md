# Search tickets

Search tickets lets a signed-in owner find the seeded ticket by title, tell a miss from a hit, see that the Open view hides that done ticket, and open the ticket.

## Sub-features

- `tickets-match` shows ticket `910001` for a title query on All tickets.
- `tickets-empty` shows the empty state when nothing matches.
- `tickets-open-excludes-done` hides that ticket on the Open view.
- `tickets-open` opens the ticket from its row.

## How to get to it (user POV)

- Choose `Tickets` in the sidebar. That opens `/tickets`.
- Open `http://localhost:14200/tickets?q=attendance%20report` directly. `q` is the search box.
- Choose the `Open` or `Closed` tab. The Open tab's accessible name is `Open: Includes Backlog, Todo, In Progress, and In Review`.
- Choose `My tickets` in the sidebar. That opens `/tickets?assignee=me` and is a different filter. It is not this search.

## Driving it with Playwright

Preconditions:

- `doctor` reports `ok: true` and `url` `http://localhost:14200`.
- The Drive environment variables are set. `PLAYWRIGHT_EVIDENCE_DIR` and `PLAYWRIGHT_OUTPUT_DIR` are `.cursor/skills/verify-meedo-ui/artifacts/search-tickets`.
- There is no committed spec yet. Add `e2e/search-tickets.spec.ts` with the steps below, then run `npx playwright test e2e/search-tickets.spec.ts`. Do not verify this feature by running `e2e/smoke.spec.ts`.
- Sign in first in that spec with the same email, password, and `Sign in` button as [Sign in](./sign-in.md), and `test.use({ viewport: { width: 1280, height: 800 } })`. Each test gets a fresh context, so the smoke spec's session is not reused.
- Ticket `910001`, titled `Implement attendance report filters`, is `Done`.

- **Sidebar entry.** `await page.getByRole('complementary', { name: 'Main navigation' }).getByRole('link', { name: 'Tickets', exact: true }).click()`. The level-1 heading is `Tickets`. `getByRole('searchbox', { name: 'Search tickets' })` is empty. The URL has no `assignee=me`.
- **Title match.** `await page.getByRole('searchbox', { name: 'Search tickets' }).fill('attendance report')`. `await expect(page).toHaveURL(/q=attendance%20report/)`. Then `getByRole('button', { name: 'Open ticket #910001: Implement attendance report filters' })` is visible.
- **Empty state.** Fill that searchbox with `volcano`. The heading `No tickets found` is visible, with the text `No tickets match "volcano". Try different keywords.`
- **Open view.** Fill the searchbox with `attendance report` again, wait for `q=attendance%20report`, then `await page.getByRole('tab', { name: 'Open: Includes Backlog, Todo, In Progress, and In Review' }).click()`. The URL contains `tab=open` and the button for ticket `910001` is hidden. The empty heading may appear, because that ticket is `Done`.
- **Open the ticket.** `await page.getByRole('tab', { name: 'All tickets', exact: true }).click()`, wait until the `910001` button is visible, and click it. The URL is `/tickets/cf0a0b8a-beb1-5ca4-8d88-cd051f202c54`. The breadcrumb shows `#910001`. `await expect(page.getByRole('textbox', { name: 'Ticket title' })).toHaveValue('Implement attendance report filters')`. Do not `fill` that textbox. Blur saves.
- **Proof.** `page.screenshot` to `artifacts/search-tickets/match.png` while the list shows the `910001` button, and to `artifacts/search-tickets/detail.png` after the title textbox has that value. Both show Meedo and `Implement attendance report filters`. `trace.zip` under `artifacts/search-tickets/` includes the search and the open. The Playwright process exits 0.

## Gotchas

- `My tickets` adds `assignee=me`. The seeded ticket is not assigned to the owner, so that entry hides `910001`. Use the `Tickets` link.
- The default view is All tickets. `tab=open` excludes `Done`, including `910001`. `Closed` includes it.
- Search waits 300ms, then writes `q`. Wait for the URL or the row. Do not assert on a timer.
- The row control is a button, not a link. Its name is `Open ticket #<number>: <title>`.
- The detail title is an editable textbox inside the heading. Reading it is the proof. Do not change it and do not choose `Save title`.
- `Demo work item` appears in seeded descriptions and is not a unique title query. Use `attendance report`.
- A loading skeleton whose text is `Loading ticket…` is not the opened ticket.
