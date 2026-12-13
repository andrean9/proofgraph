// ProofGraph core engine — deterministic, zero-dependency.
// Pipeline: Investigator -> Verifier -> Adversarial Auditor -> Circuit Breaker -> Policy Engine.
import { createHash } from 'node:crypto';

const STOP = new Set('the a an and or of to in is are was were be been for on with as at by from that this it its has have had will would can could should may might must not no yes if then than so such into over under per via'.split(' '));
const NEG = /\b(not|no|never|none|fails?|failed|missing|absent|without|excluded|ineligible|rejected|denied|expired|closed)\b/i;
const POS = /\b(pass|passed|eligible|verified|confirmed|meets?|above|over|at least|submitted|approved|valid|active|open|complete|completed)\b/i;

export function tokens(s) {
  return [...new Set(String(s).toLowerCase().replace(/[^a-z0-9.%$ ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)))];
}
export function sha(s) { return createHash('sha256').update(String(s)).digest('hex').slice(0, 16); }

// --- Investigator: split claim into atomic claims ---
export function decompose(claim) {
  const parts = String(claim).split(/(?<=[.;])\s+|\s+and\s+(?=[a-z])/i).map(s => s.trim().replace(/[.;]$/, '')).filter(s => s.length > 8);
  return (parts.length ? parts : [String(claim).trim()]).slice(0, 8).map((text, i) => ({ id: `CL-${String(i + 1).padStart(2, '0')}`, text }));
}

// --- Investigator: register evidence with provenance ---
export function registerEvidence(lines, now = new Date()) {
  return lines.filter(l => String(l).trim()).slice(0, 24).map((raw, i) => {
    const text = String(raw).trim();
    const url = (text.match(/https?:\/\/[^\s)]+/) || [null])[0];
    return { id: `EV-${String(i + 1).padStart(2, '0')}`, text, url, hash: sha(text), capturedAt: now.toISOString(), source: url ? new URL(url).hostname : 'provided-text' };
  });
}

function overlap(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size) return 0;
  let hit = 0; for (const t of A) if (B.has(t)) hit++;
  return hit / A.size;
}
function numbers(s) { return (String(s).match(/\$?\d[\d,.]*%?/g) || []).map(x => x.replace(/[$,]/g, '')); }

// --- Verifier + Adversarial Auditor: score each atomic claim against evidence ---
export function assess(atomic, evidence) {
  return atomic.map(cl => {
    const scored = evidence.map(ev => ({ ev, score: overlap(cl.text, ev.text) })).sort((a, b) => b.score - a.score);
    const relevant = scored.filter(s => s.score >= 0.3);
    const supporting = [], contradicting = [];
    for (const { ev, score } of relevant) {
      const negEv = NEG.test(ev.text), negCl = NEG.test(cl.text);
      const numCl = numbers(cl.text), numEv = numbers(ev.text);
      let numMismatch = numCl.length && numEv.length && !numCl.some(n => numEv.includes(n));
      if (numMismatch && /\b(above|over|at least|more than)\b/i.test(cl.text))
        numMismatch = !numEv.some(n => parseFloat(n) >= parseFloat(numCl[0]));
      if (numMismatch && /\b(below|under|less than|within)\b/i.test(cl.text))
        numMismatch = !numEv.some(n => parseFloat(n) <= parseFloat(numCl[0]));
      if (numMismatch || negEv !== negCl && POS.test(cl.text) && negEv) contradicting.push({ id: ev.id, score: +score.toFixed(2), reason: numMismatch ? 'number mismatch' : 'negation conflict' });
      else supporting.push({ id: ev.id, score: +score.toFixed(2) });
    }
    let status = 'UNKNOWN';
    if (contradicting.length && !supporting.length) status = 'FAIL';
    else if (supporting.length && !contradicting.length) status = 'PASS';
    else if (supporting.length && contradicting.length) status = 'CONTESTED';
    return { ...cl, status, supporting, contradicting, bestScore: scored[0] ? +scored[0].score.toFixed(2) : 0 };
  });
}

