import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

import {
  AvatarKind,
  AvatarSize,
  AvatarStatus,
  avatarColor,
  avatarInitials,
  avatarSeed,
} from '../../utils/avatar.utils';

/**
 * A person, team or organization: their photo, or their initials on a colour
 * picked from their name while there is no photo to show.
 *
 * Decorative by default, because the name is nearly always written next to it.
 * Set `alt` where the avatar stands alone.
 */
@Component({
  selector: 'app-avatar',
  template: `
    @if (photoState() !== 'loaded') {
      {{ initials() }}
    }
    @if (photoState() !== 'none') {
      <img
        [src]="photoUrl()"
        [class.is-loaded]="photoState() === 'loaded'"
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        (load)="photoState.set('loaded')"
        (error)="photoState.set('none')"
      />
    }
    @if (status(); as status) {
      <span [class]="'status status-' + status"></span>
    }
  `,
  styleUrl: './avatar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'avatar',
    '[class]': '"avatar-" + size()',
    '[class.avatar-team]': 'kind() === "team"',
    '[style.background]': 'background()',
    '[attr.role]': 'label() ? "img" : null',
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-hidden]': 'label() ? null : "true"',
  },
})
export class Avatar {
  readonly name = input<string | null | undefined>(null);
  /** Stands in for a missing name. */
  readonly email = input<string | null | undefined>(null);
  readonly image = input<string | null | undefined>(null);
  readonly kind = input<AvatarKind>('person');
  readonly size = input<AvatarSize>(32);
  /** Nothing reports presence yet; leave it unset until something real does. */
  readonly status = input<AvatarStatus | null | undefined>(null);
  /** What screen readers announce. Empty hides the avatar from them. */
  readonly alt = input('');

  private readonly seed = computed(() => avatarSeed({ name: this.name(), email: this.email() }));

  protected readonly photoUrl = computed(() => this.image()?.trim() || null);
  /** Starts over when the photo changes, so a new one gets its chance after a broken one. */
  protected readonly photoState = linkedSignal<'none' | 'loading' | 'loaded'>(() => (this.photoUrl() ? 'loading' : 'none'));

  protected readonly initials = computed(() => avatarInitials(this.seed(), this.size() === 24 ? 1 : 2));
  /** The colour goes once the photo covers it, or it would show as a fringe around the edge. */
  protected readonly background = computed(() =>
    this.photoState() === 'loaded' ? 'var(--surface)' : avatarColor(this.seed()),
  );
  protected readonly label = computed(() => [this.alt(), this.status()].filter(Boolean).join(', '));
}
