import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { Editor, type ChainedCommands } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import { closeHistory } from '@tiptap/pm/history';
import { NodeSelection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { Slice } from '@tiptap/pm/model';
import { Decoration, DecorationSet, EditorView } from '@tiptap/pm/view';

import { InputFeedback } from '../input-feedback/input-feedback';
import { normalizeLinkHref } from './link-href';
import { markdownExtensions, toggleChecked } from './markdown-extensions';
import { fitPastedContent, markdownLengthLimit, markdownSource } from './markdown-limit';

/** Result the host's upload handler must resolve with for one uploaded file. */
export interface UploadedAttachment {
  url: string;
  name: string;
  mimeType: string;
  bytes?: number | null;
  /** 'image' renders inline; anything else becomes a file chip. */
  resourceType?: string;
}

/** A file the host uploads on behalf of the editor. */
export type UploadHandler = (file: File) => Promise<UploadedAttachment>;

/** A member (or any entity) the editor can @mention. */
export interface MentionOption {
  id: string;
  label: string;
}

/** Async search function the host supplies to power the @ mention picker. */
export type MentionFetch = (query: string) => Promise<MentionOption[]>;

/** One in-flight (or failed) upload shown in the editor toolbar. */
interface UploadTask {
  id: number;
  name: string;
  status: 'uploading' | 'error';
  /** Kept so a failed upload can be retried. */
  file: File;
  at: number | null;
  message: string;
  retriable: boolean;
}

/** Client-side ceiling — mirrors the server's MAX_ATTACHMENT_BYTES. */
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

/** Pulls real File objects out of a clipboard/drag payload (via files or items). */
function extractFiles(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  if (dt.files && dt.files.length) return Array.from(dt.files);
  // Some sources (e.g. a pasted screenshot) expose files only through items.
  return Array.from(dt.items ?? [])
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => !!file);
}

/** True when a drag payload carries files. Selected text or HTML alone does not count. */
function hasFiles(event: DragEvent): boolean {
  const types = event.dataTransfer?.types;
  return !!types && Array.from(types).includes('Files');
}

/** One entry in the `/` block menu. `run` applies the block to the current line. */
interface SlashItem {
  id: string;
  label: string;
  hint: string;
  /** PrimeIcons class, e.g. `pi pi-list`. Ignored when `glyph` is set. */
  icon?: string;
  /** Short text badge shown instead of an icon (used for H1/H2/H3 and inline marks). */
  glyph?: string;
  /** Visual style applied to the glyph badge for inline mark items. */
  glyphFormat?: 'bold' | 'italic' | 'underline';
  /**
   * Inline marks (bold/italic/underline) don't clear block structure.
   * Set `true` to skip the `clearNodes()` call in `selectItem`.
   */
  inline?: boolean;
  keywords: string[];
  run: (chain: ChainedCommands) => ChainedCommands;
}

/**
 * Splits the textblock at the soft breaks around `pos`, so that a block command
 * changes only the visual line the caret is on. Leaves the caret at `pos`.
 */
function isolateVisualLine(tr: Transaction, pos: number): void {
  const $pos = tr.doc.resolve(pos);
  let before: number | null = null;
  let after: number | null = null;
  $pos.parent.forEach((child, offset) => {
    if (child.type.name !== 'hardBreak') return;
    if (offset < $pos.parentOffset) before = $pos.start() + offset;
    else after ??= $pos.start() + offset;
  });
  if (after !== null) tr.delete(after, after + 1).split(after);
  tr.setSelection(TextSelection.create(tr.doc, pos));
  if (before !== null) tr.delete(before, before + 1).split(before);
}

/**
 * Linear-style WYSIWYG markdown editor. Always editable — you type markdown and it
 * transforms live (`# ` heading, `- ` bullet, `[] ` or `- [ ] ` checklist, `**bold**`,
 * `> ` quote, ``` code, `---` rule). Type `/` on a new line or after a space to pick a
 * block from a menu instead. Select text to get a floating toolbar (bold, italic,
 * underline, inline code, link).
 *
 * Keys beyond TipTap's own: Ctrl/Cmd+K adds or edits a link, Ctrl/Cmd+Shift+7 toggles a
 * checklist, and Ctrl/Cmd+Enter checks the current checklist item. Outside a checklist
 * Ctrl/Cmd+Enter does nothing here and bubbles, so that the host can submit its form.
 *
 * To show saved markdown without editing it, use `app-markdown-view`.
 *
 * When a host `upload` handler is supplied, the editor also accepts **attachments**:
 * paste, drag-and-drop, or the Attach button. Images render inline; other file types
 * become download chips. Reads/writes plain **markdown** and **autosaves**: it emits
 * `contentSave` shortly after you stop typing and on blur, so the host can PATCH
 * without a Save button.
 */
