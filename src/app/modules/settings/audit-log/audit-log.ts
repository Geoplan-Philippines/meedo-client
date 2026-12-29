import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, switchMap } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DrawerModule } from 'primeng/drawer';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';

import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ListPaginator } from '../../../shared/ui/list-paginator/list-paginator';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { pagedList } from '../../../shared/data/paged-list';
import { injectListState } from '../../../shared/data/url-list-state';
import { MemberDirectoryService, OrgMember } from '../../../core/members/member-directory.service';
import { Team } from '../teams/models/teams.model';
import { TeamsService, TEAM_OPTIONS_QUERY } from '../teams/services/teams.service';
import {
  AuditAction,
  AuditLogEntry,
  AuditModule,
  MODULE_LABELS,
  MODULE_OPTIONS,
  ACTION_LABELS,
  ACTIONS_BY_MODULE,
  ALL_ACTIONS,
  AuditLogListQuery,
} from './models/audit-log.model';
import { AuditLogService } from './services/audit-log.service';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { MatchText } from '../../../shared/ui/match-text/match-text';

const NO_DEPARTMENT = 'NO_DEPARTMENT';

type AuditLogFilterDefaults = {
  module: string | null;
  action: string | null;
  teamId: string | null;
  employeeId: string | null;
  from: string | null;
  to: string | null;
};

const FILTER_DEFAULTS: AuditLogFilterDefaults = {
  module: null,
  action: null,
  teamId: null,
  employeeId: null,
  from: null,
  to: null,
};

