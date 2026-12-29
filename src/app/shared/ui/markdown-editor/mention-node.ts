import { Node, mergeAttributes } from '@tiptap/core';

/**
 * Inline atomic node for an @mention chip. Stored as an HTML span in the
 * markdown (`html: true` on the Markdown extension lets it round-trip).
 * The backend extracts member IDs from `data-id` to send mention notifications.
 */
export const MentionNode = Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-id'),
        renderHTML: (attrs) => ({ 'data-id': attrs['id'] ?? '' }),
      },
      label: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-label') ?? el.textContent?.replace(/^@/, '') ?? '',
        renderHTML: (attrs) => ({ 'data-label': attrs['label'] ?? '' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-mention]', priority: 100 }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-mention': 'true', class: 'md-mention' }),
      `@${node.attrs['label'] ?? ''}`,
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.className = 'md-mention';
      dom.setAttribute('contenteditable', 'false');
      dom.setAttribute('data-mention', 'true');
      dom.setAttribute('data-id', node.attrs['id'] ?? '');
      dom.setAttribute('data-label', node.attrs['label'] ?? '');
      dom.textContent = `@${node.attrs['label'] ?? ''}`;
      return { dom, ignoreMutation: () => true, stopEvent: () => false };
    };
  },
});
