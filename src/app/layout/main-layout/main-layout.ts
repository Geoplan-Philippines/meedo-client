import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ButtonModule } from 'primeng/button';

import { Sidebar } from '../sidebar/sidebar';
import { Header } from '../header/header';
import { PrefetchService } from '../../core/prefetch/prefetch.service';
import { ROUTE_PREFETCHERS } from '../prefetch/route-prefetchers';
import { OnboardingService } from '../../modules/company/services/onboarding.service';

@Component({
  selector: 'app-main-layout',
  imports: [RouterOutlet, RouterLink, ButtonModule, Sidebar, Header],
  templateUrl: './main-layout.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayout implements OnInit {
  private readonly onboardingService = inject(OnboardingService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  readonly isOnOnboardingPresentation = computed(() => {
    const path = this.currentUrl().split('?')[0].split('#')[0];
    return path === '/company/onboarding' || path.startsWith('/company/onboarding/');
  });

  readonly onboardingStatus = this.onboardingService.status;

  readonly showOnboardingBanner = computed(
    () => Boolean(this.onboardingStatus()?.shouldShowBanner) && !this.isOnOnboardingPresentation(),
  );

  constructor() {
    // Hovered links warm their screen's first requests while the app chrome is up.
    this.destroyRef.onDestroy(inject(PrefetchService).register(ROUTE_PREFETCHERS));
  }

  ngOnInit(): void {
    this.onboardingService
      .loadStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((status) => {
        if (status?.shouldAutoLaunch && !this.isOnOnboardingPresentation()) {
          this.router.navigate(['/company/onboarding']);
        }
      });
  }
}
