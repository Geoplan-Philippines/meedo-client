import { DatePipe, TitleCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';
import { ToastModule } from 'primeng/toast';

import { AuthService } from '../../../core/auth/auth.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { resolveAvatarUrl } from '../../../shared/utils/avatar.utils';
import { MyProfile } from './models/profile.model';
import { ProfileSettingsService } from './services/profile-settings.service';

@Component({
  selector: 'app-profile-settings',
  imports: [
    DatePipe,
    TitleCasePipe,
    RouterLink,
    ReactiveFormsModule,
    PageLayout,
    ButtonModule,
    InputTextModule,
    TextareaModule,
    PasswordModule,
    MessageModule,
    SkeletonModule,
    ToastModule,
  ],
  providers: [MessageService],
  templateUrl: './profile.html',
  styleUrl: './profile.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileSettings implements OnInit {
  private readonly service = inject(ProfileSettingsService);
  private readonly authService = inject(AuthService);
  protected readonly themeService = inject(ThemeService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly bioMaxLength = 300;

  readonly profile = signal<MyProfile | null>(null);
  readonly isLoading = signal(true);
  readonly loadError = signal<string | null>(null);

  readonly isUploadingPhoto = signal(false);
  readonly isClearingPhoto = signal(false);
  readonly photoError = signal<string | null>(null);

  readonly isSavingProfile = signal(false);
  readonly saveProfileError = signal<string | null>(null);

  readonly isSavingPassword = signal(false);
  readonly passwordError = signal<string | null>(null);

  readonly bioLength = signal(0);

  readonly avatarUrl = computed(() => resolveAvatarUrl(this.profile()?.image));
  readonly hasCustomPhoto = computed(() => Boolean(this.profile()?.image?.trim()));

  readonly profileForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    bio: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(300)],
    }),
  });

  readonly passwordForm = new FormGroup({
    currentPassword: new FormControl('', { nonNullable: true }),
    newPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8), Validators.maxLength(128)],
    }),
    confirmPassword: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  constructor() {
    this.profileForm.controls.bio.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((val) => this.bioLength.set(val.length));
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.loadError.set(null);

    this.service
      .getProfile()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.profile.set(data);
          this.resetProfileForm(data);
          this.isLoading.set(false);
        },
        error: (error: unknown) => {
          this.loadError.set(apiErrorMessage(error, 'Failed to load your profile. Please try again.'));
          this.isLoading.set(false);
        },
      });
  }

  onPhotoSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.isUploadingPhoto() || this.isClearingPhoto()) return;

    this.isUploadingPhoto.set(true);
    this.photoError.set(null);

    this.service
      .uploadPhoto(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.profile.update((p) => (p ? { ...p, image: res.image } : p));
          this.authService.patchCurrentUser?.({ image: res.image });
          this.isUploadingPhoto.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Photo updated',
            detail: 'Your profile photo is now live across Meedo.',
          });
        },
        error: (error: unknown) => {
          this.photoError.set(
            apiErrorMessage(error, 'Upload failed. Use a JPEG, PNG, or WebP image under 5 MB.'),
          );
          this.isUploadingPhoto.set(false);
        },
      });
  }

  clearPhoto(): void {
    if (this.isUploadingPhoto() || this.isClearingPhoto() || !this.hasCustomPhoto()) return;

    this.isClearingPhoto.set(true);
    this.photoError.set(null);

    this.service
      .clearPhoto()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.profile.update((p) => (p ? { ...p, image: null } : p));
          this.authService.patchCurrentUser?.({ image: null });
          this.isClearingPhoto.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Photo reset',
            detail: 'Reverted to the default portrait placeholder.',
          });
        },
        error: (error: unknown) => {
          this.photoError.set(apiErrorMessage(error, 'Could not reset photo. Try again.'));
          this.isClearingPhoto.set(false);
        },
      });
  }

  saveProfile(): void {
    if (this.isSavingProfile()) return;
    this.profileForm.markAllAsTouched();
    if (this.profileForm.invalid) return;

    const raw = this.profileForm.getRawValue();
    const trimmedName = raw.name.trim();
    if (!trimmedName) {
      this.profileForm.controls.name.setErrors({ required: true });
      return;
    }

    const trimmedBio = raw.bio.trim();

    this.isSavingProfile.set(true);
    this.saveProfileError.set(null);

    this.service
      .updateProfile({
        name: trimmedName,
        bio: trimmedBio.length > 0 ? trimmedBio : null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.profile.set(updated);
          this.resetProfileForm(updated);
          this.authService.patchCurrentUser?.({ name: updated.name, image: updated.image });
          this.isSavingProfile.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Profile saved',
            detail: 'Your personal details have been updated.',
          });
        },
        error: (error: unknown) => {
          this.saveProfileError.set(apiErrorMessage(error, 'Could not save your profile. Try again.'));
          this.isSavingProfile.set(false);
        },
      });
  }

  resetProfile(): void {
    const current = this.profile();
    if (!current) return;
    this.resetProfileForm(current);
    this.saveProfileError.set(null);
  }

  savePassword(): void {
    if (this.isSavingPassword()) return;
    this.passwordForm.markAllAsTouched();
    this.passwordError.set(null);

    const hasExisting = Boolean(this.profile()?.hasPassword);
    const { currentPassword, newPassword, confirmPassword } = this.passwordForm.getRawValue();

    if (hasExisting && !currentPassword) {
      this.passwordError.set('Enter your current password.');
      return;
    }

    if (this.passwordForm.invalid) return;

    if (newPassword !== confirmPassword) {
      this.passwordError.set('New passwords do not match.');
      return;
    }

    this.isSavingPassword.set(true);

    this.service
      .updatePassword({
        ...(hasExisting ? { currentPassword } : {}),
        newPassword,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.profile.update((p) => (p ? { ...p, hasPassword: res.hasPassword } : p));
          this.passwordForm.reset();
          this.isSavingPassword.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Password saved',
            detail: res.message,
          });
        },
        error: (error: unknown) => {
          this.passwordError.set(apiErrorMessage(error, 'Could not update password. Try again.'));
          this.isSavingPassword.set(false);
        },
      });
  }

  showProfileError(field: keyof typeof this.profileForm.controls): boolean {
    const control = this.profileForm.controls[field];
    return control.invalid && control.touched;
  }

  showPasswordError(field: keyof typeof this.passwordForm.controls): boolean {
    const control = this.passwordForm.controls[field];
    return control.invalid && control.touched;
  }

  private resetProfileForm(data: MyProfile): void {
    const bio = data.bio ?? '';
    this.profileForm.reset({ name: data.name, bio });
    this.profileForm.markAsPristine();
    this.bioLength.set(bio.length);
  }
}
