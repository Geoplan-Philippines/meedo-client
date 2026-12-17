import { TicketAttachmentItem } from './ticket-attachment.model';

/** PUBLIC comments are shown to the client and emailed to them; INTERNAL ones never are. */
export type TicketCommentVisibility = 'INTERNAL' | 'PUBLIC';

export interface CommentAuthor {
  id: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  } | null;
}

/** Someone mentioned in a comment; `user` carries their current name. */
export interface CommentMention {
  userId: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  } | null;
}

/** One person the @ list offers for a ticket (members who can open it). */
export interface MentionCandidate {
  memberId: string;
  userId: string;
  name: string | null;
  email: string;
  image: string | null;
}

export interface TicketComment {
  id: string;
  ticketId: string;
  authorMemberId: string | null;
  author: CommentAuthor | null;
  /** Null for top-level comments; the parent comment id for replies. */
  parentId: string | null;
  /** Plain text; mentions are inline tokens `@[Label](userId)`. */
  body: string;
  mentions?: CommentMention[];
  canModify: boolean;
  visibility?: TicketCommentVisibility;
  /** Set only on comments the client wrote from the tracking page. */
  externalAuthorName?: string | null;
  externalAuthorEmail?: string | null;
  attachments?: TicketAttachmentItem[] | null;
  createdAt: string;
  updatedAt: string;
  /** Present on top-level comments only (one level of nesting). */
  replies?: TicketComment[];
}

export interface CommentPayload {
  body: string;
  /** The people mentioned in `body`; the server checks the two agree. */
  mentionUserIds?: string[];
}

export interface CreateCommentPayload extends CommentPayload {
  /** When set, posts the comment as a reply to this top-level comment. */
  parentId?: string;
  /** Left out for internal comments, which is the server's default. */
  visibility?: TicketCommentVisibility;
  attachments?: TicketAttachmentItem[];
}

export type UpdateCommentPayload = CommentPayload;
