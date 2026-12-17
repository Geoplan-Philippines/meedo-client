import { OrgMember } from '../../../core/members/member-directory.service';
import { Project } from '../models/projects.model';
import { Ticket } from '../models/ticket.model';

/** Draft names; the draft store adds the user and organization to each key. */
export const NEW_TICKET_DRAFT = 'ticket-new';
export const commentDraftName = (ticketId: string) => `comment:${ticketId}`;
/** Kept apart from the internal comment draft, so a note can never end up in a message to the client. */
export const clientReplyDraftName = (ticketId: string) => `client-reply:${ticketId}`;
export const replyDraftName = (ticketId: string, parentId: string) => `reply:${ticketId}:${parentId}`;

/** Uploaded images (`![alt](url)`) and file chips (`<a data-file …>name</a>`) in description markdown. */
const ATTACHMENT_MARKDOWN = /!\[[^\]\n]*\]\([^)\n]*\)|<a\b[^>]*\bdata-file\b[^>]*>[\s\S]*?<\/a>/gi;
const EXTRA_BLANK_LINES = /\n{3,}/g;
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const PRIORITIES: readonly Ticket['priority'][] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const DEFAULT_TICKET_PRIORITY: Ticket['priority'] = 'MEDIUM';

/** The new-ticket fields kept while the dialog is closed. Attachments are left out. */
export interface TicketDraft {
  title: string;
  description: string;
  priority: Ticket['priority'];
  ticketStatusId: string;
  categoryId: string;
  projectId: string;
  teamId: string;
  assigneeIds: string[];
  /** Local calendar day, YYYY-MM-DD. */
  dueDate: string | null;
  /** Labels for the project and assignee pills, so they render before any search. */
  project: Project | null;
  assignees: OrgMember[];
  /** The description had attachments that the draft could not keep. */
  hadAttachments: boolean;
}

/** Removes attachments from description markdown and says whether there were any. */
export function stripAttachments(markdown: string): { text: string; removed: boolean } {
  const text = markdown.replace(ATTACHMENT_MARKDOWN, '');
  if (text === markdown) return { text: markdown, removed: false };
  return { text: text.replace(EXTRA_BLANK_LINES, '\n\n').trim(), removed: true };
}

export function toDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromDateKey(key: string | null): Date | null {
  const match = key ? DATE_KEY.exec(key) : null;
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** True when the draft holds nothing the user chose; `scopeProjectId` is the page's own project. */
export function isBlankTicketDraft(draft: TicketDraft, scopeProjectId: string | null): boolean {
  return !draft.title.trim()
    && !draft.description.trim()
    && !draft.hadAttachments
    && draft.priority === DEFAULT_TICKET_PRIORITY
    && !draft.ticketStatusId
    && !draft.categoryId
    && draft.projectId === (scopeProjectId ?? '')
    && !draft.teamId
    && !draft.assigneeIds.length
    && !draft.dueDate;
}

/** A stored draft is browser data; take only well-formed fields. */
export function readTicketDraft(value: unknown): TicketDraft | null {
  if (!value || typeof value !== 'object') return null;
  const draft = value as Record<string, unknown>;
  const text = (key: string) => (typeof draft[key] === 'string' ? (draft[key] as string) : '');
  const priority = PRIORITIES.includes(draft['priority'] as Ticket['priority']) ? (draft['priority'] as Ticket['priority']) : DEFAULT_TICKET_PRIORITY;
  const project = draft['project'] as Project | null;
  return {
    title: text('title'),
    description: text('description'),
    priority,
    ticketStatusId: text('ticketStatusId'),
    categoryId: text('categoryId'),
    projectId: text('projectId'),
    teamId: text('teamId'),
    assigneeIds: Array.isArray(draft['assigneeIds']) ? draft['assigneeIds'].filter((id): id is string => typeof id === 'string') : [],
    dueDate: typeof draft['dueDate'] === 'string' ? draft['dueDate'] : null,
    project: project && typeof project === 'object' && typeof project.id === 'string' ? project : null,
    assignees: Array.isArray(draft['assignees'])
      ? (draft['assignees'] as OrgMember[]).filter((member) => typeof member?.id === 'string' && typeof member.user?.id === 'string')
      : [],
    hadAttachments: draft['hadAttachments'] === true,
  };
}
