import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, input } from '@angular/core';

/**
 * Renders a ticket description for clients without loading the staff editor.
 * It covers the markdown that editor and the intake form save. Any other markup
 * stays visible as text. The result also passes Angular's own HTML sanitizer.
 */
@Component({
  selector: 'app-public-markdown',
  template: `<div class="public-md" [innerHTML]="html()"></div>`,
  styleUrl: './public-markdown.css',
  // The generated elements carry no scoping attribute; every rule sits under .public-md.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicMarkdown {
  readonly source = input<string | null>(null);
  readonly html = computed(() => renderPublicMarkdown(this.source() ?? ''));
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const HTML_UNESCAPES: Record<string, string> = Object.fromEntries(
  Object.entries(HTML_ESCAPES).map(([char, entity]) => [entity, char]),
);

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
const unescapeHtml = (value: string): string =>
  value.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => HTML_UNESCAPES[entity]);

/** Escapes the whole source before adding any markup, so nothing typed can become HTML. */
export function renderPublicMarkdown(source: string): string {
  // \uE000 and \uE001 mark finished fragments while a line is processed.
  const text = source.replace(/[\uE000\uE001]/g, '').replace(/\r\n?/g, '\n');
  return renderBlocks(escapeHtml(text).split('\n'));
}

const FENCE = /^\s*```[^`]*$/;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s*&gt;\s?/;
const BULLET = /^\s*[-*+]\s+(?:\[([ xX])\]\s+)?/;
const NUMBERED = /^\s*(\d{1,9})[.)]\s+/;

const startsBlock = (line: string): boolean =>
  [FENCE, HEADING, RULE, QUOTE, BULLET, NUMBERED].some((pattern) => pattern.test(line));

function renderBlocks(lines: string[]): string {
  const blocks: string[] = [];
  let index = 0;

  const takeWhile = (matches: (line: string) => boolean): string[] => {
    const start = index;
    while (index < lines.length && matches(lines[index])) index++;
    return lines.slice(start, index);
  };

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
    } else if (FENCE.test(line)) {
      index++;
      const code = takeWhile((next) => !FENCE.test(next));
      index++;
      blocks.push(`<pre><code>${code.join('\n')}</code></pre>`);
    } else if (HEADING.test(line)) {
      index++;
      blocks.push(`<h3>${renderInline(HEADING.exec(line)![1])}</h3>`);
    } else if (RULE.test(line)) {
      index++;
      blocks.push('<hr>');
    } else if (QUOTE.test(line)) {
      const quoted = takeWhile((next) => QUOTE.test(next)).map((next) => next.replace(QUOTE, ''));
      blocks.push(`<blockquote>${renderBlocks(quoted)}</blockquote>`);
    } else if (BULLET.test(line)) {
      const items = takeWhile((next) => BULLET.test(next) && !RULE.test(next));
      blocks.push(`<ul>${items.map(renderBullet).join('')}</ul>`);
    } else if (NUMBERED.test(line)) {
      const start = Number(NUMBERED.exec(line)![1]);
      const items = takeWhile((next) => NUMBERED.test(next));
      blocks.push(`<ol start="${start}">${items.map((item) => `<li>${renderInline(item.replace(NUMBERED, ''))}</li>`).join('')}</ol>`);
    } else {
      const paragraph = takeWhile((next) => !!next.trim() && (next === line || !startsBlock(next)));
      blocks.push(`<p>${paragraph.map((next) => renderInline(next.trim().replace(/\\$/, ''))).join('<br>')}</p>`);
    }
  }
  return blocks.join('');
}

function renderBullet(item: string): string {
  const checked = BULLET.exec(item)?.[1];
  const box = checked === undefined ? '' : checked.trim() ? '☑ ' : '☐ ';
  return `<li>${box}${renderInline(item.replace(BULLET, ''))}</li>`;
}

/** One escaped URL character: no whitespace, quotes, angle brackets or fragment marks. */
const URL_CHAR = String.raw`(?!&(?:lt|gt|quot|#39);)[^\s\uE000\uE001]`;
/** A URL inside (...) ends at the closing parenthesis, but may hold a balanced pair. */
const LINK_URL_CHAR = String.raw`(?!&(?:lt|gt|quot|#39);)[^\s()\uE000\uE001]`;
const LINK_URL_REST = String.raw`(?:${LINK_URL_CHAR}|\((?:${LINK_URL_CHAR})*\))+`;
const LINK_TITLE = String.raw`(?:\s+&quot;.*?&quot;)?`;

