import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';

import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { TicketCategory } from '../models/ticket-categories.model';
import { TicketCategoriesService } from '../services/ticket-categories.service';
import { TicketCategoryStore } from '../services/ticket-category-store';
import { TITLE_PREFIX_MAX_LENGTH, TITLE_PREFIX_PATTERN, suggestTitlePrefix } from '../utils/ticket-title-prefix';

export const CATEGORY_NAME_MAX_LENGTH = 100;
export const CATEGORY_DESCRIPTION_MAX_LENGTH = 255;
const HTTP_CONFLICT = 409;
const HTTP_FORBIDDEN = 403;

function titlePrefixFormat(control: AbstractControl<string>): ValidationErrors | null {
  return !control.value || TITLE_PREFIX_PATTERN.test(control.value) ? null : { titlePrefix: true };
}

/** Keeps what a prefix may hold: uppercase letters and digits. Brackets, spaces and the rest are dropped as typed. */
export function cleanPrefixInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, TITLE_PREFIX_MAX_LENGTH);
}

/**
 * Create or edit one ticket category, including its title prefix. Used by the
 * category settings screen and by the category pickers on tickets. A saved
 * category goes into the shared category store right away; other tabs and
 * users get it from the websocket.
 */
@Component({
  selector: 'app-ticket-category-dialog',
  imports: [ReactiveFormsModule, ButtonModule, DialogModule, InputTextModule, MessageModule, TextareaModule],
  templateUrl: './ticket-category-dialog.html',
  styleUrl: './ticket-category-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketCategoryDialog {
  private readonly service = inject(TicketCategoriesService);
  private readonly store = inject(TicketCategoryStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = input(false);
  /** The category to edit; null creates one. */
  readonly category = input<TicketCategory | null>(null);
  /** Starting name when creating, e.g. what was typed in a picker search. */
  readonly initialName = input('');

  readonly saved = output<TicketCategory>();
  readonly closed = output<void>();

  readonly nameMaxLength = CATEGORY_NAME_MAX_LENGTH;
  readonly descriptionMaxLength = CATEGORY_DESCRIPTION_MAX_LENGTH;
  readonly prefixMaxLength = TITLE_PREFIX_MAX_LENGTH;

  readonly isSaving = signal(false);
  /** A failure that isn't about one field. */
  readonly error = signal<string | null>(null);
  readonly nameError = signal<string | null>(null);
  readonly prefixError = signal<string | null>(null);
  /** On create the prefix follows the name until the user types their own. */
  private readonly prefixTouchedByUser = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(CATEGORY_NAME_MAX_LENGTH)] }),
    titlePrefix: new FormControl('', { nonNullable: true, validators: [titlePrefixFormat] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(CATEGORY_DESCRIPTION_MAX_LENGTH)] }),
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  readonly isEdit = computed(() => this.category() !== null);
  readonly suggestion = computed(() => suggestTitlePrefix(this.value().name ?? ''));
  readonly prefix = computed(() => this.value().titlePrefix ?? '');
  /** Offer the suggestion when it differs from what the field holds. */
  readonly showSuggestion = computed(() => !!this.suggestion() && this.suggestion() !== this.prefix());
  readonly nameLength = computed(() => this.value().name?.length ?? 0);
  readonly descriptionLength = computed(() => this.value().description?.length ?? 0);

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      const category = this.category();
      const initialName = this.initialName();
      untracked(() => this.open(category, initialName));
    });

    this.form.controls.name.valueChanges.pipe(takeUntilDestroyed()).subscribe((name) => {
      this.nameError.set(null);
      if (!this.isEdit() && !this.prefixTouchedByUser()) {
        this.form.controls.titlePrefix.setValue(suggestTitlePrefix(name));
      }
    });
  }

  private open(category: TicketCategory | null, initialName: string): void {
    this.isSaving.set(false);
    this.error.set(null);
    this.nameError.set(null);
    this.prefixError.set(null);
    this.prefixTouchedByUser.set(category !== null);
    const name = category?.name ?? initialName.trim().slice(0, CATEGORY_NAME_MAX_LENGTH);
    this.form.reset({
      name,
      titlePrefix: category ? category.titlePrefix ?? '' : suggestTitlePrefix(name),
      description: category?.description ?? '',
    });
  }

  onPrefixInput(event: Event): void {
    const field = event.target as HTMLInputElement;
    const cleaned = cleanPrefixInput(field.value);
    if (field.value !== cleaned) field.value = cleaned;
    this.prefixTouchedByUser.set(true);
    this.prefixError.set(null);
    this.form.controls.titlePrefix.setValue(cleaned);
  }

  useSuggestion(): void {
    this.prefixTouchedByUser.set(true);
    this.prefixError.set(null);
    this.form.controls.titlePrefix.setValue(this.suggestion());
    this.form.controls.titlePrefix.markAsDirty();
  }

  close(): void {
    if (this.isSaving()) return;
    this.closed.emit();
  }

  save(): void {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const payload = {
      name: value.name.trim(),
      description: value.description.trim(),
      titlePrefix: value.titlePrefix || null,
    };
    if (!payload.name) {
      this.form.controls.name.setErrors({ required: true });
      this.form.controls.name.markAsTouched();
      return;
    }
    const editing = this.category();
    this.isSaving.set(true);
    this.error.set(null);
    (editing ? this.service.update(editing.id, payload) : this.service.create(payload))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (category) => {
          this.isSaving.set(false);
          this.store.upsert(category);
          this.saved.emit(category);
        },
        error: (err: unknown) => {
          this.isSaving.set(false);
          this.showError(err, editing ? 'Couldn\'t save the category. Try again.' : 'Couldn\'t create the category. Try again.');
        },
      });
  }

  /** Puts a name or prefix conflict next to its field; anything else above the form. */
  private showError(err: unknown, fallback: string): void {
    const status = err instanceof HttpErrorResponse ? err.status : 0;
    if (status === HTTP_FORBIDDEN) {
      this.error.set('Only organization owners and admins can manage categories.');
      return;
    }
    const message = apiErrorMessage(err, fallback);
    if (status === HTTP_CONFLICT && /prefix/i.test(message)) this.prefixError.set(message);
    else if (status === HTTP_CONFLICT) this.nameError.set(message);
    else this.error.set(message);
  }
}
