import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';

import { apiErrorMessage } from '../../../shared/utils/api-error.utils';

/**
 * What a client should read when a public request fails. The server's own wording
 * wins when it was written for them (domain restriction, daily limit, file type).
 */
export function publicErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0) return 'We could not reach the server. Check your connection and try again.';
  // A 404 message can name the request path, and that path holds the private token.
  if (isNotFound(error)) return 'This link is no longer active. Contact your support representative for an updated link.';

  const message = apiErrorMessage(error, '');
  if (error.status === HttpStatusCode.TooManyRequests && (!message || message.startsWith('ThrottlerException'))) {
    return 'Too many attempts. Wait a minute and try again.';
  }
  return message || fallback;
}

export function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === HttpStatusCode.NotFound;
}
