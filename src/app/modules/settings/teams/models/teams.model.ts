export interface TeamLead {
  userId: string;
  name: string | null;
  email: string;
  image: string | null;
}

export interface Team {
  id: string;
  name: string;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
  /** Members assigned to the team (from the team list). */
  memberCount?: number;
  parentTeamId?: string | null;
  parentTeam?: { id: string; name: string } | null;
  description?: string | null;
  welcomeMessage?: string | null;
  sortOrder?: number;
  leads?: TeamLead[];
}

export interface CreateTeamPayload {
  name: string;
  organizationId?: string;
}

export interface UpdateTeamDetailsPayload {
  name?: string;
  parentTeamId?: string | null;
  description?: string | null;
  welcomeMessage?: string | null;
  sortOrder?: number;
}

/** One move in the org chart: the team and who it now reports to (`null` = top-level). */
export interface TeamParentChange {
  teamId: string;
  parentTeamId: string | null;
}

/** A team ↔ user link row, plus the linked user (from `settings/teams/:id/members`). */
export interface TeamMember {
  id: string;
  userId: string;
  teamId: string;
  createdAt: string;
  isLead?: boolean;
  jobTitle?: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
}