@Component({
  selector: 'app-markdown-editor',
  imports: [InputFeedback],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./markdown-prose.css', './markdown-editor.css'],
  host: { class: 'md-editor' },
  template: `
    <div
      class="md-shell"
      [class.md-shell--drag]="dragActive()"
      (dragenter)="onDragEnter($event)"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event)"
      (drop)="onShellDrop($event)"
    >
      <div #host class="md-host"></div>
      @if (maxLength(); as limit) {
        <app-input-feedback [feedbackId]="feedbackId" label="Description" [value]="markdownValue()" [maxLength]="limit" />
        <p [id]="noticeId" class="md-limit-notice" aria-live="polite" aria-atomic="true">{{ limitNotice() }}</p>
      }

      @if (dragActive()) {
        <div class="md-dropzone" aria-hidden="true">
          <i class="pi pi-paperclip" aria-hidden="true"></i>
          <span>Drop files to attach</span>
        </div>
      }

      @if (canAttach()) {
        <div class="md-toolbar">
          <button
            type="button"
            class="md-attach"
            (click)="triggerFilePicker()"
            [attr.aria-label]="'Attach files'"
          >
            <i class="pi pi-paperclip" aria-hidden="true"></i>
            <span>Attach</span>
          </button>
          <span class="md-toolbar-hint">or paste / drop a file</span>

          @if (uploads().length) {
            <ul class="md-uploads" aria-live="polite">
              @for (task of uploads(); track task.id) {
                <li class="md-upload" [class.md-upload--error]="task.status === 'error'">
                  @if (task.status === 'uploading') {
                    <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                    <span class="md-upload__name">{{ task.name }}</span>
                    <span class="md-upload__state">Uploading…</span>
                  } @else {
                    <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                    <span class="md-upload__name">{{ task.name }}</span>
                    <span class="md-upload__state">{{ task.message }}</span>
                    @if (task.retriable) {
                      <button type="button" class="md-upload__btn" (click)="retryUpload(task)">Retry</button>
                    }
                    <button
                      type="button"
                      class="md-upload__btn md-upload__btn--dismiss"
                      (click)="dismissUpload(task.id)"
                      aria-label="Dismiss"
                    >
                      <i class="pi pi-times" aria-hidden="true"></i>
                    </button>
                  }
                </li>
              }
            </ul>
          }
        </div>
      }

      <input
        #fileInput
        type="file"
        class="md-file-input"
        multiple
        (change)="onFilesSelected($event)"
      />
    </div>

    <!-- Portaled to <body> in ngAfterViewInit so the dialog/scroll container can't clip it. -->
    <div
      #slashMenu
      [id]="menuId"
      class="slash-menu"
      role="listbox"
      aria-label="Insert block"
      [hidden]="!slashOpen()"
      [style.left.px]="menuPos().left"
      [style.top.px]="menuPos().top"
      (mousedown)="$event.preventDefault()"
    >
      @for (item of filteredItems(); track item.id; let i = $index) {
        <button
          type="button"
          class="slash-item"
          role="option"
          [id]="optionId(item.id)"
          [attr.aria-selected]="i === activeIndex()"
          [class.is-active]="i === activeIndex()"
          (click)="selectItem(item)"
          (mousemove)="activeIndex.set(i)"
        >
          <span class="slash-ic" aria-hidden="true">
            @if (item.glyph) {
              <span
                class="slash-glyph"
                [class.slash-glyph--bold]="item.glyphFormat === 'bold'"
                [class.slash-glyph--italic]="item.glyphFormat === 'italic'"
                [class.slash-glyph--underline]="item.glyphFormat === 'underline'"
              >{{ item.glyph }}</span>
            } @else {
              <i [class]="item.icon"></i>
            }
          </span>
          <span class="slash-text">
            <span class="slash-label">{{ item.label }}</span>
            <span class="slash-hint">{{ item.hint }}</span>
          </span>
        </button>
      }
    </div>

    <!-- @ Mention picker — portaled to <body>. Opens when typing @ followed by a name. -->
    <div
      #mentionMenu
      [id]="mentionMenuId"
      class="mention-menu"
      role="listbox"
      aria-label="Mention a person"
      [hidden]="!mentionOpen()"
      [style.left.px]="mentionPos().left"
      [style.top.px]="mentionPos().top"
      (mousedown)="$event.preventDefault()"
    >
      @if (mentionLoading()) {
        <div class="mention-loading" aria-live="polite">
          <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
          <span>Searching…</span>
        </div>
      }
      @for (item of mentionItems(); track item.id; let i = $index) {
        <button
          type="button"
          class="mention-item"
          role="option"
          [id]="mentionOptionId(item.id)"
          [attr.aria-selected]="i === mentionActiveIndex()"
          [class.is-active]="i === mentionActiveIndex()"
          (click)="selectMention(item)"
          (mousemove)="mentionActiveIndex.set(i)"
        >
          {{ item.label }}
        </button>
      }
      @if (!mentionLoading() && !mentionItems().length) {
        <div class="mention-empty">No results</div>
      }
    </div>

    <!-- Floating format bar — portaled to <body>. Appears on non-empty text selection. -->
    <div
      #formatBar
      class="fmt-bar"
      role="toolbar"
      aria-label="Text formatting"
      [hidden]="!formatBarOpen()"
      [style.left.px]="formatBarPos().left"
      [style.top.px]="formatBarPos().top"
      (mousedown)="$event.preventDefault()"
    >
      <button
        type="button"
        class="fmt-btn"
        [class.is-active]="isBold()"
        [attr.aria-pressed]="isBold()"
        aria-label="Bold"
        [title]="'Bold (' + modKey + 'B)'"
        (click)="applyBold()"
      ><strong aria-hidden="true">B</strong></button>
      <span class="fmt-sep" aria-hidden="true"></span>
      <button
        type="button"
        class="fmt-btn fmt-btn--italic"
        [class.is-active]="isItalic()"
        [attr.aria-pressed]="isItalic()"
        aria-label="Italic"
        [title]="'Italic (' + modKey + 'I)'"
        (click)="applyItalic()"
      ><em aria-hidden="true">I</em></button>
      <span class="fmt-sep" aria-hidden="true"></span>
      <button
        type="button"
        class="fmt-btn"
        [class.is-active]="isUnderline()"
        [attr.aria-pressed]="isUnderline()"
        aria-label="Underline"
        [title]="'Underline (' + modKey + 'U)'"
        (click)="applyUnderline()"
      ><span class="fmt-u-label" aria-hidden="true">U</span></button>
      <span class="fmt-sep" aria-hidden="true"></span>
      <button
        type="button"
        class="fmt-btn"
        [class.is-active]="isCode()"
        [attr.aria-pressed]="isCode()"
        aria-label="Inline code"
        [title]="'Inline code (' + modKey + 'E)'"
        (click)="applyCode()"
      ><i class="pi pi-code" aria-hidden="true"></i></button>
      <span class="fmt-sep" aria-hidden="true"></span>
      <button
        type="button"
        class="fmt-btn"
        [class.is-active]="isLink()"
        [disabled]="isCode()"
        aria-haspopup="dialog"
        [attr.aria-label]="isLink() ? 'Edit link' : 'Add link'"
        [title]="(isLink() ? 'Edit link (' : 'Add link (') + modKey + 'K)'"
        (click)="openLinkEditor()"
      ><i class="pi pi-link" aria-hidden="true"></i></button>
    </div>

    <!-- Link URL field — portaled to <body>. Opened with Ctrl/Cmd+K or the toolbar's link button. -->
    <div
      #linkBar
      class="link-bar"
      role="dialog"
      [attr.aria-label]="linkHref() ? 'Edit link' : 'Add link'"
      [hidden]="!linkOpen()"
      [style.left.px]="linkPos().left"
      [style.top.px]="linkPos().top"
      (keydown)="onLinkKeyDown($event)"
      (focusout)="onLinkFocusOut($event)"
    >
      <div class="link-row">
        <input
          #linkInput
          type="text"
          inputmode="url"
          class="link-input"
          placeholder="Paste or type a link"
          aria-label="Link address"
          autocomplete="off"
          spellcheck="false"
          [attr.aria-invalid]="linkInvalid()"
          [attr.aria-describedby]="linkErrorId"
          (input)="linkInvalid.set(false)"
        />
        <button type="button" class="link-btn link-btn--primary" (click)="applyLink()">Apply</button>
        @if (linkHref()) {
          <button type="button" class="link-btn" (click)="removeLink()">Remove</button>
        }
      </div>
      <p [id]="linkErrorId" class="link-error" aria-live="polite">
        @if (linkInvalid()) { Enter a web or email address, such as example.com. }
      </p>
    </div>
  `,
})
export class MarkdownEditor implements AfterViewInit {
  /** Markdown source. Synced into the editor when it changes externally and the user isn't editing. */
  readonly value = input('');
  readonly placeholder = input('Write something…');
  readonly ariaLabel = input('');
  /** Optional serialized Markdown limit; callers supply their domain's shared constant. */
  readonly maxLength = input<number | null>(null);
  readonly contentChange = output<string>();
  protected readonly markdownValue = signal('');
  protected readonly limitNotice = signal('');
  /**
   * Host-provided uploader. When set, the editor accepts pasted / dropped / picked
   * files: images render inline, other types become download chips. Left unset the
   * attach affordances hide and the editor behaves exactly as before.
   */
  readonly upload = input<UploadHandler | null>(null);
  /** When supplied, typing @ opens a member picker powered by this search function. */
  readonly mentionFetch = input<MentionFetch | null>(null);
  /** Emits the current markdown a beat after typing stops, and immediately on blur. */
  readonly contentSave = output<string>();