/** Everything whose content must not be read as bold or italic, in order of precedence. */
const FRAGMENT = new RegExp(
  [
    String.raw`(?<tick>\x60+)(?<code>.+?)\k<tick>`,
    String.raw`&lt;a (?<fileAttrs>.*?)&gt;.*?&lt;/a&gt;`,
    String.raw`!\[(?<alt>[^\]]*)\]\((?<src>https://${LINK_URL_REST})${LINK_TITLE}\)`,
    String.raw`\[(?<label>[^\]]+)\]\((?<href>https?://${LINK_URL_REST})${LINK_TITLE}\)`,
    String.raw`(?<url>https?://(?:${URL_CHAR})+)`,
    String.raw`\\(?<literal>&(?:amp|lt|gt|quot|#39);|[!-/:-@[-\x60{-~])`,
  ].join('|'),
  'g',
);

/** Punctuation that ends a sentence rather than a pasted URL. */
const URL_TAIL = /(?:[.,:!?)\]*_~]|(?<!&amp);)+$/;

/** `text` is already escaped. Finished HTML is swapped for a marker until the line is done. */
function renderInline(text: string): string {
  const fragments: string[] = [];
  const keep = (html: string): string => `\uE000${fragments.push(html) - 1}\uE001`;

  return text
    .replace(FRAGMENT, (match, ...args) => {
      const part = args.at(-1) as Record<string, string | undefined>;
      if (part['code'] !== undefined) return keep(`<code>${part['code']}</code>`);
      if (part['fileAttrs'] !== undefined) return keep(renderFile(part['fileAttrs']) ?? match);
      if (part['src'] !== undefined) return keep(renderImage(part['src'], part['alt'] ?? ''));
      if (part['href'] !== undefined) return keep(renderLink(part['href'], withoutLinks(renderInline(part['label'] ?? ''))));
      if (part['url'] !== undefined) {
        const tail = URL_TAIL.exec(part['url'])?.[0] ?? '';
        const url = part['url'].slice(0, part['url'].length - tail.length).replace(/\\([_*~])/g, '$1');
        return keep(renderLink(url, url)) + tail;
      }
      return keep(part['literal'] ?? match);
    })
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![\w])__(?=\S)(.+?)(?<=\S)__(?![\w])/g, '<strong>$1</strong>')
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, '<em>$1</em>')
    .replace(/(?<![\w])_(?=\S)(.+?)(?<=\S)_(?![\w])/g, '<em>$1</em>')
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '<s>$1</s>')
    .replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, '<u>$1</u>')
    .replace(/\uE000(\d+)\uE001/g, (_, index: string) => fragments[Number(index)]);
}

const renderLink = (url: string, label: string): string =>
  `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;

/** A label that is itself a URL would otherwise nest one link in another. */
const withoutLinks = (html: string): string => html.replace(/<\/?a\b[^>]*>/g, '');

const renderImage = (url: string, alt: string): string =>
  `<a class="public-md__image" href="${url}" target="_blank" rel="noopener noreferrer"><img src="${url}" alt="${alt || 'Attached image'}"></a>`;

/**
 * Files other than images are saved as `<a data-file="true" ...>` HTML. Only the
 * URL and name are read from it, and each is escaped again from scratch.
 */
function renderFile(escapedAttrs: string): string | null {
  const attrs = new Map<string, string>();
  for (const [, name, value] of escapedAttrs.matchAll(/([\w-]+)=&quot;(.*?)&quot;/g)) {
    attrs.set(name, unescapeHtml(unescapeHtml(value)));
  }
  const url = attrs.get('href') ?? '';
  if (attrs.get('data-file') !== 'true' || !/^https:\/\/\S+$/.test(url)) return null;
  const name = escapeHtml(attrs.get('data-name') || 'Attached file');
  return `<a class="public-md__file" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><i class="pi pi-file" aria-hidden="true"></i>${name}</a>`;
}
