import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input } from '@angular/core';
import { Editor } from '@tiptap/core';

import { markdownExtensions } from './markdown-extensions';

/**
 * Read-only counterpart of `app-markdown-editor`. It renders through the same
 * TipTap schema, so saved markdown looks the same for people who cannot edit it,
 * and HTML outside that schema (scripts, event handlers) is dropped.
 */
@Component({
  selector: 'app-markdown-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './markdown-prose.css',
  template: '',
})
export class MarkdownView {
  readonly value = input('');
  readonly ariaLabel = input.required<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private editor: Editor | null = null;

  constructor() {
    effect(() => {
      const content = this.value();
      if (this.editor) this.editor.commands.setContent(content, { emitUpdate: false });
      else this.editor = this.createEditor(content);
    });
    inject(DestroyRef).onDestroy(() => this.editor?.destroy());
  }

  private createEditor(content: string): Editor {
    return new Editor({
      element: this.host.nativeElement,
      content,
      editable: false,
      editorProps: {
        // TipTap's default role is textbox, which this is not.
        attributes: { class: 'md-prose', role: 'group', 'aria-label': this.ariaLabel() },
      },
      extensions: markdownExtensions({ editable: false }),
    });
  }
}
