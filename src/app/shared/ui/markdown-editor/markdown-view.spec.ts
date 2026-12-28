import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MarkdownView } from './markdown-view';

describe('MarkdownView', () => {
  let fixture: ComponentFixture<MarkdownView>;

  function render(value: string): HTMLElement {
    fixture = TestBed.createComponent(MarkdownView);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('ariaLabel', 'Ticket description');
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders formatted markdown that cannot be edited', () => {
    const el = render('## Scope\n\n- [ ] Verify\n- [x] Fix\n\nSee [guide](https://example.com)');
    expect(el.querySelector('h2')?.textContent).toBe('Scope');
    expect([...el.querySelectorAll('input')].map((box) => [box.checked, box.disabled])).toEqual([[false, true], [true, true]]);
    expect(el.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
    expect(el.textContent).not.toMatch(/##|\[[ x]\]/);
    const content = el.querySelector('.md-prose');
    expect(content?.getAttribute('contenteditable')).toBe('false');
    expect(content?.getAttribute('role')).toBe('group');
  });

  it('follows the value', () => {
    const el = render('one');
    fixture.componentRef.setInput('value', '**two**');
    fixture.detectChanges();
    expect(el.querySelector('strong')?.textContent).toBe('two');
    expect(el.textContent).not.toContain('one');
  });

  it('drops scripts, event handlers and unsafe links', () => {
    const el = render('<script>alert(1)</script><img src="x" onerror="alert(1)"> [x](javascript:alert(1)) <a href="javascript:alert(1)">y</a>');
    expect(el.querySelector('script, [onerror], a[href^="javascript"]')).toBeNull();
  });
});
