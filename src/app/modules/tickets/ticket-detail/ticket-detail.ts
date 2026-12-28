import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap } from 'rxjs/operators';

import { ToastModule } from 'primeng/toast';
import { SkeletonModule } from 'primeng/skeleton';
import { Popover, PopoverModule } from 'primeng/popover';
import { DatePickerModule } from 'primeng/datepicker';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { MessageService } from 'primeng/api';

import { TicketsService } from '../services/tickets.service';
import { TicketDepartmentService } from '../services/ticket-department.service';
import { TicketAttachmentsService } from '../services/attachments.service';
import { TicketCategoryStore } from '../services/ticket-category-store';
import { TicketCategoryDialog } from '../ticket-category-dialog/ticket-category-dialog';
import { TicketCategoryMenu } from '../ticket-category-menu/ticket-category-menu';
import { retitleForCategory } from '../utils/ticket-title-prefix';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { StatusesService } from '../services/statuses.service';
import { ProjectsService, withCurrentProject } from '../services/projects.service';
import { SlaBadge } from '../sla-badge/sla-badge';
import { ArchivedTag } from '../../../shared/ui/archived-tag/archived-tag';
import { Avatar } from '../../../shared/ui/avatar/avatar';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { MatchText } from '../../../shared/ui/match-text/match-text';
import { PickerNav } from '../../../shared/ui/picker-nav/picker-nav';
import { PickerMessagePipe } from '../../../shared/pipes/picker-message';
import { clientDisplayName, projectDisplayName } from '../../../shared/utils/display-name.utils';
import { MemberDirectoryService } from '../../../core/members/member-directory.service';
import { WorkspaceService } from '../../clients/services/workspace.service';
import { pagedSearch } from '../../../shared/data/paged-search';
import { AuthService } from '../../../core/auth/auth.service';
import { TicketRequesterSection } from '../ticket-requester-section/ticket-requester-section';
import { TicketSourceBadge } from '../ticket-source-badge/ticket-source-badge';
import { TicketThread } from '../ticket-thread/ticket-thread';
import { MarkdownEditor } from '../../../shared/ui/markdown-editor/markdown-editor';
import { MarkdownView } from '../../../shared/ui/markdown-editor/markdown-view';
import { TicketTitleEditor } from '../ticket-title-editor/ticket-title-editor';
import { TICKET_TITLE_MAX_LENGTH, TICKET_DESCRIPTION_MAX_LENGTH, MY_TICKETS_QUERY_PARAMS } from '../tickets.constants';

import { Ticket, TicketRelation, TrackingLinkState, UpdateTicketPayload } from '../models/ticket.model';
import { Status } from '../models/status.model';
import { Project } from '../models/projects.model';
import { OrgMember } from '../models/members.model';
import { TicketCategory } from '../models/ticket-categories.model';
import { Team } from '../../settings/teams/models/teams.model';
import {
  safeStatusColor as safeStatusColorUtil,
  startOfToday,
  serializeDueDate,
} from '../utils/ticket.utils';

/** Tallest the assignee picker gets: search, team line, scrolled list and "Show more". */
const ASSIGNEE_PICKER_MAX_PX = 424;
const PICKER_GAP_PX = 8;

type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

