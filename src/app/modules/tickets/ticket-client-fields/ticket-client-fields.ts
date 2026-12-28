import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';

import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { pagedSearch } from '../../../shared/data/paged-search';
import { ClientOption } from '../../settings/customers/models/client.model';
import { ClientsService } from '../../settings/customers/services/clients.service';
import { Project } from '../models/projects.model';
import { ClientTicketPayload } from '../models/ticket.model';
import { REQUESTER_EMAIL_MAX_LENGTH, REQUESTER_NAME_MAX_LENGTH } from '../tickets.constants';
import { trimmedRequired } from '../utils/ticket-validation';
import { MatchText } from '../../../shared/ui/match-text/match-text';
import { PickerMessagePipe } from '../../../shared/pipes/picker-message';

/** Validators.email accepts "name@host"; the server also needs a domain ending. */
const EMAIL_DOMAIN_ENDING = /@[^@\s]+\.[^@\s.]+\s*$/;

/**
 * The "Client-facing ticket" switch of the new-ticket dialog, and who the
 * ticket is for. The client comes from the chosen project when it has one;
 * otherwise it is picked here. Nothing loads until the switch is on.
 */
@Component({
  selector: 'app-ticket-client-fields',
  imports: [MatchText, PickerMessagePipe, FormsModule, ReactiveFormsModule, ToggleSwitchModule, InputTextModule, CheckboxModule, SelectModule],
  templateUrl: './ticket-client-fields.html',
  styleUrl: './ticket-client-fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketClientFields {
  private readonly clientsApi = inject(ClientsService);

  /** The project chosen in the dialog. */
  readonly project = input<Project | null>(null);

  readonly enabled = signal(false);
  readonly pickedClient = signal<ClientOption | null>(null);
  readonly showErrors = signal(false);

  /** Loaded only when the user opens the client dropdown. */
  readonly clients = pagedSearch<ClientOption>({
    fetch: (query) => this.clientsApi.options({ ...query, includeArchived: false }),
  });

  readonly clientOptions = computed(() => {
    const items = this.clients.items();
    const picked = this.pickedClient();
    return picked && !items.some((item) => item.id === picked.id) ? [picked, ...items] : items;
  });

  readonly nameMaxLength = REQUESTER_NAME_MAX_LENGTH;
  readonly emailMaxLength = REQUESTER_EMAIL_MAX_LENGTH;

  readonly form = new FormGroup({
    requesterName: new FormControl('', {
      nonNullable: true,
      validators: [trimmedRequired, Validators.maxLength(REQUESTER_NAME_MAX_LENGTH)],
    }),
    requesterEmail: new FormControl('', {
      nonNullable: true,
      validators: [trimmedRequired, Validators.maxLength(REQUESTER_EMAIL_MAX_LENGTH), Validators.email, Validators.pattern(EMAIL_DOMAIN_ENDING)],
    }),
    sendTrackingEmail: new FormControl(true, { nonNullable: true }),
  });
  private readonly formValue = toSignal(this.form.valueChanges);

  /** The project decides the client, so it can't be changed here. */
  readonly projectClient = computed(() => {
    const project = this.project();
    return project?.clientId ? { id: project.clientId, name: project.client?.name || project.clientName } : null;
  });
  readonly clientId = computed(() => this.projectClient()?.id ?? this.pickedClient()?.id ?? null);

  /** True while the switch is off, or once every required field is filled in. */
  readonly isValid = computed(() => {
    this.formValue();
    return !this.enabled() || (this.form.valid && !!this.clientId());
  });

  /** What to add to the create request; null while the switch is off. */
  payload(): ClientTicketPayload | null {
    if (!this.enabled()) return null;
    const { requesterName, requesterEmail, sendTrackingEmail } = this.form.getRawValue();
    return {
      source: 'EXTERNAL',
      clientId: this.clientId() ?? undefined,
      requesterName: requesterName.trim(),
      requesterEmail: requesterEmail.trim(),
      sendTrackingEmail,
    };
  }

  revealErrors(): void {
    if (!this.enabled()) return;
    this.form.markAllAsTouched();
    this.showErrors.set(true);
  }

  reset(): void {
    this.enabled.set(false);
    this.pickedClient.set(null);
    this.showErrors.set(false);
    this.clients.reset();
    this.form.reset();
  }

  protected chooseClient(id: string | null): void {
    if (!id) {
      this.pickedClient.set(null);
      return;
    }
    this.pickedClient.set(this.clientOptions().find((item) => item.id === id) ?? null);
  }

  protected hasError(name: 'requesterName' | 'requesterEmail'): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.showErrors());
  }
}
