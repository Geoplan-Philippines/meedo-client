import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';

import { copyText } from '../../crm/shared/copy-text';
import {
  PublicTicketAttachment,
  PublicTicketingService,
  REQUESTER_EMAIL_MAX_LENGTH,
  REQUESTER_NAME_MAX_LENGTH,
  SubmitSupportTicketPayload,
  SubmitSupportTicketResponse,
  SupportLinkConfig,
  TICKET_TEXT_MAX_LENGTH,
  TICKET_TITLE_MAX_LENGTH,
} from '../services/public-ticketing.service';
import { isNotFound, publicErrorMessage } from '../shared/public-error';
import { PublicFileUploader } from '../shared/public-file-uploader';
import { PublicPortalHeader } from '../shared/public-portal-header';
import { MatchText } from '../../../shared/ui/match-text/match-text';

type PageState =
  | { status: 'loading' }
  | { status: 'inactive' }
  | { status: 'error'; message: string }
  | { status: 'ready'; config: SupportLinkConfig };

/** Long project lists get a search box. */
const PROJECT_FILTER_THRESHOLD = 8;
const COPIED_RESET_MS = 3000;

/** Required, not only whitespace, and within the server's limit. */
const requiredText = (maxLength: number): ValidatorFn[] => [
  Validators.required,
  Validators.pattern(/\S/),
  Validators.maxLength(maxLength),
];

