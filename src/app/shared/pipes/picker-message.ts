import { Pipe, PipeTransform } from '@angular/core';

/** What a picker is doing while it has no options to show. */
export interface PickerState {
  readonly query?: string | null;
  readonly loading?: boolean;
  readonly failed?: boolean;
}

/** The one wording for a picker without options. `items` is the plural noun, e.g. "teams". */
export function pickerMessage(items: string, { query, loading, failed }: PickerState = {}): string {
  if (loading) return `Loading ${items}…`;
  if (failed) return `Could not load ${items}.`;
  return query?.trim() ? `No ${items} found` : `No ${items} yet`;
}

/** `{{ 'teams' | pickerMessage: teamSearch.state() }}` */
@Pipe({ name: 'pickerMessage' })
export class PickerMessagePipe implements PipeTransform {
  transform(items: string, state?: PickerState): string {
    return pickerMessage(items, state);
  }
}
