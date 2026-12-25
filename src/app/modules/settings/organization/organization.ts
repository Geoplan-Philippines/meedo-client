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
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';

import { AuthService } from '../../../core/auth/auth.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { OrganizationInfo } from './models/organization.model';
import { OrganizationSettingsService } from './services/organization-settings.service';

@Component({
  selector: 'app-organization-settings',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    Avatar,
    PageLayout,
    ButtonModule,
    InputTextModule,
    MessageModule,
    SkeletonModule,
    ToastModule,
  ],
  providers: [MessageService],
  templateUrl: './organization.html',
  styleUrl: './organization.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrganizationSettings implements OnInit {
  private readonly service = inject(OrganizationSettingsService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);

  readonly canEdit = computed(() => this.auth.isAdmin());
  readonly org = signal<OrganizationInfo | null>(null);
  readonly isLoading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly isUploadingLogo = signal(false);
  readonly uploadError = signal<string | null>(null);
  readonly pendingLogoUrl = signal<string | null>(null);
  readonly logoChanged = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.loadError.set(null);
    this.service
      .getOrganization()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (org) => {
          this.org.set(org);
          this.form.reset({ name: org.name });
          this.form.markAsPristine();
          this.pendingLogoUrl.set(org.logo);
          this.logoChanged.set(false);
          this.isLoading.set(false);
        },
        error: () => {
          this.loadError.set('Failed to load organization. Please try again.');
          this.isLoading.set(false);
        },
      });
  }

  onLogoSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';

    this.isUploadingLogo.set(true);
    this.uploadError.set(null);

    this.service
      .uploadLogo(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.pendingLogoUrl.set(res.url);
          this.logoChanged.set(true);
          this.form.markAsDirty();
          this.isUploadingLogo.set(false);
        },
        error: () => {
          this.uploadError.set('Upload failed. Use a JPEG, PNG, or WebP image under 5 MB.');
          this.isUploadingLogo.set(false);
        },
      });
  }

  save(): void {
    if (this.isSaving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const { name } = this.form.getRawValue();

    this.isSaving.set(true);
    this.saveError.set(null);

    this.service
      .updateOrganization({
        name: name.trim(),
        ...(this.logoChanged() ? { logo: this.pendingLogoUrl() } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (org) => {
          this.org.set(org);
          this.form.reset({ name: org.name });
          this.form.markAsPristine();
          this.pendingLogoUrl.set(org.logo);
          this.logoChanged.set(false);
          this.isSaving.set(false);
          this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Organization updated.' });
        },
        error: (error: unknown) => {
          this.isSaving.set(false);
          this.saveError.set(apiErrorMessage(error, 'Failed to save. Please try again.'));
        },
      });
  }

  reset(): void {
    const org = this.org();
    if (!org) return;
    this.form.reset({ name: org.name });
    this.form.markAsPristine();
    this.pendingLogoUrl.set(org.logo);
    this.logoChanged.set(false);
    this.saveError.set(null);
    this.uploadError.set(null);
  }

  showError(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.invalid && control.touched;
  }

  get isDirty(): boolean {
    return this.form.dirty || this.logoChanged();
  }
}
