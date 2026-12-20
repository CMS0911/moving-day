import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../lambda/core.mjs';

test('sanitizeExtraction keeps only valid schema fields', () => {
  const out = core.sanitizeExtraction({
    contractDate: '2026-12-20',
    moveInDate: '2027-02-30', // invalid date
    address: '서울특별시 송파구 백제고분로34길 36',
    depositKRW: '200000000',
    monthlyRentKRW: -5,
    uncertain: ['address', 'evilField'],
    note: '  계약서 3쪽  ',
    extra: 'should not pass'
  });
  assert.equal(out.contractDate, '2026-12-20');
  assert.equal(out.moveInDate, null);
  assert.ok(out.uncertain.includes('moveInDate'));
  assert.equal(out.depositKRW, 200000000);
  assert.equal(out.monthlyRentKRW, null);
  assert.equal(out.extra, undefined);
  assert.equal(out.note, '계약서 3쪽');
  assert.deepEqual(out.uncertain, ['moveInDate', 'monthlyRentKRW']);
});

test('sanitizeExtraction reports every field as uncertain for garbage input', () => {
  const out = core.sanitizeExtraction('not json at all');
  assert.equal(out.contractDate, null);
  assert.equal(out.uncertain.length, 5);
});

test('extractJsonObject tolerates code fences and surrounding prose', () => {
  const raw = 'Sure!\n```json\n{"contractDate":"2026-12-20","uncertain":[]}\n```\nThanks';
  const obj = core.extractJsonObject(raw);
  assert.equal(obj.contractDate, '2026-12-20');
});

test('validateExtractRequest rejects empty and oversized input', () => {
  assert.equal(core.validateExtractRequest({}).errors.length > 0, true);
  const big = { image: { mediaType: 'image/png', dataBase64: 'A'.repeat(4_600_000) } };
  assert.equal(core.validateExtractRequest(big).errors.includes('image too large or empty'), true);
  const bad = { image: { mediaType: 'image/gif', dataBase64: 'AAAA' } };
  assert.equal(core.validateExtractRequest(bad).errors.includes('unsupported image type'), true);
});

test('buildExtractMessages attaches an image block with the right format', () => {
  const msgs = core.buildExtractMessages({
    text: '계약일 2026-12-20',
    image: { mediaType: 'image/jpeg', dataBase64: Buffer.from('abc').toString('base64') },
    today: '2026-12-20'
  });
  assert.equal(msgs.length, 1);
  const content = msgs[0].content;
  assert.equal(content[0].image.format, 'jpeg');
  assert.ok(Buffer.isBuffer(content[0].image.source.bytes));
  assert.match(content[1].text, /계약일 2026-12-20/);
});

test('ask validation clamps inputs and only keeps known citation ids', () => {
  const v = core.validateAskRequest({
    question: '  전입신고 언제까지? ',
    rules: [{ id: 'jeip', title: '전입신고', deadlineText: '전입한 날부터 14일 이내', summary: '...' }, { id: 'bad id!', title: 'x' }]
  });
  assert.equal(v.errors.length, 0);
  assert.equal(v.question, '전입신고 언제까지?');
  assert.equal(v.rules[0].id, 'jeip');
  assert.equal(v.rules[1].id, 'badid');
  const cited = core.collectCitations('14일 이내입니다 [jeip]. [madeup] [jeip]', v.rules);
  assert.deepEqual(cited, ['jeip']);
});

test('buildAskMessages puts the rule text in front of the model', () => {
  const msgs = core.buildAskMessages({
    question: '전입신고 언제까지?',
    rules: [{ id: 'jeip', title: '전입신고', deadlineText: '전입한 날부터 14일 이내', summary: '새 주소로 주민등록', penalty: '5만원 이하' }]
  });
  const text = msgs[0].content[0].text;
  assert.match(text, /질문: 전입신고 언제까지\?/);
  assert.match(text, /\[jeip\] 전입신고/);
  assert.match(text, /5만원 이하/);
});