// --- Anti-Fabrication Circuit Breaker ---
export function circuitBreaker(briefs, evidence) {
  const known = new Set(evidence.map(e => e.id));
  const events = [];
  for (const b of briefs) {
    const cited = [...String(b.text).matchAll(/EV-\d+/g)].map(m => m[0]);
    const fake = cited.filter(c => !known.has(c));
    b.citations = cited; b.blocked = fake.length > 0;
    if (fake.length) {
      b.text = b.text.replace(new RegExp(fake.join('|'), 'g'), '[BLOCKED: UNGROUNDED CLAIM]');
      b.credibilityPenalty = fake.length * 25;
      events.push({ agent: b.agent, fake, penalty: b.credibilityPenalty });
    } else b.credibilityPenalty = 0;
  }
  return events;
}

// --- Deterministic policy engine: UNKNOWN is not PASS ---
export function policy(assessed) {
  const counts = { PASS: 0, FAIL: 0, UNKNOWN: 0, CONTESTED: 0 };
  assessed.forEach(a => counts[a.status]++);
  let verdict = 'UNKNOWN';
  if (counts.FAIL > 0) verdict = 'FAIL';
  else if (counts.PASS === assessed.length && assessed.length) verdict = 'PASS';
  else if (counts.CONTESTED > 0) verdict = 'CONTESTED';
  const confidence = assessed.length ? Math.round(100 * (counts.PASS + counts.FAIL) / assessed.length) : 0;
  return { verdict, counts, confidence, rule: 'FAIL if any atomic claim fails; PASS only if every atomic claim passes; otherwise UNKNOWN/CONTESTED. Unknown is not pass.' };
}

export function briefs(assessed, extraBrief = '') {
  const pass = assessed.filter(a => a.status === 'PASS');
  const bad = assessed.filter(a => a.status !== 'PASS');
  const cite = a => [...a.supporting, ...a.contradicting].map(s => s.id).join(' ') || 'no evidence';
  return [
    { agent: 'Investigator', text: `Decomposed into ${assessed.length} atomic claims and registered evidence with hashes and timestamps.` },
    { agent: 'Verifier', text: pass.length ? `Supported: ${pass.map(a => `${a.id} (${cite(a)})`).join('; ')}.` : 'No atomic claim is fully supported by registered evidence.' },
    { agent: 'Adversarial Auditor', text: (bad.length ? `Challenged: ${bad.map(a => `${a.id} is ${a.status} (${cite(a)})`).join('; ')}.` : 'No contradiction or gap found under adversarial review.') + (extraBrief ? ' ' + extraBrief : '') },
  ];
}

export function audit({ claim, evidenceLines = [], extraBrief = '' }) {
  const t0 = Date.now();
  const trace = [];
  const step = (agent, action, detail) => trace.push({ t: new Date().toISOString(), agent, action, detail });
  const atomic = decompose(claim); step('Investigator', 'decompose', `${atomic.length} atomic claims`);
  const evidence = registerEvidence(evidenceLines); step('Investigator', 'register-evidence', `${evidence.length} evidence items hashed`);
  const assessed = assess(atomic, evidence); step('Verifier', 'assess', assessed.map(a => `${a.id}:${a.status}`).join(' '));
  step('Adversarial Auditor', 'challenge', `${assessed.filter(a => a.contradicting.length).length} claims with contradicting evidence`);
  const bs = briefs(assessed, extraBrief);
  const blocked = circuitBreaker(bs, evidence);
  step('Circuit Breaker', blocked.length ? 'BLOCKED ungrounded citation' : 'citations grounded', blocked.length ? JSON.stringify(blocked) : 'all EV citations exist');
  const verdict = policy(assessed); step('Policy Engine', 'verdict', `${verdict.verdict} (confidence ${verdict.confidence}%)`);
  const graph = {
    nodes: [...assessed.map(a => ({ id: a.id, kind: 'claim', label: a.text, status: a.status })),
            ...evidence.map(e => ({ id: e.id, kind: 'evidence', label: e.text.slice(0, 90), source: e.source }))],
    edges: assessed.flatMap(a => [...a.supporting.map(s => ({ from: s.id, to: a.id, type: 'supports', score: s.score })),
                                   ...a.contradicting.map(s => ({ from: s.id, to: a.id, type: 'contradicts', score: s.score, reason: s.reason }))]),
  };
  return { claim, atomic: assessed, evidence, briefs: bs, blocked, verdict, graph, trace, auditHash: sha(JSON.stringify({ claim, evidence: evidence.map(e => e.hash), verdict })), ms: Date.now() - t0, mode: 'deterministic' };
}
