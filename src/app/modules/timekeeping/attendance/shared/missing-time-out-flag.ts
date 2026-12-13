import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Marks a day left open for more than 16 hours. A correction fixes it. */
@Component({
  selector: 'app-missing-time-out-flag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap bg-muted-destructive text-muted-destructive-foreground"
      title="Open for more than 16 hours with no clock-out. Request a correction to add it."
    >
      <i class="pi pi-exclamation-triangle text-[10px]" aria-hidden="true"></i>
      Missing time-out
    </span>
  `,
})
export class MissingTimeOutFlag {}
