import { Clipboard } from '@angular/cdk/clipboard';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { TooltipModule } from 'primeng/tooltip';

import { AuthService } from '../../../core/auth/auth.service';
import { DeploymentClientOption } from '../../../core/deployments/deployment.model';
import { DeploymentsService } from '../../../core/deployments/deployments.service';
import {
  MEMBER_DEPLOYMENT_FILTERS,
  MemberDeployment,
  MemberDirectoryService,
  OrgMember,
} from '../../../core/members/member-directory.service';
import { Team } from '../teams/models/teams.model';
import { TeamsService } from '../teams/services/teams.service';
import {
  HikvisionDirectoryUser,
  Invitation,
  InviteMemberRole,
  MemberDetails,
  OrganizationMemberRole,
  UpdateMemberPayload,
} from './models/users.model';
import { USERS_LIST, UserService } from './services/user.service';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { ListPaginator } from '../../../shared/ui/list-paginator/list-paginator';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { injectListState } from '../../../shared/data/url-list-state';
import { pagedList } from '../../../shared/data/paged-list';
import { pagedSearch } from '../../../shared/data/paged-search';
import { PickerMessagePipe } from '../../../shared/pipes/picker-message';
import { MatchText } from '../../../shared/ui/match-text/match-text';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';

/** Must match the server's MEMBER_CODE_MAX_LENGTH. */
const MEMBER_CODE_MAX_LENGTH = 50;

/** Trimmed text from a form value; PrimeNG selects write null when cleared. */
const trimmed = (value: string | null | undefined): string => (value ?? '').trim();

