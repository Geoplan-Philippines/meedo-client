import { CdkTrapFocus } from '@angular/cdk/a11y';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { PrefetchLink } from '../../shared/ui/prefetch/prefetch-link';
import { resolveAvatarUrl } from '../../shared/utils/avatar.utils';
import { injectCurrentUrl } from '../current-url';
import { LayoutService } from '../layout.service';
import { NavLink, buildNavSections, isNavGroup, resolveActiveLink } from '../nav-items';

/** The "More" bottom sheet: profile, quick actions and the full navigation on phones and tablets. */
@Component({
  selector: 'app-more-sheet',
  imports: [CdkTrapFocus, NgTemplateOutlet, RouterLink, PrefetchLink],
  templateUrl: './more-sheet.html',
  styleUrl: './more-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
  },
})
export class MoreSheet {
  protected readonly layoutService = inject(LayoutService);
  protected readonly themeService = inject(ThemeService);
  private readonly authService = inject(AuthService);
  private readonly currentUrl = injectCurrentUrl();

  readonly currentUser = this.authService.currentUser;
  readonly userAvatarUrl = computed(() => resolveAvatarUrl(this.currentUser()?.image));
  readonly roleLabel = computed(() => (this.authService.isAdmin() ? 'Org Admin' : 'Member'));

  readonly sections = computed(() => buildNavSections(this.authService.isAdmin()));
  private readonly activeLink = computed(() => resolveActiveLink(this.sections(), this.currentUrl()));

  readonly isGroup = isNavGroup;

  constructor() {
    // Links close the sheet themselves; this covers the browser's back gesture.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.close());
  }

  isActive(link: NavLink): boolean {
    return this.activeLink() === link;
  }

  close(): void {
    this.layoutService.closeMoreSheet();
  }
}
