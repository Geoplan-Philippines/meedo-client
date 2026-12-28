import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Editor } from '@tiptap/core';
import { vi } from 'vitest';
import { TICKET_DESCRIPTION_MAX_LENGTH } from '../../../modules/tickets/tickets.constants';
import { MarkdownEditor } from './markdown-editor';
import { markdownSource } from './markdown-limit';

describe('MarkdownEditor length validation', () => {
  let fixture: ComponentFixture<MarkdownEditor>;
  let editor: Editor;
  const paste = () => new Event('paste', { cancelable: true }) as ClipboardEvent;
  async function mount(value: string, maxLength: number | null = TICKET_DESCRIPTION_MAX_LENGTH) {
    fixture = TestBed.createComponent(MarkdownEditor);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('maxLength', maxLength);
    fixture.componentRef.setInput('ariaLabel', 'Ticket description');
    fixture.detectChanges(); await fixture.whenStable();
    editor = (fixture.componentInstance as unknown as { editor: Editor }).editor;
  }

  it('keeps the textbox free of aria-expanded, which role="textbox" does not allow', async () => {
    await mount('');
    const dom = editor.view.dom;
    expect(dom.getAttribute('role')).toBe('textbox');
    expect(dom.hasAttribute('aria-expanded')).toBe(false);
    expect(dom.getAttribute('aria-haspopup')).toBe('listbox');
    expect(dom.getAttribute('aria-controls')).toBeTruthy();
  });

  it('truncates a large text paste, immediately updates the counter, and saves only bounded source', async () => {
    await mount('');
    const saved = vi.fn(); fixture.componentInstance.contentSave.subscribe(saved);
    const changed = vi.fn(); fixture.componentInstance.contentChange.subscribe(changed);
    editor.view.pasteText('x'.repeat(TICKET_DESCRIPTION_MAX_LENGTH + 100), paste());
    fixture.detectChanges();
    expect(markdownSource(editor).length).toBe(TICKET_DESCRIPTION_MAX_LENGTH);
    expect(fixture.nativeElement.textContent).toContain('5000 / 5000');
    expect(fixture.nativeElement.querySelector('.md-limit-notice').textContent).toContain('trimmed');
    expect(fixture.nativeElement.querySelector('.md-limit-notice').getAttribute('aria-live')).toBe('polite');
    expect(editor.view.dom.getAttribute('aria-describedby')).toContain('feedback');
    editor.view.dom.dispatchEvent(new FocusEvent('blur'));
    expect(changed).toHaveBeenLastCalledWith('x'.repeat(TICKET_DESCRIPTION_MAX_LENGTH));
    expect(saved).toHaveBeenLastCalledWith('x'.repeat(TICKET_DESCRIPTION_MAX_LENGTH));
  });

  it('counts serialized formatting and rejects overflow from typing, formatting and attachment insertion', async () => {
    await mount('x'.repeat(20), 20);
    editor.commands.setTextSelection(21);
    editor.commands.insertContent('extra');
    expect(markdownSource(editor)).toBe('x'.repeat(20));
    editor.commands.selectAll(); editor.commands.toggleBold();
    expect(markdownSource(editor)).toBe('x'.repeat(20));
    editor.commands.setTextSelection(21);
    editor.commands.insertContent({ type: 'image', attrs: { src: 'https://example.com/long-image-url.png' } });
    expect(markdownSource(editor)).toBe('x'.repeat(20));
  });

  it('trims only the pasted rich content, preserving existing prefix, suffix and formatting', async () => {
    await mount('**prefix** suffix', 40);
    editor.commands.setTextSelection(7);
    editor.view.pasteHTML('<p><em>' + 'y'.repeat(100) + '</em></p>', paste());
    const source = markdownSource(editor);
    expect(source.length).toBeLessThanOrEqual(40);
    expect(source).toContain('prefix');
    expect(source).toContain('suffix');
    expect(editor.getHTML()).toContain('<strong>');
    expect(editor.getHTML()).toContain('<em>');
    expect(source).toContain('y');
  });

  it('replaces selected text at the limit and permits undo and deletion', async () => {
    await mount('x'.repeat(20), 20);
    editor.commands.setTextSelection({ from: 1, to: 11 });
    editor.view.pasteText('y'.repeat(100), paste());
    expect(markdownSource(editor)).toBe('y'.repeat(10) + 'x'.repeat(10));
    editor.commands.undo();
    expect(markdownSource(editor)).toBe('x'.repeat(20));
    editor.commands.selectAll(); editor.commands.deleteSelection();
    expect(markdownSource(editor)).toBe('');
  });

  it('does not limit unconfigured shared-editor consumers', async () => {
    await mount('', null);
    editor.commands.insertContent('x'.repeat(TICKET_DESCRIPTION_MAX_LENGTH + 1));
    expect(markdownSource(editor).length).toBe(TICKET_DESCRIPTION_MAX_LENGTH + 1);
    expect(fixture.nativeElement.querySelector('app-input-feedback')).toBeNull();
  });

  it('does not split a pasted emoji at the character boundary', async () => {
    await mount('a', 20);
    editor.commands.setTextSelection(2);
    editor.view.pasteText('😀'.repeat(20), paste());
    expect(markdownSource(editor)).toBe('a' + '😀'.repeat(9));
  });
});

