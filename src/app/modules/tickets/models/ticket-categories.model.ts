export interface TicketCategory {
  id: string;
  name: string;
  description?: string;
  /** Uppercase letters or digits without brackets, e.g. BUG; null when the category adds no prefix. */
  titlePrefix?: string | null;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTicketCategoryPayload {
  name: string;
  description?: string;
  titlePrefix?: string | null;
}

export interface UpdateTicketCategoryPayload {
  name?: string;
  description?: string;
  /** null removes the prefix. */
  titlePrefix?: string | null;
}

/** A category change pushed over the websocket to every open tab in the organization. */
export type TicketCategoryEvent =
  | { type: 'created' | 'updated'; category: TicketCategory }
  | { type: 'deleted'; id: string };
