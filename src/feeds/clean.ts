import { createHash } from 'node:crypto';
import { decodeHTML } from 'entities';

const BLOCK_TAG = /<\/?(?:p|br|div|li|h[1-6]|blockquote|tr)\b[^>]*>/gi;

export function cleanText(html: string, maxChars: number): string {
  // Block-level tags separate words; inline tags (a, b, em, span, ...) sit inside them.
  const stripped = html.replace(BLOCK_TAG, ' ').replace(/<[^>]*>/g, '');
  const text = decodeHTML(stripped)
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxChars) return text;
  const head = text.slice(0, maxChars);
  const sentenceEnd = Math.max(head.lastIndexOf('.'), head.lastIndexOf('!'), head.lastIndexOf('?'));
  if (sentenceEnd >= 0) return head.slice(0, sentenceEnd + 1);
  const space = head.lastIndexOf(' ');
  return (space > 0 ? head.slice(0, space) : head).trim();
}

export function textHash(headline: string, body: string): string {
  return createHash('sha256').update(`${headline}\n${body}`).digest('hex');
}
