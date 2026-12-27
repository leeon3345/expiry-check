import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExpiry, daysLeft, bucket, cleanBarcode, isBarcode, last4, prune } from './core.js';

test('날짜 입력', () => {
  assert.equal(parseExpiry('261231'), '2026-12-31');
  assert.equal(parseExpiry('2027.01.05'), '2027-01-05');
  assert.equal(parseExpiry('270229'), null);
  assert.equal(parseExpiry('280229'), '2028-02-29');
  assert.equal(parseExpiry('1231'), null);
});

test('남은 날짜와 묶음', () => {
  assert.equal(daysLeft('2027-01-01', '2026-12-31'), 1);
  assert.equal(bucket('2026-12-26', '2026-12-27'), 'expired');
  assert.equal(bucket('2026-12-27', '2026-12-27'), 'today');
  assert.equal(bucket('2027-01-03', '2026-12-27'), 'week');
  assert.equal(bucket('2027-01-04', '2026-12-27'), 'later');
});

test('바코드', () => {
  assert.equal(cleanBarcode('880 1234-567893'), '8801234567893');
  assert.equal(isBarcode('8801234567893'), true);
  assert.equal(isBarcode('1234'), false);
  assert.equal(last4('8801234567893'), '7893');
});

test('2개월 지난 기록 정리', () => {
  const items = [{ expiry: '2026-10-26' }, { expiry: '2026-10-27' }];
  assert.deepEqual(prune(items, '2026-12-27'), [{ expiry: '2026-10-27' }]);
  // 4월 30일의 2개월 전은 2월 말일
  assert.equal(prune([{ expiry: '2027-02-28' }], '2027-04-30').length, 1);
});
