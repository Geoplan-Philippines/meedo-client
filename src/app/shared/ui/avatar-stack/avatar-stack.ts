import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { AvatarIdentity, AvatarKind, AvatarSize, avatarSeed } from '../../utils/avatar.utils';
import { Avatar } from '../avatar/avatar';

export const AVATAR_STACK_LIMIT = 4;

/**
 * Overlapping avatars: the first four, then how many more there are. The ring
 * between them takes the page colour; on any other surface, set `--avatar-ring`
 * to that surface's colour on a parent.
 */
@Component({
  selector: 'app-avatar-stack',
  imports: [Avatar],
  template: `
    @for (item of visible(); track $index) {
      <app-avatar
        [name]="item.name"
        [email]="item.email"
        [image]="item.image"
        [kind]="kind()"
        [size]="size()"
        [title]="nameOf(item)"
      />
    }
    @if (hidden().length) {
      <span [class]="'avatar avatar-more avatar-' + size()" [class.avatar-team]="kind() === 'team'" [title]="namesOf(hidden())">+{{ hidden().length }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-shrink: 0;
      align-items: center;
    }

    .avatar { box-shadow: 0 0 0 2px var(--avatar-ring, var(--page)); }
    .avatar + .avatar { margin-left: calc(var(--avatar-size) * -0.3); }
    /* Centres the initials in the part the next one leaves uncovered. */
    .avatar:not(:last-child) { padding-right: calc(var(--avatar-size) * 0.3); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.role]': 'items().length ? "img" : null',
    '[attr.aria-label]': 'ariaLabel()',
  },
})
export class AvatarStack {
  readonly items = input.required<readonly AvatarIdentity[]>();
  readonly kind = input<AvatarKind>('person');
  readonly size = input<AvatarSize>(24);
  /** Announced before everyone's names, e.g. "Assigned to". */
  readonly label = input('');

  protected readonly visible = computed(() => this.items().slice(0, AVATAR_STACK_LIMIT));
  protected readonly hidden = computed(() => this.items().slice(AVATAR_STACK_LIMIT));
  protected readonly ariaLabel = computed(() =>
    this.items().length ? `${this.label()} ${this.namesOf(this.items())}`.trim() : null,
  );

  protected nameOf(item: AvatarIdentity): string {
    return avatarSeed(item) || 'Unknown';
  }

  protected namesOf(items: readonly AvatarIdentity[]): string {
    return items.map((item) => this.nameOf(item)).join(', ');
  }
}