  private readonly hostEl = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly slashMenuEl = viewChild.required<ElementRef<HTMLElement>>('slashMenu');
  private readonly formatBarEl = viewChild.required<ElementRef<HTMLElement>>('formatBar');
  private readonly linkBarEl = viewChild.required<ElementRef<HTMLElement>>('linkBar');
  private readonly linkInputEl = viewChild.required<ElementRef<HTMLInputElement>>('linkInput');
  private readonly fileInputEl = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private readonly mentionMenuEl = viewChild.required<ElementRef<HTMLElement>>('mentionMenu');
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);

  // ─── Attachments ────────────────────────────────────────
  protected readonly canAttach = computed(() => !!this.upload());
  protected readonly dragActive = signal(false);
  protected readonly uploads = signal<UploadTask[]>([]);
  /** dragenter/leave fire per child element; counting keeps the overlay from flickering. */
  private dragDepth = 0;
  private nextUploadId = 0;

  private editor: Editor | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last markdown the editor has reconciled with (emitted or received). */
  private lastKnownValue = '';

  /** Cmd on macOS, Ctrl elsewhere — the modifier that opens a link on click. */
  private readonly isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
  /** Shortcut prefix for button titles. */
  protected readonly modKey = this.isMac ? '⌘' : 'Ctrl+';
  /** Hover title on links, teaching the modifier-click affordance. */
  private readonly openLinkHint = `${this.isMac ? '⌘' : 'Ctrl'} + click to open link`;

  // ─── Slash command menu ─────────────────────────────────
  private static nextId = 0;
  /** Unique per instance so multiple editors on a page don't share ARIA ids. */
  private readonly instanceId = MarkdownEditor.nextId++;
  protected readonly menuId = `md-slash-${this.instanceId}`;
  protected readonly mentionMenuId = `md-mention-${this.instanceId}`;
  protected readonly feedbackId = `${this.menuId}-feedback`;
  protected readonly noticeId = `${this.menuId}-limit-notice`;
  protected readonly linkErrorId = `${this.menuId}-link-error`;

  protected readonly slashOpen = signal(false);
  protected readonly slashQuery = signal('');
  protected readonly activeIndex = signal(0);
  protected readonly menuPos = signal<{ left: number; top: number }>({ left: 0, top: 0 });

  /** Doc range covering the `/` and its query text, replaced when an item is chosen. */
  private slashRange: { from: number; to: number } | null = null;
  /** Position of a `/` whose menu was closed with Esc; typing on after it must not reopen the menu. */
  private dismissedSlash: number | null = null;

  // ─── Floating format bar ─────────────────────────────────
  protected readonly formatBarOpen = signal(false);
  protected readonly formatBarPos = signal<{ left: number; top: number }>({ left: 0, top: 0 });
  protected readonly isBold = signal(false);
  protected readonly isItalic = signal(false);
  protected readonly isUnderline = signal(false);
  protected readonly isCode = signal(false);
  protected readonly isLink = signal(false);

  // ─── Link field ──────────────────────────────────────────
  protected readonly linkOpen = signal(false);
  protected readonly linkPos = signal<{ left: number; top: number }>({ left: 0, top: 0 });
  /** Address of the link being edited; empty while adding a new one. */
  protected readonly linkHref = signal('');
  protected readonly linkInvalid = signal(false);

  // ─── @ Mention menu ──────────────────────────────────────
  protected readonly mentionOpen = signal(false);
  protected readonly mentionItems = signal<MentionOption[]>([]);
  protected readonly mentionLoading = signal(false);
  protected readonly mentionActiveIndex = signal(0);
  protected readonly mentionPos = signal<{ left: number; top: number }>({ left: 0, top: 0 });
  private mentionRange: { from: number; to: number } | null = null;
  private dismissedMention: number | null = null;
  private mentionFetchId = 0;
  private lastMentionQuery: string | null = null;

  protected readonly slashItems: SlashItem[] = [
    { id: 'text', label: 'Text', hint: 'Plain paragraph', icon: 'pi pi-align-left',
      keywords: ['text', 'paragraph', 'body', 'plain'], run: (c) => c.setParagraph() },
    { id: 'bold', label: 'Bold', hint: 'Make text bold · Ctrl+B', glyph: 'B',
      glyphFormat: 'bold', inline: true,
      keywords: ['bold', 'strong', 'b'], run: (c) => c.toggleBold() },
    { id: 'italic', label: 'Italic', hint: 'Italicize text · Ctrl+I', glyph: 'I',
      glyphFormat: 'italic', inline: true,
      keywords: ['italic', 'emphasis', 'em', 'i'], run: (c) => c.toggleItalic() },
    { id: 'underline', label: 'Underline', hint: 'Underline text · Ctrl+U', glyph: 'U',
      glyphFormat: 'underline', inline: true,
      keywords: ['underline', 'u'], run: (c) => c.toggleUnderline() },
    { id: 'h1', label: 'Heading 1', hint: 'Large section heading', glyph: 'H1',
      keywords: ['heading', 'title', 'h1', 'big'], run: (c) => c.setHeading({ level: 1 }) },
    { id: 'h2', label: 'Heading 2', hint: 'Medium section heading', glyph: 'H2',
      keywords: ['heading', 'subtitle', 'h2'], run: (c) => c.setHeading({ level: 2 }) },
    { id: 'h3', label: 'Heading 3', hint: 'Small section heading', glyph: 'H3',
      keywords: ['heading', 'h3', 'subheading'], run: (c) => c.setHeading({ level: 3 }) },
    { id: 'bullet', label: 'Bulleted list', hint: 'Simple bulleted list', icon: 'pi pi-list',
      keywords: ['bullet', 'unordered', 'list', 'ul'], run: (c) => c.toggleBulletList() },
    { id: 'ordered', label: 'Numbered list', hint: 'Ordered list with numbers', icon: 'pi pi-sort-numeric-down',
      keywords: ['numbered', 'ordered', 'list', 'ol'], run: (c) => c.toggleOrderedList() },
    { id: 'task', label: 'To-do list', hint: 'Checklist with checkboxes', icon: 'pi pi-check-square',
      keywords: ['todo', 'task', 'checklist', 'checkbox'], run: (c) => c.toggleTaskList() },
    { id: 'quote', label: 'Quote', hint: 'Capture a quotation', icon: 'pi pi-comment',
      keywords: ['quote', 'blockquote', 'citation'], run: (c) => c.toggleBlockquote() },
    { id: 'code', label: 'Code block', hint: 'Formatted code snippet', icon: 'pi pi-code',
      keywords: ['code', 'snippet', 'pre', 'fenced'], run: (c) => c.toggleCodeBlock() },
    { id: 'divider', label: 'Divider', hint: 'Visual separator', icon: 'pi pi-minus',
      keywords: ['divider', 'rule', 'separator', 'hr'], run: (c) => c.setHorizontalRule() },
  ];

  protected readonly filteredItems = computed(() => {
    const q = this.slashQuery().trim().toLowerCase();
    if (!q) return this.slashItems;
    const terms = (item: SlashItem) => [item.label.toLowerCase(), ...item.keywords];
    const matches = this.slashItems.filter((item) => terms(item).some((term) => term.includes(q)));
    // What starts with the query comes first: "/ta" means "task", not "italic".
    const starts = (item: SlashItem) => Number(terms(item).some((term) => term.startsWith(q)));
    return matches.sort((a, b) => starts(b) - starts(a));
  });

  protected optionId(itemId: string): string {
    return `${this.menuId}-${itemId}`;
  }

  constructor() {
    effect(() => {
      const next = this.value();
      const editor = this.editor;
      if (!editor) return;
      if (next === this.lastKnownValue) return;
      this.lastKnownValue = next;
      if (!editor.isFocused) {
        editor.commands.setContent(next, { emitUpdate: false });
        this.markdownValue.set(this.readMarkdown());
        this.limitNotice.set('');
      }
    });

    effect(() => {
      const dom = this.editor?.view.dom;
      if (!dom) return;
      // role="textbox" does not allow aria-expanded (axe aria-allowed-attr), so the
      // open menu is announced through aria-activedescendant into the listbox.
      if (this.slashOpen()) {
        const active = this.filteredItems()[this.activeIndex()];
        if (active) dom.setAttribute('aria-activedescendant', this.optionId(active.id));
        else dom.removeAttribute('aria-activedescendant');
      } else if (this.mentionOpen()) {
        const active = this.mentionItems()[this.mentionActiveIndex()];
        if (active) dom.setAttribute('aria-activedescendant', this.mentionOptionId(active.id));
        else dom.removeAttribute('aria-activedescendant');
      } else {
        dom.removeAttribute('aria-activedescendant');
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.detachViewportListeners();
      this.detachFormatListeners();
      this.slashMenuEl().nativeElement.remove();
      this.formatBarEl().nativeElement.remove();
      this.linkBarEl().nativeElement.remove();
      this.mentionMenuEl().nativeElement.remove();
      this.editor?.destroy();
      // Positioning runs a frame late; without an editor it stops instead of reading a dead view.
      this.editor = null;
    });
  }

  ngAfterViewInit(): void {
    document.body.appendChild(this.slashMenuEl().nativeElement);
    document.body.appendChild(this.formatBarEl().nativeElement);
    document.body.appendChild(this.linkBarEl().nativeElement);
    document.body.appendChild(this.mentionMenuEl().nativeElement);

    this.editor = new Editor({
      element: this.hostEl().nativeElement,
      content: this.value(),
      editorProps: {
        attributes: {
          class: 'md-prose',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-haspopup': 'listbox',
          'aria-controls': `${this.menuId} ${this.mentionMenuId}`,
          ...(this.ariaLabel() ? { 'aria-label': this.ariaLabel() } : {}),
          ...(this.maxLength() !== null ? { 'aria-describedby': `${this.feedbackId} ${this.noticeId}` } : {}),
        },
        handleKeyDown: (_view, event) => this.onEditorKeyDown(event),
        handlePaste: (view, event, slice) => this.onEditorPaste(view, event, slice),
        handleDrop: (view, event) => this.onEditorDrop(view, event as DragEvent),
        handleClick: (_view, _pos, event) => this.onEditorClickOpenLink(event),
        decorations: ({ doc, selection }) =>
          this.linkOpen() && !selection.empty
            ? DecorationSet.create(doc, [Decoration.inline(selection.from, selection.to, { class: 'md-link-target' })])
            : null,
      },
      extensions: [
        markdownLengthLimit(() => this.maxLength(), () => this.limitNotice.set('Limit reached. Content cannot exceed the character limit.')),
        ...markdownExtensions({ editable: true, linkTitle: this.openLinkHint }),
        Placeholder.configure({ placeholder: () => `${this.placeholder()} Type / for commands` }),
      ],
      onUpdate: () => {
        const markdown = this.readMarkdown();
        this.markdownValue.set(markdown);
        // The host may hand this same value straight back through `value`.
        this.lastKnownValue = markdown;
        this.contentChange.emit(markdown);
        this.scheduleSave();
        this.updateSlashState();
        this.updateMentionState(true);
        this.updateFormatBar();
      },
      onSelectionUpdate: () => {
        this.updateSlashState();
        this.updateMentionState(false);
        this.updateFormatBar();
      },
      onBlur: () => {
        this.flushSave();
        this.closeSlash();
        this.closeMention();
        this.closeFormatBar();
      },
    });
    this.lastKnownValue = this.value();
    this.markdownValue.set(this.readMarkdown());
  }

  /** Moves keyboard focus into the text at once, so the next key typed already lands there. */
  focus(): void {
    this.editor?.view.focus();
  }

  /**
   * The editor is always editable, so a plain click must place the caret to edit —
   * never navigate. Opening a link is a deliberate Ctrl/Cmd+click (same convention as
   * VS Code and note apps). Returns true only when it consumed the click to open.
   */
  private onEditorClickOpenLink(event: MouseEvent): boolean {
    if (!event.metaKey && !event.ctrlKey) return false;
    const anchor = (event.target as HTMLElement | null)?.closest('a');
    const href = anchor?.getAttribute('href');
    // Attachment chips own their own click (download) — never open them as links.
    if (!anchor || !href || anchor.hasAttribute('data-file') || anchor.classList.contains('md-file__download')) {
      return false;
    }
    event.preventDefault();
    window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  }

  // ─── Attachments ────────────────────────────────────────
  /** ProseMirror paste hook — intercepts pasted files (images and others). */
  private onEditorPaste(view: EditorView, event: ClipboardEvent, slice: Slice): boolean {
    if (this.upload()) {
      const files = extractFiles(event.clipboardData);
      if (files.length) {
        event.preventDefault();
        this.handleFiles(files, null);
        return true;
      }
    }
    const max = this.maxLength(), editor = this.editor;
    if (max === null || !editor || markdownSource(editor, view.state.tr.replaceSelection(slice).doc).length <= max) return false;
    event.preventDefault();
    view.dispatch(fitPastedContent(view.state, slice, max, doc => markdownSource(editor, doc)));
    this.limitNotice.set(`Pasted content was trimmed to fit the ${max}-character limit.`);
    return true;
  }

  /** ProseMirror drop hook — uploads dropped files at the drop position. */
  private onEditorDrop(view: Editor['view'], event: DragEvent): boolean {
    if (!this.upload()) return false;
    const files = extractFiles(event.dataTransfer);
    if (!files.length) return false;
    event.preventDefault();
    this.resetDrag();
    const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
    this.handleFiles(files, pos);
    return true;
  }

  protected onDragEnter(event: DragEvent): void {
    if (!this.canAttach() || !hasFiles(event)) return;
    event.preventDefault();
    this.dragDepth++;
    this.dragActive.set(true);
  }

  protected onDragOver(event: DragEvent): void {
    if (!this.canAttach() || !hasFiles(event)) return;
    // Required so the browser fires a drop event over the whole shell (toolbar included).
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  protected onDragLeave(event: DragEvent): void {
    if (!this.canAttach()) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.dragActive.set(false);
  }

  /** Catches drops that land on the toolbar/padding (outside the editable). */
  protected onShellDrop(event: DragEvent): void {
    this.resetDrag();
    if (!this.canAttach()) return;
    // The editor's own handleDrop already claimed drops inside the text.
    if (event.defaultPrevented) return;
    const files = extractFiles(event.dataTransfer);
    if (!files.length) return;
    event.preventDefault();
    this.handleFiles(files, null);
  }

  protected triggerFilePicker(): void {
    this.fileInputEl().nativeElement.click();
  }

  protected onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = ''; // let the same file be picked again later
    if (files.length) this.handleFiles(files, null);
  }

  protected retryUpload(task: UploadTask): void {
    this.removeTask(task.id);
    void this.uploadOne(task.file, task.at);
  }

  protected dismissUpload(id: number): void {
    this.removeTask(id);
  }

  private resetDrag(): void {
    this.dragDepth = 0;
    this.dragActive.set(false);
  }

  private handleFiles(files: File[], at: number | null): void {
    this.editor?.commands.focus();
    for (const file of files) void this.uploadOne(file, at);
  }

  private async uploadOne(file: File, at: number | null): Promise<void> {
    const handler = this.upload();
    if (!handler) return;

    if (file.size > MAX_ATTACHMENT_BYTES) {
      this.addTask(file, at, 'error', {
        message: `Too large. ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB maximum.`,
        retriable: false,
      });
      return;
    }

    const task = this.addTask(file, at, 'uploading');
    try {
      const result = await handler(file);
      this.insertAttachment(result, at);
      this.removeTask(task.id);
    } catch (err) {
      // Never swallow: an upload OR insert failure both surface here.
      console.error('Attachment failed:', err);
      this.setTaskError(task.id);
    }
  }

  private insertAttachment(att: UploadedAttachment, at: number | null): void {
    const editor = this.editor;
    if (!editor) return;

    // Decide from the browser mime type ONLY — never Cloudinary's resourceType,
    // which labels PDFs (and other docs) as 'image', producing a broken <img>.
    const isImage = (att.mimeType ?? '').startsWith('image/');
    const node = isImage
      ? { type: 'image', attrs: { src: att.url, alt: att.name, title: att.name } }
      : {
          type: 'fileAttachment',
          attrs: { href: att.url, name: att.name, size: att.bytes ?? null, mime: att.mimeType ?? null },
        };

    const pos = at != null ? Math.min(at, editor.state.doc.content.size) : null;
    try {
      const chain = editor.chain().focus();
      if (pos != null) chain.insertContentAt(pos, node);
      else chain.insertContent(node);
      // A trailing space after an inline chip keeps typing natural.
      if (!isImage) chain.insertContent(' ');
      chain.run();
    } catch (err) {
      // Graceful fallback: if the node insert ever fails, drop in a plain markdown
      // link so the uploaded file is never lost — it's still downloadable.
      console.error('Attachment node insert failed, falling back to link:', err);
      const link = `[${att.name}](${att.url}) `;
      const chain = editor.chain().focus();
      if (pos != null) chain.insertContentAt(pos, link);
      else chain.insertContent(link);
      chain.run();
    }
    this.scheduleSave();
  }

  private addTask(
    file: File,
    at: number | null,
    status: UploadTask['status'],
    opts?: { message?: string; retriable?: boolean },
  ): UploadTask {
    const task: UploadTask = {
      id: this.nextUploadId++,
      name: file.name,
      status,
      file,
      at,
      message: opts?.message ?? 'Upload failed.',
      retriable: opts?.retriable ?? true,
    };
    this.uploads.update((list) => [...list, task]);
    return task;
  }

  private removeTask(id: number): void {
    this.uploads.update((list) => list.filter((task) => task.id !== id));
  }

  private setTaskError(id: number): void {
    this.uploads.update((list) =>
      list.map((task) => (task.id === id ? { ...task, status: 'error' as const } : task)),
    );
  }

  // ─── Format bar ─────────────────────────────────────────
  protected applyBold(): void { this.editor?.chain().focus().toggleBold().run(); }
  protected applyItalic(): void { this.editor?.chain().focus().toggleItalic().run(); }
  protected applyUnderline(): void { this.editor?.chain().focus().toggleUnderline().run(); }
  protected applyCode(): void { this.editor?.chain().focus().toggleCode().run(); }

  private updateFormatBar(): void {
    const editor = this.editor;
    if (!editor) return;
    const { selection, doc } = editor.state;

    if (selection.empty) { this.closeFormatBar(); return; }
    // A NodeSelection (selected image / file chip) is non-empty but holds no
    // formattable text — never show the formatting bar over it.
    if (selection instanceof NodeSelection) { this.closeFormatBar(); return; }
    // Don't show inside code blocks — formatting doesn't apply there.
    if (selection.$from.parent.type.name === 'codeBlock') { this.closeFormatBar(); return; }
    // Don't show while the slash menu is open.
    if (this.slashOpen()) { this.closeFormatBar(); return; }

    this.isBold.set(editor.isActive('bold'));
    this.isItalic.set(editor.isActive('italic'));
    this.isUnderline.set(editor.isActive('underline'));
    this.isCode.set(editor.isActive('code'));
    this.isLink.set(editor.isActive('link'));

    if (!this.formatBarOpen()) {
      this.formatBarOpen.set(true);
      this.attachFormatListeners();
    }
    this.positionFormatBar();
  }

  private closeFormatBar(): void {
    if (!this.formatBarOpen()) return;
    this.formatBarOpen.set(false);
    this.detachFormatListeners();
  }

  private positionFormatBar(): void {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    this.applyFormatBarPos(rect, 188, 36);

    // Refine with real element dimensions once rendered.
    requestAnimationFrame(() => {
      if (!this.formatBarOpen()) return;
      const sel2 = window.getSelection();
      if (!sel2 || !sel2.rangeCount) return;
      const rect2 = sel2.getRangeAt(0).getBoundingClientRect();
      const el = this.formatBarEl().nativeElement;
      this.applyFormatBarPos(rect2, el.offsetWidth || 188, el.offsetHeight || 36);
    });
  }

  private applyFormatBarPos(selRect: DOMRect, barW: number, barH: number): void {
    const gap = 6;
    const margin = 8;
    let left = selRect.left + selRect.width / 2 - barW / 2;
    let top = selRect.top - barH - gap;
    left = Math.max(margin, Math.min(left, window.innerWidth - barW - margin));
    if (top < margin) top = selRect.bottom + gap;
    this.formatBarPos.set({ left: Math.round(left), top: Math.round(top) });
  }

  private readonly onFormatViewportChange = (): void => {
    if (this.formatBarOpen()) requestAnimationFrame(() => this.positionFormatBar());
    if (this.linkOpen()) requestAnimationFrame(() => this.positionLinkBar());
  };

  private attachFormatListeners(): void {
    window.addEventListener('scroll', this.onFormatViewportChange, true);
    window.addEventListener('resize', this.onFormatViewportChange);
  }

  private detachFormatListeners(): void {
    window.removeEventListener('scroll', this.onFormatViewportChange, true);
    window.removeEventListener('resize', this.onFormatViewportChange);
  }

  // ─── Link field ─────────────────────────────────────────
  /** Opens the URL field for the selected text, or for the whole link the caret is in. */
  protected openLinkEditor(): void {
    const editor = this.editor;
    // Code takes no other formatting, so a link there would be dropped without a word.
    if (!editor || editor.isActive('code') || editor.isActive('codeBlock')) return;
    if (editor.isActive('link')) editor.commands.extendMarkRange('link');
    const href: unknown = editor.getAttributes('link')['href'];
    this.linkHref.set(typeof href === 'string' ? href : '');
    this.linkInvalid.set(false);
    this.closeSlash();
    this.closeFormatBar();
    this.linkOpen.set(true);
    this.attachFormatListeners();
    this.refreshLinkTarget();
    // Shown and focused at once: a key typed a frame later would otherwise replace the selected text.
    this.changeDetector.detectChanges();
    this.positionLinkBar();
    const field = this.linkInputEl().nativeElement;
    field.value = this.linkHref();
    field.focus({ preventScroll: true });
    field.select();
  }

  protected applyLink(): void {
    const editor = this.editor;
    if (!editor) return;
    const typed = this.linkInputEl().nativeElement.value.trim();
    if (!typed) {
      if (this.linkHref()) this.removeLink();
      else this.closeLinkEditor();
      return;
    }
    const href = normalizeLinkHref(typed);
    if (!href) {
      this.linkInvalid.set(true);
      this.linkInputEl().nativeElement.focus();
      return;
    }
    this.closeLinkEditor();
    const { empty, to } = editor.state.selection;
    const chain = editor.chain().focus();
    if (empty) chain.insertContent({ type: 'text', text: typed, marks: [{ type: 'link', attrs: { href } }] });
    else chain.setLink({ href }).setTextSelection(to);
    // What is typed next is not part of the link.
    chain.command(({ tr, state }) => !!tr.removeStoredMark(state.schema.marks['link'])).run();
  }

  protected removeLink(): void {
    this.closeLinkEditor();
    this.editor?.chain().focus().unsetLink().run();
  }

  protected onLinkKeyDown(event: KeyboardEvent): void {
    // Keys typed here must not reach a dialog around the editor: Esc would close it too.
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === 'Escape' || (event.key === 'Enter' && event.target === this.linkInputEl().nativeElement)) {
      event.preventDefault();
      if (event.key === 'Enter') this.applyLink();
      else this.closeLinkEditor();
    }
  }

  protected onLinkFocusOut(event: FocusEvent): void {
    // Switching to another tab to copy an address also takes the focus away; keep the field for that.
    if (!document.hasFocus() || this.linkBarEl().nativeElement.contains(event.relatedTarget as Element | null)) return;
    this.closeLinkEditor(false);
  }

  private closeLinkEditor(refocus = true): void {
    if (!this.linkOpen()) return;
    this.linkOpen.set(false);
    this.detachFormatListeners();
    this.refreshLinkTarget();
    if (refocus) this.focus();
  }

  /** Redraws the text so the mark on the link target follows `linkOpen`. */
  private refreshLinkTarget(): void {
    const view = this.editor?.view;
    view?.dispatch(view.state.tr);
  }

  private positionLinkBar(): void {
    const editor = this.editor;
    if (!editor || !this.linkOpen()) return;
    this.linkPos.set(this.placeBelow(editor.state.selection.from, this.linkBarEl().nativeElement));
  }

  // ─── Keyboard ───────────────────────────────────────────
  /** Returns true when the key was consumed here instead of by TipTap's own shortcuts. */
  private onEditorKeyDown(event: KeyboardEvent): boolean {
    if (this.mentionOpen() && this.onMentionKeyDown(event)) return true;
    if (this.slashOpen() && this.onSlashKeyDown(event)) return true;
    if (event.altKey || event.shiftKey || !this.editor) return false;

    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      // Outside a checklist the key is the host's to submit with, so it keeps bubbling.
      if (toggleChecked(this.editor)) event.stopPropagation();
      return true;
    }
    if (event.key.toLowerCase() === 'k' && (this.isMac ? event.metaKey : event.ctrlKey)) {
      event.preventDefault();
      event.stopPropagation();
      this.openLinkEditor();
      return true;
    }
    return false;
  }

  // ─── Slash menu behaviour ───────────────────────────────
  /** Returns true when the key was consumed by the open menu. */
  private onSlashKeyDown(event: KeyboardEvent): boolean {
    const items = this.filteredItems();
    if (!items.length) return false;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        event.stopPropagation();
        this.activeIndex.set((this.activeIndex() + 1) % items.length);
        this.scrollActiveIntoView();
        return true;
      case 'ArrowUp':
        event.preventDefault();
        event.stopPropagation();
        this.activeIndex.set((this.activeIndex() - 1 + items.length) % items.length);
        this.scrollActiveIntoView();
        return true;
      case 'Enter':
      case 'Tab':
        event.preventDefault();
        event.stopPropagation();
        this.selectItem(items[this.activeIndex()]);
        return true;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.dismissedSlash = this.slashRange?.from ?? null;
        this.closeSlash();
        return true;
      default:
        return false;
    }
  }

  /** Recompute whether a `/` block menu is active for the current caret position. */
  private updateSlashState(): void {
    const editor = this.editor;
    if (!editor) return;
    const { selection, doc } = editor.state;
    if (!selection.empty) return this.closeSlash();

    const { $from } = selection;
    if ($from.parent.type.name === 'codeBlock') return this.closeSlash();

    const cursor = $from.pos;
    const blockStart = $from.start();
    // A soft break (Shift+Enter) starts a new line. Other inline nodes, such as file chips,
    // count as one character of text. Every node is one character long, so offsets match positions.
    const textBefore = doc.textBetween(blockStart, cursor, '\n', (leaf) => (leaf.type.name === 'hardBreak' ? '\n' : '\ufffc'));
    // `\s` includes the no-break space.
    const match = /(?:^|\s)\/([^\s/]*)$/.exec(textBefore);
    if (!match) {
      this.dismissedSlash = null;
      return this.closeSlash();
    }

    const from = blockStart + match.index + match[0].indexOf('/');
    if (from === this.dismissedSlash) return this.closeSlash();
    // The list changed, so an earlier arrow key or hover no longer points at the same item.
    if (match[1] !== this.slashQuery()) this.activeIndex.set(0);
    this.slashRange = { from, to: cursor };
    this.slashQuery.set(match[1]);

    if (!this.filteredItems().length) return this.closeSlash();

    if (!this.slashOpen()) {
      this.slashOpen.set(true);
      this.attachViewportListeners();
    }
    this.positionMenu(from);
  }

  protected selectItem(item: SlashItem): void {
    const editor = this.editor;
    const range = this.slashRange;
    if (!editor || !range) return;
    this.closeSlash();
    const tr = editor.state.tr.delete(range.from, range.to);
    if (!item.inline) isolateVisualLine(tr, range.from);
    // Its own undo step, so one undo gives back the typed "/todo" and not less.
    closeHistory(tr);
    editor.view.dispatch(tr);
    const base = editor.chain().focus();
    // Block items need clearNodes() to lift the cursor out of any wrapper (quote/list).
    // Inline marks must NOT call clearNodes() or they'd collapse the block structure.
    const chain = item.inline ? base : base.clearNodes();
    item.run(chain).run();
    this.scheduleSave();
  }

  private closeSlash(): void {
    if (!this.slashOpen()) return;
    this.slashOpen.set(false);
    this.slashQuery.set('');
    this.activeIndex.set(0);
    this.slashRange = null;
    this.detachViewportListeners();
  }

  private positionMenu(pos: number): void {
    const editor = this.editor;
    if (!editor) return;
    const coords = editor.view.coordsAtPos(pos);
    this.menuPos.set({ left: Math.round(coords.left), top: Math.round(coords.bottom + 6) });
    requestAnimationFrame(() => this.clampMenu(pos));
  }

  private clampMenu(pos: number): void {
    if (!this.editor || !this.slashOpen()) return;
    this.menuPos.set(this.placeBelow(pos, this.slashMenuEl().nativeElement));
  }

  /** Where a floating element goes under the text at `pos`: above it when there is no room, always on screen. */
  private placeBelow(pos: number, element: HTMLElement): { left: number; top: number } {
    const rect = element.getBoundingClientRect();
    const coords = this.editor!.view.coordsAtPos(pos);
    const gap = 6;
    const margin = 8;

    let top = coords.bottom + gap;
    if (top + rect.height > window.innerHeight - margin) {
      const above = coords.top - rect.height - gap;
      top = above >= margin ? above : Math.max(margin, window.innerHeight - rect.height - margin);
    }
    let left = coords.left;
    if (left + rect.width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - rect.width - margin);
    }
    return { left: Math.round(left), top: Math.round(top) };
  }

  private scrollActiveIntoView(): void {
    requestAnimationFrame(() => {
      const active = this.slashMenuEl().nativeElement.querySelector('.slash-item.is-active');
      active?.scrollIntoView({ block: 'nearest' });
    });
  }

  private readonly onViewportChange = (): void => {
    if (this.slashOpen() && this.slashRange) this.positionMenu(this.slashRange.from);
    if (this.mentionOpen() && this.mentionRange) this.positionMentionMenu(this.mentionRange.from);
  };

  private viewportListenerDepth = 0;

  private attachViewportListeners(): void {
    if (this.viewportListenerDepth++ === 0) {
      window.addEventListener('scroll', this.onViewportChange, true);
      window.addEventListener('resize', this.onViewportChange);
    }
  }

  private detachViewportListeners(): void {
    if (--this.viewportListenerDepth <= 0) {
      this.viewportListenerDepth = 0;
      window.removeEventListener('scroll', this.onViewportChange, true);
      window.removeEventListener('resize', this.onViewportChange);
    }
  }

  // ─── @ Mention methods ───────────────────────────────────
  protected mentionOptionId(itemId: string): string {
    return `${this.mentionMenuId}-${itemId}`;
  }

  protected selectMention(item: MentionOption): void {
    const editor = this.editor;
    const range = this.mentionRange;
    if (!editor || !range) return;
    this.closeMention();
    const { schema } = editor.state;
    const mentionType = schema.nodes['mention'];
    if (!mentionType) return;
    const node = mentionType.create({ id: item.id, label: item.label });
    const tr = editor.state.tr.replaceWith(range.from, range.to, [node, schema.text(' ')]);
    closeHistory(tr);
    editor.view.dispatch(tr);
    editor.commands.focus();
    this.scheduleSave();
  }

  private updateMentionState(allowOpen: boolean): void {
    const editor = this.editor;
    if (!editor || !this.mentionFetch()) return this.closeMention();
    if (this.slashOpen()) return this.closeMention();
    const { selection } = editor.state;
    if (!selection.empty) return this.closeMention();
    const { $from } = selection;
    if ($from.parent.type.name === 'codeBlock') return this.closeMention();
    const cursor = $from.pos;
    const blockStart = $from.start();
    const textBefore = editor.state.doc.textBetween(blockStart, cursor, '\n', (leaf) =>
      leaf.type.name === 'hardBreak' ? '\n' : '￼',
    );
    const match = /(?:^|\s)@([^\s@]*)$/.exec(textBefore);
    if (!match) {
      this.dismissedMention = null;
      return this.closeMention();
    }
    const from = blockStart + match.index + match[0].indexOf('@');
    if (from === this.dismissedMention) return this.closeMention();
    // Only open from actual edits, not from cursor repositioning onto existing @words.
    if (!this.mentionOpen() && !allowOpen) return;
    this.mentionRange = { from, to: cursor };
    const query = match[1];
    if (!this.mentionOpen()) {
      this.mentionOpen.set(true);
      this.attachViewportListeners();
      this.mentionActiveIndex.set(0);
    }
    this.positionMentionMenu(from);
    if (query !== this.lastMentionQuery) {
      this.lastMentionQuery = query;
      this.mentionActiveIndex.set(0);
      void this.runMentionFetch(query);
    }
  }

  private async runMentionFetch(query: string): Promise<void> {
    const id = ++this.mentionFetchId;
    const fetch = this.mentionFetch();
    if (!fetch) return;
    this.mentionLoading.set(true);
    try {
      const items = await fetch(query);
      if (id !== this.mentionFetchId) return;
      this.mentionItems.set(items);
    } catch {
      if (id === this.mentionFetchId) this.mentionItems.set([]);
    } finally {
      if (id === this.mentionFetchId) this.mentionLoading.set(false);
    }
  }

  private positionMentionMenu(pos: number): void {
    if (!this.editor || !this.mentionOpen()) return;
    const coords = this.editor.view.coordsAtPos(pos);
    this.mentionPos.set({ left: Math.round(coords.left), top: Math.round(coords.bottom + 6) });
    requestAnimationFrame(() => this.clampMentionMenu(pos));
  }

  private clampMentionMenu(pos: number): void {
    if (!this.editor || !this.mentionOpen()) return;
    this.mentionPos.set(this.placeBelow(pos, this.mentionMenuEl().nativeElement));
  }

  private closeMention(): void {
    if (!this.mentionOpen()) return;
    ++this.mentionFetchId;
    this.mentionOpen.set(false);
    this.mentionItems.set([]);
    this.mentionLoading.set(false);
    this.mentionActiveIndex.set(0);
    this.mentionRange = null;
    this.lastMentionQuery = null;
    this.detachViewportListeners();
  }

  private onMentionKeyDown(event: KeyboardEvent): boolean {
    const items = this.mentionItems();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        event.stopPropagation();
        if (items.length) {
          this.mentionActiveIndex.set((this.mentionActiveIndex() + 1) % items.length);
          this.scrollMentionIntoView();
        }
        return true;
      case 'ArrowUp':
        event.preventDefault();
        event.stopPropagation();
        if (items.length) {
          this.mentionActiveIndex.set((this.mentionActiveIndex() - 1 + items.length) % items.length);
          this.scrollMentionIntoView();
        }
        return true;
      case 'Enter':
      case 'Tab': {
        const item = items[this.mentionActiveIndex()];
        if (!item) return false;
        event.preventDefault();
        event.stopPropagation();
        this.selectMention(item);
        return true;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.dismissedMention = this.mentionRange?.from ?? null;
        this.closeMention();
        return true;
      default:
        return false;
    }
  }

  private scrollMentionIntoView(): void {
    requestAnimationFrame(() => {
      const active = this.mentionMenuEl().nativeElement.querySelector('.mention-item.is-active');
      active?.scrollIntoView({ block: 'nearest' });
    });
  }

  // ─── Autosave ───────────────────────────────────────────
  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.emitSave(), 900);
  }

  private flushSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.emitSave();
  }

  private emitSave(): void {
    const markdown = this.readMarkdown();
    if (this.maxLength() !== null && markdown.length > this.maxLength()!) return;
    this.lastKnownValue = markdown;
    this.contentSave.emit(markdown);
  }

  private readMarkdown(): string {
    const storage = this.editor?.storage as { markdown?: { getMarkdown(): string } } | undefined;
    return storage?.markdown?.getMarkdown() ?? '';
  }
}
