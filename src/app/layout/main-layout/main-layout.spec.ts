import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../core/auth/auth.service';
import { NotificationsSocketService } from '../../core/notifications/notifications-socket.service';
import { PrefetchService } from '../../core/prefetch/prefetch.service';
import { OnboardingService } from '../../modules/company/services/onboarding.service';
import { LayoutService } from '../layout.service';
import { MainLayout } from './main-layout';

let pagesCreated = 0;

@Component({ template: '<p class="page">Page</p>' })
class Page {
  constructor() {
    pagesCreated++;
  }
}

describe('MainLayout', () => {
  let fixture: ComponentFixture<MainLayout>;
  let layout: LayoutService;
  let router: Router;
  const isAdmin = signal(true);
  const unread = signal(0);
  const logout = vi.fn();
  const loadStatus = vi.fn();

  const element = () => fixture.nativeElement as HTMLElement;
  const query = <T extends HTMLElement>(selector: string) => element().querySelector<T>(selector);
  const texts = (selector: string) => [...element().querySelectorAll(selector)].map((el) => el.textContent?.trim());
  const tab = (label: string) =>
    [...element().querySelectorAll<HTMLElement>('.tab')].find((el) => el.querySelector('.tab-label')?.textContent === label)!;
  const sheetAction = (label: string) =>
    [...element().querySelectorAll<HTMLElement>('.sheet-action')].find((el) => el.textContent?.trim() === label)!;
  const open = async (url: string) => {
    await router.navigateByUrl(url);
    fixture.detectChanges();
  };
  const usePhone = () => {
    layout.isDesktop.set(false);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    isAdmin.set(true);
    unread.set(0);
    logout.mockReset().mockResolvedValue(undefined);
    loadStatus.mockReset().mockReturnValue(of(null));
    await TestBed.configureTestingModule({
      imports: [MainLayout],
      providers: [
        provideRouter([{ path: '**', component: Page }]),
        { provide: AuthService, useValue: { currentUser: () => ({ name: 'Maria Santos' }), isAdmin, logout } },
        {
          provide: NotificationsSocketService,
          useValue: { unread, latest: signal([]), toast: signal(null), toastOverflow: signal(0), connected: signal(true) },
        },
        { provide: PrefetchService, useValue: { register: () => () => undefined, prefetch: vi.fn() } },
        { provide: OnboardingService, useValue: { status: signal(null), loadStatus } },
      ],
    }).compileComponents();
    layout = TestBed.inject(LayoutService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(MainLayout);
    fixture.detectChanges();
    await open('/timekeeping/attendance');
  });

  it.each([
    { how: 'opens', type: 'navigate', expected: '/company/onboarding' },
    { how: 'goes Back to', type: 'back_forward', expected: '/timekeeping/attendance' },
  ])('shows $expected when someone who owes onboarding $how Meedo', async ({ type, expected }) => {
    const entries = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type } as PerformanceNavigationTiming]);
    loadStatus.mockReturnValue(of({ shouldAutoLaunch: true }));
    TestBed.createComponent(MainLayout).detectChanges();
    await fixture.whenStable();
    entries.mockRestore();
    expect(router.url).toBe(expected);
  });

  it('swaps shells at the breakpoint with one bell each and without reloading the page', () => {
    const created = pagesCreated;
    expect(query('app-sidebar')).not.toBeNull();
    expect(query('app-desktop-header')).not.toBeNull();
    expect(query('app-header')).toBeNull();
    expect(query('app-mobile-nav')).toBeNull();
    expect(element().querySelectorAll('app-notification-bell')).toHaveLength(1);

    usePhone();
    expect(query('app-sidebar')).toBeNull();
    expect(query('app-desktop-header')).toBeNull();
    expect(query('app-header')).not.toBeNull();
    expect(query('app-mobile-nav')!.closest('.workspace-scroll')).toBeNull();
    expect(element().querySelectorAll('app-notification-bell')).toHaveLength(1);

    expect(query('.workspace-scroll .page')).not.toBeNull();
    expect(pagesCreated).toBe(created);
  });

  it('titles the phone top bar after the page and always links the profile', async () => {
    usePhone();
    expect(query('.top-bar-title')!.textContent).toBe('Attendance');
    await open('/settings/profile');
    expect(query('.top-bar-title')!.textContent).toBe('My profile');
    expect(query('.top-bar-profile')!.getAttribute('href')).toBe('/settings/profile');
  });

  it('shows five tabs and marks the one that owns the page', async () => {
    usePhone();
    expect(texts('.tab-label')).toEqual(['Clock', 'Timesheet', 'Tickets', 'Alerts', 'More']);
    const current = () =>
      [...element().querySelectorAll('.tab.is-active')].map((el) => el.querySelector('.tab-label')!.textContent);

    expect(current()).toEqual(['Clock']);
    expect(tab('Clock').getAttribute('aria-current')).toBe('page');
    await open('/timekeeping/timesheet/approval');
    expect(current()).toEqual(['Timesheet']);
    await open('/tickets/abc-123');
    expect(current()).toEqual(['Tickets']);
    await open('/notifications');
    expect(current()).toEqual(['Alerts']);
    await open('/crm/leads');
    expect(current()).toEqual(['More']);
  });

  it('counts unread alerts on the Alerts tab', () => {
    usePhone();
    expect(query('.tab-badge')).toBeNull();
    unread.set(3);
    fixture.detectChanges();
    expect(tab('Alerts').querySelector('.tab-badge')!.textContent).toBe('3');
    expect(tab('Alerts').textContent).toContain('3 unread');
    unread.set(120);
    fixture.detectChanges();
    expect(tab('Alerts').querySelector('.tab-badge')!.textContent).toBe('99+');
  });

  it('opens the More sheet from its tab and closes it on scrim, Escape and navigation', async () => {
    usePhone();
    const toggle = () => {
      tab('More').click();
      fixture.detectChanges();
    };
    expect(tab('More').getAttribute('aria-expanded')).toBe('false');
    toggle();
    expect(query('#more-sheet')).not.toBeNull();
    expect(tab('More').getAttribute('aria-expanded')).toBe('true');
    expect(tab('More').classList.contains('is-active')).toBe(true);

    query('.sheet-scrim')!.click();
    fixture.detectChanges();
    expect(query('#more-sheet')).toBeNull();

    toggle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(query('#more-sheet')).toBeNull();

    toggle();
    await open('/clients');
    expect(query('#more-sheet')).toBeNull();

    toggle();
    expect(query('.sheet-link[aria-current="page"]')!.textContent?.trim()).toBe('Clients');
    // The current page's own link navigates nowhere but still closes the sheet.
    query('.sheet-link[aria-current="page"]')!.click();
    fixture.detectChanges();
    expect(query('#more-sheet')).toBeNull();
  });

  it('lists the links the user may see in the More sheet', () => {
    usePhone();
    layout.openMoreSheet();
    fixture.detectChanges();
    expect(query('.sheet-profile-name')!.textContent).toBe('Maria Santos');
    expect(query('.sheet-profile-role')!.textContent).toBe('Org Admin');
    expect(texts('.sheet-link')).toHaveLength(17);
    expect(texts('.sheet-link')).toContain('Approvals');

    isAdmin.set(false);
    fixture.detectChanges();
    expect(query('.sheet-profile-role')!.textContent).toBe('Member');
    expect(texts('.sheet-link')).toHaveLength(13);
    for (const label of ['Users', 'Time overview', 'Approvals', 'Deployment report']) {
      expect(texts('.sheet-link')).not.toContain(label);
    }
  });

  it('hands Sign out from the More sheet to the shared confirmation', async () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    usePhone();
    layout.openMoreSheet();
    fixture.detectChanges();
    sheetAction('Sign out').click();
    fixture.detectChanges();
    expect(query('#more-sheet')).toBeNull();
    expect(layout.logoutDialogOpen()).toBe(true);
    expect(logout).not.toHaveBeenCalled();

    fixture.componentInstance.cancelLogout();
    expect(layout.logoutDialogOpen()).toBe(false);

    layout.requestLogout();
    await fixture.componentInstance.confirmLogout();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    expect(layout.logoutDialogOpen()).toBe(false);
  });

  it('leaves no overlay open for the next shell', () => {
    layout.openMoreSheet();
    layout.logoutDialogOpen.set(true);
    fixture.destroy();
    expect(layout.moreSheetOpen()).toBe(false);
    expect(layout.logoutDialogOpen()).toBe(false);
  });
});
