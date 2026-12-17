/** Share links arrive as a bare path when the server doesn't know the app's address. */
export function absoluteAppUrl(url: string): string {
  return url.startsWith('/') ? `${window.location.origin}${url}` : url;
}
