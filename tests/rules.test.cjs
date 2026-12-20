const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../public/rules.js');

const BASE = {
  moveDate: '2027-01-10',
  contractDate: '2026-12-20',
  housing: 'monthly',
  deposit: 1000, // 만원
  monthlyRent: 70, // 만원 → 임대차 신고 대상
  region: 'seoul',
  hasCar: false,
  hasPet: false,
  hasChild: false,
  hasBusiness: false
};

test('전입신고 deadline is move date + 14 days (주민등록법 §16)', () => {
  const tl = R.buildTimeline(BASE, { today: '2026-12-20' });
  const j = tl.items.find((i) => i.id === 'jeip');
  assert.equal(j.due, '2027-01-24');
  assert.equal(j.daysLeft, 35);
  assert.equal(j.status, 'later');
});

test('주택임대차 신고 is included only when over the threshold and in a reportable region', () => {
  const over = R.buildTimeline(BASE, { today: '2026-12-20' });
  const lr = over.items.find((i) => i.id === 'leasereport');
  assert.ok(lr, 'expected lease report item');
  assert.equal(lr.due, '2027-01-19'); // contractDate 2026-12-20 + 30
  assert.equal(lr.approx, false);

  const under = R.buildTimeline({ ...BASE, deposit: 3000, monthlyRent: 30 }, { today: '2026-12-20' });
  assert.equal(under.items.find((i) => i.id === 'leasereport'), undefined);

  const rural = R.buildTimeline({ ...BASE, region: 'other' }, { today: '2026-12-20' });
  assert.equal(rural.items.find((i) => i.id === 'leasereport'), undefined);
});

test('unknown deposit/rent marks lease report as "check" and uses moveDate + 30 as an approximation', () => {
  const tl = R.buildTimeline({ ...BASE, deposit: null, monthlyRent: null, contractDate: null }, { today: '2026-12-20' });
  const lr = tl.items.find((i) => i.id === 'leasereport');
  assert.ok(lr);
  assert.equal(lr.check, true);
  assert.equal(lr.approx, true);
  assert.equal(lr.due, '2027-02-09');
});

test('conditional items follow the household flags', () => {
  const plain = R.buildTimeline(BASE, { today: '2026-12-20' });
  assert.equal(plain.items.find((i) => i.id === 'car'), undefined);
  assert.equal(plain.items.find((i) => i.id === 'pet'), undefined);

  const full = R.buildTimeline(
    { ...BASE, hasCar: true, hasPet: true, hasChild: true, hasBusiness: true, leaseEndDate: '2027-01-09' },
    { today: '2026-12-20' }
  );
  assert.equal(full.items.find((i) => i.id === 'car').due, '2027-02-09');
  assert.equal(full.items.find((i) => i.id === 'pet').due, '2027-02-09');
  assert.ok(full.items.find((i) => i.id === 'school'));
  assert.ok(full.items.find((i) => i.id === 'business'));
  const renew = full.items.find((i) => i.id === 'renew');
  assert.equal(renew.due, '2026-11-09'); // leaseEnd 2027-01-09 minus 2 months
});

test('owner-occupied housing does not get lease-only items', () => {
  const tl = R.buildTimeline({ ...BASE, housing: 'own', region: 'seoul' }, { today: '2026-12-20' });
  assert.equal(tl.items.find((i) => i.id === 'hwakjeong'), undefined);
  assert.equal(tl.items.find((i) => i.id === 'leasereport'), undefined);
  assert.equal(tl.items.find((i) => i.id === 'jeipse'), undefined);
  assert.ok(tl.items.find((i) => i.id === 'jeip'));
});

test('status: overdue / urgent / soon / done', () => {
  const tl = R.buildTimeline({ ...BASE, deposit: 9000 }, { today: '2027-01-25' });
  const j = tl.items.find((i) => i.id === 'jeip'); // due 2027-01-24 → -1
  assert.equal(j.status, 'overdue');

  const tl2 = R.buildTimeline(BASE, { today: '2027-01-21' });
  const j2 = tl2.items.find((i) => i.id === 'jeip'); // 3 days left
  assert.equal(j2.status, 'urgent');

  const tl3 = R.buildTimeline(BASE, { today: '2027-01-15', done: { jeip: true } });
  assert.equal(tl3.items.find((i) => i.id === 'jeip').status, 'done');
  assert.equal(tl3.counts.done, 1);
  assert.equal(tl3.counts.remaining, tl3.counts.total - 1);
});

test('items are sorted by deadline with undated items last', () => {
  const tl = R.buildTimeline({ ...BASE, hasCar: true, deposit: 9000 }, { today: '2026-12-20' });
  const dated = tl.items.filter((i) => i.due).map((i) => i.due);
  const sorted = [...dated].sort();
  assert.deepEqual(dated, sorted);
  const firstUndated = tl.items.findIndex((i) => !i.due);
  if (firstUndated >= 0) assert.ok(tl.items.slice(firstUndated).every((i) => !i.due));
});

test('date helpers handle month ends', () => {
  assert.equal(R.addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(R.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(R.parseDate('2026-02-30'), null);
  assert.equal(R.diffDays('2027-01-24', '2027-01-10'), 14);
});

test('every rule has an official basis and a link or an explicit note', () => {
  for (const rule of R.RULES) {
    assert.ok(rule.basis && rule.basis.length > 3, rule.id + ' basis');
    assert.ok(rule.deadlineText, rule.id + ' deadlineText');
    if (rule.links.length) {
      for (const l of rule.links) assert.match(l.url, /^https:\/\//);
    }
  }
});

test('ICS export includes an event per dated item with an alarm', () => {
  const ics = R.buildICS({ ...BASE, hasCar: true }, { today: '2026-12-20' });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270124')); // jeip
  assert.ok(ics.includes('TRIGGER:-P3D'));
  assert.ok(ics.trim().endsWith('END:VCALENDAR'));
  const events = ics.match(/BEGIN:VEVENT/g) || [];
  assert.ok(events.length >= 5);
});

test('heuristicExtract reads a plain Korean contract snippet', () => {
  const text = '계약일: 2026년 12월 20일\n잔금일: 2027년 1월 10일\n소재지: 서울특별시 송파구 백제고분로34길 36\n보증금 2억, 월세 70만원';
  const out = R.heuristicExtract(text);
  assert.equal(out.contractDate, '2026-12-20');
  assert.equal(out.moveInDate, '2027-01-10');
  assert.equal(out.depositKRW, 200000000);
  assert.equal(out.monthlyRentKRW, 700000);
  assert.match(out.address, /송파구/);
});

test('searchRules returns the most relevant rules for a question', () => {
  const hits = R.searchRules('전입신고 늦으면 과태료 얼마야?');
  assert.ok(hits.length > 0);
  assert.equal(hits[0].id, 'jeip');
});