@Component({
  selector: 'app-ticket-detail',
  imports: [
    DatePipe,
    TitleCasePipe,
    FormsModule,
    RouterLink,
    ToastModule,
    SkeletonModule,
    PopoverModule,
    DatePickerModule,
    ButtonModule,
    IconFieldModule,
    InputIconModule,
    InputTextModule,
    Avatar,
    PageLayout,
    EmptyState,
    MatchText,
    PickerNav,
    PickerMessagePipe,
    TicketThread,
    TicketRequesterSection,
    TicketSourceBadge,
    MarkdownEditor,
    MarkdownView,
    TicketTitleEditor,
    SlaBadge,
    ArchivedTag,
    TicketCategoryDialog,
    TicketCategoryMenu,
  ],
  providers: [MessageService],
  templateUrl: './ticket-detail.html',
  styleUrl: './ticket-detail.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly ticketsService = inject(TicketsService);
  private readonly departmentService = inject(TicketDepartmentService);
  private readonly attachmentsService = inject(TicketAttachmentsService);
  private readonly categoryStore = inject(TicketCategoryStore);
  private readonly statusesService = inject(StatusesService);
  private readonly projectsService = inject(ProjectsService);
  private readonly directory = inject(MemberDirectoryService);
  private readonly workspace = inject(WorkspaceService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ticket = signal<Ticket | null>(null);
  readonly descriptionMaxLength = TICKET_DESCRIPTION_MAX_LENGTH;

  /** True when the user arrived from the "My tickets" view (?from=my in the URL). */
  private readonly fromMyTickets = toSignal(
    this.route.queryParamMap.pipe(map(params => params.get('from') === 'my')),
    { initialValue: this.route.snapshot.queryParamMap.get('from') === 'my' },
  );
  /** Query params to restore the right ticket list when navigating back. */
  readonly backQueryParams = computed(() => this.fromMyTickets() ? MY_TICKETS_QUERY_PARAMS : {});
  /** Label for the breadcrumb back link. */
  readonly backLabel = computed(() => this.fromMyTickets() ? 'My tickets' : 'Tickets');
  /** loading → skeleton · ready → content · not-found → 404 · error → load failed (retryable). */
  readonly loadState = signal<'loading' | 'ready' | 'not-found' | 'error'>('loading');
  readonly loadErrorStatus = signal<number | null>(null);
  private currentId: string | null = null;

  readonly statuses = signal<Status[]>([]);
  readonly categories = this.categoryStore.categories;
  readonly categoriesLoading = this.categoryStore.loading;
  readonly canManageCategories = computed(() => this.authService.isAdmin());
  readonly categoryDialogOpen = signal(false);
  readonly categoryDialogName = signal('');
  readonly teams = signal<Team[]>([]);

  /** Assignee picker: the ticket's team members when it has a team, else the organization; searched on the server. */
  readonly assignees = pagedSearch<OrgMember>({
    fetch: (query) => this.directory.list({ ...query, sortField: 'name', sortOrder: 'asc', teamId: this.ticket()?.teamId ?? undefined }),
  });
  /** Project picker; the API only returns projects the user may see. */
  readonly projectPicker = pagedSearch<Project>({ fetch: (query) => this.projectsService.search(query), pageSize: 5 });

  readonly linkSearch = signal('');
  readonly linkResults = signal<Ticket[]>([]);

  /** Tickets already linked to this one (rendered in the sidebar). */
  readonly linkedTickets = computed<TicketRelation[]>(() => this.ticket()?.relatedTickets ?? []);

  /** Search hits minus this ticket itself and anything already linked. */
  readonly linkCandidates = computed(() => {
    const currentId = this.ticket()?.id;
    const linked = new Set(this.linkedTickets().map((relation) => relation.id));
    return this.linkResults().filter(
      (candidate) => candidate.id !== currentId && !linked.has(candidate.id),
    );
  });

  readonly priorities: { value: Priority; label: string }[] = [
    { value: 'LOW', label: 'Low' },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'HIGH', label: 'High' },
    { value: 'URGENT', label: 'Urgent' },
  ];

  readonly activeStatuses = computed(() => this.statuses().filter((status) => !status.isArchived));

  readonly filteredMembers = this.assignees.items;

  /**
   * Whether a member may see the ticket's project. Members only get their own
   * projects from the API, so a ticket on someone else's project keeps its
   * project read-only. Admins see every project.
   */
  private readonly projectAccess = rxResource({
    params: () => {
      const projectId = this.ticket()?.projectId;
      return !this.authService.isAdmin() && projectId ? projectId : undefined;
    },
    stream: ({ params }) => this.workspace.project(params),
  });
  private readonly projectVisible = computed(() =>
    this.authService.isAdmin() || (this.projectAccess.hasValue() && this.projectAccess.value() !== null),
  );

  /** Search results plus the ticket's own project (archived, or not on this page). */
  readonly projectOptions = computed(() =>
    withCurrentProject(this.projectPicker.items(), this.ticket()?.project, this.projectVisible()),
  );

  readonly categoryName = computed(() => {
    return this.categoryStore.find(this.ticket()?.categoryId)?.name ?? null;
  });

  readonly teamName = computed(() => {
    const id = this.ticket()?.teamId;
    return id ? this.teams().find((team) => team.id === id)?.name ?? null : null;
  });

  readonly priorityLabel = computed(
    () => this.priorities.find((p) => p.value === this.ticket()?.priority)?.label ?? '',
  );

  readonly dueDateValue = computed(() => {
    const due = this.ticket()?.dueDate;
    return due ? new Date(due) : null;
  });

  /** Overdue = an open ticket whose due date is strictly before the start of today (matches the list). */
  readonly isOverdue = computed(() => {
    const ticket = this.ticket();
    if (!ticket?.dueDate) return false;
    const statusId = ticket.ticketStatusId ?? ticket.ticketStatus?.id;
    const category =
      ticket.ticketStatus?.category ??
      this.statuses().find((status) => status.id === statusId)?.category;
    // If a status is assigned but category is unresolvable (statuses still loading), suppress the warning.
    if (statusId && category === undefined) return false;
    if (category === 'COMPLETED' || category === 'CANCELED') return false;
    return new Date(ticket.dueDate) < this.today;
  });

  /** True when every visible team member is already an assignee. */
  readonly allFilteredAssigneesSelected = computed(() => {
    const filtered = this.filteredMembers();
    if (!filtered.length) return false;
    const assigneeIds = new Set((this.ticket()?.assignees ?? []).map((a) => a.memberId));
    return filtered.every((member) => assigneeIds.has(member.id));
  });

  /** True when at least one, but not all, visible members are selected. */
  readonly someFilteredAssigneesSelected = computed(() => {
    const filtered = this.filteredMembers();
    if (!filtered.length) return false;
    const assigneeIds = new Set((this.ticket()?.assignees ?? []).map((a) => a.memberId));
    const count = filtered.filter((member) => assigneeIds.has(member.id)).length;
    return count > 0 && count < filtered.length;
  });

  /** Start of today, computed once — used to flag overdue due dates. */
  private readonly today = startOfToday();

  constructor() {
    // A new team re-scopes the assignee search.
    toObservable(computed(() => this.ticket()?.teamId ?? null))
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.assignees.reset());

    // Seed from the row we navigated from so the page renders instantly.
    const seeded = this.router.getCurrentNavigation()?.extras.state?.['ticket'] as Ticket | undefined;
    if (seeded) {
      this.ticket.set(seeded);
      this.loadState.set('ready');
    }

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (id) this.load(id);
    });

    // Ticket search powering the "link a ticket" popover — debounced, server-side.
    toObservable(this.linkSearch)
      .pipe(
        debounceTime(200),
        distinctUntilChanged(),
        switchMap((term) =>
          this.ticketsService.getAll({ page: 1, limit: 20, search: term.trim() || undefined }).pipe(
            map((res) => res.data ?? []),
            catchError(() => of<Ticket[]>([])),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((list) => this.linkResults.set(list));
  }

  retry(): void {
    if (this.currentId) this.load(this.currentId);
  }

  private load(id: string): void {
    this.currentId = id;
    const hasSeed = this.ticket()?.id === id;
    // Keep showing a seeded ticket while it refreshes; otherwise show the skeleton.
    this.loadState.set(hasSeed ? 'ready' : 'loading');

    // Options for the inline editors (projects and assignees are searched when their pickers open).
    this.categoryStore.refresh();
    forkJoin({
      statuses: this.statusesService.options(),
      department: this.departmentService.load(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.statuses.set(res.statuses);
          this.teams.set(res.department.teams);
        },
        error: (err: unknown) => console.error('Error loading ticket options:', err),
      });

    // Full ticket — best effort; fall back to the seeded row data.
    this.ticketsService
      .getById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ticket) => {
          if (ticket) {
            this.ticket.set(ticket);
            this.loadState.set('ready');
          } else if (!hasSeed) {
            // 200 but no ticket in the payload — treat as missing.
            this.loadState.set('not-found');
          }
        },
        error: (err: unknown) => {
          console.error('Error loading ticket:', err);
          const status = err instanceof HttpErrorResponse ? err.status : 0;
          if (status === 403 || status === 404) {
            this.ticket.set(null);
            this.loadErrorStatus.set(status);
            this.loadState.set('not-found');
            return;
          }
          if (hasSeed) return; // transient errors may keep an already loaded copy
          this.loadErrorStatus.set(status);
          // A real 404 is "not found"; anything else is a load failure the user can retry.
          this.loadState.set(status === 404 ? 'not-found' : 'error');
        },
      });
  }

  // ─── Inline property edits (optimistic + PATCH) ─────────
  readonly canEdit = computed(() => this.authService.isAdmin() || this.ticket()?.createdById === this.authService.currentUser()?.id);
  readonly canEditProject = computed(() => this.canEdit() && (!this.ticket()?.projectId || this.projectVisible()));
  /** A client ticket without a project still knows its client. */
  readonly clientName = computed(() => {
    const ticket = this.ticket();
    return clientDisplayName(ticket?.project?.client) || clientDisplayName(ticket?.client) || 'No client';
  });

  /**
   * Shows the change at once and saves it. `fromServer` picks fields to take
   * from the saved ticket; everything else keeps the optimistic value, since
   * the PATCH response may omit joined relations.
   */
  private applyPatch(payload: UpdateTicketPayload, optimistic: Partial<Ticket>, fromServer?: (saved: Ticket) => Partial<Ticket>): void {
    if (!this.canEdit()) return;
    const previous = this.ticket();
    if (!previous) return;
    this.ticket.set({ ...previous, ...optimistic });
    this.ticketsService
      .updateTicket(previous.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          const current = this.ticket();
          if (fromServer && saved && current?.id === saved.id) this.ticket.set({ ...current, ...fromServer(saved) });
        },
        error: (err: unknown) => {
          console.error('Error updating ticket:', err);
          this.ticket.set(previous);
          this.messageService.add({ severity: 'error', summary: 'Change not saved', detail: apiErrorMessage(err, 'Try again.') });
        },
      });
  }

  setStatus(status: Status): void {
    this.applyPatch(
      { ticketStatusId: status.id },
      { ticketStatusId: status.id, ticketStatus: { id: status.id, name: status.name, color: status.color, category: status.category } },
    );
  }

  setPriority(value: Priority): void {
    this.applyPatch({ priority: value }, { priority: value });
  }

  /** A new category also swaps the title prefix; the server's title is kept once saved. */
  setCategory(category: TicketCategory): void {
    const ticket = this.ticket();
    if (!ticket || ticket.categoryId === category.id) return;
    const title = retitleForCategory(ticket.title, {
      appliedTitlePrefix: ticket.appliedTitlePrefix,
      previousPrefix: this.categoryStore.find(ticket.categoryId)?.titlePrefix,
      nextPrefix: category.titlePrefix ?? null,
      organizationPrefixes: this.categoryStore.prefixes(),
    });
    this.applyPatch(
      { categoryId: category.id },
      { categoryId: category.id, title, appliedTitlePrefix: category.titlePrefix ?? null },
      (saved) => ({ title: saved.title, appliedTitlePrefix: saved.appliedTitlePrefix ?? null }),
    );
  }

  openCategoryCreate(name: string): void {
    if (!this.canManageCategories() || !this.canEdit()) return;
    this.categoryDialogName.set(name);
    this.categoryDialogOpen.set(true);
  }

  /** A category created here goes straight onto the ticket. */
  onCategorySaved(category: TicketCategory): void {
    this.categoryDialogOpen.set(false);
    this.setCategory(category);
  }

  setTeam(team: Team): void {
    if (!this.teams().some(option => option.id === team.id)) return;
    this.applyPatch({ teamId: team.id }, { teamId: team.id });
  }

  setProject(project: Project): void {
    if (!this.canEditProject() || !this.projectOptions().some(option => option.id === project.id)) return;
    this.applyPatch(
      { projectId: project.id },
      {
        projectId: project.id,
        project: {
          id: project.id,
          customerName: project.customerName,
          workOrderNumber: project.workOrderNumber,
          displayName: project.displayName,
          quoteSubject: project.quoteSubject,
          isArchived: project.isArchived,
          client: project.client,
        },
      },
      savedClient,
    );
  }

  projectName(project: NonNullable<Ticket['project']>): string {
    return projectDisplayName(project);
  }

  clearProject(): void {
    if (!this.canEditProject()) return;
    this.applyPatch({ projectId: null }, { projectId: undefined, project: null }, savedClient);
  }

  setDueDate(date: Date | null): void {
    this.applyPatch(
      { dueDate: date ? serializeDueDate(date) : null },
      { dueDate: date ? serializeDueDate(date) : undefined },
    );
  }

  private readonly properties = viewChild<ElementRef<HTMLElement>>('properties');

  /**
   * People are picked several at a time, so this list stays open. It opens to
   * the left of the properties column instead of over it, which keeps Team,
   * Project and Client readable. Where the column is stacked (narrow screens)
   * there is no room beside it and the popover keeps its usual place.
   */
  placeBesideProperties(popover: Popover): void {
    const panel = popover.container as HTMLElement | null | undefined;
    const trigger = popover.target as HTMLElement | null | undefined;
    const column = this.properties()?.nativeElement.getBoundingClientRect();
    if (!panel || !trigger || !column || column.left < panel.offsetWidth + 2 * PICKER_GAP_PX) return;

    const top = trigger.getBoundingClientRect().top;
    const fitsBelow = top + ASSIGNEE_PICKER_MAX_PX + PICKER_GAP_PX <= window.innerHeight;
    panel.classList.add('detail-pop--beside');
    Object.assign(panel.style, {
      position: 'fixed',
      left: `${column.left - panel.offsetWidth - PICKER_GAP_PX}px`,
      top: fitsBelow ? `${top}px` : 'auto',
      bottom: fitsBelow ? 'auto' : `${PICKER_GAP_PX}px`,
    });
  }

  toggleAssignee(member: OrgMember): void {
    const current = this.ticket()?.assignees ?? [];
    const exists = current.some((assignee) => assignee.memberId === member.id);
    const nextAssignees = exists
      ? current.filter((assignee) => assignee.memberId !== member.id)
      : [
          ...current,
          { id: member.id, memberId: member.id, member: { id: member.id, user: member.user } },
        ];
    this.applyPatch(
      { assigneeIds: nextAssignees.map((assignee) => assignee.memberId) },
      { assignees: nextAssignees },
    );
  }

  isAssigneeSelected(memberId: string): boolean {
    return (this.ticket()?.assignees ?? []).some((assignee) => assignee.memberId === memberId);
  }

  toggleAllAssignees(): void {
    const ticket = this.ticket();
    if (!ticket) return;
    const filtered = this.filteredMembers();
    const current = ticket.assignees ?? [];
    const currentIds = new Set(current.map((a) => a.memberId));

    if (this.allFilteredAssigneesSelected()) {
      const filteredIds = new Set(filtered.map((m) => m.id));
      const next = current.filter((a) => !filteredIds.has(a.memberId));
      this.applyPatch({ assigneeIds: next.map((a) => a.memberId) }, { assignees: next });
    } else {
      const toAdd = filtered
        .filter((m) => !currentIds.has(m.id))
        .map((m) => ({ id: m.id, memberId: m.id, member: { id: m.id, user: m.user } }));
      const next = [...current, ...toAdd];
      this.applyPatch({ assigneeIds: next.map((a) => a.memberId) }, { assignees: next });
    }
  }

  // ─── Linked tickets (optimistic + PATCH via relatedTicketIds) ──
  link(target: Ticket): void {
    const current = this.ticket();
    if (!current || target.id === current.id) return;
    const existing = current.relatedTickets ?? [];
    if (existing.some((relation) => relation.id === target.id)) return; // already linked

    const next: TicketRelation[] = [
      ...existing,
      {
        id: target.id,
        ticketNumber: target.ticketNumber,
        title: target.title,
        ticketStatus: target.ticketStatus ?? null,
      },
    ];
    this.applyPatch({ relatedTicketIds: next.map((relation) => relation.id) }, { relatedTickets: next });
    this.linkSearch.set('');
  }

  unlink(target: TicketRelation): void {
    const current = this.ticket();
    if (!current) return;
    const next = (current.relatedTickets ?? []).filter((relation) => relation.id !== target.id);
    this.applyPatch({ relatedTicketIds: next.map((relation) => relation.id) }, { relatedTickets: next });
  }

  // ─── Title inline edit (optimistic + PATCH) ─────────────
  commitTitle(title: string): void {
    const previous = this.ticket();
    if (!previous) return;
    const next = title.replace(/\s+/g, ' ').trim();

    // Guard programmatic calls as well as the bounded inline editor.
    if (!next || title.length > TICKET_TITLE_MAX_LENGTH || next === previous.title) return;

    this.ticket.set({ ...previous, title: next });
    this.ticketsService
      .updateTicket(previous.id, { title: next })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {},
        error: (err: unknown) => {
          console.error('Error saving title:', err);
          this.ticket.set(previous);
          this.messageService.add({ severity: 'error', summary: 'Title not saved', detail: 'Try again.' });
        },
      });
  }

  // ─── Description autosave (WYSIWYG markdown) ────────────
  onDescriptionSave(markdown: string): void {
    if (markdown.length > TICKET_DESCRIPTION_MAX_LENGTH) return;
    const previous = this.ticket();
    if (!previous) return;
    const current = previous.description ?? '';
    if (markdown === current) return; // nothing changed

    // Optimistic; the editor keeps its own content so no re-sync is needed on success.
    this.ticket.set({ ...previous, description: markdown });
    this.ticketsService
      .updateTicket(previous.id, { description: markdown.trim() || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {},
        error: (err: unknown) => {
          console.error('Error saving description:', err);
          this.ticket.set(previous);
          this.messageService.add({ severity: 'error', summary: 'Description not saved', detail: 'Try again.' });
        },
      });
  }

  /** Upload handler for the description editor (paste / drop / attach). Arrow keeps `this`. */
  readonly uploadAttachment = (file: File) => this.attachmentsService.upload(file);
  /** Upload handler for files on a client reply. */
  readonly uploadReplyAttachment = (file: File) => this.attachmentsService.uploadItem(file);

  /** A rotated or revoked tracking link shows at once, without reloading the ticket. */
  onTrackingChanged(link: TrackingLinkState): void {
    this.ticket.update((ticket) => ticket && { ...ticket, ...link });
  }

  // ─── Helpers ────────────────────────────────────────────
  safeStatusColor(color?: string | null): string {
    return safeStatusColorUtil(color);
  }

  priorityDotClass(priority?: string | null): string {
    return `ds-dot ds-dot--${(priority ?? 'medium').toLowerCase()}`;
  }
}

/** The server moves a ticket's client along with its project. */
function savedClient(saved: Ticket): Partial<Ticket> {
  return { clientId: saved.clientId, client: saved.client };
}
