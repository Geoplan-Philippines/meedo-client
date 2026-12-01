export interface WebsiteIntegration {
  slug: string;
  hasKey: boolean;
  prefix: string | null;
  createdAt: string | null;
  lastUsedAt: string | null;
}

export interface IntegrationKeySecret {
  key: string;
  prefix: string;
  createdAt: string;
}

export type WebhookEvent = 'lead.created' | 'subscriber.created' | 'subscriber.unsubscribed';

export const WEBHOOK_EVENTS: readonly { value: WebhookEvent; label: string }[] = [
  { value: 'lead.created', label: 'Lead created' },
  { value: 'subscriber.created', label: 'Subscriber created' },
  { value: 'subscriber.unsubscribed', label: 'Subscriber unsubscribed' },
];

export interface WebhookEndpoint {
  id: string;
  url: string;
  events: string[];
  isEnabled: boolean;
  secretPrefix: string;
  createdAt: string;
}

/** The full signing secret comes back only from create and rotate. */
export type WebhookEndpointSecret = WebhookEndpoint & { secret: string };

export type WebhookDeliveryStatus = 'PENDING' | 'DELIVERED' | 'FAILED';

export interface WebhookDelivery {
  id: string;
  event: string;
  status: WebhookDeliveryStatus;
  responseStatus: number | null;
  attemptCount: number;
  lastError: string | null;
  createdAt: string;
}

export const WEBHOOK_DELIVERY_RESULTS: Record<
  WebhookDeliveryStatus,
  { label: string; severity: 'success' | 'warn' | 'danger' }
> = {
  PENDING: { label: 'Pending', severity: 'warn' },
  DELIVERED: { label: 'Delivered', severity: 'success' },
  FAILED: { label: 'Failed', severity: 'danger' },
};

export function webhookEventLabel(event: string): string {
  return WEBHOOK_EVENTS.find((item) => item.value === event)?.label ?? event;
}

export function readOrganizationSlug(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const record = payload as Record<string, unknown>;
  if (typeof record['slug'] === 'string' && record['slug'].trim()) return record['slug'].trim();
  const nested = record['data'] ?? record['organization'];
  if (nested && typeof nested === 'object') {
    const slug = (nested as Record<string, unknown>)['slug'];
    if (typeof slug === 'string' && slug.trim()) return slug.trim();
  }
  return '';
}
