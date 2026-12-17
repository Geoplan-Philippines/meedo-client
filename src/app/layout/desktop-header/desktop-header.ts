import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { ThemeService } from '../../core/theme/theme.service';
import { NotificationBell } from '../../shared/ui/notifications/notification-bell';
import { injectCurrentUrl } from '../current-url';
import { LayoutService } from '../layout.service';
import { resolveRouteTrail } from '../nav-items';

/** Slim bar above the desktop workspace: sidebar toggle, where you are, theme and alerts. */
@Component({
  selector: 'app-desktop-header',
  imports: [NotificationBell],
  templateUrl: './desktop-header.html',
  styleUrl: './desktop-header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopHeader {
  protected readonly layoutService = inject(LayoutService);
  protected readonly themeService = inject(ThemeService);
  private readonly currentUrl = injectCurrentUrl();

  readonly trail = computed(() => resolveRouteTrail(this.currentUrl()));
}
