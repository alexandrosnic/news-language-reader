import { describe, expect, it } from 'vitest';
import { cleanText } from './clean';

describe('cleanText', () => {
  it('strips tags and decodes entities', () =>
    expect(cleanText('<p>Fish &amp; chips&nbsp;<b>rise</b></p>', 100)).toBe('Fish & chips rise'));
  it('cuts at a sentence end within the limit', () =>
    expect(cleanText('One two. Three four. Five six.', 22)).toBe('One two. Three four.'));
  it('cuts at the last space when there is no sentence end', () =>
    expect(cleanText('alpha beta gamma delta', 12)).toBe('alpha beta'));
  it('decodes unlisted named and numeric entities once', () =>
    expect(cleanText('caf&eacute; M&uuml;ller &mdash; wait&hellip; it&rsquo;s &#8364;5 &#x41; &amp;lt;', 100)).toBe(
      'café Müller — wait… it’s €5 A &lt;',
    ));
  it('whitespace only becomes empty', () => expect(cleanText(' <br/> \n', 100)).toBe(''));
});
