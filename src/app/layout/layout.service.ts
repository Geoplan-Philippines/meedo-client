import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

const COLLAPSED_STORAGE_KEY = 'sidebar-collapsed';
const DESKTOP_QUERY = '(min-width: 1024px)';

/** Shared state of the app chrome: breakpoint, sidebar rail, More sheet and sign-out dialog. */
@Injectable({
  providedIn: 'root',
})
export class LayoutService {
  private readonly window = inject(DOCUMENT).defaultView;

  /** Desktop shell (sidebar) or phone/tablet shell (top bar + tab bar). Desktop where matchMedia is missing. */
  readonly isDesktop = signal<boolean>(true);

  readonly sidebarCollapsed = signal<boolean>(this.readCollapsed());
  /** Width of the desktop sidebar, published as `--sidebar-w` by the main layout. */
  readonly sidebarWidth = computed(() => (this.sidebarCollapsed() ? '3.5rem' : '14.25rem'));

  readonly moreSheetOpen = signal(false);
  readonly logoutDialogOpen = signal(false);

  constructor() {
    const query = this.window?.matchMedia?.(DESKTOP_QUERY);
    if (!query) return;

    this.isDesktop.set(query.matches);
    const onChange = (event: MediaQueryListEvent) => {
      this.isDesktop.set(event.matches);
      // The sheet only exists in the phone shell; don't let it reappear on the way back.
      if (event.matches) this.closeMoreSheet();
    };
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
  }

  toggleSidebarCollapsed(): void {
    this.sidebarCollapsed.update((collapsed) => !collapsed);
    try {
      this.window?.localStorage.setItem(COLLAPSED_STORAGE_KEY, String(this.sidebarCollapsed()));
    } catch {
      // Storage may be unavailable (private mode); the choice then lasts for this visit only.
    }
  }

  openMoreSheet(): void {
    this.moreSheetOpen.set(true);
  }

  closeMoreSheet(): void {
    this.moreSheetOpen.set(false);
  }

  toggleMoreSheet(): void {
    this.moreSheetOpen.update((open) => !open);
  }

  /** Opens the shared confirmation. The More sheet closes first so the two never stack. */
  requestLogout(): void {
    this.closeMoreSheet();
    this.logoutDialogOpen.set(true);
  }

  closeLogoutDialog(): void {
    this.logoutDialogOpen.set(false);
  }

  private readCollapsed(): boolean {
    try {
      return this.window?.localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }
}
