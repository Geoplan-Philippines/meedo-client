import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { matchParts } from '../../utils/match-parts';

/** A picker option's label with the searched text in bold. */
@Component({
  selector: 'app-match-text',
  template: `
    @for (part of parts(); track $index) {
      @if (part.match) { <b>{{ part.text }}</b> } @else { <span>{{ part.text }}</span> }
    }
  `,
  styles: `b { font-weight: 700; color: var(--text-heading); }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatchText {
  readonly text = input<string | null | undefined>('');
  readonly query = input<string | null | undefined>('');
  readonly parts = computed(() => matchParts(this.text() ?? '', this.query()));
}
