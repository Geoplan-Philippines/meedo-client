import { Deployment } from '../../../core/deployments/deployment.model';

const COMPANY_TIMEZONE = 'Asia/Manila';

export type DeploymentStatus = 'UPCOMING' | 'ACTIVE' | 'ENDED' | 'ARCHIVED';

export const DEPLOYMENT_STATUS_LABELS: Record<DeploymentStatus, string> = {
  UPCOMING: 'Upcoming',
  ACTIVE: 'Active',
  ENDED: 'Ended',
  ARCHIVED: 'Archived',
};

export const DEPLOYMENT_STATUS_TONE: Record<DeploymentStatus, string> = {
  UPCOMING: 'bg-muted-info text-muted-info-foreground',
  ACTIVE: 'bg-muted-success text-muted-success-foreground',
  ENDED: 'bg-badge-neutral text-badge-neutral-foreground',
  ARCHIVED: 'bg-badge-neutral text-badge-neutral-foreground',
};

/** Today in Manila as `YYYY-MM-DD`. */
export function todayKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPANY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function deploymentStatus(deployment: Pick<Deployment, 'isArchived' | 'startDate' | 'endDate'>, today = todayKey()): DeploymentStatus {
  if (deployment.isArchived) return 'ARCHIVED';
  if (deployment.startDate > today) return 'UPCOMING';
  if (deployment.endDate < today) return 'ENDED';
  return 'ACTIVE';
}

/** "Jun 1, 2026 – Jun 30, 2026" from two `YYYY-MM-DD` keys. */
export function formatDateRange(start: string, end: string): string {
  return `${formatCalendarDate(start)} – ${formatCalendarDate(end)}`;
}

export function formatCalendarDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}
