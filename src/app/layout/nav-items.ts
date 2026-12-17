import { DefaultUrlSerializer, Params } from '@angular/router';

import { MY_TICKETS_QUERY_PARAMS } from '../modules/tickets/tickets.constants';

/**
 * Single source of truth for the app's navigation. The desktop sidebar and the
 * phone "More" sheet render the same sections; the headers take their title and
 * the bottom tab bar its active tab from the same URL rules.
 */

export interface NavLink {
  label: string;
  route: string;
  icon: string;
  /** Set on the link; the item is lit only while the URL carries them. */
  queryParams?: Params;
  /** Extra URL prefixes that light this item. */
  activeFor?: readonly string[];
}

/** A parent label with its links indented under it. Not a link itself. */
export interface NavGroup {
  label: string;
  icon: string;
  children: NavLink[];
}

export type NavItem = NavLink | NavGroup;

export interface NavSection {
  /** Omitted for the "My tickets" block at the top. */
  title?: string;
  items: NavItem[];
}

export function isNavGroup(item: NavItem): item is NavGroup {
  return 'children' in item;
}

/** The navigation a user may see. Owners and admins get the admin-only links too. */
export function buildNavSections(isAdmin: boolean): NavSection[] {
  const adminOnly = (...links: NavLink[]): NavLink[] => (isAdmin ? links : []);

  return [
    {
      items: [
        { label: 'My tickets', route: '/tickets', queryParams: MY_TICKETS_QUERY_PARAMS, icon: 'pi-inbox' },
      ],
    },
    {
      title: 'Workspace',
      items: [
        // Clients > client > project > tickets. The API limits members to clients and projects they belong to.
        // The flat projects list (still linked from project notifications) sits under Clients too.
        { label: 'Clients', route: '/clients', icon: 'pi-building', activeFor: ['/settings/projects'] },
        ...adminOnly({ label: 'Users', route: '/settings/users', icon: 'pi-users' }),
        { label: 'Teams', route: '/settings/teams', icon: 'pi-sitemap' },
        { label: 'Company Guide', route: '/company', icon: 'pi-compass' },
        // Audit log is admin-only and opened occasionally, so it lives in Settings > Administration.
      ],
    },
    {
      title: 'Tickets',
      items: [
        { label: 'Ticket overview', route: '/tickets/dashboard', icon: 'pi-chart-bar' },
        { label: 'Tickets', route: '/tickets', icon: 'pi-list' },
      ],
    },
    {
      title: 'Timekeeping',
      items: [
        ...adminOnly({ label: 'Time overview', route: '/timekeeping/dashboard', icon: 'pi-gauge' }),
        { label: 'Attendance', route: '/timekeeping/attendance', icon: 'pi-clock' },
        { label: 'Corrections', route: '/timekeeping/attendance/corrections', icon: 'pi-file-edit' },
        { label: 'Timesheet', route: '/timekeeping/timesheet', icon: 'pi-calendar' },
        ...adminOnly(
          { label: 'Approvals', route: '/timekeeping/timesheet/approval', icon: 'pi-check-circle' },
          { label: 'Deployment report', route: '/timekeeping/deployment-report', icon: 'pi-briefcase' },
        ),
      ],
    },
    {
      title: 'Website',
      items: [
        { label: 'Leads', route: '/crm/leads', icon: 'pi-address-book' },
        {
          label: 'Newsletter',
          icon: 'pi-envelope',
          children: [
            { label: 'Subscribers', route: '/crm/newsletter/subscribers', icon: 'pi-at' },
            { label: 'Campaigns', route: '/crm/newsletter/campaigns', icon: 'pi-megaphone' },
          ],
        },
        { label: 'Developers', route: '/crm/developers', icon: 'pi-code' },
      ],
    },
  ];
}

/** Every link in the sections, groups flattened, in display order. */
export function navLinks(sections: readonly NavSection[]): NavLink[] {
  return sections.flatMap((section) =>
    section.items.flatMap((item) => (isNavGroup(item) ? item.children : [item])),
  );
}

type RouteMatch = Pick<NavLink, 'route' | 'queryParams' | 'activeFor'>;

const urlSerializer = new DefaultUrlSerializer();

function parseUrl(url: string): { path: string; queryParams: Params } {
  const tree = urlSerializer.parse(url);
  const segments = tree.root.children['primary']?.segments ?? [];
  return { path: '/' + segments.map((segment) => segment.path).join('/'), queryParams: tree.queryParams };
}

function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + '/');
}