@Component({
  selector: 'app-users',
  imports: [
    Avatar,
    MessageModule,
    TagModule,
    SkeletonModule,
    TitleCasePipe,
    PageLayout,
    ListPaginator,
    EmptyState,
    TableModule,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    InputTextModule,
    PasswordModule,
    SelectModule,
    SelectButtonModule,
    MatchText,
    PickerMessagePipe,
    ToastModule,
    ToggleSwitchModule,
    IconFieldModule,
    InputIconModule,
    TooltipModule,
    DatePipe,
    ReactiveFormsModule,
    FormsModule,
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
  private readonly clipboard = inject(Clipboard);
  private readonly auth = inject(AuthService);
  private readonly deploymentsService = inject(DeploymentsService);

  readonly list = injectListState(USERS_LIST);

  /** Clients with deployments, for the Deployment filter. */
  private readonly deploymentClients = signal<DeploymentClientOption[]>([]);
  readonly deploymentFilterOptions = computed(() => [
    { label: 'Everyone', value: '' },
    { label: 'Internal only', value: MEMBER_DEPLOYMENT_FILTERS.internal },
    { label: 'Deployed', value: MEMBER_DEPLOYMENT_FILTERS.deployed },
    ...this.deploymentClients().map((client) => ({ label: `Deployed to ${client.name}`, value: client.id })),
  ]);
  private readonly deploymentDateFormat = new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  readonly users = pagedList({
    params: () => this.list.query(),
    load: (query) => this.directory.list(query),
    refreshOn: ['members'],
  });

  // ---------------------------------------------------------------------------
  // Team search (shared by invite + edit dialogs)
  // ---------------------------------------------------------------------------

  readonly teamSearch = pagedSearch<Team>({
    fetch: (query) => this.teamsService.list({ ...query, sortField: 'name', sortOrder: 'asc' }),
  });
  private readonly currentTeam = signal<Pick<Team, 'id' | 'name'> | null>(null);
  readonly teamOptions = computed(() => {
    const current = this.currentTeam();
    const found = this.teamSearch.items();
    return current && !found.some((t) => t.id === current.id) ? [current, ...found] : found;
  });

  // ---------------------------------------------------------------------------
  // Biometrics (edit dialog only)
  // ---------------------------------------------------------------------------

  readonly biometricUsers = signal<HikvisionDirectoryUser[]>([]);
  readonly biometricUsersLastSyncedAt = signal<string | null>(null);
  readonly hasLoadedBiometricUsers = signal(false);
  readonly isLoadingBiometricUsers = signal(false);
  readonly biometricUsersError = signal<string | null>(null);
  private readonly biometricSyncDateFormat = new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  readonly biometricUsersSyncedLabel = computed(() => {
    const syncedAt = this.biometricUsersLastSyncedAt();
    if (!syncedAt) return null;
    const parsed = new Date(syncedAt);
    if (Number.isNaN(parsed.getTime())) return null;
    return `Synced from device · ${this.biometricSyncDateFormat.format(parsed)}`;
  });

  // ---------------------------------------------------------------------------
  // Invite dialog
  // ---------------------------------------------------------------------------

  readonly inviteDialogVisible = signal(false);
  readonly isSendingInvite = signal(false);
  readonly inviteError = signal<string | null>(null);
  readonly inviteLink = signal<string | null>(null);
  readonly inviteLinkCopied = signal(false);
  readonly inviteEmail = signal<string | null>(null);
  readonly inviteEmailSent = signal(false);
  readonly inviteEmailError = signal<string | null>(null);

  readonly inviteRoleOptions: { label: string; value: InviteMemberRole }[] = [
    { label: 'Member', value: 'member' },
    { label: 'Admin', value: 'admin' },
  ];

  /**
   * Whether an invalid email may show as an error. The dialog focuses Email on
   * its own, so `touched` flips on the first click anywhere else; this waits
   * until the email was edited and left, or Send was pressed.
   */
  readonly inviteEmailChecked = signal(false);

  readonly inviteForm = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    role: new FormControl<InviteMemberRole>('member', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    name: new FormControl('', { nonNullable: true }),
    jobTitle: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(120)],
    }),
    image: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    teamId: new FormControl<string | null>(null),
  });

  // ---------------------------------------------------------------------------
  // Invitations list
  // ---------------------------------------------------------------------------

  readonly invitations = signal<Invitation[]>([]);
  readonly invitationsLoading = signal(false);
  readonly invitationsError = signal<string | null>(null);
  readonly cancelingInviteId = signal<string | null>(null);

  // ---------------------------------------------------------------------------
  // Edit member dialog
  // ---------------------------------------------------------------------------

  readonly editDialogVisible = signal(false);
  readonly selectedUser = signal<OrgMember | null>(null);
  readonly selectedMemberDetails = signal<MemberDetails | null>(null);
  readonly editingUserId = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly isUploadingPhoto = signal(false);
  readonly photoUploadError = signal<string | null>(null);
  readonly editRoleOptions = signal<{ label: string; value: OrganizationMemberRole }[]>([]);
  readonly isRoleEditable = signal(false);
  readonly originalRole = signal<OrganizationMemberRole>('member');
  readonly rolePromoteConfirmVisible = signal(false);
  private rolePromoteConfirmed = false;

  // ---------------------------------------------------------------------------
  // Deactivate member dialog
  // ---------------------------------------------------------------------------

  readonly deactivateDialogVisible = signal(false);
  readonly userToDeactivate = signal<OrgMember | null>(null);
  readonly isDeactivating = signal(false);
  readonly deactivateError = signal<string | null>(null);

  readonly editMemberForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    jobTitle: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(120)],
    }),
    image: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    employeeCode: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(MEMBER_CODE_MAX_LENGTH)],
    }),
    biometricsId: new FormControl<string | null>(null, {
      validators: [Validators.maxLength(MEMBER_CODE_MAX_LENGTH)],
    }),
    teamId: new FormControl<string | null>(null),
    isLead: new FormControl<boolean>({ value: false, disabled: true }, { nonNullable: true }),
    role: new FormControl<OrganizationMemberRole>('member', { nonNullable: true }),
    resetOnboarding: new FormControl<boolean>(false, { nonNullable: true }),
  });

  constructor() {
    this.list.clampToTotal(this.users);
    this.loadInvitations();
    this.loadDeploymentClients();
    this.editMemberForm.controls.teamId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((teamId) => this.syncIsLeadState(teamId));
  }

  loadUsers(): void {
    this.users.reload();
  }

  onSearch(event: Event): void {
    this.list.setSearch((event.target as HTMLInputElement).value);
  }

  setDeploymentFilter(value: string | null): void {
    this.list.setFilter('deployment', value ?? '');
  }

  /** "Manila Electric Company · until Jun 30, 2026" */
  deploymentLabel(deployment: MemberDeployment): string {
    const [year, month, day] = deployment.endDate.split('-').map(Number);
    const until = this.deploymentDateFormat.format(new Date(Date.UTC(year, month - 1, day)));
    return `${deployment.clientName} · until ${until}`;
  }

  private loadDeploymentClients(): void {
    this.deploymentsService
      .getClientOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (clients) => this.deploymentClients.set(clients),
        // The filter still offers Everyone, Internal only and Deployed.
        error: () => this.deploymentClients.set([]),
      });
  }

  showEditError(field: keyof typeof this.editMemberForm.controls): boolean {
    const control = this.editMemberForm.controls[field];
    return control.invalid && control.touched;
  }

  // ---------------------------------------------------------------------------
  // Invite dialog
  // ---------------------------------------------------------------------------

  openInviteDialog(): void {
    this.inviteForm.reset({ email: '', role: 'member', name: '', jobTitle: '', teamId: null });
    this.inviteEmailChecked.set(false);
    this.inviteError.set(null);
    this.inviteLink.set(null);
    this.inviteLinkCopied.set(false);
    this.inviteEmail.set(null);
    this.inviteEmailSent.set(false);
    this.inviteEmailError.set(null);
    this.currentTeam.set(null);
    this.teamSearch.open();
    this.inviteDialogVisible.set(true);
  }

  closeInviteDialog(): void {
    if (this.isSendingInvite()) return;
    this.inviteDialogVisible.set(false);
  }

  onInviteEmailBlur(): void {
    if (this.inviteForm.controls.email.dirty) this.inviteEmailChecked.set(true);
  }

  sendInvite(): void {
    if (this.isSendingInvite()) return;
    this.inviteForm.markAllAsTouched();
    this.inviteEmailChecked.set(true);
    if (this.inviteForm.invalid) return;

    const { email, role, name, jobTitle, teamId } = this.inviteForm.getRawValue();
    this.isSendingInvite.set(true);
    this.inviteError.set(null);

    this.userService
      .inviteMember({
        email: email.trim().toLowerCase(),
        role,
        name: trimmed(name) || undefined,
        teamId: teamId ?? undefined,
        ...(trimmed(jobTitle) ? { jobTitle: trimmed(jobTitle) } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.isSendingInvite.set(false);
          this.inviteLink.set(res.acceptUrl);
          this.inviteEmail.set(res.email);
          this.inviteEmailSent.set(res.emailSent);
          this.inviteEmailError.set(res.emailError ?? null);
          this.loadInvitations();
        },
        error: (error: unknown) => {
          this.isSendingInvite.set(false);
          this.inviteError.set(apiErrorMessage(error, 'Failed to send invitation. Please try again.'));
        },
      });
  }

  copyInviteLink(): void {
    const link = this.inviteLink();
    if (!link) return;
    this.clipboard.copy(link);
    this.inviteLinkCopied.set(true);
    setTimeout(() => this.inviteLinkCopied.set(false), 2000);
  }

  // ---------------------------------------------------------------------------
  // Invitations list
  // ---------------------------------------------------------------------------

  loadInvitations(): void {
    this.invitationsLoading.set(true);
    this.invitationsError.set(null);
    this.userService
      .listInvitations()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (invitations) => {
          this.invitations.set(invitations);
          this.invitationsLoading.set(false);
        },
        error: () => {
          this.invitationsError.set('Failed to load invitations.');
          this.invitationsLoading.set(false);
        },
      });
  }

  cancelInvitation(invitationId: string): void {
    if (this.cancelingInviteId()) return;
    this.cancelingInviteId.set(invitationId);
    this.userService
      .cancelInvitation(invitationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.cancelingInviteId.set(null);
          this.invitations.update((list) => list.filter((inv) => inv.id !== invitationId));
          this.messageService.add({ severity: 'success', summary: 'Invitation canceled' });
        },
        error: () => {
          this.cancelingInviteId.set(null);
          this.messageService.add({ severity: 'error', summary: 'Failed to cancel invitation' });
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Edit member dialog
  // ---------------------------------------------------------------------------

  openEditDialog(member: OrgMember): void {
    if (this.editingUserId()) return;

    this.editingUserId.set(member.id);
    this.saveError.set(null);
    this.photoUploadError.set(null);

    this.userService
      .getMember(member.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (details) => {
          this.selectedUser.set(member);
          this.selectedMemberDetails.set(details);
          this.currentTeam.set(details.team ?? null);
          this.teamSearch.open();

          const isCurrentUser = member.userId === this.auth.currentUser()?.id;
          const isOwner = details.role === 'owner';
          const canEditRole = !isCurrentUser && !isOwner;

          this.isRoleEditable.set(canEditRole);
          this.originalRole.set(details.role as OrganizationMemberRole);

          if (canEditRole) {
            this.editRoleOptions.set([
              { label: 'Admin', value: 'admin' },
              { label: 'Member', value: 'member' },
            ]);
          } else {
            this.editRoleOptions.set([{ label: this.formatRole(details.role), value: details.role as OrganizationMemberRole }]);
          }

          this.editMemberForm.reset({
            name: details.user.name ?? '',
            email: details.user.email,
            jobTitle: details.jobTitle ?? '',
            image: details.user.image ?? '',
            employeeCode: details.user.employeeCode ?? '',
            biometricsId: details.user.biometricsId,
            teamId: details.teamId,
            isLead: Boolean(details.teamId && details.isLead),
            role: details.role as OrganizationMemberRole,
            resetOnboarding: false,
          });
          this.syncIsLeadState(details.teamId);
          this.editingUserId.set(null);
          this.editDialogVisible.set(true);
          this.ensureBiometricUsers();
        },
        error: (error: unknown) => {
          this.editingUserId.set(null);
          this.messageService.add({
            severity: 'error',
            summary: 'Couldn\'t open this user',
            detail: apiErrorMessage(error, 'Failed to load member details.'),
          });
        },
      });
  }

  closeEditDialog(): void {
    if (this.isSaving() || this.isUploadingPhoto()) return;
    this.editDialogVisible.set(false);
    this.selectedMemberDetails.set(null);
    this.saveError.set(null);
    this.photoUploadError.set(null);
    this.rolePromoteConfirmed = false;
  }

  onMemberPhotoSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const memberId = this.selectedUser()?.id;
    if (!file || !memberId || this.isUploadingPhoto()) return;

    this.isUploadingPhoto.set(true);
    this.photoUploadError.set(null);

    this.userService
      .uploadMemberPhoto(memberId, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.editMemberForm.controls.image.setValue(res.url);
          this.editMemberForm.controls.image.markAsDirty();
          this.isUploadingPhoto.set(false);
        },
        error: (error: unknown) => {
          this.photoUploadError.set(
            apiErrorMessage(error, 'Upload failed. Use a JPEG, PNG, or WebP image under 5 MB.'),
          );
          this.isUploadingPhoto.set(false);
        },
      });
  }

  clearMemberPhoto(): void {
    this.editMemberForm.controls.image.setValue('');
    this.editMemberForm.controls.image.markAsDirty();
    this.photoUploadError.set(null);
  }

  // ---------------------------------------------------------------------------
  // Deactivate member dialog
  // ---------------------------------------------------------------------------

  isCurrentUser(member: OrgMember): boolean {
    return member.userId === this.auth.currentUser()?.id;
  }

  openDeactivateDialog(member: OrgMember): void {
    this.userToDeactivate.set(member);
    this.deactivateError.set(null);
    this.deactivateDialogVisible.set(true);
  }

  closeDeactivateDialog(): void {
    if (this.isDeactivating()) return;
    this.deactivateDialogVisible.set(false);
    this.userToDeactivate.set(null);
  }

  confirmDeactivate(): void {
    const member = this.userToDeactivate();
    if (!member || this.isDeactivating()) return;

    this.isDeactivating.set(true);
    this.deactivateError.set(null);
    this.userService
      .deactivateMember(member.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isDeactivating.set(false);
          this.deactivateDialogVisible.set(false);
          this.userToDeactivate.set(null);
          this.messageService.add({ severity: 'success', summary: 'Account deactivated', detail: `${member.displayName}'s account has been deactivated.` });
          this.loadUsers();
        },
        error: (error: unknown) => {
          this.isDeactivating.set(false);
          this.deactivateError.set(apiErrorMessage(error, 'Failed to deactivate the account. Please try again.'));
        },
      });
  }

  saveMember(): void {
    if (this.isSaving()) return;
    this.editMemberForm.markAllAsTouched();
    if (this.editMemberForm.invalid) return;

    const member = this.selectedUser();
    if (!member) return;

    const { name, email, jobTitle, image, employeeCode, biometricsId, teamId, isLead, role, resetOnboarding } =
      this.editMemberForm.getRawValue();

    const isPromotingToAdmin =
      this.isRoleEditable() &&
      role === 'admin' &&
      this.originalRole() !== 'admin';

    if (isPromotingToAdmin && !this.rolePromoteConfirmed) {
      this.rolePromoteConfirmVisible.set(true);
      return;
    }

    this.rolePromoteConfirmed = false;

    const payload: UpdateMemberPayload = {
      name: trimmed(name),
      email: trimmed(email),
      employeeCode: trimmed(employeeCode),
      biometricsId: trimmed(biometricsId) || null,
      teamId,
      jobTitle: trimmed(jobTitle) || null,
      ...(this.editMemberForm.controls.image.dirty ? { image: trimmed(image) || null } : {}),
      ...(teamId ? { isLead } : {}),
      ...(resetOnboarding ? { resetOnboarding: true } : {}),
      ...(this.isRoleEditable() ? { role: role as 'admin' | 'member' } : {}),
    };

    this.isSaving.set(true);
    this.saveError.set(null);
    this.userService
      .updateMember(member.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.isSaving.set(false);
          this.editDialogVisible.set(false);
          if (member.userId === this.auth.currentUser()?.id) {
            this.auth.updateCurrentUserImage?.(updated.user.image ?? null);
          }
          this.messageService.add({ severity: 'success', summary: 'User updated', detail: `${trimmed(name)} was updated.` });
          this.loadUsers();
        },
        error: (error: unknown) => {
          this.isSaving.set(false);
          this.saveError.set(apiErrorMessage(error, 'Couldn\'t update the user. Try again.'));
        },
      });
  }

  confirmRolePromotion(): void {
    this.rolePromoteConfirmed = true;
    this.rolePromoteConfirmVisible.set(false);
    this.saveMember();
  }

  cancelRolePromotion(): void {
    this.rolePromoteConfirmVisible.set(false);
  }

  loadBiometricUsers(): void {
    if (this.isLoadingBiometricUsers()) return;
    this.isLoadingBiometricUsers.set(true);
    this.biometricUsersError.set(null);
    this.userService
      .getHikvisionUsers()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (snapshot) => {
          this.biometricUsers.set(snapshot.users);
          this.biometricUsersLastSyncedAt.set(snapshot.lastSyncedAt);
          this.hasLoadedBiometricUsers.set(true);
          this.isLoadingBiometricUsers.set(false);
        },
        error: () => {
          this.biometricUsersError.set('Hikvision users are unavailable. You can enter the ID manually.');
          this.isLoadingBiometricUsers.set(false);
        },
      });
  }

  private ensureBiometricUsers(): void {
    if (!this.hasLoadedBiometricUsers() && !this.biometricUsersError()) this.loadBiometricUsers();
  }

  private syncIsLeadState(teamId: string | null): void {
    const isLeadControl = this.editMemberForm.controls.isLead;
    if (teamId) {
      isLeadControl.enable({ emitEvent: false });
    } else {
      isLeadControl.setValue(false, { emitEvent: false });
      isLeadControl.disable({ emitEvent: false });
    }
  }

  private formatRole(role: OrganizationMemberRole): string {
    return role.charAt(0).toUpperCase() + role.slice(1);
  }
}
