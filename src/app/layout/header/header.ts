import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';
import { NotificationBell } from '../../shared/ui/notifications/notification-bell';
import { resolveAvatarUrl } from '../../shared/utils/avatar.utils';
import { injectCurrentUrl } from '../current-url';
import { resolveRouteTitle } from '../nav-items';

/** Slim top bar for phones and tablets: brand, current page, alerts and profile. */
@Component({
  selector: 'app-header',
  imports: [NgOptimizedImage, RouterLink, NotificationBell],
  templateUrl: './header.html',
  styleUrl: './header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Header {
  private readonly authService = inject(AuthService);
  private readonly currentUrl = injectCurrentUrl();

  readonly title = computed(() => resolveRouteTitle(this.currentUrl()));
  readonly userAvatarUrl = computed(() => resolveAvatarUrl(this.authService.currentUser()?.image));
}