/**
 * Longest-prefix-wins matching. On a tie, the candidate whose query params the
 * URL carries wins, then the one listed first.
 * - /tickets             -> "Tickets"
 * - /tickets?assignee=me -> "My tickets" (same path, its params match)
 * - /tickets/dashboard   -> "Ticket overview" (longer prefix beats "/tickets")
 * - /tickets/:id         -> "Tickets" (parent, no more specific item)
 * - /clients/...         -> "Clients" (client list, client projects, project tickets)
 * - /settings/projects   -> "Clients" (flat projects list)
 */
function longestMatch<T extends RouteMatch>(candidates: readonly T[], url: string): T | null {
  const { path, queryParams } = parseUrl(url);
  let winner: T | null = null;
  let best = -1;
  for (const candidate of candidates) {
    const params = Object.entries(candidate.queryParams ?? {});
    if (!params.every(([key, value]) => queryParams[key] === value)) continue;
    const length = Math.max(
      ...[candidate.route, ...(candidate.activeFor ?? [])].map((route) => (isUnder(path, route) ? route.length : -1)),
    );
    if (length < 0) continue;
    const score = length * 2 + (params.length ? 1 : 0);
    if (score > best) {
      winner = candidate;
      best = score;
    }
  }
  return winner;
}

/** The one link to light for a URL, or null when the page is outside the navigation. */
export function resolveActiveLink(sections: readonly NavSection[], url: string): NavLink | null {
  return longestMatch(navLinks(sections), url);
}

interface TitledRoute extends RouteMatch {
  label: string;
  /** The navigation section the page belongs to. */
  section?: string;
}

/** Pages that are not in the navigation, or whose title differs from the link that lights for them. */
const EXTRA_TITLES: readonly TitledRoute[] = [
  { route: '/notifications', label: 'Notifications' },
  { route: '/settings', label: 'Settings' },
  { route: '/settings/profile', label: 'My profile' },
  { route: '/settings/organization', label: 'Organization', section: 'Settings' },
  { route: '/settings/projects', label: 'Projects', section: 'Workspace' },
  { route: '/settings/categories', label: 'Ticket categories', section: 'Settings' },
  { route: '/settings/statuses', label: 'Statuses', section: 'Settings' },
  { route: '/settings/attendance', label: 'Attendance settings', section: 'Settings' },
  { route: '/settings/onboarding', label: 'Staff onboarding', section: 'Settings' },
  { route: '/settings/audit-log', label: 'Audit log', section: 'Settings' },
  { route: '/settings/website/lead-fields', label: 'Lead fields', section: 'Settings' },
  { route: '/settings/website/subscriber-fields', label: 'Subscriber fields', section: 'Settings' },
  { route: '/settings/website/integration-key', label: 'Integration key', section: 'Settings' },
  { route: '/settings/website/webhooks', label: 'Webhooks', section: 'Settings' },
];

const TITLED_ROUTES: readonly TitledRoute[] = [
  ...EXTRA_TITLES,
  ...buildNavSections(true).flatMap((section) =>
    navLinks([section]).map((link) => ({ ...link, section: section.title })),
  ),
];

/** Short page title for the phone top bar. Role-independent: route guards decide who gets there. */
export function resolveRouteTitle(url: string): string {
  return longestMatch(TITLED_ROUTES, url)?.label ?? 'Meedo';
}

/** The page title and its section for the desktop header. A section named like its page is left out. */
export function resolveRouteTrail(url: string): { section: string | null; title: string } {
  const match = longestMatch(TITLED_ROUTES, url);
  const title = match?.label ?? 'Meedo';
  return { section: match?.section && match.section !== title ? match.section : null, title };
}

export type MobileTab = 'clock' | 'timesheet' | 'tickets' | 'alerts' | 'more';

const MOBILE_TAB_ROUTES: readonly { tab: MobileTab; route: string; activeFor?: readonly string[] }[] = [
  {
    tab: 'clock',
    route: '/timekeeping/attendance',
    activeFor: ['/timekeeping/dashboard', '/timekeeping/deployment-report'],
  },
  { tab: 'timesheet', route: '/timekeeping/timesheet' },
  { tab: 'tickets', route: '/tickets' },
  { tab: 'alerts', route: '/notifications' },
  // Everything else lives behind the More sheet.
  { tab: 'more', route: '/settings', activeFor: ['/clients', '/company', '/crm'] },
];

/** The bottom tab that owns a URL. */
export function resolveMobileTab(url: string): MobileTab | null {
  return longestMatch(MOBILE_TAB_ROUTES, url)?.tab ?? null;
}
