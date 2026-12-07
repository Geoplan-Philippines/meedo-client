import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { InputTextModule } from 'primeng/inputtext';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DividerModule } from 'primeng/divider';

import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    NgOptimizedImage,
    InputTextModule,
    ButtonModule,
    CheckboxModule,
    DividerModule,
  ],
  templateUrl: './login.html',
  styleUrl: './login.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  isSubmitting = signal(false);
  isGoogleLoading = signal(false);
  errorMessage = signal('');
  passwordVisible = signal(false);

  readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
    rememberMe: [false],
  });

  ngOnInit(): void {
    const error = this.route.snapshot.queryParamMap.get('error');
    if (error) {
      this.errorMessage.set(this.resolveOAuthError(decodeURIComponent(error)));
      this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  private resolveOAuthError(code: string): string {
    switch (code) {
      case 'unable_to_create_user':
        return 'This Google account is not registered. Contact your admin for access.';
      case 'account_not_found':
        return 'No account found for this Google address. Contact your admin.';
      case 'access_denied':
        return 'Sign-in was cancelled.';
      default:
        return 'Google sign-in failed. Please try again.';
    }
  }

  togglePasswordVisibility(): void {
    this.passwordVisible.update((visible) => !visible);
  }

  onPasswordInput(): void {
    this.errorMessage.set('');
    this.loginForm.get('password')?.markAsUntouched();
  }

  async onSubmit(): Promise<void> {
    if (this.isSubmitting()) return;

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    const { email, password } = this.loginForm.getRawValue();

    try {
      const { error } = await this.authService.login({ email: email!, password: password! });
      if (error) {
        this.errorMessage.set(error.message ?? 'Invalid email or password.');
        return;
      }
      await this.router.navigate(['/timekeeping/attendance']);
    } catch {
      this.errorMessage.set('An unexpected error occurred. Please try again.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async loginWithGoogle(): Promise<void> {
    if (this.isGoogleLoading()) return;
    this.isGoogleLoading.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.loginWithGoogle('/timekeeping/attendance');
    } catch {
      this.errorMessage.set('Google sign-in failed. Please try again.');
      this.isGoogleLoading.set(false);
    }
  }
}
