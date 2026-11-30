import { createHash } from 'node:crypto';
import { decodeHTML } from 'entities';

export function cleanText(html: string, maxChars: number): string {
  const text = decodeHTML(html.replace(/<[^>]*>/g, ' '))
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
