import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, finalize, switchMap } from 'rxjs/operators';
import { TextareaModule } from 'primeng/textarea';

import { getAvatarClass } from '../../../shared/utils/avatar.utils';
import { MentionCandidate } from '../models/ticket-comment.model';
import { CommentsService } from '../services/comments.service';
import { MAX_MENTIONS_PER_COMMENT } from '../utils/comment-mentions';
import { initialsFrom } from '../utils/ticket.utils';
import {
  MentionRange,
  activeMentionQuery,
  insertMention,
  parseMentionMarkup,
  reconcileMentionRanges,
  removeMention,
  toMentionMarkup,
} from '../utils/mention-editing';

const SEARCH_DEBOUNCE_MS = 150;
/** Room the list needs below the box before it opens above instead. */
const PANEL_SPACE_PX = 260;
let nextId = 0;

/**
 * Comment box with @ mentions. Typing @ lists the people who can open the
 * ticket, filtered as you type; arrows move, Enter or Tab picks, Esc closes.
 * The box shows `@Name`; the form value is the stored markup with
 * `@[Name](userId)` tokens. Backspace at the end of a mention removes it whole.
 * With `mentionsEnabled` off, @ is plain text.
 */
@Component({
  selector: 'app-mention-textarea',
  imports: [TextareaModule],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MentionTextarea), multi: true }],
  templateUrl: './mention-textarea.html',
  styleUrl: './mention-textarea.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MentionTextarea implements ControlValueAccessor, AfterViewInit {
  private readonly comments = inject(CommentsService);

  readonly ticketId = input.required<string>();
  readonly inputId = input<string | null>(null);
  readonly placeholder = input('');
  readonly ariaLabel = input('');
  readonly describedBy = input<string | null>(null);
  readonly invalid = input(false);
  readonly rows = input(1);
  /** Native limit on the shown text; the form control validates the stored markup. */
  readonly maxLength = input<number | null>(null);
  readonly mentionsEnabled = input(true);
  /** Off: Enter adds a line and Ctrl or Cmd + Enter submits, for messages that can't be taken back. */
  readonly submitOnEnter = input(true);

  /** Enter (without Shift) while the list is closed; see `submitOnEnter`. */
  readonly submitted = output<void>();
  /** Esc while the list is closed. */
  readonly escaped = output<void>();

  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  readonly listId = `mention-list-${nextId++}`;
  readonly disabled = signal(false);
  readonly open = signal(false);
  readonly candidates = signal<MentionCandidate[]>([]);
  readonly activeIndex = signal(0);
  readonly searching = signal(false);
  readonly failed = signal(false);
  readonly placement = signal<'above' | 'below'>('below');
  readonly query = signal('');
  readonly atLimit = signal(false);
  readonly activeOptionId = computed(() =>
    this.open() && this.candidates().length && !this.atLimit() ? this.optionId(this.activeIndex()) : null,
  );
  /** Read out by screen readers as the list changes. */
  readonly announcement = computed(() => {
    if (!this.open() || this.searching()) return '';
    if (this.atLimit()) return `You can mention up to ${MAX_MENTIONS_PER_COMMENT} people.`;
    const count = this.candidates().length;
    return count ? `${count} ${count === 1 ? 'person' : 'people'} found. Use the arrow keys to choose.` : 'No one found.';
  });
  readonly maxMentions = MAX_MENTIONS_PER_COMMENT;

  private text = '';
  private ranges: MentionRange[] = [];
  private viewReady = false;
  private trigger: { start: number; query: string } | null = null;
  /** The @ the user closed with Esc; it stays closed until they type another. */
  private dismissedAt: number | null = null;
  private readonly searches = new Subject<{ ticketId: string; query: string }>();
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  constructor() {
    this.searches
      .pipe(
        debounceTime(SEARCH_DEBOUNCE_MS),
        switchMap(({ ticketId, query }) => {
          this.searching.set(true);
          this.failed.set(false);
          return this.comments.mentionCandidates(ticketId, query).pipe(
            catchError((error: unknown) => {
              console.warn('Could not load people to mention.', error);
              this.failed.set(true);
              return of<MentionCandidate[]>([]);
            }),
            finalize(() => this.searching.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((people) => {
        this.candidates.set(people);
        this.activeIndex.set(0);
      });

    // Another ticket means another set of people.
    effect(() => {
      this.ticketId();
      untracked(() => {
        this.candidates.set([]);
        this.close();
      });
    });

    effect(() => {
      if (!this.mentionsEnabled()) untracked(() => this.close());
    });
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.render(null);
  }

  // ─── ControlValueAccessor ───────────────────────────────
  writeValue(value: string | null): void {
    const parsed = parseMentionMarkup(value ?? '');
    this.text = parsed.text;
    this.ranges = parsed.ranges;
    this.dismissedAt = null;
    this.close();
    if (this.viewReady) this.render(null);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  focus(): void {
    this.field().nativeElement.focus();
  }

  // ─── Events ─────────────────────────────────────────────
  onInput(): void {
    const next = this.field().nativeElement.value;
    this.ranges = reconcileMentionRanges(this.text, next, this.ranges);
    this.text = next;
    this.resize();
    this.emit();
    this.updateTrigger();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (this.open() && this.handleListKey(event)) return;
    if ((event.key === 'Backspace' || event.key === 'Delete') && this.removeWholeMention(event.key)) {
      event.preventDefault();
      return;
    }
    if (event.key === 'Enter' && (this.submitOnEnter() ? !event.shiftKey : event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.submitted.emit();
    } else if (event.key === 'Escape') {
      this.escaped.emit();
    }
  }

  onBlur(): void {
    this.close();
    this.onTouched();
  }

  /** Re-checks for an @ search where the caret now is. */
  updateTrigger(): void {
    if (!this.mentionsEnabled()) {
      this.close();
      return;
    }
    const element = this.field().nativeElement;
    const caret = element.selectionStart ?? 0;
    const found = element.selectionStart === element.selectionEnd ? activeMentionQuery(this.text, caret, this.ranges) : null;
    if (!found || found.start === this.dismissedAt) {
      if (!found) this.dismissedAt = null;
      this.close();
      return;
    }
    this.trigger = found;
    this.query.set(found.query);
    this.atLimit.set(this.ranges.length >= MAX_MENTIONS_PER_COMMENT);
    if (!this.open()) {
      this.placement.set(this.spaceBelow() < PANEL_SPACE_PX && this.spaceAbove() > this.spaceBelow() ? 'above' : 'below');
      this.open.set(true);
    }
    if (!this.atLimit()) this.searches.next({ ticketId: this.ticketId(), query: found.query });
  }

  choose(person: MentionCandidate): void {
    const trigger = this.trigger;
    if (!trigger || this.atLimit()) return;
    const element = this.field().nativeElement;
    const result = insertMention({ text: this.text, ranges: this.ranges }, trigger.start, element.selectionStart ?? trigger.start + trigger.query.length + 1, {
      userId: person.userId,
      label: this.displayName(person),
    });
    this.text = result.text;
    this.ranges = result.ranges;
    this.close();
    this.render(result.caret);
    this.emit();
    element.focus();
  }

  displayName(person: MentionCandidate): string {
    return person.name?.trim() || person.email;
  }

  avatarClass(person: MentionCandidate): string {
    return `mention-avatar ${getAvatarClass(this.displayName(person))}`;
  }

  initials(person: MentionCandidate): string {
    return initialsFrom(this.displayName(person));
  }

  optionId(index: number): string {
    return `${this.listId}-option-${index}`;
  }

  // ─── Internals ──────────────────────────────────────────
  /** Arrow, Enter, Tab and Esc drive the open list; returns true when the key was used. */
  private handleListKey(event: KeyboardEvent): boolean {
    const people = this.atLimit() ? [] : this.candidates();
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!people.length) return false;
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        this.activeIndex.update((index) => (index + step + people.length) % people.length);
        document.getElementById(this.optionId(this.activeIndex()))?.scrollIntoView({ block: 'nearest' });
        return true;
      }
      case 'Enter':
      case 'Tab':
        if (!people.length || event.shiftKey) return false;
        event.preventDefault();
        this.choose(people[this.activeIndex()] ?? people[0]);
        return true;
      case 'Escape':
        // Closes only the list, not a dialog or reply box around it.
        event.preventDefault();
        event.stopPropagation();
        this.dismissedAt = this.trigger?.start ?? null;
        this.close();
        return true;
      default:
        return false;
    }
  }

  private removeWholeMention(key: 'Backspace' | 'Delete'): boolean {
    const element = this.field().nativeElement;
    if (element.selectionStart !== element.selectionEnd) return false;
    const caret = element.selectionStart ?? 0;
    const target = this.ranges.find((range) => (key === 'Backspace' ? range.end === caret : range.start === caret));
    if (!target) return false;
    const result = removeMention({ text: this.text, ranges: this.ranges }, target);
    this.text = result.text;
    this.ranges = result.ranges;
    this.render(result.caret);
    this.emit();
    this.close();
    return true;
  }

  private close(): void {
    this.open.set(false);
    this.trigger = null;
    this.atLimit.set(false);
  }

  /** Puts the text in the box; a caret of null leaves the selection where the browser puts it. */
  private render(caret: number | null): void {
    const element = this.field().nativeElement;
    if (element.value !== this.text) element.value = this.text;
    if (caret !== null && document.activeElement === element) element.setSelectionRange(caret, caret);
    this.resize();
  }

  /** Grows the box with its content, like an auto-resizing textarea. */
  private resize(): void {
    const element = this.field().nativeElement;
    element.style.height = 'auto';
    // A hidden box measures 0; leave it at its natural height until it shows.
    if (element.scrollHeight) element.style.height = `${element.scrollHeight}px`;
    else element.style.removeProperty('height');
  }

  private emit(): void {
    this.onChange(toMentionMarkup(this.text, this.ranges));
  }

  private spaceBelow(): number {
    return window.innerHeight - this.field().nativeElement.getBoundingClientRect().bottom;
  }

  private spaceAbove(): number {
    return this.field().nativeElement.getBoundingClientRect().top;
  }
}
