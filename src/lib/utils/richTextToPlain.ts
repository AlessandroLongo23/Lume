const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&amp;': '&',
};

/** Same test as MarkdownBody: older entries are plain text. */
const HTML_DETECTOR = /^\s*<[a-z!]/i;

/**
 * Text of a rich-text field, for previews. One line per paragraph or list item.
 * The result is still untrusted text: render it as text, never as HTML.
 */
export function richTextToPlain(content: string): string {
  if (!HTML_DETECTOR.test(content)) return content;
  return content
    .replace(/<br\s*\/?>|<\/(?:p|li|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:nbsp|lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity])
    .replace(/\n{2,}/g, '\n')
    .trim();
}
