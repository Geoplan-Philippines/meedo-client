/** A public "send us a ticket" page for one client, or for one of its projects. */
export interface IntakeLink {
  id: string;
  clientId: string;
  /** Null when the link covers every project of the client. */
  projectId: string | null;
  project: { id: string; name: string; workOrderNumber: string | null } | null;
  defaultTeamId: string | null;
  defaultTeam: { id: string; name: string } | null;
  defaultStatusId: string | null;
  token: string;
  /** Full URL, or a path on this site when the server has no public address set. */
  shareUrl: string;
  label: string;
  isEnabled: boolean;
  /** Empty means any valid email address may be used. */
  allowedEmailDomains: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateIntakeLinkPayload {
  label: string;
  projectId?: string | null;
  defaultTeamId?: string | null;
  defaultStatusId?: string | null;
  isEnabled?: boolean;
  allowedEmailDomains?: string[];
}

/** Fields left out stay as they are; null clears one. */
export type UpdateIntakeLinkPayload = Partial<CreateIntakeLinkPayload>;

/** Must match the server's limits. */
export const INTAKE_LABEL_MAX_LENGTH = 150;
export const MAX_INTAKE_EMAIL_DOMAINS = 50;
const EMAIL_DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/** Domains typed one per line or separated by commas: "@Foo.com, bar.ph" gives ["foo.com", "bar.ph"]. */
export function parseEmailDomains(text: string): string[] {
  const domains = text
    .split(/[\s,;]+/)
    .map((part) => part.replace(/^@/, '').toLowerCase())
    .filter(Boolean);
  return [...new Set(domains)];
}

export function isEmailDomain(domain: string): boolean {
  return EMAIL_DOMAIN.test(domain);
}
