import { TicketStatusCategory } from './status.model';

export interface TicketAssignee {
  id: string;
  memberId: string;
  member?: {
    id: string;
    user: {
      id: string;
      name: string | null;
      email: string;
      image: string | null;
    };
  };
}

/** A lightweight reference to another ticket this one is linked to. The server
 *  returns these (like `assignees`) so the sidebar can render a row without a
 *  second fetch; writes go through `relatedTicketIds` on the update payload. */
export interface TicketRelation {
  id: string;
  ticketNumber: number;
  title: string;
  ticketStatus?: {
    id: string;
    name: string;
    color: string | null;
    category?: TicketStatusCategory;
  } | null;
}

/** EXTERNAL tickets have a client requester who follows them through a public tracking link. */
export type TicketSource = 'INTERNAL' | 'EXTERNAL';

/** The public tracking link of an EXTERNAL ticket; `trackingUrl` is null while it is revoked. */
export interface TrackingLinkState {
  trackingToken: string | null;
  trackingRevokedAt: string | null;
  trackingUrl: string | null;
}

/** Whether the tracking email went out; `error` says why not. */
export interface TrackingEmailResult {
  sent: boolean;
  error?: string;
}

export interface Ticket extends Partial<TrackingLinkState> {
  source?: TicketSource;
  /** The project's client, or the one picked directly when the ticket has no project. */
  clientId?: string | null;
  client?: { id: string; customerName: string | null; displayName: string | null } | null;
  requesterName?: string | null;
  requesterEmail?: string | null;
  createdById?: string | null;
  id: string;
  title: string;
  ticketNumber: number;
  description?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  dueDate?: string;
  assignees?: TicketAssignee[];
  ticketStatusId?: string | null;
  team?: { id: string; name: string } | null;
  categoryId?: string;
  /** The category prefix the server last put on the title, e.g. BUG. */
  appliedTitlePrefix?: string | null;
  projectId?: string;
  teamId?: string;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
  ticketStatus?: {
    id: string;
    name: string;
    color: string | null;
    category?: TicketStatusCategory;
  } | null;
  project?: {
    id: string;
    customerName: string | null;
    workOrderNumber: string | null;
    displayName?: string | null;
    quoteSubject?: string | null;
    isArchived?: boolean;
    client?: { customerName: string | null; displayName?: string | null } | null;
  } | null;
  /** Other tickets this one is linked to (symmetric — the server keeps both sides in sync). */
  relatedTickets?: TicketRelation[];
  /** SLA state calculated by the server on read; null when no policy applies. */
  sla?: TicketSla | null;
}

export type SlaState = 'ok' | 'at_risk' | 'breached' | 'met';

export interface SlaTarget {
  dueAt: string;
  state: SlaState;
}

export interface TicketSla {
  policyId: string;
  policyName: string;
  /** project = policy for the ticket's project; organization = org-wide default. */
  scope: 'project' | 'organization';
  response: SlaTarget;
  resolution: SlaTarget;
}

/** High-level ticket states shown as tabs. `all` applies no status-category filter. */
export type TicketView = 'open' | 'closed' | 'all';

export interface TicketListParams {
  noStatus?: boolean;
  page: number;
  limit: number;
  search?: string;
  view?: TicketView;
  ticketStatusId?: string[];
  priority?: string[];
  teamId?: string[];
  categoryId?: string;
  /** Only tickets on this project (set by the /clients/:clientId/projects/:projectId/tickets route). */
  projectId?: string;
  assigneeId?: string[];
  source?: TicketSource;
  includeArchived?: boolean;
  sortField?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface TicketFacetsParams {
  priority?: string[];
  view?: TicketView;
  teamId?: string[];
  categoryId?: string;
  projectId?: string;
  assigneeId?: string[];
  source?: TicketSource;
  search?: string;
  includeArchived?: boolean;
}

/** Counts powering the view tabs and the filter-menu badges. */
export interface TicketFacets {
  noStatusCount?: number;
  views: Record<TicketView, number>;
  statuses: { ticketStatusId: string; count: number }[];
  priorities: { priority: string; count: number }[];
}

/** What makes a new ticket client-facing. */
export interface ClientTicketPayload {
  source: 'EXTERNAL';
  clientId?: string;
  requesterName: string;
  requesterEmail: string;
  /** Emails the requester their tracking link; the server does so unless this is false. */
  sendTrackingEmail?: boolean;
}

export interface CreateTicketPayload extends Partial<ClientTicketPayload> {
  title: string;
  description?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  dueDate?: string;
  ticketStatusId?: string;
  categoryId?: string;
  projectId?: string;
  teamId?: string;
  assigneeIds?: string[];
}

export interface UpdateTicketPayload {
  title?: string;
  // null clears the field on the server; undefined leaves it unchanged.
  description?: string | null;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  dueDate?: string | null;
  ticketStatusId?: string | null;
  categoryId?: string | null;
  projectId?: string | null;
  teamId?: string | null;
  assigneeIds?: string[];
  /** Full replacement set of linked ticket IDs (like `assigneeIds`). */
  relatedTicketIds?: string[];
}
