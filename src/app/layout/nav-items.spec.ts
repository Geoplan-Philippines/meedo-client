import {
  buildNavSections,
  navLinks,
  resolveActiveLink,
  resolveMobileTab,
  resolveRouteTitle,
} from './nav-items';

describe('nav items', () => {
  const labels = (isAdmin: boolean) => navLinks(buildNavSections(isAdmin)).map((link) => link.label);

  it('gives admins 17 links and members the 13 that are not admin-only', () => {
    expect(labels(true)).toHaveLength(17);
    expect(labels(false)).toHaveLength(13);
    expect(labels(true).filter((label) => !labels(false).includes(label)))
      .toEqual(['Users', 'Time overview', 'Approvals', 'Deployment report']);
  });

  it('lights the longest matching link, falling back to the parent a member can see', () => {
    const active = (isAdmin: boolean, url: string) => resolveActiveLink(buildNavSections(isAdmin), url)?.label;
    expect(active(true, '/timekeeping/timesheet/approval/review?week=1')).toBe('Approvals');
    expect(active(false, '/timekeeping/timesheet/approval')).toBe('Timesheet');
    expect(active(true, '/tickets?view=board&assignee=me')).toBe('My tickets');
    expect(active(true, '/ticketsx')).toBeUndefined();
    expect(active(true, '/settings/profile')).toBeUndefined();
  });

  it.each([
    ['/timekeeping/attendance', 'Attendance'],
    ['/timekeeping/timesheet/approval/review', 'Approvals'],
    ['/tickets?assignee=me', 'My tickets'],
    ['/tickets/abc-123', 'Tickets'],
    ['/clients/acme/projects/p1/tickets', 'Clients'],
    ['/notifications', 'Notifications'],
    ['/settings', 'Settings'],
    ['/settings/profile', 'My profile'],
    ['/settings/projects', 'Projects'],
    ['/settings/users', 'Users'],
    ['/settings/attendance/shifts', 'Attendance settings'],
    ['/settings/website/webhooks/wh-1', 'Webhooks'],
    ['/', 'Meedo'],
  ])('titles %s "%s"', (url, title) => {
    expect(resolveRouteTitle(url)).toBe(title);
  });

  it.each([
    ['/timekeeping/attendance', 'clock'],
    ['/timekeeping/attendance/corrections', 'clock'],
    ['/timekeeping/dashboard', 'clock'],
    ['/timekeeping/deployment-report', 'clock'],
    ['/timekeeping/timesheet', 'timesheet'],
    ['/timekeeping/timesheet/approval', 'timesheet'],
    ['/tickets', 'tickets'],
    ['/tickets?assignee=me', 'tickets'],
    ['/tickets/dashboard', 'tickets'],
    ['/notifications?page=2', 'alerts'],
    ['/clients/acme', 'more'],
    ['/company', 'more'],
    ['/crm/leads', 'more'],
    ['/settings/profile', 'more'],
    ['/', null],
  ])('puts %s under the %s tab', (url, tab) => {
    expect(resolveMobileTab(url)).toBe(tab);
  });
});
