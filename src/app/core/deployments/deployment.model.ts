/** A client contract to supply people for a period. Dates are `YYYY-MM-DD`. */
export interface Deployment {
  id: string;
  name: string;
  client: { id: string; name: string };
  startDate: string;
  endDate: string;
  headcount: number | null;
  notes: string | null;
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
  /** Distinct people with any window on this deployment. */
  employeeCount: number;
  /** People whose window covers today (Asia/Manila). */
  deployedTodayCount: number;
}

/** One person's window on a deployment. */
export interface DeployedEmployee {
  id: string;
  user: { id: string; name: string | null; email: string; image: string | null; employeeCode: string | null };
  startDate: string;
  endDate: string;
  isDeployedToday: boolean;
  /** Attendance days inside this window charged to the deployment. */
  clientDayCount: number;
}

export interface DeploymentDetail extends Deployment {
  members: DeployedEmployee[];
}

/** A client that has at least one deployment, for "Working for" filters. */
export interface DeploymentClientOption {
  id: string;
  name: string;
}

export interface DeploymentQuery {
  clientId?: string | null;
  includeArchived?: boolean;
}

export interface SaveDeploymentPayload {
  name: string;
  startDate: string;
  endDate: string;
  headcount: number | null;
  notes: string | null;
}

export interface CreateDeploymentPayload extends SaveDeploymentPayload {
  clientId: string;
}

export interface AddDeployedEmployeePayload {
  userId: string;
  /** Defaults to the deployment's start date. */
  startDate?: string;
  /** Defaults to the deployment's end date. */
  endDate?: string;
}

export interface UpdateDeployedEmployeePayload {
  startDate?: string;
  endDate?: string;
}

/** Limits enforced by the API, mirrored for form validation. */
export const DEPLOYMENT_NAME_MAX_LENGTH = 120;
export const DEPLOYMENT_NOTES_MAX_LENGTH = 2000;
export const DEPLOYMENT_HEADCOUNT_MAX = 10000;
