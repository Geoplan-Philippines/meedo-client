import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { AuthService } from '../../../core/auth/auth.service';
import { LinkifyPart, linkifyParts } from '../../../shared/pipes/linkify';
import { CommentMention } from '../models/ticket-comment.model';
import { commentSegments } from '../utils/comment-mentions';

type BodyPiece =
  | { kind: 'text'; parts: LinkifyPart[] }
  | { kind: 'mention'; userId: string; name: string };

/**
 * A comment's text with clickable links and highlighted mentions. Mentions
 * show the person's current name. Everything renders through interpolation
 * and bound hrefs, never innerHTML.
 */
@Component({
  selector: 'app-comment-body',
  templateUrl: './comment-body.html',
  styleUrl: './comment-body.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommentBody {
  private readonly auth = inject(AuthService);

  readonly body = input.required<string>();
  readonly mentions = input<readonly CommentMention[]>([]);

  readonly currentUserId = computed(() => this.auth.currentUser()?.id ?? null);
  readonly pieces = computed<BodyPiece[]>(() =>
    commentSegments(this.body(), this.mentions()).map((segment) =>
      segment.kind === 'text' ? { kind: 'text', parts: linkifyParts(segment.text) } : segment,
    ),
  );
}
