/**
 * The message the API put on an error response (`{ message: string | string[] }`),
 * or `fallback` when there is none. Validation errors arrive as a list and are
 * joined into one sentence-friendly line.
 */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const message = (err as { error?: { message?: unknown } } | null)?.error?.message;
  if (Array.isArray(message)) {
    const parts = message.filter((part): part is string => typeof part === 'string' && part.trim() !== '');
    return parts.length ? parts.join(', ') : fallback;
  }
  return typeof message === 'string' && message.trim() ? message : fallback;
}
