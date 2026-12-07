import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgOptimizedImage } from '@angular/common';

import { ButtonModule } from 'primeng/button';
import { PasswordModule } from 'primeng/password';
import { MessageModule } from 'primeng/message';
import { ProgressSpinnerModule } from 'primeng/progressspinner';

import { AuthService, InvitationPreview } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';

type InvalidReason = 'not-found' | 'expired' | 'accepted' | 'canceled';

@Component({
  selector: 'app-accept-invitation',
  imports: [
    NgOptimizedImage,
    RouterLink,
    ReactiveFormsModule,
    ButtonModule,
    PasswordModule,
    MessageModule,
    ProgressSpinnerModule,
  ],
  templateUrl: './accept-invitation.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AcceptInvitation implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly step = signal<'loading' | 'invalid' | 'sign-in' | 'wrong-account' | 'accepting' | 'set-password' | 'done'>('loading');
  readonly invitation = signal<InvitationPreview | null>(null);
  readonly invalidReason = signal<InvalidReason | null>(null);
  readonly wrongAccountEmail = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly isSubmitting = signal(false);

  readonly invalidTitle = computed(() => {
    switch (this.invalidReason()) {
      case 'accepted': return 'Already accepted';
      case 'expired': return 'Invitation expired';
      case 'canceled': return 'Invitation canceled';
      default: return 'Invalid invitation';
    }
  });

  readonly invalidMessage = computed(() => {
    switch (this.invalidReason()) {
      case 'accepted': return 'This invitation has already been accepted. Sign in to continue.';
      case 'expired': return 'This invitation has expired. Ask an admin to send a new one.';
      case 'canceled': return 'This invitation was canceled. Contact an admin for a new one.';
      default: return 'This invitation link is not valid or could not be found.';
    }
  });

  readonly passwordForm = new FormGroup({
    newPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8), Validators.maxLength(128)],
    }),
    confirmPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  private get invitationId(): string {
    return this.route.snapshot.paramMap.get('id') ?? '';
  }

  ngOnInit(): void {
    if (!this.invitationId) {
      this.invalidReason.set('not-found');
      this.step.set('invalid');
      return;
    }

    this.authService
      .getInvitationPreview(this.invitationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.invitation.set(preview);
          this.checkSessionAndProceed();
        },
        error: (err: unknown) => {
          const reason = (err as { error?: { reason?: string } })?.error?.reason;
          this.invalidReason.set(
            reason === 'expired' || reason === 'accepted' || reason === 'canceled'
              ? reason
              : 'not-found',
          );
          this.step.set('invalid');
        },
      });
  }

  private checkSessionAndProceed(): void {
    const preview = this.invitation();
    if (!preview) return;

    if (!this.authService.isAuthenticated()) {
      this.step.set('sign-in');
      return;
    }

    const sessionEmail = this.authService.currentUser()?.email ?? '';
    if (sessionEmail.toLowerCase() !== preview.email.toLowerCase()) {
      this.wrongAccountEmail.set(sessionEmail);
      this.step.set('wrong-account');
      return;
    }

    this.acceptInvitation();
  }

  async continueWithGoogle(): Promise<void> {
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    this.error.set(null);
    try {
      await this.authService.loginWithGoogle(`${window.location.origin}/invite/${this.invitationId}`);
      // loginWithGoogle redirects; code below only reached on error
    } catch {
      this.error.set('Google sign-in failed. Please try again.');
      this.isSubmitting.set(false);
    }
  }

  async signOut(): Promise<void> {
    if (this.isSubmitting()) return;
    this.isSubmitting.set(true);
    this.error.set(null);
    try {
      await this.authService.logout();
      this.wrongAccountEmail.set(null);
      this.step.set('sign-in');
    } catch {
      this.error.set('Failed to sign out. Please try again.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  private acceptInvitation(): void {
    this.step.set('accepting');
    this.authService
      .acceptInvitation(this.invitationId)
      .then(() => this.step.set('set-password'))
      .catch((err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Failed to accept the invitation. Please try again.'));
        this.step.set('sign-in');
      });
  }

  skipPassword(): void {
    this.router.navigate(['/timekeeping/attendance']);
  }

  savePassword(): void {
    if (this.isSubmitting()) return;
    this.passwordForm.markAllAsTouched();
    if (this.passwordForm.invalid) return;

    const { newPassword, confirmPassword } = this.passwordForm.getRawValue();
    if (newPassword !== confirmPassword) {
      this.error.set('Passwords do not match.');
      return;
    }

    this.isSubmitting.set(true);
    this.error.set(null);

    this.authService
      .setPassword(newPassword)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.step.set('done');
        },
        error: (err: unknown) => {
          this.isSubmitting.set(false);
          this.error.set(apiErrorMessage(err, 'Failed to set password. Please try again.'));
        },
      });
  }

  goToDashboard(): void {
    this.router.navigate(['/timekeeping/attendance']);
  }
}
