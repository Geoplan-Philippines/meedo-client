import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';

import { Sidebar } from '../sidebar/sidebar';
import { DesktopHeader } from '../desktop-header/desktop-header';
import { Header } from '../header/header';
import { MobileNav } from '../mobile-nav/mobile-nav';
import { MoreSheet } from '../more-sheet/more-sheet';
import { LayoutService } from '../layout.service';
import { injectCurrentUrl } from '../current-url';
import { AuthService } from '../../core/auth/auth.service';
import { PrefetchService } from '../../core/prefetch/prefetch.service';
import { ROUTE_PREFETCHERS } from '../prefetch/route-prefetchers';
import { OnboardingService } from '../../modules/company/services/onboarding.service';

/** Back from the separate onboarding app reloads Meedo; launching again would trap the person there. */
function cameBackToThisPage(): boolean {
  const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return load?.type === 'back_forward';
}

@Component({
  selector: 'app-main-layout',
  imports: [RouterOutlet, RouterLink, ButtonModule, DialogModule, Sidebar, DesktopHeader, Header, MobileNav, MoreSheet],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayout implements OnInit {
  protected readonly layoutService = inject(LayoutService);
  private readonly authService = inject(AuthService);
  private readonly onboardingService = inject(OnboardingService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly currentUrl = injectCurrentUrl();

  readonly isOnOnboardingPresentation = computed(() => {
    const path = this.currentUrl().split('?')[0].split('#')[0];
    return path === '/company/onboarding' || path.startsWith('/company/onboarding/');
  });

  readonly onboardingStatus = this.onboardingService.status;

  readonly showOnboardingBanner = computed(
    () => Boolean(this.onboardingStatus()?.shouldShowBanner) && !this.isOnOnboardingPresentation(),
  );

  readonly isLoggingOut = signal(false);

  constructor() {
    // Hovered links warm their screen's first requests while the app chrome is up.
    this.destroyRef.onDestroy(inject(PrefetchService).register(ROUTE_PREFETCHERS));
    // Overlay state lives in a root service; leaving the shell must not carry it to the next one.
    this.destroyRef.onDestroy(() => {
      this.layoutService.closeMoreSheet();
      this.layoutService.closeLogoutDialog();
    });
  }

  ngOnInit(): void {
    this.onboardingService
      .loadStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((status) => {
        if (status?.shouldAutoLaunch && !this.isOnOnboardingPresentation() && !cameBackToThisPage()) {
          this.router.navigate(['/company/onboarding']);
        }
      });
  }

  cancelLogout(): void {
    if (this.isLoggingOut()) return;
    this.layoutService.closeLogoutDialog();
  }

  async confirmLogout(): Promise<void> {
    if (this.isLoggingOut()) return;
    this.isLoggingOut.set(true);

    try {
      await this.authService.logout();
    } catch (err) {
      console.error('[MainLayout] Sign out request failed; clearing session anyway.', err);
    }

    await this.router.navigate(['/auth/login']);
    // Still here when a page refused to be left (unsaved changes): don't leave the dialog spinning.
    this.isLoggingOut.set(false);
    this.layoutService.closeLogoutDialog();
  }
}
