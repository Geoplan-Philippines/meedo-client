import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';
import { NotificationsSocketService } from '../../core/notifications/notifications-socket.service';
import { ThemeService } from '../../core/theme/theme.service';
import { LayoutService } from '../layout.service';
import { Sidebar } from './sidebar';

@Component({ template: '' })
class Destination {}

describe('Sidebar', () => {
  let fixture: ComponentFixture<Sidebar>;
  let router: Router;
  const isAdmin = signal(true);
  const notifications = { unread: signal(0), latest: signal([]), toast: signal(null), toastOverflow: signal(0), connected: signal(true) };

  const element = () => fixture.nativeElement as HTMLElement;
  const links = () => [...element().querySelectorAll<HTMLAnchorElement>('a.sidebar-link')];
  const labels = () => links().map((link) => link.textContent?.trim());
  const link = (label: string) => links().find((a) => a.textContent?.trim() === label)!;
  const activeLabels = () => links().filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent?.trim());

  beforeEach(async () => {
    isAdmin.set(true);
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
        provideRouter([{ path: '**', component: Destination }]),
        { provide: AuthService, useValue: { currentUser: () => ({ name: 'Maria Santos' }), isAdmin } },
        { provide: NotificationsSocketService, useValue: notifications },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();
  });

  it('lists My tickets, then the Workspace, Tickets, Timekeeping and Website sections in order', () => {
    expect([...element().querySelectorAll('.sidebar-section-title')].map((h) => h.textContent?.trim()))
      .toEqual(['Workspace', 'Tickets', 'Timekeeping', 'Website']);
    expect(labels()).toEqual([
      'My tickets',
      'Clients', 'Users', 'Teams', 'Company Guide',
      'Ticket overview', 'Tickets',
      'Time overview', 'Attendance', 'Corrections', 'Timesheet', 'Approvals', 'Deployment report',
      'Leads', 'Subscribers', 'Campaigns', 'Developers',
    ]);
    const text = element().textContent ?? '';
    expect(text).not.toMatch(/Dashboard|CRM|See all|Projects|New project|Audit log/);
  });

  describe('chrome taken over from the top bar', () => {
    const button = (name: string) => element().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);

    it('shows the Meedo logo, and the compact mark on the rail', () => {
      const logos = () => [...element().querySelectorAll<HTMLImageElement>('img[alt="Meedo"]')].map((img) => img.getAttribute('src'));
      expect(logos()).toEqual(['/images/app-logo.png']);
      TestBed.inject(LayoutService).toggleSidebarCollapsed();
      fixture.detectChanges();
      expect(logos()).toEqual(['/images/logo.svg']);
    });

    it('collapses to a labelled icon rail, expands again and remembers the choice', () => {
      const aside = element().querySelector('aside#app-sidebar')!;
      expect(aside.getAttribute('aria-label')).toBe('Main navigation');
      expect(button('Collapse sidebar')!.getAttribute('aria-expanded')).toBe('true');
      expect(button('Collapse sidebar')!.getAttribute('aria-controls')).toBe('app-sidebar');

      button('Collapse sidebar')!.click();
      fixture.detectChanges();
      expect(aside.getAttribute('aria-label')).toBe('Collapsed main navigation');
      expect(button('Expand sidebar')!.getAttribute('aria-expanded')).toBe('false');
      expect(link('Clients').getAttribute('aria-label')).toBe('Clients');
      expect(element().querySelector('.sidebar-user')!.getAttribute('aria-label')).toBe('My profile');
      expect(button('Sign out')).not.toBeNull();
      expect(localStorage.getItem('sidebar-collapsed')).toBe('true');

      button('Expand sidebar')!.click();
      fixture.detectChanges();
      expect(localStorage.getItem('sidebar-collapsed')).toBe('false');
    });

    it('switches the theme', () => {
      const theme = TestBed.inject(ThemeService);
      theme.setTheme('light');
      fixture.detectChanges();
      button('Switch to dark theme')!.click();
      fixture.detectChanges();
      expect(theme.isDark()).toBe(true);
      expect(button('Switch to light theme')).not.toBeNull();
      theme.setTheme('light');
    });

    it('names the signed-in user and role, linked to their profile, with Settings beside it', () => {
      const user = element().querySelector<HTMLAnchorElement>('a.sidebar-user')!;
      expect(user.getAttribute('href')).toBe('/settings/profile');
      expect([...user.querySelectorAll('span')].some((span) => span.textContent === 'Maria Santos')).toBe(true);
      expect(user.textContent).toContain('Org Admin');
      isAdmin.set(false);
      fixture.detectChanges();
      expect(user.textContent).toContain('Member');

      const settings = element().querySelector<HTMLAnchorElement>('a[aria-label="Settings"]')!;
      expect(settings.getAttribute('href')).toBe('/settings');
      expect(settings.classList.contains('sidebar-link')).toBe(false);
    });

    it('asks for confirmation on Sign out', () => {
      button('Sign out')!.click();
      expect(TestBed.inject(LayoutService).logoutDialogOpen()).toBe(true);
    });

    it('holds the one notification bell', () => {
      expect(element().querySelectorAll('button[aria-label="Notifications"]')).toHaveLength(1);
    });
  });

  it('nests Subscribers and Campaigns under a Newsletter label', () => {
    const group = element().querySelector('.sidebar-group-label')!;
    expect(group.textContent?.trim()).toBe('Newsletter');
    expect(group.closest('a')).toBeNull();
    const sublist = element().querySelector('.sidebar-sublist')!;
    expect(sublist.getAttribute('aria-labelledby')).toBe(group.id);
    expect([...sublist.querySelectorAll('a')].map((a) => a.textContent?.trim())).toEqual(['Subscribers', 'Campaigns']);
    expect(link('Leads').closest('.sidebar-sublist')).toBeNull();
  });

  it('links each item to its existing page', () => {
    expect(link('My tickets').getAttribute('href')).toBe('/tickets?assignee=me');
    expect(link('Tickets').getAttribute('href')).toBe('/tickets');
    expect(link('Ticket overview').getAttribute('href')).toBe('/tickets/dashboard');
    expect(link('Time overview').getAttribute('href')).toBe('/timekeeping/dashboard');
    expect(link('Corrections').getAttribute('href')).toBe('/timekeeping/attendance/corrections');
    expect(link('Deployment report').getAttribute('href')).toBe('/timekeeping/deployment-report');
    expect(link('Clients').getAttribute('href')).toBe('/clients');
    expect(link('Users').getAttribute('href')).toBe('/settings/users');
    expect(link('Teams').getAttribute('href')).toBe('/settings/teams');
    expect(link('Company Guide').getAttribute('href')).toBe('/company');
    expect(link('Leads').getAttribute('href')).toBe('/crm/leads');
    expect(link('Subscribers').getAttribute('href')).toBe('/crm/newsletter/subscribers');
    expect(link('Campaigns').getAttribute('href')).toBe('/crm/newsletter/campaigns');
    expect(link('Developers').getAttribute('href')).toBe('/crm/developers');
  });

  it('gives every item its own icon', () => {
    const icons = links().map((a) => [...a.querySelector('i')!.classList].find((c) => c.startsWith('pi-')));
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('keeps the admin-only Users, Time overview, Approvals and Deployment report hidden from members', () => {
    isAdmin.set(false);
    fixture.detectChanges();
    expect(labels()).toEqual([
      'My tickets',
      'Clients', 'Teams', 'Company Guide',
      'Ticket overview', 'Tickets',
      'Attendance', 'Corrections', 'Timesheet',
      'Leads', 'Subscribers', 'Campaigns', 'Developers',
    ]);
  });

  it.each([
    ['/tickets', 'Tickets'],
    ['/tickets?view=board', 'Tickets'],
    ['/tickets?assignee=me', 'My tickets'],
    ['/tickets?view=board&assignee=me', 'My tickets'],
    ['/tickets/abc-123', 'Tickets'],
    ['/tickets/dashboard', 'Ticket overview'],
    ['/clients', 'Clients'],
    ['/clients/acme', 'Clients'],
    ['/clients/acme/projects/p1', 'Clients'],
    ['/clients/acme/projects/p1/tickets', 'Clients'],
    ['/clients/acme/projects/p1/tickets?view=board&assignee=me', 'Clients'],
    ['/settings/projects', 'Clients'],
    ['/settings/users', 'Users'],
    ['/settings/teams', 'Teams'],
    ['/company', 'Company Guide'],
    ['/company/onboarding', 'Company Guide'],
    ['/timekeeping/dashboard', 'Time overview'],
    ['/timekeeping/timesheet', 'Timesheet'],
    ['/timekeeping/timesheet/approval', 'Approvals'],
    ['/timekeeping/attendance', 'Attendance'],
    ['/timekeeping/attendance/corrections', 'Corrections'],
    ['/timekeeping/deployment-report', 'Deployment report'],
    ['/crm/leads', 'Leads'],
    ['/crm/newsletter/subscribers', 'Subscribers'],
    ['/crm/newsletter/campaigns/new', 'Campaigns'],
    ['/crm/developers', 'Developers'],
  ])('lights only the matching item on %s', async (url, label) => {
    await router.navigateByUrl(url);
    fixture.detectChanges();
    expect(activeLabels()).toEqual([label]);
    expect(link(label).classList.contains('bg-selected')).toBe(true);
  });

  it('lights nothing on pages outside the sidebar', async () => {
    await router.navigateByUrl('/settings/statuses');
    fixture.detectChanges();
    expect(activeLabels()).toEqual([]);
  });
});
