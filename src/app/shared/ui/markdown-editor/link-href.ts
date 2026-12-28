import { sanitizeHref } from './attachment-node';

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const EMAIL = /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/;
/** "localhost:3000" looks like a scheme but is a host with a port. */
const HOST_WITH_PORT = /^[^\s/:]+:\d+(?:[/?#]|$)/;

/** Turns what someone typed into a link address, or null when it is not a web or email address. */
export function normalizeLinkHref(typed: string): string | null {
  const text = typed.trim();
  if (EMAIL.test(text)) return `mailto:${text}`;
  const hasScheme = SCHEME.test(text) && !HOST_WITH_PORT.test(text);
  const href = hasScheme ? text : `https://${text}`;
  if (/\s/.test(href) || !sanitizeHref(href) || !URL.canParse(href)) return null;
  const { protocol, hostname } = new URL(href);
  if (protocol === 'mailto:') return href;
  // "notes" alone is a word, not a site. Someone who typed the scheme meant it.
  return hasScheme || hostname.includes('.') || hostname === 'localhost' ? href : null;
}
