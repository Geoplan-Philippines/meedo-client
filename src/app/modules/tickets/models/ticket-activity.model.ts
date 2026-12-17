export type TicketActivityType =
  | 'CREATED'
  | 'STATUS_CHANGED'
  | 'ASSIGNEE_CHANGED'
  | 'PRIORITY_CHANGED'
  | 'COMMENTED'
  | 'ARCHIVED'
  | 'RESTORED'
  | 'CLIENT_REPLIED'
  | 'CLIENT_REOPENED';

export interface ActivityActor {
  id: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  } | null;
}

import { CommentMention } from './ticket-comment.model';

/** The comment a COMMENTED or CLIENT_REPLIED entry refers to; null once that comment was deleted. */
export interface ActivityComment {
  id: string;
  body: string;
  mentions: CommentMention[];
}

export interface TicketActivity {
  id: string;
  ticketId: string;
  actorMemberId: string | null;
  /** Null when the client did it, or when the member has since left. */
  actor: ActivityActor | null;
  type: TicketActivityType;
  meta: Record<string, unknown> | null;
  comment?: ActivityComment | null;
  createdAt: string;
}
