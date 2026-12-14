import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { ButtonModule } from 'primeng/button';
import { AvatarModule } from 'primeng/avatar';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { MessageModule } from 'primeng/message';
import { LayoutService } from '../layout.service';
import { AuthService } from '../../core/auth/auth.service';
import { ThemeService } from '../../core/theme/theme.service';
import { NotificationBell } from '../../shared/ui/notifications/notification-bell';
import { apiErrorMessage } from '../../shared/utils/api-error.utils';

@Component({
  selector: 'app-header',
  imports: [ButtonModule, AvatarModule, DialogModule, ReactiveFormsModule, InputTextModule, PasswordModule, MessageModule, NotificationBell],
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

  readonly isLogoutDialogOpen = signal(false);
  readonly isLoggingOut = signal(false);

  // ---------------------------------------------------------------------------
  // Set-password dialog
  // ---------------------------------------------------------------------------

  readonly isSetPasswordOpen = signal(false);
  readonly isSavingPassword = signal(false);
  readonly setPasswordError = signal<string | null>(null);
  readonly setPasswordSuccess = signal(false);

  readonly setPasswordForm = new FormGroup({
    newPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8), Validators.maxLength(128)],
    }),
    confirmPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  openSetPassword(): void {
    this.setPasswordForm.reset();
    this.setPasswordError.set(null);
    this.setPasswordSuccess.set(false);
    this.isSetPasswordOpen.set(true);
  }

  closeSetPassword(): void {
    if (this.isSavingPassword()) return;
    this.isSetPasswordOpen.set(false);
  }

  savePassword(): void {
    if (this.isSavingPassword()) return;
    this.setPasswordForm.markAllAsTouched();
    if (this.setPasswordForm.invalid) return;

    const { newPassword, confirmPassword } = this.setPasswordForm.getRawValue();
    if (newPassword !== confirmPassword) {
      this.setPasswordError.set('Passwords do not match.');
      return;
    }

    this.isSavingPassword.set(true);
    this.setPasswordError.set(null);

    this.authService
      .setPassword(newPassword)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isSavingPassword.set(false);
          this.setPasswordSuccess.set(true);
        },
        error: (error: unknown) => {
          this.isSavingPassword.set(false);
          this.setPasswordError.set(apiErrorMessage(error, 'Failed to set password. Please try again.'));
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Logout
  // ---------------------------------------------------------------------------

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
    this.router.navigate(['/settings']);
  }

  private readonly destroyRef = inject(DestroyRef);
}
