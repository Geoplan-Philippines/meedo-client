import { DatePipe, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';

import { MemberDirectoryService, OrgMember } from '../../../core/members/member-directory.service';
import { Team } from '../teams/models/teams.model';
import { TeamsService } from '../teams/services/teams.service';
import {
  HikvisionDirectoryUser,
  OnboardMemberPayload,
  OrganizationMemberRole,
  UpdateMemberPayload,
} from './models/users.model';
import { USERS_LIST, UserService } from './services/user.service';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { ListPaginator } from '../../../shared/ui/list-paginator/list-paginator';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { injectListState } from '../../../shared/data/url-list-state';
import { pagedList } from '../../../shared/data/paged-list';
import { pagedSearch } from '../../../shared/data/paged-search';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { trimmedRequired } from '../../tickets/utils/ticket-validation';

import { MessageModule } from 'primeng/message';

type DialogMode = 'create' | 'edit';

/** Must match the server's MEMBER_CODE_MAX_LENGTH. */
const MEMBER_CODE_MAX_LENGTH = 50;

/** Trimmed text from a form value; PrimeNG selects write null when cleared. */
const trimmed = (value: string | null | undefined): string => (value ?? '').trim();

@Component({
  selector: 'app-users',
  imports: [
    MessageModule,
    TagModule,
    SkeletonModule,
    TitleCasePipe,
    PageLayout,
    ListPaginator,
    EmptyState,
    TableModule,
    ButtonModule,
    DialogModule,
    InputTextModule,
    PasswordModule,
    SelectModule,
    ToastModule,
    IconFieldModule,
    InputIconModule,
    DatePipe,
    ReactiveFormsModule,
  ],
  providers: [MessageService],
  templateUrl: './users.html',
  styleUrl: './users.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Users {
  private readonly userService = inject(UserService);
  private readonly teamsService = inject(TeamsService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly directory = inject(MemberDirectoryService);

  readonly list = injectListState(USERS_LIST);
  readonly users = pagedList({
    params: () => this.list.query(),
    load: (query) => this.directory.list(query),
    refreshOn: ['members'],
  });

  /** Team picker in the dialog: searched on the server. */
  readonly teamSearch = pagedSearch<Team>({
    fetch: (query) => this.teamsService.list({ ...query, sortField: 'name', sortOrder: 'asc' }),
  });
  /** The edited member's current team, kept in the options even when it is not on the first page. */
  private readonly currentTeam = signal<Pick<Team, 'id' | 'name'> | null>(null);
  readonly teamOptions = computed(() => {
    const current = this.currentTeam();
    const found = this.teamSearch.items();
    return current && !found.some((team) => team.id === current.id) ? [current, ...found] : found;
  });

  readonly biometricUsers = signal<HikvisionDirectoryUser[]>([]);
  readonly isLoadingBiometricUsers = signal(false);
  readonly biometricUsersError = signal<string | null>(null);
  readonly dialogVisible = signal(false);
  readonly dialogMode = signal<DialogMode>('create');
  readonly selectedUser = signal<OrgMember | null>(null);
  readonly editingUserId = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly roleOptions = signal<{ label: string; value: OrganizationMemberRole }[]>([
    { label: 'Member', value: 'member' },
  ]);

  readonly onboardEmployeeForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(8), Validators.maxLength(128)],
    }),
    employeeCode: new FormControl('', {
      nonNullable: true,
      validators: [trimmedRequired, Validators.maxLength(MEMBER_CODE_MAX_LENGTH)],
    }),
    // Not nonNullable: the editable select writes null when it is cleared.
    biometricsId: new FormControl<string | null>(null, {
      validators: [Validators.maxLength(MEMBER_CODE_MAX_LENGTH)],
    }),
    teamId: new FormControl<string | null>(null),
    role: new FormControl<OrganizationMemberRole>('member', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  constructor() {
    this.list.clampToTotal(this.users);
  }

  loadUsers(): void {
    this.users.reload();
  }

  onSearch(event: Event): void {
    this.list.setSearch((event.target as HTMLInputElement).value);
  }

  /** Shows a field's error once the user has left it or tried to submit. */
  showError(field: keyof typeof this.onboardEmployeeForm.controls): boolean {
    const control = this.onboardEmployeeForm.controls[field];
    return control.invalid && control.touched;
  }

  /**
   * The Hikvision device can take up to 20 s to answer, so its user list is
   * fetched when the dialog first opens rather than on every Users page visit.
   */
  private ensureBiometricUsers(): void {
    if (this.biometricUsers().length === 0 && !this.biometricUsersError()) this.loadBiometricUsers();
  }

  loadBiometricUsers(): void {
    if (this.isLoadingBiometricUsers()) return;

    this.isLoadingBiometricUsers.set(true);
    this.biometricUsersError.set(null);
    this.userService
      .getHikvisionUsers()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (users) => {
          this.biometricUsers.set(users);
          this.isLoadingBiometricUsers.set(false);
        },
        error: () => {
          this.biometricUsersError.set(
            'Hikvision users are unavailable. You can enter the ID manually.',
          );
          this.isLoadingBiometricUsers.set(false);
        },
      });
  }

  openCreateDialog(): void {
    this.dialogMode.set('create');
    this.selectedUser.set(null);
    this.roleOptions.set([{ label: 'Member', value: 'member' }]);
    this.onboardEmployeeForm.controls.role.enable({ emitEvent: false });
    this.onboardEmployeeForm.controls.password.setValidators([
      Validators.required,
      Validators.minLength(8),
      Validators.maxLength(128),
    ]);
    this.onboardEmployeeForm.reset({
      name: '',
      email: '',
      password: '',
      employeeCode: '',
      biometricsId: null,
      teamId: null,
      role: 'member',
    });
    this.onboardEmployeeForm.controls.password.updateValueAndValidity({ emitEvent: false });
    this.currentTeam.set(null);
    this.teamSearch.open();
    this.saveError.set(null);
    this.dialogVisible.set(true);
    this.ensureBiometricUsers();
  }

  openEditDialog(member: OrgMember): void {
    if (this.editingUserId()) return;

    this.editingUserId.set(member.id);
    this.saveError.set(null);

    this.userService
      .getMember(member.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (details) => {
          this.dialogMode.set('edit');
          this.selectedUser.set(member);
          this.currentTeam.set(details.team ?? null);
          this.teamSearch.open();
          this.roleOptions.set([
            { label: this.formatRole(details.role), value: details.role },
          ]);
          this.onboardEmployeeForm.controls.password.clearValidators();
          this.onboardEmployeeForm.reset({
            name: details.user.name ?? '',
            email: details.user.email,
            password: '',
            employeeCode: details.user.employeeCode ?? '',
            biometricsId: details.user.biometricsId,
            teamId: details.teamId,
            role: details.role,
          });
          this.onboardEmployeeForm.controls.password.updateValueAndValidity({ emitEvent: false });
          // Role is not editable here; show it as a disabled, informational field.
          this.onboardEmployeeForm.controls.role.disable({ emitEvent: false });
          this.editingUserId.set(null);
          this.dialogVisible.set(true);
          this.ensureBiometricUsers();
        },
        error: (error: unknown) => {
          this.editingUserId.set(null);
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to edit user',
            detail: this.getErrorMessage(error),
          });
        },
      });
  }

  closeDialog(): void {
    if (this.isSaving()) return;
    this.dialogVisible.set(false);
    this.saveError.set(null);
  }

  saveUser(): void {
    if (this.isSaving()) return;
    const form = this.onboardEmployeeForm;
    const value = form.getRawValue();
    const name = trimmed(value.name);
    if (!name) form.controls.name.setErrors({ required: true });
    form.markAllAsTouched();
    if (form.invalid) return;

    const fields = {
      name,
      email: trimmed(value.email),
      employeeCode: trimmed(value.employeeCode),
      biometricsId: trimmed(value.biometricsId),
    };
    const selectedUser = this.selectedUser();
    const isEditing = this.dialogMode() === 'edit';
    if (isEditing && !selectedUser) return;

    const request: Observable<unknown> = isEditing && selectedUser
      ? this.userService.updateMember(selectedUser.id, {
          ...fields,
          biometricsId: fields.biometricsId || null,
          teamId: value.teamId,
        } satisfies UpdateMemberPayload)
      : this.userService.onboardMember({
          ...fields,
          password: value.password,
          role: 'member',
          biometricsId: fields.biometricsId || undefined,
          teamId: value.teamId || undefined,
        } satisfies OnboardMemberPayload);

    this.isSaving.set(true);
    this.saveError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.handleSaveSuccess(isEditing ? `${name} was updated.` : `${name} can now sign in.`),
      error: (error: unknown) => this.handleSaveError(error),
    });
  }

  private handleSaveSuccess(detail: string): void {
    const isEditing = this.dialogMode() === 'edit';
    this.isSaving.set(false);
    this.dialogVisible.set(false);
    this.messageService.add({
      severity: 'success',
      summary: isEditing ? 'User updated' : 'User onboarded',
      detail,
    });
    this.loadUsers();
  }

  private handleSaveError(error: unknown): void {
    this.isSaving.set(false);
    this.saveError.set(this.getErrorMessage(error));
  }

  private getErrorMessage(error: unknown): string {
    return apiErrorMessage(
      error,
      this.dialogMode() === 'edit'
        ? 'Failed to update the user. Please try again.'
        : 'Failed to onboard the user. Please try again.',
    );
  }

  private formatRole(role: OrganizationMemberRole): string {
    return role.charAt(0).toUpperCase() + role.slice(1);
  }
}
