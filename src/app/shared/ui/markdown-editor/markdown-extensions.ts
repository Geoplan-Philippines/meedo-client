import { Extension, InputRule, Node, textblockTypeInputRule, type Editor, type Extensions, type Range } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { findWrapping } from '@tiptap/pm/transform';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';

import { FileAttachment } from './attachment-node';
import { MentionNode } from './mention-node';

interface MarkdownExtensionOptions {
  editable: boolean;
  /** Hover title on links; the editor uses it to teach the modifier-click. */
  linkTitle?: string;
}

/** The schema and markdown round trip shared by the editor and the read-only view. */
export function markdownExtensions({ editable, linkTitle }: MarkdownExtensionOptions): Extensions {
  return [
    // Brings Underline and Link along, so neither is registered again here.
    MarkdownKit.configure({
      heading: { levels: [1, 2, 3] },
      // The empty last paragraph gives the caret somewhere to go; a reader only sees a gap.
      ...(editable ? {} : { trailingNode: false }),
      // Pasted/typed URLs autolink. openOnClick stays false because a plain click in the
      // editor must place the caret, not navigate; the editor opens links on Ctrl/Cmd+click
      // and the read-only view leaves them to the browser.
      // rel/target harden the eventual external nav (no window.opener, no referrer/SEO leak).
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
          ...(linkTitle ? { title: linkTitle } : {}),
        },
      },
    }),
    Checklist,
    ChecklistItem.configure({ nested: true }),
    ChecklistMarkdown,
    Image.configure({ inline: false, allowBase64: false }),
    FileAttachment,
    MentionNode,
    Markdown.configure({
      // html: true lets raw HTML (e.g. <u>) survive the markdown round-trip — required
      // for underline. It also preserves ANY HTML pasted into the description, so this is
      // only XSS-safe while every staff render path goes back through this TipTap schema
      // (ProseMirror drops nodes/marks not in the schema — <script>, onerror, etc.).
      // If description is ever rendered via a different markdown→HTML path (email digest,
      // PDF export, an [innerHTML] binding), sanitize (e.g. DOMPurify) at that boundary.
      html: true,
      tightLists: true,
      transformPastedText: true,
      transformCopiedText: true,
      // Re-link bare URLs stored in the saved markdown so they stay clickable
      // after a reload (autolinked URLs serialize back to plain text).
      linkify: true,
    }),
  ];
}

// ─── Headings ─────────────────────────────────────────────

/**
 * Ends a typed shortcut: a space, or the no-break space some keyboards send.
 * Not `\s`, because TipTap runs input rules on Enter too, with "\n" as the text.
 */
const SPACE = '[ \\u00a0]';

/** StarterKit with a heading that converts on Space only and that Backspace can undo. */
const MarkdownKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) =>
      extension.name === 'heading' ? withHeadingEditing(extension as Node<{ levels: number[] }>) : extension,
    );
  },
});

function withHeadingEditing(heading: Node<{ levels: number[] }>): Node<{ levels: number[] }> {
  return heading.extend({
    // Ahead of StarterKit's list keymap, whose Backspace would bring the typed "##" back.
    priority: 101,

    addInputRules() {
      return this.options.levels.map((level) => {
        const rule = textblockTypeInputRule({
          find: new RegExp(`^#{${level}}${SPACE}$`),
          type: this.type,
          getAttributes: { level },
        });
        return new InputRule({
          find: rule.find,
          handler: (props) => {
            // Its own undo step, so one undo gives back the typed "##" and not an empty editor.
            closeHistory(props.state.tr);
            return rule.handler(props);
          },
        });
      });
    },

    addKeyboardShortcuts() {
      const toParagraph = () => {
        const { empty, $from } = this.editor.state.selection;
        if (!empty || $from.parent.type !== this.type || $from.parentOffset > 0) return false;
        return this.editor.commands.setParagraph();
      };
      return {
        ...this.parent?.(),
        Backspace: toParagraph,
        'Mod-Backspace': toParagraph,
        'Shift-Backspace': toParagraph,
      };
    },
  });
}

// ─── Checklists ───────────────────────────────────────────

/** `[ ] `, `[] ` and `[x] `, with or without a list dash in front. */
const TASK_MARKER = new RegExp(`^\\s*(?:[-+*]\\s+)?\\[([ xX]?)\\]${SPACE}$`);

const Checklist = TaskList.extend({
  addAttributes() {
    // Read by the markdown serializer: without it every item is followed by a blank line.
    return { ...this.parent?.(), tight: { default: true, rendered: false } };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-7': () => this.editor.commands.toggleTaskList(),
      // StarterKit has numbered lists on 7; they take the key checklists had.
      'Mod-Shift-9': () => this.editor.commands.toggleOrderedList(),
    };
  },
});

const ChecklistItem = TaskItem.extend({
  addInputRules() {
    return [
      new InputRule({
        find: TASK_MARKER,
        handler: ({ state, range, match }) => {
          const { tr } = state;
          closeHistory(tr);
          return startChecklistItem(tr, range, match[1].toLowerCase() === 'x') ? undefined : null;
        },
      }),
    ];
  },

  addNodeView() {
    const createView = this.parent?.();
    if (!createView) return null;
    return (props) => {
      const view = createView(props);
      if (!props.editor.options.editable && view.dom instanceof HTMLElement) {
        view.dom.querySelector('input')?.setAttribute('disabled', '');
      }
      return view;
    };
  },
});

