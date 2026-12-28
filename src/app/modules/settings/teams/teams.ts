import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule, ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { map, of, switchMap } from 'rxjs';

import { TableModule } from 'primeng/table';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { ListPaginator } from '../../../shared/ui/list-paginator/list-paginator';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { MessageModule } from 'primeng/message';
import { TEAMS_LIST, TeamsService } from './services/teams.service';
import { AuthService } from '../../../core/auth/auth.service';
import { LayoutService } from '../../../layout/layout.service';
import { MemberDirectoryService, OrgMember } from '../../../core/members/member-directory.service';
import { injectListState } from '../../../shared/data/url-list-state';
import { pagedList } from '../../../shared/data/paged-list';
import { pagedSearch } from '../../../shared/data/paged-search';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { Team, TeamMember, UpdateTeamDetailsPayload } from './models/teams.model';
import { TeamChart } from './team-chart/team-chart';
import { TeamChartStore } from './team-chart/team-chart-store';
import { MatchText } from '../../../shared/ui/match-text/match-text';
import { PickerMessagePipe } from '../../../shared/pipes/picker-message';

type TeamsView = 'list' | 'chart';

@Component({
  selector: 'app-teams',
  imports: [
    MatchText,
    PickerMessagePipe,
    Avatar,
    PageLayout,
    ListPaginator,
    EmptyState,
    TableModule,
    ButtonModule,
    DialogModule,
    InputTextModule,
    TextareaModule,
    SelectModule,
    SelectButtonModule,
    TeamChart,
    ToggleSwitchModule,
    TooltipModule,
    SkeletonModule,
    TagModule,
    ConfirmDialogModule,
    ToastModule,
    IconFieldModule,
    InputIconModule,
    MessageModule,
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
  ],
  providers: [ConfirmationService, MessageService, TeamChartStore],
  templateUrl: './teams.html',
  styleUrl: './teams.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:beforeunload)': 'beforeUnload($event)',
  },
})
export class Teams {
  private readonly teamsService = inject(TeamsService);
  private readonly memberDirectory = inject(MemberDirectoryService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly layoutService = inject(LayoutService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly chart = inject(TeamChartStore);

  readonly list = injectListState(TEAMS_LIST);
  readonly teams = pagedList({
    params: () => this.list.query(),
    load: (query) => this.teamsService.list(query),
    refreshOn: ['teams'],
  });
  readonly dialogVisible = signal(false);
  readonly isEditing = signal(false);
  readonly isSaving = signal(false);
  readonly isDeleting = signal(false);
  readonly selectedTeam = signal<Team | null>(null);
  readonly isAdmin = this.authService.isAdmin;

  /** The chart is for arranging teams, so only admins get it, on screens with room to drag. */
  readonly canUseChart = computed(() => this.isAdmin() && this.layoutService.isDesktop());
  private readonly requestedView = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('view'))), {
    initialValue: this.route.snapshot.queryParamMap.get('view'),
  });
  readonly view = computed<TeamsView>(() => (this.requestedView() === 'chart' && this.canUseChart() ? 'chart' : 'list'));
  readonly viewOptions: { label: string; value: TeamsView; icon: string }[] = [
    { label: 'List', value: 'list', icon: 'pi pi-list' },
    { label: 'Chart', value: 'chart', icon: 'pi pi-sitemap' },
  ];
  readonly unsavedMoves = computed(() => this.chart.changes().length);
  /** The chart has its own way to set the parent, saved with the other moves. */
  readonly showParentField = computed(() => this.view() === 'list' || !this.isEditing());

  // Parent department picker options (loaded when Create/Edit dialog opens)
  readonly parentTeamSearch = pagedSearch<Team>({
    fetch: (query) => this.teamsService.list({ ...query, sortField: 'name', sortOrder: 'asc' }),
  });
  private readonly currentParentTeam = signal<{ id: string; name: string } | null>(null);
  readonly parentTeamOptions = computed(() => {
    const editingId = this.isEditing() ? this.selectedTeam()?.id : null;
    const current = this.currentParentTeam();
    const found = this.parentTeamSearch.items().filter((t) => t.id !== editingId);
    if (current && current.id !== editingId && !found.some((t) => t.id === current.id)) {
      return [current, ...found];
    }
    return found;
  });

  readonly teamForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    parentTeamId: new FormControl<string | null>(null),
    sortOrder: new FormControl<number>(0, { nonNullable: true }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    welcomeMessage: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)],
    }),
  });

  // Members & Heads dialog state
  readonly membersDialogVisible = signal(false);
  readonly membersDialogTeam = signal<Team | null>(null);
  readonly teamMembers = signal<TeamMember[]>([]);
  readonly membersLoading = signal(false);
  readonly membersError = signal<string | null>(null);
  readonly togglingLeadUserId = signal<string | null>(null);
  readonly removingMemberUserId = signal<string | null>(null);
  readonly addingMember = signal(false);
  readonly selectedMemberUserId = signal<string | null>(null);

  readonly orgMemberSearch = pagedSearch<OrgMember>({
    fetch: (query) => this.memberDirectory.list({ ...query, sortField: 'name', sortOrder: 'asc' }),
  });

  readonly availableOrgMembers = computed(() => {
    const existingIds = new Set(this.teamMembers().map((m) => m.userId));
    return this.orgMemberSearch.items().filter((m) => !existingIds.has(m.userId));
  });

  constructor() {
    this.list.clampToTotal(this.teams);
  }

  setView(view: TeamsView): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: view === 'chart' ? 'chart' : null },
      queryParamsHandling: 'merge',
    });
  }

  /** Route guard: leaving the page drops chart moves that were not saved. */
  confirmDiscardChanges(): boolean | Promise<boolean> {
    if (this.unsavedMoves() === 0) return true;
    return new Promise((resolve) =>
      this.confirmationService.confirm({
        header: 'Leave without saving?',
        message: 'Your org chart changes are not saved yet. They will be lost if you leave this page.',
        icon: 'pi pi-exclamation-triangle',
        acceptButtonProps: { label: 'Leave without saving', severity: 'danger' },
        rejectButtonProps: { label: 'Keep editing', severity: 'secondary', text: true },
        accept: () => resolve(true),
        reject: () => resolve(false),
      }),
    );
  }

  /** Closing or refreshing the tab: browsers only allow their own message here. */
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.unsavedMoves() === 0) return;
    event.preventDefault();
    event.returnValue = '';
  }

  onSearch(event: Event): void {
    this.list.setSearch((event.target as HTMLInputElement).value);
  }

  loadTeams(): void {
    this.teams.reload();
  }

  formatLeads(team: Team): string {
    const leads = team.leads ?? [];
    if (leads.length === 0) return '';
    return leads.map((lead) => lead.name || lead.email).join(', ');
  }

  openCreateDialog(parent: Team | null = null): void {
    this.isEditing.set(false);
    this.selectedTeam.set(null);
    this.currentParentTeam.set(parent ? { id: parent.id, name: parent.name } : null);
    this.isSaving.set(false);
    this.teamForm.reset({
      name: '',
      parentTeamId: parent?.id ?? null,
      sortOrder: 0,
      description: '',
      welcomeMessage: '',
    });
    this.parentTeamSearch.open();
    this.dialogVisible.set(true);
  }

  openEditDialog(team: Team): void {
    this.isEditing.set(true);
    this.selectedTeam.set(team);
    this.currentParentTeam.set(team.parentTeam ?? null);
    this.isSaving.set(false);
    this.teamForm.reset({
      name: team.name,
      parentTeamId: team.parentTeamId ?? null,
      sortOrder: team.sortOrder ?? 0,
      description: team.description ?? '',
      welcomeMessage: team.welcomeMessage ?? '',
    });
    this.parentTeamSearch.open();
    this.dialogVisible.set(true);
  }

  saveTeam(): void {
    if (this.isSaving()) return;
    if (this.teamForm.invalid) {
      this.teamForm.markAllAsTouched();
      return;
    }

    this.isSaving.set(true);

    const formValue = this.teamForm.getRawValue();
    const organizationId = this.authService.organizationId();

    if (!organizationId) {
      this.messageService.add({
        severity: 'error',
        summary: 'No organization selected',
        detail: 'Select an organization before saving a team.',
      });
      this.isSaving.set(false);
      return;
    }

    const trimmedName = formValue.name.trim();
    const trimmedDescription = formValue.description.trim();
    const trimmedWelcome = formValue.welcomeMessage.trim();
    const sortOrder = Number.isFinite(Number(formValue.sortOrder)) ? Math.trunc(Number(formValue.sortOrder)) : 0;
    const parentTeamId = formValue.parentTeamId ?? null;

    const metadataPayload: UpdateTeamDetailsPayload = {
      ...(this.showParentField() ? { parentTeamId } : {}),
      description: trimmedDescription || null,
      welcomeMessage: trimmedWelcome || null,
      sortOrder,
    };

    const hasMetadata =
      parentTeamId !== null ||
      trimmedDescription.length > 0 ||
      trimmedWelcome.length > 0 ||
      sortOrder !== 0;

    const selectedTeam = this.selectedTeam();

    const request$ = this.isEditing() && selectedTeam
      ? this.teamsService.updateTeamDetails(selectedTeam.id, {
          name: trimmedName,
          ...metadataPayload,
        })
      : this.teamsService
          .createTeam({
            name: trimmedName,
            organizationId,
          })
          .pipe(
            switchMap((created) =>
              hasMetadata
                ? this.teamsService.updateTeamDetails(created.id, metadataPayload)
                : of(created),
            ),
          );

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.messageService.add({
          severity: 'success',
          summary: this.isEditing() ? 'Team updated' : 'Team created',
        });
        this.dialogVisible.set(false);
        this.isSaving.set(false);
        this.loadTeams();
      },
      error: (err: unknown) => {
        console.error('Error saving team:', err);
        this.messageService.add({
          severity: 'error',
          summary: 'Team not saved',
          detail: apiErrorMessage(err, 'Try again.'),
        });
        this.isSaving.set(false);
      },
    });
  }

  confirmDelete(team: Team): void {
    this.confirmationService.confirm({
      message: `Delete "${team.name}"?`,
      header: 'Delete team',
      icon: 'pi pi-exclamation-triangle',
      accept: () => this.deleteTeam(team),
    });
  }

  deleteTeam(team: Team): void {
    this.isDeleting.set(true);

    this.teamsService.deleteTeam(team.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Team deleted',
          });
          this.isDeleting.set(false);
          this.loadTeams();
        },
        error: (err: unknown) => {
          console.error('Error deleting team:', err);
          this.messageService.add({
            severity: 'error',
            summary: 'Team not deleted',
            detail: apiErrorMessage(err, 'Try again.'),
          });
          this.isDeleting.set(false);
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Members & Heads management dialog
  // ---------------------------------------------------------------------------

  openMembersDialog(team: Team): void {
    this.membersDialogTeam.set(team);
    this.selectedMemberUserId.set(null);
    this.membersError.set(null);
    this.membersDialogVisible.set(true);
    this.orgMemberSearch.open();
    this.loadSelectedTeamMembers(team.id);
  }

  closeMembersDialog(): void {
    if (this.addingMember() || this.togglingLeadUserId() || this.removingMemberUserId()) return;
    this.membersDialogVisible.set(false);
    this.membersDialogTeam.set(null);
    this.teamMembers.set([]);
    this.selectedMemberUserId.set(null);
  }

  loadSelectedTeamMembers(teamId: string): void {
    this.membersLoading.set(true);
    this.membersError.set(null);
    this.teamsService
      .listTeamMembers(teamId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (members) => {
          this.teamMembers.set(members);
          this.membersLoading.set(false);
        },
        error: (err: unknown) => {
          this.membersError.set(apiErrorMessage(err, 'Could not load team members. Try again.'));
          this.membersLoading.set(false);
        },
      });
  }

  addSelectedMember(): void {
    const team = this.membersDialogTeam();
    const userId = this.selectedMemberUserId();
    if (!team || !userId || this.addingMember()) return;

    this.addingMember.set(true);
    this.teamsService
      .addTeamMember(team.id, userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.addingMember.set(false);
          this.selectedMemberUserId.set(null);
          this.messageService.add({ severity: 'success', summary: 'Member added to team' });
          this.loadSelectedTeamMembers(team.id);
          this.loadTeams();
        },
        error: (err: unknown) => {
          this.addingMember.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Could not add member',
            detail: apiErrorMessage(err, 'Try again.'),
          });
        },
      });
  }

  toggleMemberLead(member: TeamMember, isLead: boolean): void {
    const team = this.membersDialogTeam();
    if (!team || this.togglingLeadUserId()) return;

    this.togglingLeadUserId.set(member.userId);
    this.teamsService
      .setTeamMemberLead(team.id, member.userId, isLead)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.teamMembers.update((rows) =>
            rows.map((row) =>
              row.userId === member.userId ? { ...row, isLead: updated.isLead ?? isLead } : row,
            ),
          );
          this.togglingLeadUserId.set(null);
          this.messageService.add({
            severity: 'success',
            summary: isLead ? 'Assigned as department head' : 'Removed as department head',
          });
          this.loadTeams();
        },
        error: (err: unknown) => {
          this.togglingLeadUserId.set(null);
          this.messageService.add({
            severity: 'error',
            summary: 'Could not update department head',
            detail: apiErrorMessage(err, 'Try again.'),
          });
        },
      });
  }

  removeMemberFromTeam(member: TeamMember): void {
    const team = this.membersDialogTeam();
    if (!team || this.removingMemberUserId()) return;

    this.removingMemberUserId.set(member.userId);
    this.teamsService
      .removeTeamMember(team.id, member.userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.teamMembers.update((rows) => rows.filter((row) => row.userId !== member.userId));
          this.removingMemberUserId.set(null);
          this.messageService.add({ severity: 'success', summary: 'Member removed from team' });
          this.loadTeams();
        },
        error: (err: unknown) => {
          this.removingMemberUserId.set(null);
          this.messageService.add({
            severity: 'error',
            summary: 'Could not remove member',
            detail: apiErrorMessage(err, 'Try again.'),
          });
        },
      });
  }
}
