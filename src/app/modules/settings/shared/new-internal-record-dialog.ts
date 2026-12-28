import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';

import { pagedSearch } from '../../../shared/data/paged-search';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { trimmedRequired } from '../../tickets/utils/ticket-validation';
import { ClientOption } from '../customers/models/client.model';
import { ClientsService } from '../customers/services/clients.service';
import { ProjectAdminService } from '../projects/services/project-admin.service';
import { MatchText } from '../../../shared/ui/match-text/match-text';
import { PickerMessagePipe } from '../../../shared/pipes/picker-message';

/** Must match the server's NEW_RECORD_NAME_MAX_LENGTH. */
export const NEW_RECORD_NAME_MAX_LENGTH = 100;

export type InternalRecordKind = 'client' | 'project';

let nextDialogId = 0;

/**
 * Modal for creating an internal client or project (records the Apptivo sync
 * never touches). A project created from a client's page belongs to that
 * client: pass it as `client` and the field is shown read-only. Without it the
 * dialog asks for one. Enter in any field submits.
 */
@Component({
  selector: 'app-new-internal-record-dialog',
  imports: [
    MatchText,
    PickerMessagePipe,
    ReactiveFormsModule,
    ButtonModule,
    DialogModule,
    IconFieldModule,
    InputIconModule,
    InputTextModule,
    MessageModule,
    SelectModule,
  ],
  templateUrl: './new-internal-record-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewInternalRecordDialog {
  readonly kind = input<InternalRecordKind>('client');
  /** Fixed owner of a new project; the client field is read-only when set. */
  readonly client = input<ClientOption | null>(null);
  readonly visible = model(false);
  readonly saved = output<void>();

  private readonly clientsApi = inject(ClientsService);
  private readonly projectsApi = inject(ProjectAdminService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly uid = `new-record-${nextDialogId++}`;
  readonly ids = {
    form: `${this.uid}-form`,
    name: `${this.uid}-name`,
    nameHint: `${this.uid}-name-hint`,
    client: `${this.uid}-client`,
  };
  readonly maxLength = NEW_RECORD_NAME_MAX_LENGTH;
  readonly busy = signal(false);
  readonly error = signal('');

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [trimmedRequired, Validators.maxLength(NEW_RECORD_NAME_MAX_LENGTH)],
    }),
    clientId: new FormControl<string | null>(null),
  });
  private readonly nameValue = toSignal(this.form.controls.name.valueChanges, { initialValue: '' });
  readonly nameLength = computed(() => this.nameValue().trim().length);

  readonly heading = computed(() => (this.kind() === 'client' ? 'New client' : 'New project'));
  readonly submitLabel = computed(() => (this.kind() === 'client' ? 'Create client' : 'Create project'));
  readonly needsClientPick = computed(() => this.kind() === 'project' && !this.client());

  /** Server-side client search for the picker; only used when no client is fixed. */
  readonly clientSearch = pagedSearch<ClientOption>({
    fetch: (query) => this.clientsApi.options(query),
  });

  /** Fresh form each time the dialog opens. */
  onShow(): void {
    this.form.reset({ name: '', clientId: null });
    this.error.set('');
    if (this.needsClientPick()) this.clientSearch.open();
  }

  close(): void {
    if (this.busy()) return;
    this.visible.set(false);
  }

  nameInvalid(): boolean {
    const control = this.form.controls.name;
    return control.invalid && control.touched;
  }

  clientInvalid(): boolean {
    const control = this.form.controls.clientId;
    return this.needsClientPick() && control.touched && !control.value;
  }

  save(): void {
    if (this.busy()) return;
    const name = this.form.controls.name.value.trim();
    const clientId = this.client()?.id ?? this.form.controls.clientId.value;
    this.form.markAllAsTouched();
    const request = this.form.valid ? this.createRequest(name, clientId) : null;
    if (!request) return;

    this.busy.set(true);
    this.error.set('');
    request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.visible.set(false);
          this.saved.emit();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(apiErrorMessage(err, `Could not create this ${this.kind()}. Check your access and try again.`));
        },
      });
  }

  /** The create call, or null when a project has no client yet. */
  private createRequest(name: string, clientId: string | null): Observable<unknown> | null {
    if (this.kind() === 'client') return this.clientsApi.create(name);
    return clientId ? this.projectsApi.create(name, clientId) : null;
  }
}
