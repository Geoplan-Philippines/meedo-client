import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { NotificationsSocketService } from '../../core/notifications/notifications-socket.service';
import { ThemeService } from '../../core/theme/theme.service';
import { DesktopHeader } from './desktop-header';

@Component({ template: '' })
class Destination {}

describe('DesktopHeader', () => {
  let fixture: ComponentFixture<DesktopHeader>;
  const notifications = { unread: signal(0), latest: signal([]), toast: signal(null), toastOverflow: signal(0), connected: signal(true) };

  const element = () => fixture.nativeElement as HTMLElement;
  const button = (name: string) => element().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DesktopHeader],
      providers: [
        provideRouter([{ path: '**', component: Destination }]),
        { provide: NotificationsSocketService, useValue: notifications },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DesktopHeader);
    fixture.detectChanges();
  });

  it('collapses the sidebar, expands it again and remembers the choice', () => {
    expect(button('Collapse sidebar')!.getAttribute('aria-expanded')).toBe('true');
    expect(button('Collapse sidebar')!.getAttribute('aria-controls')).toBe('app-sidebar');

    button('Collapse sidebar')!.click();
    fixture.detectChanges();
    expect(button('Expand sidebar')!.getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem('sidebar-collapsed')).toBe('true');

    button('Expand sidebar')!.click();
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

  it('holds the one notification bell', () => {
    expect(element().querySelectorAll('button[aria-label="Notifications"]')).toHaveLength(1);
  });

  it.each([
    ['/timekeeping/attendance', 'Timekeeping / Attendance'],
    ['/clients/acme/projects/p1', 'Workspace / Clients'],
    ['/settings/audit-log', 'Settings / Audit log'],
    ['/tickets/abc-123', 'Tickets'],
    ['/tickets?assignee=me', 'My tickets'],
    ['/notifications', 'Notifications'],
  ])('says where %s is', async (url, trail) => {
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    const parts = [...element().querySelectorAll('.trail span')].map((span) => span.textContent);
    expect(parts.join(' ')).toBe(trail);
  });
});
