import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { pagedSearch } from '../../../../shared/data/paged-search';
import { apiErrorMessage } from '../../../../shared/utils/api-error.utils';
import { ProjectRecord } from '../../../settings/projects/models/project-admin.model';
import { ProjectAdminService } from '../../../settings/projects/services/project-admin.service';
import { Team } from '../../../settings/teams/models/teams.model';
import { TeamsService } from '../../../settings/teams/services/teams.service';
import { trimmedRequired } from '../../../tickets/utils/ticket-validation';
import {
  INTAKE_LABEL_MAX_LENGTH,
  IntakeLink,
  MAX_INTAKE_EMAIL_DOMAINS,
  UpdateIntakeLinkPayload,
  isEmailDomain,
  parseEmailDomains,
} from '../models/intake-link.model';
import { IntakeLinksService } from '../services/intake-links.service';
import { MatchText } from '../../../../shared/ui/match-text/match-text';
import { PickerMessagePipe } from '../../../../shared/pipes/picker-message';

interface Option {
  id: string;
  name: string;
}

/**
 * Creates or edits an intake link. Inside a project (`projectId` set) the link
 * is locked to it and no project is asked for. Projects and teams load when
 * the dialog opens.
 */
@Component({
  selector: 'app-intake-link-form-dialog',
  imports: [MatchText, PickerMessagePipe, ReactiveFormsModule, DialogModule, ButtonModule, InputTextModule, SelectModule, TextareaModule, ToggleSwitchModule],
  templateUrl: './intake-link-form-dialog.html',
  styleUrl: './intake-link-form-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IntakeLinkFormDialog {
  private readonly links = inject(IntakeLinksService);
  private readonly projectAdmin = inject(ProjectAdminService);
  private readonly teamsService = inject(TeamsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = model(false);
  readonly clientId = input.required<string>();
  readonly projectId = input<string | null>(null);
  /** The link being edited; null creates a new one. */
  readonly link = input<IntakeLink | null>(null);
  readonly saved = output<IntakeLink>();

  readonly labelMaxLength = INTAKE_LABEL_MAX_LENGTH;
  readonly isSaving = signal(false);
  readonly saveError = signal<string | null>(null);

  readonly form = new FormGroup({
    label: new FormControl('', { nonNullable: true, validators: [trimmedRequired, Validators.maxLength(INTAKE_LABEL_MAX_LENGTH)] }),
    projectId: new FormControl<string | null>(null),
    defaultTeamId: new FormControl<string | null>(null),
    domains: new FormControl('', { nonNullable: true, validators: [emailDomains] }),
    isEnabled: new FormControl(true, { nonNullable: true }),
  });

  /** The server refuses archived and closed projects, so they are not offered. */
  readonly projects = pagedSearch<ProjectRecord>({
    fetch: (query) =>
      this.projectAdmin.list({
        ...query,
        sortField: 'reportedDate',
        sortOrder: 'desc',
        status: null,
        teamId: null,
        clientId: this.clientId(),
        unassigned: false,
        includeArchived: false,
        includeClosed: false,
      }),
  });
  readonly teams = pagedSearch<Team>({
    fetch: (query) => this.teamsService.list({ ...query, sortField: 'name', sortOrder: 'asc' }),
  });

  /** The current picks, kept so their names survive a new search. */
  private readonly chosenProject = signal<Option | null>(null);
  private readonly chosenTeam = signal<Option | null>(null);
  readonly projectOptions = computed(() => withChosen(this.projects.items(), this.chosenProject()));
  readonly teamOptions = computed(() => withChosen(this.teams.items(), this.chosenTeam()));

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.start());
    });
  }

  chooseProject(id: string | null): void {
    this.chosenProject.set(this.projectOptions().find((project) => project.id === id) ?? null);
  }

  chooseTeam(id: string | null): void {
    this.chosenTeam.set(this.teamOptions().find((team) => team.id === id) ?? null);
  }

  showError(name: 'label' | 'domains'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  /** What is wrong with the domains, naming the first one that isn't valid. */
  domainsError(): string {
    const errors = this.form.controls.domains.errors;
    if (errors?.['tooMany']) return `You can list up to ${MAX_INTAKE_EMAIL_DOMAINS} domains.`;
    return `"${errors?.['emailDomain'] ?? ''}" is not a domain. Use the part after the @, like meralco.com.ph.`;
  }

  close(): void {
    if (!this.isSaving()) this.visible.set(false);
  }

  /** Stops here, so Escape doesn't also close the drawer this dialog may sit on. */
  onEscape(event: Event): void {
    event.stopPropagation();
    if (!event.defaultPrevented) this.close();
  }

  submit(): void {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { label, projectId, defaultTeamId, domains, isEnabled } = this.form.getRawValue();
    const fields = { label: label.trim(), defaultTeamId, isEnabled, allowedEmailDomains: parseEmailDomains(domains) };
    const lockedProjectId = this.projectId();
    const link = this.link();
    // Editing from a project never moves the link, so its project is left out.
    const update: UpdateIntakeLinkPayload = lockedProjectId ? fields : { ...fields, projectId };
    const request = link
      ? this.links.update(this.clientId(), link.id, update)
      : this.links.create(this.clientId(), { ...fields, projectId: lockedProjectId ?? projectId });

    this.isSaving.set(true);
    this.saveError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isSaving.set(false))).subscribe({
      next: (saved) => {
        this.visible.set(false);
        this.saved.emit(saved);
      },
      error: (error: unknown) => this.saveError.set(apiErrorMessage(error, 'The link was not saved. Try again.')),
    });
  }

  private start(): void {
    const link = this.link();
    this.saveError.set(null);
    this.chosenProject.set(link?.project ?? null);
    this.chosenTeam.set(link?.defaultTeam ?? null);
    this.form.reset({
      label: link?.label ?? '',
      projectId: link?.projectId ?? null,
      defaultTeamId: link?.defaultTeamId ?? null,
      domains: link?.allowedEmailDomains.join('\n') ?? '',
      isEnabled: link?.isEnabled ?? true,
    });
    this.teams.open();
    if (!this.projectId()) {
      // Another client may have been open before, so start the list over.
      this.projects.reset();
      this.projects.open();
    }
  }
}

function withChosen(items: readonly Option[], chosen: Option | null): Option[] {
  const options = items.map(({ id, name }) => ({ id, name }));
  return chosen && !options.some((option) => option.id === chosen.id) ? [{ id: chosen.id, name: chosen.name }, ...options] : options;
}

function emailDomains(control: AbstractControl<string>): ValidationErrors | null {
  const domains = parseEmailDomains(control.value);
  const invalid = domains.find((domain) => !isEmailDomain(domain));
  if (invalid) return { emailDomain: invalid };
  return domains.length > MAX_INTAKE_EMAIL_DOMAINS ? { tooMany: true } : null;
}
