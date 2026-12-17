import { PublicTicketAttachment } from '../services/public-ticketing.service';

/** What the server accepts. Listing image/jpeg also makes iPhones convert HEIC photos. */
export const ACCEPTED_ATTACHMENT_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv', '.zip',
].join(',');

/** "312 B", "48 KB", "2.4 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The host also labels PDFs as 'image', and those can't render in an <img>. */
export function isPreviewableImage(attachment: PublicTicketAttachment): boolean {
  return attachment.resourceType === 'image' && attachment.mimeType.startsWith('image/');
}
