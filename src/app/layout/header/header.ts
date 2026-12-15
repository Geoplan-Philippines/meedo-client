import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { LayoutService } from '../layout.service';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { NotificationBell } from '../../shared/ui/notifications/notification-bell';
import { resolveAvatarUrl } from '../../shared/utils/avatar.utils';

@Component({
  selector: 'app-header',
  imports: [ButtonModule, DialogModule, NotificationBell],
  templateUrl: './header.html',
  styleUrl: './header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Header {
  protected readonly layoutService = inject(LayoutService);
  protected readonly themeService = inject(ThemeService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly currentUser = this.authService.currentUser;
  readonly userAvatarUrl = computed(() => resolveAvatarUrl(this.currentUser()?.image));

  readonly isLogoutDialogOpen = signal(false);
  readonly isLoggingOut = signal(false);

  askLogout(): void {
    this.isLogoutDialogOpen.set(true);
  }

  cancelLogout(): void {
    if (this.isLoggingOut()) return;
    this.isLogoutDialogOpen.set(false);
  }

  async confirmLogout(): Promise<void> {
    if (this.isLoggingOut()) return;
    this.isLoggingOut.set(true);

    try {
      await this.authService.logout();
    } catch (err) {
      console.error('[Header] Sign out request failed; clearing session anyway.', err);
    }

    await this.router.navigate(['/auth/login']);
  }

  goToSettings(): void {
    void this.router.navigate(['/settings']);
  }

  goToMyProfile(): void {
    void this.router.navigate(['/settings/profile']);
  }
}
