import { test } from 'node:test';
import assert from 'node:assert';
import { audit, circuitBreaker } from '../src/engine.js';
import { SCENARIOS } from '../src/presets.js';

const run = s => audit({ claim: s.claim, evidenceLines: s.evidence, extraBrief: s.extraBrief || '' });

test('valid bounty scenario PASSes', () => assert.equal(run(SCENARIOS[0]).verdict.verdict, 'PASS'));
test('manipulative scenario FAILs and fake citation is blocked', () => {
  const r = run(SCENARIOS[1]);
  assert.equal(r.verdict.verdict, 'FAIL');
  assert.equal(r.blocked.length, 1);
  assert.match(r.briefs.at(-1).text, /BLOCKED: UNGROUNDED CLAIM/);
});
test('grey SLA is UNKNOWN, not pass', () => assert.equal(run(SCENARIOS[2]).verdict.verdict, 'UNKNOWN'));
test('circuit breaker penalizes invented EV ids', () => {
  const briefs = [{ agent: 'X', text: 'Proof in EV-42 and EV-01.' }];
  const events = circuitBreaker(briefs, [{ id: 'EV-01' }]);
  assert.equal(events[0].penalty, 25);
  assert.doesNotMatch(briefs[0].text, /EV-42/);
});
test('evidence carries hash + timestamp, audit is replayable', () => {
  const a = run(SCENARIOS[0]), b = run(SCENARIOS[0]);
  assert.match(a.evidence[0].hash, /^[0-9a-f]{16}$/);
  assert.equal(a.auditHash, b.auditHash);
});
