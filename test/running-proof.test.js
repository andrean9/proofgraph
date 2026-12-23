import { test } from 'node:test';
import assert from 'node:assert';
import { pickBatch, verifyLog, entryHash, GENESIS, EXTERNAL_TARGETS } from '../scripts/running-proof.mjs';

test('batch ratio: 1 preset canary + 4 external peer-live, all distinct', () => {
  for (const d of ['2026-12-23', '2026-12-24', '2027-01-11']) {
    const { canary, external } = pickBatch(d);
    assert.ok(canary.id);
    assert.equal(external.length, 4);
    assert.equal(new Set(external.map(t => t.id)).size, 4);
    assert.ok(external.every(t => EXTERNAL_TARGETS.includes(t)));
  }
});

test('canary rotates and external set alternates across days', () => {
  const a = pickBatch('2026-12-23'), b = pickBatch('2026-12-24');
  assert.notEqual(a.canary.id, b.canary.id);
  assert.notDeepEqual(a.external.map(t => t.id), b.external.map(t => t.id));
});

test('legacy entry without batch/reason still verifies; tamper breaks chain', () => {
  const e = { seq: 1, date: '2026-12-23', recordedAt: '2026-12-23T00:00:00Z', kind: 'scenario',
    title: 'legacy', expected: 'UNKNOWN', verdict: 'UNKNOWN',
    counts: { PASS: 1, FAIL: 0, UNKNOWN: 1, CONTESTED: 0 }, completeness: 44,
    auditHash: 'x', source: 'preset', note: 'n', prevHash: GENESIS };
  e.hash = entryHash(e);
  assert.deepEqual(verifyLog({ entries: [e] }), []);
  assert.ok(verifyLog({ entries: [{ ...e, verdict: 'PASS' }] }).length > 0);
});

test('new entry reason is inside the hash (cannot be edited silently)', () => {
  const e = { seq: 1, date: '2026-12-24', recordedAt: '2026-12-24T00:00:00Z', kind: 'external-peer-live',
    title: 'ext', expected: 'PASS', verdict: 'FAIL',
    counts: { PASS: 0, FAIL: 1, UNKNOWN: 0, CONTESTED: 0 }, completeness: 0,
    auditHash: null, source: 'x', note: 'n', batch: '2026-12-24',
    reason: 'parser-schema-failure: missing license', prevHash: GENESIS };
  e.hash = entryHash(e);
  assert.deepEqual(verifyLog({ entries: [e] }), []);
  assert.ok(verifyLog({ entries: [{ ...e, reason: 'expected-unknown' }] }).length > 0);
});
