import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgOptimizedImage, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import { PrefetchLink } from '../../shared/ui/prefetch/prefetch-link';
import { NotificationBell } from '../../shared/ui/notifications/notification-bell';
import { resolveAvatarUrl } from '../../shared/utils/avatar.utils';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { LayoutService } from '../layout.service';
import { injectCurrentUrl } from '../current-url';
import { NavLink, buildNavSections, isNavGroup, resolveActiveLink } from '../nav-items';

/** Desktop navigation and app chrome: brand, alerts, theme, links and the signed-in user. */
@Component({
  selector: 'app-sidebar',
  imports: [NgOptimizedImage, NgTemplateOutlet, RouterLink, PrefetchLink, NotificationBell],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.sidebar-collapsed]': 'layoutService.sidebarCollapsed()',
  },
})
export class Sidebar {
  protected readonly layoutService = inject(LayoutService);
  protected readonly themeService = inject(ThemeService);
  private readonly authService = inject(AuthService);

  private readonly currentUrl = injectCurrentUrl();

  readonly currentUser = this.authService.currentUser;
  readonly userAvatarUrl = computed(() => resolveAvatarUrl(this.currentUser()?.image));
  readonly roleLabel = computed(() => (this.authService.isAdmin() ? 'Org Admin' : 'Member'));

  readonly sections = computed(() => buildNavSections(this.authService.isAdmin()));
  readonly activeLink = computed(() => resolveActiveLink(this.sections(), this.currentUrl()));

  readonly isGroup = isNavGroup;

  isActive(link: NavLink): boolean {
    return this.activeLink() === link;
  }
}
