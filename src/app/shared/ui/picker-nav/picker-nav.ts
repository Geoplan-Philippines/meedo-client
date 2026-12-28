import { DOCUMENT, Directive, ElementRef, Injector, afterNextRender, effect, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Popover } from 'primeng/popover';

const MORE = '[data-picker-more]';
const CALENDAR_DAY = '.p-datepicker-day:not(.p-disabled)';
const OPTIONS = `:is([role^="menuitem"], [data-picker-option], ${MORE}):not(:disabled)`;

/**
 * Keyboard support for a list picker in a p-popover. Put it on the element
 * around the picker's content.
 *
 * - Opening moves focus to the search field, or to the chosen option when
 *   there is none (in a calendar, the chosen day or today). Closing gives
 *   focus back to the button that opened it.
 * - Up and Down move through the options, Enter picks (they are buttons), and
 *   Escape closes only the picker, not a dialog behind it.
 * - Typing on an option goes to the search field.
 *
 * Options are the `menuitem*` roles; mark any other row that should take part
 * with `data-picker-option`, and a "Show more" row with `data-picker-more`.
 */
@Directive({
  selector: '[appPickerNav]',
  host: {
    tabindex: '-1',
    '[style.outline]': '"none"',
    '(keydown)': 'onKeydown($event)',
  },
})
export class PickerNav {
  /** Which page of a multi-page picker shows; a new page takes focus on its first option. */
  readonly pickerView = input<unknown>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly popover = inject(Popover, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private trigger: HTMLElement | null = null;

  constructor() {
    const popover = this.popover;
    if (!popover) return;
    // Its own first focus comes later and would take over, e.g. on a calendar's "Previous month" button.
    popover.focusOnShow = false;
    popover.onShow.pipe(takeUntilDestroyed()).subscribe(() => {
      this.trigger = popover.target as HTMLElement | null;
      this.focusStart();
    });
    popover.onHide.pipe(takeUntilDestroyed()).subscribe(() => {
      // A click elsewhere has already moved focus on purpose; only rescue focus that would be lost.
      const active = this.document.activeElement;
      if (!active || active === this.document.body || this.host.contains(active)) this.focusTrigger();
    });
    effect(() => {
      this.pickerView();
      if (popover.overlayVisible) afterNextRender(() => this.focusStart(), { injector: this.injector });
    });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    // Before the defaultPrevented check: a calendar inside handles Escape too, but does not close the popover.
    if (event.key === 'Escape' && this.popover) {
      event.preventDefault();
      event.stopPropagation();
      this.popover.hide();
      this.focusTrigger();
      return;
    }
    const target = event.target as HTMLElement;
    if (target.matches(CALENDAR_DAY)) this.keepCalendarFocus(event.key === 'ArrowLeft' || event.key === 'ArrowUp');
    if (event.defaultPrevented) return;
    const search = this.search();
    const onOption = target.matches(OPTIONS);

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      this.move(event, event.key === 'ArrowDown' ? 1 : -1);
    } else if (onOption && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      this.options().at(event.key === 'Home' ? 0 : -1)?.focus();
    } else if ((event.key === 'Enter' || event.key === ' ') && target.matches(MORE)) {
      // The row is disabled while it loads and then goes away; the last option keeps the place.
      event.preventDefault();
      const options = this.options();
      target.click();
      options[options.indexOf(target) - 1]?.focus();
    } else if (onOption && search && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      search.focus();
    }
  }

  private move(event: KeyboardEvent, step: 1 | -1): void {
    const options = this.options();
    // No options, e.g. a calendar: its own arrow keys apply.
    if (!options.length) return;
    event.preventDefault();
    const from = options.indexOf(event.target as HTMLElement);
    if (from === -1) options.at(step === 1 ? 0 : -1)?.focus();
    else if (from === 0 && step === -1) (this.search() ?? options.at(-1))?.focus();
    else options[(from + step) % options.length].focus();
  }

  private focusStart(): void {
    const options = this.options();
    // On touch, focusing the field would open the keyboard over the list.
    const touch = this.document.defaultView?.matchMedia?.('(hover: none)').matches ?? false;
    const start =
      (touch ? null : this.search()) ??
      options.find((option) => option.getAttribute('aria-checked') === 'true') ??
      options[0] ??
      this.calendarDay() ??
      this.host.querySelector<HTMLElement>('[tabindex="0"], button:not(:disabled)') ??
      this.host;
    start.focus({ preventScroll: true });
  }

  /** The chosen day, else today, of a calendar in the picker. An inline p-datepicker leaves its days out of the tab order. */
  private calendarDay(): HTMLElement | null {
    const day =
      this.host.querySelector<HTMLElement>(`.p-datepicker-day-selected${CALENDAR_DAY}`) ??
      this.host.querySelector<HTMLElement>(`.p-datepicker-today > ${CALENDAR_DAY}`) ??
      this.host.querySelector<HTMLElement>(CALENDAR_DAY);
    if (day) day.tabIndex = 0;
    return day;
  }

  /** Moving past the end of a week or month redraws the days, and an inline p-datepicker then drops the focus. */
  private keepCalendarFocus(backwards: boolean): void {
    afterNextRender(
      () => {
        if (this.document.activeElement !== this.document.body) return;
        const day = [...this.host.querySelectorAll<HTMLElement>(CALENDAR_DAY)].at(backwards ? -1 : 0);
        if (!day) return;
        day.tabIndex = 0;
        day.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  private focusTrigger(): void {
    this.trigger?.focus({ preventScroll: true });
  }

  private search(): HTMLInputElement | null {
    return this.host.querySelector('input:is([type="text"], [type="search"])');
  }

  private options(): HTMLElement[] {
    return [...this.host.querySelectorAll<HTMLElement>(OPTIONS)];
  }
}
