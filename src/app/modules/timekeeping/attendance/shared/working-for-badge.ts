import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { WorkingFor, workingForLabel } from '../models/attendance.model';

/**
 * Who a day is charged to: "Internal", or the client's name (the deployment name
 * shows on hover). Client days use the info tone so they stand out in lists.
 */
@Component({
  selector: 'app-working-for-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      [class]="tone()"
      [attr.title]="workingFor()?.deploymentName ?? null"
    >
      <i [class]="icon()" class="text-[10px]" aria-hidden="true"></i>
      <span class="truncate">{{ label() }}</span>
    </span>
  `,
})
export class WorkingForBadge {
  readonly workingFor = input<WorkingFor | null>(null);

  protected readonly label = computed(() => workingForLabel(this.workingFor()));
  protected readonly icon = computed(() => (this.workingFor() ? 'pi pi-building' : 'pi pi-home'));
  protected readonly tone = computed(() =>
    this.workingFor() ? 'bg-muted-info text-muted-info-foreground' : 'bg-badge-neutral text-badge-neutral-foreground',
  );
}
