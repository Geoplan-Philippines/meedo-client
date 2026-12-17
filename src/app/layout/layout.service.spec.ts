import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { LayoutService } from './layout.service';

describe('LayoutService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('is the desktop shell where matchMedia is missing', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(TestBed.inject(LayoutService).isDesktop()).toBe(true);
  });

  it('follows the 1024px breakpoint and drops the More sheet when it becomes desktop', () => {
    let notify!: (event: { matches: boolean }) => void;
    const matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: (_type: string, listener: typeof notify) => (notify = listener),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMedia);

    const layout = TestBed.inject(LayoutService);
    expect(matchMedia).toHaveBeenCalledWith('(min-width: 1024px)');
    expect(layout.isDesktop()).toBe(false);

    layout.openMoreSheet();
    notify({ matches: true });
    expect(layout.isDesktop()).toBe(true);
    expect(layout.moreSheetOpen()).toBe(false);
  });

  it('restores the collapsed rail and narrows the sidebar width with it', () => {
    localStorage.setItem('sidebar-collapsed', 'true');
    const layout = TestBed.inject(LayoutService);
    expect(layout.sidebarCollapsed()).toBe(true);
    expect(layout.sidebarWidth()).toBe('3.5rem');
    layout.toggleSidebarCollapsed();
    expect(layout.sidebarWidth()).toBe('14.25rem');
    expect(localStorage.getItem('sidebar-collapsed')).toBe('false');
  });

  it('closes the More sheet before asking to sign out', () => {
    const layout = TestBed.inject(LayoutService);
    layout.openMoreSheet();
    layout.requestLogout();
    expect(layout.moreSheetOpen()).toBe(false);
    expect(layout.logoutDialogOpen()).toBe(true);
    layout.closeLogoutDialog();
    expect(layout.logoutDialogOpen()).toBe(false);
  });
});