@Component({
  selector: 'app-audit-log',
  imports: [
    MatchText,
    RouterLink,
    FormsModule,
    DatePipe,
    PageLayout,
    ListPaginator,
    EmptyState,
    TableModule,
    SkeletonModule,
    ButtonModule,
    SelectModule,
    DrawerModule,
    DatePickerModule,
    ToastModule,
  ],
  providers: [MessageService],
  templateUrl: './audit-log.html',
  styleUrl: './audit-log.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditLog implements OnInit {
  private readonly service = inject(AuditLogService);
  private readonly directory = inject(MemberDirectoryService);
  private readonly teamsService = inject(TeamsService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly list = injectListState<AuditLogFilterDefaults>({
    filters: FILTER_DEFAULTS,
    pageSize: 25,
  });

  readonly entries = pagedList({
    params: () => this.list.query() as AuditLogListQuery,
    load: (q) => this.service.list(q),
    refreshOn: ['audit-log'],
  });

  readonly personMembers = signal<OrgMember[]>([]);
  readonly teams = signal<Team[]>([]);
  readonly selectedPerson = signal<OrgMember | null>(null);
  private readonly personSearch$ = new Subject<string>();
  readonly isExporting = signal(false);
  readonly panelVisible = signal(false);
  readonly selectedEntry = signal<AuditLogEntry | null>(null);

  readonly MODULE_OPTIONS = MODULE_OPTIONS;

  readonly actionOptions = computed(() => {
    const mod = this.list.filters().module as AuditModule | null;
    const actions = mod ? (ACTIONS_BY_MODULE[mod] ?? ALL_ACTIONS) : ALL_ACTIONS;
    return actions.map((a) => ({ label: ACTION_LABELS[a as AuditAction], value: a }));
  });

  getModuleLabel(module: AuditModule): string {
    return MODULE_LABELS[module];
  }

  getActionLabel(action: AuditAction): string {
    return ACTION_LABELS[action];
  }

  readonly personOptions = computed(() =>
    this.personMembers().map((m) => ({ label: m.displayName, value: m.userId })),
  );

  /** All departments + "No department"; limited to the selected person's departments when a person is selected. */
  readonly availableTeamOptions = computed(() => {
    const all = [
      ...this.teams().map((t) => ({ label: t.name, value: t.id })),
      { label: 'No department', value: NO_DEPARTMENT },
    ];
    const person = this.selectedPerson();
    if (!person) return all;
    const personTeams = person.teams ?? [];
    if (personTeams.length === 0) return [{ label: 'No department', value: NO_DEPARTMENT }];
    const ids = new Set(personTeams.map((t) => t.id));
    return all.filter((opt) => ids.has(opt.value));
  });

  readonly fromDate = computed((): Date | null => {
    const v = this.list.filters().from;
    return v ? new Date(v + 'T00:00:00') : null;
  });

  readonly toDate = computed((): Date | null => {
    const v = this.list.filters().to;
    return v ? new Date(v + 'T00:00:00') : null;
  });

  /** True when any filter deviates from the page's default state. */
  readonly hasActiveFilters = computed(() => {
    const f = this.list.filters();
    return !!(f.module || f.action || f.teamId || f.employeeId || f.from || f.to);
  });

  readonly selectedEntryChanges = computed(() => {
    const changes = this.selectedEntry()?.changes;
    if (!changes) return [];
    return Object.entries(changes).map(([field, diff]) => {
      const d = diff as { from: unknown; to: unknown };
      const from = d.from != null && d.from !== '' ? String(d.from) : null;
      const to = d.to != null && d.to !== '' ? String(d.to) : null;
      const kind = from == null ? 'added' as const : to == null ? 'removed' as const : 'changed' as const;
      return { field: field.replace(/_/g, ' '), from: from ?? '—', to: to ?? '—', kind };
    });
  });

  constructor() {
    this.list.clampToTotal(this.entries);
  }

  ngOnInit(): void {
    this.personSearch$
      .pipe(debounceTime(250), switchMap((s) => this.loadMembers(s)), takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => this.personMembers.set(res.data));
    this.personSearch$.next('');

    this.teamsService
      .list(TEAM_OPTIONS_QUERY)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (res) => this.teams.set(res.data) });
  }

  onModuleChange(value: string | null): void {
    this.list.setFilters({ module: value, action: null } as Partial<AuditLogFilterDefaults>);
  }

  onActionChange(value: string | null): void {
    this.list.setFilter('action', value);
  }

  onTeamChange(teamId: string | null): void {
    const person = this.selectedPerson();
    if (person && teamId) {
      const personTeams = person.teams ?? [];
      const inDept = teamId === NO_DEPARTMENT
        ? personTeams.length === 0
        : personTeams.some((t) => t.id === teamId);
      if (!inDept) {
        this.selectedPerson.set(null);
        this.list.setFilters({ teamId, employeeId: null } as Partial<AuditLogFilterDefaults>);
        return;
      }
    }
    this.list.setFilter('teamId', teamId);
  }

  onPersonChange(userId: string | null): void {
    if (!userId) {
      this.selectedPerson.set(null);
      this.list.setFilter('employeeId', null);
      return;
    }
    const member = this.personMembers().find((m) => m.userId === userId) ?? null;
    this.selectedPerson.set(member);
    if (member) {
      const teams = member.teams ?? [];
      const deptId = teams[0]?.id ?? NO_DEPARTMENT;
      this.list.setFilters({ employeeId: userId, teamId: deptId } as Partial<AuditLogFilterDefaults>);
    } else {
      this.list.setFilter('employeeId', userId);
    }
  }

  onFromChange(date: Date | null): void {
    this.list.setFilter('from', date ? this.formatDate(date) : null);
  }

  onToChange(date: Date | null): void {
    this.list.setFilter('to', date ? this.formatDate(date) : null);
  }

  clearFilters(): void {
    this.selectedPerson.set(null);
    this.list.setFilters({
      module: null,
      action: null,
      teamId: null,
      employeeId: null,
      from: null,
      to: null,
    } as AuditLogFilterDefaults);
  }

  openPanel(entry: AuditLogEntry): void {
    this.selectedEntry.set(entry);
    this.panelVisible.set(true);
  }

  exportLog(): void {
    if (this.isExporting()) return;
    this.isExporting.set(true);
    this.service
      .export(this.list.filters(), this.buildExportFilename())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.isExporting.set(false),
        error: (err: unknown) => {
          this.isExporting.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Export failed',
            detail: apiErrorMessage(err, 'Failed to export the audit log. Please try again.'),
          });
        },
      });
  }

  reloadEntries(): void {
    this.entries.reload();
  }

  deptNames(entry: AuditLogEntry): string {
    return entry.departments.map((d) => d.name).join(', ');
  }

  onPersonFilter(e: { filter: string }): void {
    this.personSearch$.next(e.filter ?? '');
  }

  onPersonShow(): void {
    this.personSearch$.next('');
  }

  private loadMembers(search: string) {
    return this.directory.list({
      page: 1,
      limit: 50,
      sortField: 'name',
      sortOrder: 'asc',
      ...(search ? { search } : {}),
    });
  }

  private formatDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private buildExportFilename(): string {
    const { module, from, to } = this.list.filters();
    const person = this.selectedPerson();
    const prefix = module?.toLowerCase() ?? 'audit-log';
    const personPart = person ? this.formatPersonSegment(person.displayName) : null;
    const datePart = from && to ? `${from}-${to}` : from ? `from-${from}` : to ? `to-${to}` : this.formatDate(new Date());
    return [prefix, ...(personPart ? [personPart] : []), datePart].join('-') + '.xlsx';
  }

  private formatPersonSegment(displayName: string): string {
    const clean = displayName
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z\s]/g, '')
      .trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'unknown';
    if (parts.length === 1) return parts[0].toLowerCase();
    const surname = parts[parts.length - 1].toLowerCase();
    const initials = parts.slice(0, -1).map((p) => p[0].toLowerCase()).join('');
    return `${surname}-${initials}`;
  }
}
