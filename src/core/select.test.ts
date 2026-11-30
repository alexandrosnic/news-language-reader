import { expect, test } from 'vitest';
import { wordKey } from './types';
import { plainView, selectForReader } from './select';
import { sent, state } from './fixtures';

const rec = { sentences: [
  sent('The government said the budget helps firms.', [['government','Regierung',900],['budget','Haushalt',2500],['firms','Unternehmen',700]]),
  sent('Critics doubt the plan.', [['Critics','Kritiker',3000],['plan','Plan',400]]),
] };
const base = { record: rec, states: new Map(), stored: null, pooledOfferedCount: 0, today: '2026-12-01' };

test('new reader gets one new word per sentence, the most common', () => {
  const r = selectForReader(base);
  expect(r.store).toEqual({ offers: ['unternehmen|firms', 'plan|plan'], flipped: [] });
  expect(r.newPooled.map(w => w.lemma)).toEqual(['Unternehmen', 'Plan']);
  const words = r.view.sentences[0].segments.filter(s => s.kind === 'word');
  expect(words).toEqual([expect.objectContaining({ text: 'Unternehmen', original: 'firms', due: false })]);
});
test('segments reproduce the source', () => {
  const r = selectForReader(base);
  const back = r.view.sentences[0].segments.map(s => s.kind === 'word' ? s.original : s.text).join('');
  expect(back).toBe(rec.sentences[0].source);
});
test('full pool means no new words', () => {
  const r = selectForReader({ ...base, pooledOfferedCount: 20 });
  expect(r.store.offers).toEqual([]);
  expect(r.newPooled).toEqual([]);
});
test('pool with 19 leaves room for one: the most common across the item', () => {
  expect(selectForReader({ ...base, pooledOfferedCount: 19 }).store.offers).toEqual(['plan|plan']);
});
test('item budget is five', () => {
  const many = { sentences: Array.from({ length: 8 }, (_, i) => sent(`Word${i} here.`, [[`Word${i}`, `Wort${i}`, i]])) };
  expect(selectForReader({ ...base, record: many }).store.offers).toHaveLength(5);
});
test('words with a state are always foreign and do not use the budget', () => {
  const states = new Map([['regierung|government', state('regierung|government')]]);
  const r = selectForReader({ ...base, states });
  const texts = r.view.sentences[0].segments.filter(s => s.kind === 'word').map(s => s.text);
  expect(texts).toEqual(['Regierung', 'Unternehmen']);
});
test('a due word is marked due', () => {
  const states = new Map([['regierung|government', state('regierung|government', { dueOn: '2026-11-30' })]]);
  const seg = selectForReader({ ...base, states }).view.sentences[0].segments.find(s => s.kind === 'word' && s.text === 'Regierung');
  expect(seg).toMatchObject({ due: true });
});
test('reopening is stable: stored offers are reused, nothing new is offered', () => {
  const stored = { offers: ['haushalt|budget'], flipped: [] };
  const r = selectForReader({ ...base, stored });
  expect(r.store.offers).toEqual(['haushalt|budget']);
  expect(r.newPooled).toEqual([]);
});
test('sentence flips at 80% confirmed, not below', () => {
  const five = sent('A b c d e.', [['A','Ä',1],['b','bb',2],['c','cc',3],['d','dd',4],['e','ee',5]]);
  const conf = (n: number) => new Map(five.candidates.slice(0, n).map(c => [wordKey(c.word), state(wordKey(c.word))]));
  const three = selectForReader({ ...base, record: { sentences: [five] }, states: conf(3) });
  const four = selectForReader({ ...base, record: { sentences: [five] }, states: conf(4) });
  expect(three.view.sentences[0].flipped).toBe(false);
  expect(four.view.sentences[0].flipped).toBe(true);
  expect(four.store.flipped).toEqual([0]);
  expect(four.newUnpooled.map(w => w.lemma)).toEqual(['ee']);
  expect(four.newPooled).toEqual([]);
  expect(four.view.sentences[0].original).toBe('A b c d e.');
});
test('Offered or Practise-more words do not count towards a flip', () => {
  const two = sent('A b.', [['A','Ä',1],['b','bb',2]]);
  const states = new Map([
    ['ä|a', state('ä|a', { status: 'offered', gotItCount: 0, lastVerdict: null })],
    ['bb|b', state('bb|b', { lastVerdict: 'more' })]]);
  expect(selectForReader({ ...base, record: { sentences: [two] }, states }).view.sentences[0].flipped).toBe(false);
});
test('a stored flip stays flipped', () => {
  const r = selectForReader({ ...base, stored: { offers: [], flipped: [1] } });
  expect(r.view.sentences[1].flipped).toBe(true);
});
test('low-confidence and name candidates are never foreign or offered', () => {
  const s = sent('Berlin approved the measure.', [['Berlin','Berlin',5,'name'],['measure','Maßnahme',800]], { lowConfidence: ['measure'] });
  const r = selectForReader({ ...base, record: { sentences: [s] } });
  expect(r.store.offers).toEqual([]);
  expect(r.view.sentences[0].segments).toEqual([{ kind: 'text', text: 'Berlin approved the measure.' }]);
});
test('a word occurring twice is offered once and shown at every occurrence', () => {
  const s1 = sent('The plan is a plan.', [['plan','Plan',400]]);
  s1.candidates.push({ ...s1.candidates[0], start: 14, end: 18 });
  const s2 = sent('Another plan failed.', [['plan','Plan',400]]);
  const r = selectForReader({ ...base, record: { sentences: [s1, s2] } });
  expect(r.store.offers).toEqual(['plan|plan']);
  expect(r.view.sentences[0].segments.filter(s => s.kind === 'word')).toHaveLength(2);
  expect(r.view.sentences[1].segments.filter(s => s.kind === 'word')).toHaveLength(1);
});
test('stored offers that match no candidate are ignored', () => {
  const r = selectForReader({ ...base, stored: { offers: ['gone|gone'], flipped: [7] } });
  expect(r.view.sentences).toHaveLength(2);
  expect(r.view.sentences.every(s => !s.flipped)).toBe(true);
});
test('plainView returns headline and body as plain text', () => {
  expect(plainView('H', 'B').sentences).toEqual([
    { part: 'headline', flipped: false, original: 'H', segments: [{ kind: 'text', text: 'H' }] },
    { part: 'body', flipped: false, original: 'B', segments: [{ kind: 'text', text: 'B' }] }]);
});
test('budget cut: equal ranks are decided by sentence order, not character offset', () => {
  const s1 = sent('Aaa bbb.', [['bbb','Bb',5]]); // offset 4
  const s2 = sent('ccc.', [['ccc','Cc',5]]); // offset 0
  const r = selectForReader({ ...base, record: { sentences: [s1, s2] }, pooledOfferedCount: 19 });
  expect(r.store.offers).toEqual(['bb|bbb']);
});
test('budget cut: null ranks are decided by sentence order, not character offset', () => {
  const s1 = sent('Aaa bbb.', [['bbb','Bb',null]]);
  const s2 = sent('ccc.', [['ccc','Cc',null]]);
  const r = selectForReader({ ...base, record: { sentences: [s1, s2] }, pooledOfferedCount: 19 });
  expect(r.store.offers).toEqual(['bb|bbb']);
});
test('a word offered in one sentence and met in a flipped one is pooled only, once', () => {
  const five = sent('A b c d e.', [['A','Ä',1],['b','bb',2],['c','cc',3],['d','dd',4],['e','ee',5]]);
  const other = sent('Another e.', [['e','ee',5]]);
  const states = new Map(five.candidates.slice(0, 4).map(c => [wordKey(c.word), state(wordKey(c.word))]));
  const r = selectForReader({ ...base, record: { sentences: [five, other] }, states });
  expect(r.view.sentences[0].flipped).toBe(true);
  expect(r.newPooled.map(w => w.lemma)).toEqual(['ee']);
  expect(r.newUnpooled).toEqual([]);
});
test('flip denominator counts low-confidence candidates: one Got it among seven does not flip', () => {
  const s = sent('Aa bb cc dd ee ff gg.', [
    ['Aa','Ää',1],['bb','b2',2],['cc','c2',3],['dd','d2',4],['ee','e2',5],['ff','f2',6],['gg','g2',7],
  ], { lowConfidence: ['bb','cc','dd','ee','ff','gg'] });
  const states = new Map([['ää|aa', state('ää|aa')]]);
  const r = selectForReader({ ...base, record: { sentences: [s] }, states });
  expect(r.view.sentences[0].flipped).toBe(false);
  expect(r.store.flipped).toEqual([]);
  // the confident word with a state is foreign; low-confidence words stay in the home language
  expect(r.view.sentences[0].segments.filter(g => g.kind === 'word').map(g => g.text)).toEqual(['Ää']);
  expect(r.newPooled).toEqual([]);
});
test('names and other parts of speech are not in the flip denominator', () => {
  const s = sent('Berlin plan the.', [['Berlin','Berlin',5,'name'],['plan','Plan',400],['the','die',1,'other']]);
  const states = new Map([['plan|plan', state('plan|plan')]]);
  expect(selectForReader({ ...base, record: { sentences: [s] }, states }).view.sentences[0].flipped).toBe(true);
});
