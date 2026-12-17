/** A file on a comment, exactly as the attachment upload endpoint returned it. */
export interface TicketAttachmentItem {
  url: string;
  name: string;
  mimeType: string;
  bytes: number;
  resourceType: 'image' | 'raw' | 'video';
}