/** Replaces the typed marker in `range` with a checkbox. Returns false where a checklist cannot go. */
function startChecklistItem(tr: Transaction, range: Range, checked: boolean): boolean {
  const { taskItem, taskList, bulletList, paragraph } = tr.doc.type.schema.nodes;
  tr.delete(range.from, range.to);
  const $pos = tr.doc.resolve(range.from);
  const container = $pos.node(-1);
  const leadsContainer = $pos.index(-1) === 0;

  // Already a checkbox: the marker only sets its state.
  if (container.type === taskItem && leadsContainer) {
    tr.setNodeMarkup($pos.before(-1), undefined, { ...container.attrs, checked });
    return true;
  }

  // "- " has already made a bullet. Turn that one bullet into a checkbox and leave its neighbours.
  if ($pos.depth >= 3 && $pos.node(-2).type === bulletList && leadsContainer) {
    const list = $pos.node(-2);
    const listPos = $pos.before(-2);
    const index = $pos.index(-2);
    const bullets = (from: number, to?: number) => {
      const items = list.children.slice(from, to);
      return items.length ? [list.copy(Fragment.from(items))] : [];
    };
    const before = bullets(0, index);
    const checklist = taskList.create(null, taskItem.create({ checked }, container.content));
    tr.replaceWith(listPos, listPos + list.nodeSize, [...before, checklist, ...bullets(index + 1)]);
    const checklistPos = listPos + (before[0]?.nodeSize ?? 0);
    tr.setSelection(TextSelection.create(tr.doc, checklistPos + 3));
    joinChecklists(tr, checklistPos);
    return true;
  }

  // A checkbox starts with a paragraph, so a heading becomes one first.
  if ($pos.parent.type !== paragraph) tr.setBlockType(range.from, range.from, paragraph);
  const blockRange = tr.doc.resolve(range.from).blockRange();
  const wrapping = blockRange && findWrapping(blockRange, taskItem, { checked });
  if (!wrapping) return false;
  const checklistPos = blockRange.start;
  tr.wrap(blockRange, wrapping);
  joinChecklists(tr, checklistPos);
  return true;
}

/** Merges the checklist at `pos` with one directly after or before it. */
function joinChecklists(tr: Transaction, pos: number): void {
  const list = tr.doc.nodeAt(pos);
  if (!list) return;
  const end = pos + list.nodeSize;
  if (tr.doc.resolve(end).nodeAfter?.type === list.type) tr.join(end);
  if (tr.doc.resolve(pos).nodeBefore?.type === list.type) tr.join(pos);
}

/**
 * Checks or unchecks the checklist items the selection touches: the innermost item at
 * a caret, every item across a range. Returns false when the selection is not in a checklist.
 */
export function toggleChecked(editor: Editor): boolean {
  const { doc, selection, tr } = editor.state;
  const items = new Map<number, ProseMirrorNode>();
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (!node.isTextblock) return;
    const $pos = doc.resolve(pos);
    for (let depth = $pos.depth; depth > 0; depth--) {
      if ($pos.node(depth).type.name !== 'taskItem') continue;
      items.set($pos.before(depth), $pos.node(depth));
      return;
    }
  });
  if (!items.size) return false;
  const checked = [...items.values()].some((item) => !item.attrs['checked']);
  for (const [pos, item] of items) tr.setNodeMarkup(pos, undefined, { ...item.attrs, checked });
  editor.view.dispatch(tr);
  return true;
}

/** The part of markdown-it that ChecklistMarkdown touches. */
interface MarkdownIt {
  core: {
    ruler: {
      after(rule: string, name: string, run: (state: { tokens: { type: string; content: string }[] }) => void): void;
    };
  };
}

/** Fixes what tiptap-markdown gets wrong when it reads checklists. Runs after its own checklist step. */
const ChecklistMarkdown = Extension.create({
  name: 'checklistMarkdown',
  priority: 10,

  addStorage() {
    return {
      markdown: {
        parse: {
          /** An empty item is saved as "- [ ]", which the checklist plugin only accepts with a space after it. */
          setup(markdownIt: MarkdownIt): void {
            markdownIt.core.ruler.after('inline', 'empty-checklist-items', ({ tokens }) => {
              tokens.forEach((token, index) => {
                if (tokens[index - 2]?.type === 'list_item_open' && /^\[[ xX]\]$/.test(token.content)) token.content += ' ';
              });
            });
          },
          updateDOM(element: HTMLElement): void {
            for (const item of element.querySelectorAll('li[data-type="taskItem"]')) {
              // The space between "[ ]" and the text; pasting keeps whitespace, so it would show.
              const text = (item.firstElementChild?.localName === 'p' ? item.firstElementChild : item).firstChild;
              if (text?.nodeType === 3 /* text */) text.textContent = (text.textContent ?? '').trimStart();
            }
            for (const list of element.querySelectorAll('[data-type="taskList"]')) splitMixedList(list);
          },
        },
      },
    };
  },
});

/** Markdown lets bullets and checkboxes share a list; the editor's schema keeps them in separate ones. */
function splitMixedList(list: Element): void {
  let run: Element | null = null;
  let runIsTask = false;
  for (const item of [...list.children]) {
    const isTask = item.getAttribute('data-type') === 'taskItem';
    if (!run || isTask !== runIsTask) {
      run = list.ownerDocument.createElement(isTask ? 'ul' : list.localName);
      if (isTask) run.setAttribute('data-type', 'taskList');
      runIsTask = isTask;
      list.before(run);
    }
    run.append(item);
  }
  list.remove();
}
