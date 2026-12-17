import { TestBed } from '@angular/core/testing';

import { PublicMarkdown, renderPublicMarkdown } from './public-markdown';

describe('PublicMarkdown', () => {
  function render(source: string): HTMLElement {
    const fixture = TestBed.createComponent(PublicMarkdown);
    fixture.componentRef.setInput('source', source);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.public-md');
  }

  it('renders paragraphs, line breaks and inline styles', () => {
    const el = render('First **bold** and *italic*\nwith `a * b * c`\n\nSecond \\*plain\\* snake_case_name');
    expect(el.querySelectorAll('p')).toHaveLength(2);
    expect(el.querySelector('br')).toBeTruthy();
    expect(el.querySelector('strong')?.textContent).toBe('bold');
    expect(el.querySelector('em')?.textContent).toBe('italic');
    expect(el.querySelector('code')?.textContent).toBe('a * b * c');
    expect(el.textContent).toContain('Second *plain* snake_case_name');
    expect(el.querySelectorAll('em')).toHaveLength(1);
  });

  it('opens links and pasted URLs in a new tab without a referrer', () => {
    const el = render('See [the guide](https://example.com/a?x=1&y=2) or https://example.com/some_long_path.');
    const links = [...el.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://example.com/a?x=1&y=2',
      'https://example.com/some_long_path',
    ]);
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
    }
    expect(el.textContent?.endsWith('.')).toBe(true);
  });

  it('does not nest links when the label is a URL', () => {
    const el = render('[https://example.com](https://example.com)');
    expect(el.querySelectorAll('a')).toHaveLength(1);
    expect(el.textContent).toBe('https://example.com');
  });

  it('shows images as previews that open the original', () => {
    const el = render('Broken:\n\n![site photo](https://res.cloudinary.com/x/image/upload/v1/site_photo_1.png)');
    const image = el.querySelector<HTMLImageElement>('a > img');
    expect(image?.alt).toBe('site photo');
    expect(image?.parentElement?.getAttribute('href')).toBe(image?.getAttribute('src'));
  });

  it('turns the file chips the server saves into links instead of showing their HTML', () => {
    const el = render(
      'Log attached\n\n<a href="https://res.cloudinary.com/x/raw/upload/v1/a.pdf" data-name="Q&amp;A &lt;final&gt;.pdf" data-size="2048" ' +
      'data-mime="application/pdf" data-file="true" class="md-file" target="_blank" rel="noopener noreferrer">Q&amp;A &lt;final&gt;.pdf</a>',
    );
    const link = el.querySelector('a');
    expect(link?.textContent).toBe('Q&A <final>.pdf');
    expect(link?.getAttribute('href')).toBe('https://res.cloudinary.com/x/raw/upload/v1/a.pdf');
    expect(el.textContent).not.toContain('data-file');
  });

  it('renders the lists, headings, quotes and code that staff edits can add', () => {
    const el = render('## Steps\n\n- one\n- [x] two\n\n3. three\n4. four\n\n> quoted\n\n```\n<b>raw</b> **x**\n```\n\n---\n\n<u>under</u>');
    expect(el.querySelector('h3')?.textContent).toBe('Steps');
    expect(el.querySelectorAll('ul li')).toHaveLength(2);
    expect(el.querySelector('ol')?.getAttribute('start')).toBe('3');
    expect(el.querySelector('blockquote p')?.textContent).toBe('quoted');
    expect(el.querySelector('pre code')?.textContent).toBe('<b>raw</b> **x**');
    expect(el.querySelector('hr')).toBeTruthy();
    expect(el.querySelector('u')?.textContent).toBe('under');
  });

  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '[click](javascript:alert(1))',
    '![x](javascript:alert(1))',
    '![x" onerror="alert(1)](https://example.com/a.png)',
    '[x](https://example.com/"onmouseover="alert(1))',
    'https://example.com/"onmouseover="alert(1)',
    '`<img src=x onerror=alert(1)>`',
    '<a href="javascript:alert(1)" data-file="true">x</a>',
    '<a href="https://example.com/&quot; onclick=&quot;alert(1)" data-name="&lt;img src=x onerror=alert(1)&gt;" data-file="true">x</a>',
    '<a href="https://example.com/a" data-name="<img src=x onerror=alert(1)>" data-file="true">x</a>',
    '0<svg onload=alert(1)>',
  ])('never turns typed text into active markup: %s', (source) => {
    // Checked on the raw output too, so the sanitizer is a second layer and not the only one.
    const raw = document.createElement('template');
    raw.innerHTML = renderPublicMarkdown(source);
    for (const root of [raw.content, render(source)]) {
      expect(root.querySelector('script, svg, iframe')).toBeNull();
      for (const element of root.querySelectorAll('*')) {
        expect([...element.attributes].filter((attr) => attr.name.startsWith('on'))).toEqual([]);
        for (const name of ['href', 'src']) {
          const url = element.getAttribute(name);
          if (url !== null) expect(url).toMatch(/^https?:\/\//);
        }
      }
    }
  });

  it.each(['**a ', '*a ', '`', '[a](https://', '&lt;a ', '<a ', '![', '> ', '__a ', 'https://a.b/((', '- '])(
    'stays fast on a long run of %j',
    (unit) => {
      const started = performance.now();
      renderPublicMarkdown(unit.repeat(Math.ceil(5000 / unit.length)));
      expect(performance.now() - started).toBeLessThan(1000);
    },
  );
});