/** The public form behind a client's support link. The token is never shown on the page. */
@Component({
  selector: 'app-support-intake',
  imports: [
    NgTemplateOutlet, ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, SelectModule, SkeletonModule, TextareaModule,
    MatchText, PublicFileUploader, PublicPortalHeader,
  ],
  templateUrl: './support-intake.html',
  styleUrls: ['../shared/public-page.css', './support-intake.css'],
  host: { class: 'ds-touch' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupportIntakePage {
  private readonly ticketing = inject(PublicTicketingService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';

  readonly nameMaxLength = REQUESTER_NAME_MAX_LENGTH;
  readonly emailMaxLength = REQUESTER_EMAIL_MAX_LENGTH;
  readonly titleMaxLength = TICKET_TITLE_MAX_LENGTH;
  readonly descriptionMaxLength = TICKET_TEXT_MAX_LENGTH;
  readonly projectFilterThreshold = PROJECT_FILTER_THRESHOLD;

  readonly form = new FormGroup({
    projectId: new FormControl<string | null>(null),
    categoryId: new FormControl<string | null>(null),
    requesterName: new FormControl('', { nonNullable: true, validators: requiredText(REQUESTER_NAME_MAX_LENGTH) }),
    requesterEmail: new FormControl('', {
      nonNullable: true,
      // Validators.email accepts "name@host"; the server also needs a domain ending.
      validators: [...requiredText(REQUESTER_EMAIL_MAX_LENGTH), Validators.email, Validators.pattern(/@[^@\s]+\.[^@\s.]+$/)],
    }),
    title: new FormControl('', { nonNullable: true, validators: requiredText(TICKET_TITLE_MAX_LENGTH) }),
    description: new FormControl('', { nonNullable: true, validators: requiredText(TICKET_TEXT_MAX_LENGTH) }),
    website: new FormControl('', { nonNullable: true }),
  });

  readonly state = signal<PageState>({ status: 'loading' });
  readonly attachments = signal<PublicTicketAttachment[]>([]);
  readonly isUploading = signal(false);
  readonly isSubmitting = signal(false);
  readonly submitError = signal('');
  readonly submitted = signal<(SubmitSupportTicketResponse & { requesterEmail: string }) | null>(null);
  readonly copyStatus = signal<'idle' | 'copied' | 'failed'>('idle');

  private readonly description = toSignal(this.form.controls.description.valueChanges, { initialValue: '' });
  readonly descriptionLength = computed(() => this.description().length);

  private readonly categoryId = toSignal(this.form.controls.categoryId.valueChanges, { initialValue: null });
  readonly categoryHint = computed(() => {
    const state = this.state();
    if (state.status !== 'ready') return null;
    return state.config.categories.find(({ id }) => id === this.categoryId())?.description ?? null;
  });
  /** The label names each option for screen readers, so it carries the work order too. */
  readonly projectOptions = computed(() => {
    const state = this.state();
    if (state.status !== 'ready') return [];
    return state.config.projects.map((project) => ({
      ...project,
      label: [...new Set([project.name, project.workOrderNumber])].filter(Boolean).join(' '),
    }));
  });

  /** Always a full URL, so it still works when pasted elsewhere. */
  readonly trackingUrl = computed(() => {
    const ticket = this.submitted();
    if (!ticket) return '';
    return /^https?:\/\//.test(ticket.trackingUrl)
      ? ticket.trackingUrl
      : `${window.location.origin}/track/${ticket.trackingToken}`;
  });

  readonly uploadFile = (file: File) => this.ticketing.uploadSupportAttachment(this.token, file);

  private readonly viewHeading = viewChild<ElementRef<HTMLElement>>('viewHeading');
  private copyTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.title.setTitle('Support request');
    this.destroyRef.onDestroy(() => clearTimeout(this.copyTimer));
    this.load();
  }

  load(): void {
    this.state.set({ status: 'loading' });
    this.ticketing.getSupportConfig(this.token).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (config) => {
        this.title.setTitle(`Support request | ${config.organization.name}`);
        if (config.projects.length === 1) this.form.controls.projectId.setValue(config.projects[0].id);
        this.state.set({ status: 'ready', config });
      },
      error: (error: unknown) => this.state.set(
        isNotFound(error)
          ? { status: 'inactive' }
          : { status: 'error', message: publicErrorMessage(error, 'The support form could not be loaded. Try again.') },
      ),
    });
  }

  showError(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  submit(): void {
    if (this.isSubmitting() || this.isUploading()) return;
    this.submitError.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>(':is(input, textarea).ng-invalid')?.focus();
      return;
    }

    const payload = this.toPayload();
    this.isSubmitting.set(true);
    this.ticketing.submitSupportTicket(this.token, payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ticket) => {
        this.isSubmitting.set(false);
        this.submitted.set({ ...ticket, requesterEmail: payload.requesterEmail });
        this.focusViewHeading();
      },
      error: (error: unknown) => {
        this.isSubmitting.set(false);
        this.submitError.set(publicErrorMessage(error, 'Your request could not be sent. Try again.'));
      },
    });
  }

  copyTrackingUrl(): void {
    void copyText(this.trackingUrl()).then((isCopied) => {
      clearTimeout(this.copyTimer);
      this.copyStatus.set(isCopied ? 'copied' : 'failed');
      if (isCopied) this.copyTimer = setTimeout(() => this.copyStatus.set('idle'), COPIED_RESET_MS);
    });
  }

  /** Keeps who is asking and the project; only the request itself starts over. */
  submitAnother(): void {
    const { requesterName, requesterEmail, projectId } = this.form.getRawValue();
    this.form.reset({ requesterName, requesterEmail, projectId });
    this.attachments.set([]);
    this.copyStatus.set('idle');
    this.submitted.set(null);
    this.focusViewHeading();
  }

  private toPayload(): SubmitSupportTicketPayload {
    const { projectId, categoryId, requesterName, requesterEmail, title, description, website } = this.form.getRawValue();
    const state = this.state();
    const isLocked = state.status === 'ready' && state.config.lockedProject !== null;
    const attachments = this.attachments();
    return {
      requesterName: requesterName.trim(),
      requesterEmail: requesterEmail.trim(),
      title: title.trim(),
      description: description.trim(),
      ...(projectId && !isLocked && { projectId }),
      ...(categoryId && { categoryId }),
      ...(attachments.length && { attachments }),
      website,
    };
  }

  /** The form and its confirmation replace each other, so move focus to the new one. */
  private focusViewHeading(): void {
    afterNextRender(() => this.viewHeading()?.nativeElement.focus(), { injector: this.injector });
  }
}