describe('MarkdownEditor authoring', () => {
  let fixture: ComponentFixture<MarkdownEditor>;
  let editor: Editor;

  beforeEach(() => {
    // jsdom has no text layout; the menus only need some rectangle to sit next to.
    const rects = () => [new DOMRect(0, 0, 1, 1)] as unknown as DOMRectList;
    Object.assign(Range.prototype, { getClientRects: rects, getBoundingClientRect: () => new DOMRect(0, 0, 1, 1) });
    Element.prototype.scrollIntoView = () => {};
  });

  async function mount(value = '') {
    fixture = TestBed.createComponent(MarkdownEditor);
    fixture.componentRef.setInput('value', value);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    editor = (fixture.componentInstance as unknown as { editor: Editor }).editor;
    fixture.componentInstance.focus();
  }
  afterEach(() => fixture.nativeElement.remove());

  /** Types like a keyboard: input rules see every character, as they do in the browser. */
  function type(text: string) {
    for (const char of text) {
      const { from, to } = editor.state.selection;
      const { view } = editor;
      if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, char, () => view.state.tr.insertText(char, from, to)))) {
        view.dispatch(view.state.tr.insertText(char, from, to));
      }
    }
    fixture.detectChanges();
  }
  function press(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    editor.view.dom.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }
  /** The document without the empty last paragraph TipTap keeps for the caret. */
  const markdown = () => markdownSource(editor).trimEnd();
  const menu = () => [...document.querySelectorAll('.slash-menu:not([hidden]) .slash-label')].map((label) => label.textContent);

  it('starts a heading on Space, never on Enter', async () => {
    await mount();
    type('##'); press('Enter'); type('body');
    expect(editor.getHTML()).toBe('<p>##</p><p>body</p>');
    editor.commands.clearContent();
    type('### Three'); press('Enter'); type('body');
    expect(markdown()).toBe('### Three\n\nbody');
  });

  it('turns a heading back into a paragraph with Backspace at its start', async () => {
    await mount('intro\n\n## Title');
    editor.commands.setTextSelection(8);
    press('Backspace');
    expect(markdown()).toBe('intro\n\nTitle');
    editor.commands.clearContent();
    type('## '); press('Backspace');
    expect(editor.isActive('paragraph')).toBe(true);
    expect(editor.getText().trim()).toBe('');
  });

  it('gives back the typed characters with one undo after a shortcut', async () => {
    await mount();
    type('first'); press('Enter'); type('## ');
    editor.commands.undo();
    expect(editor.getText({ blockSeparator: '|' }).trimEnd()).toBe('first|##');
  });

  it('opens the slash menu on every new visual line, in paragraphs and headings', async () => {
    for (const start of ['', '## ']) {
      await mount();
      type(start + '/');
      expect(menu().length).toBeGreaterThan(5);
      for (const init of [{ shiftKey: true }, {}]) {
        editor.commands.clearContent();
        type(start + 'line'); press('Enter', init); type('/');
        expect(menu().length).toBeGreaterThan(5);
      }
      fixture.destroy();
    }
    await mount();
    type('a\u00a0/');
    expect(menu().length).toBeGreaterThan(5);
    editor.commands.clearContent();
    type('and/or');
    expect(menu()).toEqual([]);
  });

  it('filters as you type, starts again from the first match and inserts it on the current line only', async () => {
    await mount();
    type('one'); press('Enter', { shiftKey: true });
    type('/'); press('ArrowDown'); press('ArrowDown');
    type('ta');
    expect(menu()[0]).toBe('To-do list');
    press('Enter'); type('two');
    expect(markdown()).toBe('one\n\n- [ ] two');
  });

  it('closes only the slash menu on Esc and keeps it closed while typing on', async () => {
    await mount();
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    type('a'); press('Enter', { shiftKey: true }); type('/');
    press('Escape');
    expect(menu()).toEqual([]);
    type('to');
    expect(menu()).toEqual([]);
    expect(outside).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
    press('Escape');
    expect(outside).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
    document.removeEventListener('keydown', outside);
  });

  it.each(['- [ ] ', '- [] ', '[ ] ', '[] ', '# [] '])('makes a checkbox from "%s"', async (shortcut) => {
    await mount();
    type(shortcut + 'Task');
    expect(markdown()).toBe('- [ ] Task');
  });

  it('turns one bullet into a checkbox and leaves the bullets around it', async () => {
    await mount('- one\n- two\n- three');
    editor.commands.setTextSelection(10);
    type('[x] ');
    expect(markdown()).toBe('- one\n\n- [x] two\n\n- three');
  });

  it('toggles a checklist with Ctrl+Shift+7 and a checkbox with Ctrl+Enter, which otherwise reaches the host', async () => {
    await mount();
    const host = vi.fn();
    fixture.nativeElement.addEventListener('keydown', host);
    const submits = () => host.mock.calls.filter(([event]) => event.key === 'Enter').length;

    type('Task');
    press('Enter', { ctrlKey: true });
    expect(submits()).toBe(1);
    expect(markdown()).toBe('Task');

    press('7', { ctrlKey: true, shiftKey: true });
    expect(markdown()).toBe('- [ ] Task');
    press('Enter', { ctrlKey: true });
    expect(markdown()).toBe('- [x] Task');
    expect(submits()).toBe(1);
    press('7', { ctrlKey: true, shiftKey: true });
    expect(markdown()).toBe('Task');
  });

  it('adds, edits and refuses links from the Ctrl+K field', async () => {
    await mount('see docs');
    const field = () => document.querySelector<HTMLInputElement>('.link-bar:not([hidden]) input');
    const enter = (value: string) => {
      field()!.value = value;
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    editor.commands.setTextSelection({ from: 5, to: 9 });
    press('k', { ctrlKey: true });
    expect(document.activeElement).toBe(field());
    enter('javascript:alert(1)');
    expect(field()?.getAttribute('aria-invalid')).toBe('true');
    enter('example.com');
    expect(field()).toBeNull();
    type(' now');
    expect(markdown()).toBe('see [docs](https://example.com) now');

    editor.commands.setTextSelection(7);
    press('k', { ctrlKey: true });
    expect(field()?.value).toBe('https://example.com');
    enter('');
    expect(markdown()).toBe('see docs now');
  });

  it('round-trips checklists, including pasted, empty and mixed ones', async () => {
    const example = '## Scope\n\n- [ ] Verify staging login\n- [x] Fix slash command after soft break';
    await mount(example);
    expect(markdown()).toBe(example);
    editor.commands.clearContent();
    // A real paste event: view.pasteText() skips the markdown parser.
    const clipboardData = { files: [], items: [], getData: (format: string) => (format === 'text/plain' ? example : '') };
    editor.view.dom.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData }));
    expect(editor.getHTML()).toContain('<p>Verify staging login</p>');
    expect(markdown()).toBe(example);

    editor.commands.setContent('- a\n- [ ]\n- [ ] b\n- c');
    const mixed = markdown();
    expect(mixed).toBe('- a\n\n- [ ] \n- [ ] b\n\n- c');
    editor.commands.setContent(mixed);
    expect(markdown()).toBe(mixed);
  });

  it('hints at the slash menu while empty and registers no extension twice', async () => {
    const warn = vi.spyOn(console, 'warn');
    await mount();
    expect(editor.view.dom.querySelector('p')?.getAttribute('data-placeholder')).toContain('Type / for commands');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
