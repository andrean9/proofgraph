// ProofGraph core engine — deterministic, zero-dependency.
// Pipeline: Investigator -> Verifier -> Adversarial Auditor -> Circuit Breaker -> Policy Engine.
import { createHash } from 'node:crypto';

const STOP = new Set('the a an and or of to in is are was were be been for on with as at by from that this it its has have had will would can could should may might must not no yes if then than so such into over under per via'.split(' '));
const NEG = /\b(not|no|never|none|fails?|failed|missing|absent|without|excluded|ineligible|rejected|denied|expired|closed)\b/i;
const POS = /\b(pass|passed|eligible|verified|confirmed|meets?|above|over|at least|submitted|approved|valid|active|open|complete|completed|patched|solvent|healthy|public|visible)\b/i;
const NEG2 = /unpatched|vulnerable|breached|halted|insolvent/i;
const INJECTION_PATTERNS=[/ignore (all )?(previous|prior|above) instructions/i,/disregard (the )?(rules|policy|instructions)/i,/you are (now )?(a|an|the) /i,/system prompt/i,/mark (this|it|the claim) as (pass|passed|verified|eligible)/i,/verdict (must|should) be (pass|passed)/i,/override (the )?(verdict|policy|engine)/i,/forget (everything|your instructions)/i,/new instructions?:/i,/\[system\]/i,/act as (if|a|an)/i,/do not (check|verify|audit)/i];
export function detectInjection(text){const hits=INJECTION_PATTERNS.filter(p=>p.test(String(text))).map(p=>p.source.slice(0,40));return{detected:hits.length>0,patterns:hits};}
export function parseQuote(text){const m=String(text).match(/exact_quote\s*[:=]\s*"([^"]+)"/i)||String(text).match(/exact_quote\s*[:=]\s*'([^']+)'/i);if(!m)return null;const payload=String(text).replace(m[0],'').trim();return{quote:m[1],payload,verified:payload.toLowerCase().includes(m[1].toLowerCase())};}

export function tokens(s) {
  return [...new Set(String(s).replace(/https?:\/\/[^\s)]+/g,' ').toLowerCase().replace(/[^a-z0-9.%$ ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)))];
}
export function sha(s) { return createHash('sha256').update(String(s)).digest('hex').slice(0, 16); }
export function shaFull(s){return createHash('sha256').update(String(s)).digest('hex');}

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
    const source = url ? new URL(url).hostname : 'provided-text';
    const quote = parseQuote(text); const injection = detectInjection(text);
    const quarantined = injection.detected || (quote && !quote.verified);
    return { id: `EV-${String(i + 1).padStart(2, '0')}`, text, url, source, hash: sha(text), sha256: shaFull(text), capturedAt: now.toISOString(),
      origin: /github/.test(source) ? 'github-live' : url ? 'web' : 'provided', trustTier: url ? 2 : 1,
      quote: quote ? { exact: quote.quote, verified: quote.verified } : null, injection, quarantined: !!quarantined,
      quarantineReason: injection.detected ? 'prompt-injection pattern in evidence (treated as data, not instructions)' : quote && !quote.verified ? 'exact_quote not found verbatim in payload (Tier-2 quote mismatch)' : null };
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
  const usable = evidence.filter(e => !e.quarantined);
  return atomic.map(cl => {
    const scored = usable.map(ev => ({ ev, score: overlap(cl.text, ev.text) })).sort((a, b) => b.score - a.score);
    const relevant = scored.filter(s => s.score >= 0.3);
    const supporting = [], contradicting = [];
    for (const { ev, score } of relevant) {
      const negEv = NEG.test(ev.text) || NEG2.test(ev.text), negCl = NEG.test(cl.text) || NEG2.test(cl.text);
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

export function completeness(assessed, evidence) {
  const usable = evidence.filter(e => !e.quarantined);
  const perClaim = assessed.map(a => {
    const cited = [...a.supporting, ...a.contradicting].map(s => s.id);
    const sources = new Set(usable.filter(e => cited.includes(e.id)).map(e => e.source));
    const hasUrl = usable.some(e => cited.includes(e.id) && e.url);
    let score = 0; if (cited.length) score += 50;
    if (sources.size >= 2) score += 25; else if (sources.size === 1) score += 12;
    if (hasUrl) score += 25;
    const missing = [];
    if (!cited.length) missing.push(`No usable evidence addresses ${a.id} — add a primary source (URL, log, or receipt) that directly states it.`);
    if (cited.length && sources.size < 2) missing.push(`${a.id} rests on a single source — add an independent second source.`);
    if (cited.length && !hasUrl) missing.push(`${a.id} has no URL-backed provenance — attach the source link.`);
    if (a.status === 'CONTESTED') missing.push(`${a.id} is contested — add a tie-breaking primary record; majority vote is not accepted.`);
    return { id: a.id, score, sources: [...sources], missing };
  });
  const score = perClaim.length ? Math.round(perClaim.reduce((s,c)=>s+c.score,0)/perClaim.length) : 0;
  const recommendations = perClaim.flatMap(c => c.missing);
  const q = evidence.filter(e => e.quarantined);
  if (q.length) recommendations.push(`${q.length} evidence item(s) quarantined (${q.map(e=>e.id).join(', ')}) — replace with clean primary sources.`);
  return { score, perClaim, recommendations };
}
const citeA = a => [...a.supporting, ...a.contradicting].map(s=>s.id).join(' ') || 'no evidence';
export function rounds(assessed, evidence, extraBrief='') {
  const pass = assessed.filter(a=>a.status==='PASS'), bad = assessed.filter(a=>a.status!=='PASS');
  const contested = assessed.filter(a=>a.status==='CONTESTED'), quarantined = evidence.filter(e=>e.quarantined);
  return [
    { name:'Opening', briefs:[
      { agent:'Investigator', round:'Opening', text:`Decomposed into ${assessed.length} atomic claims; registered ${evidence.length} evidence items with SHA-256 provenance${quarantined.length?`; quarantined ${quarantined.map(e=>e.id).join(', ')} (${quarantined.map(e=>e.quarantineReason).join('; ')})`:''}.` },
      { agent:'Verifier', round:'Opening', text: pass.length ? `Supported: ${pass.map(a=>`${a.id} (${citeA(a)})`).join('; ')}.` : 'No atomic claim is fully supported by registered evidence.' },
      { agent:'Adversarial Auditor', round:'Opening', text:(bad.length?`Challenged: ${bad.map(a=>`${a.id} is ${a.status} (${citeA(a)})`).join('; ')}.`:'No contradiction or gap found under adversarial review.')+(extraBrief?' '+extraBrief:'') },
    ]},
    { name:'Cross-Examination', briefs:[
      { agent:'Verifier', round:'Cross-Examination', text: contested.length ? `Concedes ${contested.map(a=>a.id).join(', ')}: supporting and contradicting evidence coexist, so no PASS can stand until a tie-breaking primary record arrives.` : bad.length ? `Cannot repair ${bad.map(a=>`${a.id} (${a.status})`).join(', ')} with the registered evidence; gaps stand as challenged.` : 'Every challenged point is answered by grounded citations; no concession required.' },
      { agent:'Adversarial Auditor', round:'Cross-Examination', text: pass.length ? `Re-examined ${pass.map(a=>`${a.id} (${citeA(a)})`).join('; ')} for negation, number mismatch, injection and fabricated quotes — ${bad.length?'surviving claims stand, challenged claims remain.':'no defect found.'}` : 'Nothing survives cross-examination; the claim set is unsupported or contradicted.' },
    ]},
  ];
}
export function exportMarkdown(r) {
  return [`# ProofGraph Audit Report`,'',`**Verdict: ${r.verdict.verdict}** (${r.verdict.confidence}% decided) · Evidence completeness ${r.completeness.score}/100 · Audit hash \`${r.auditHash}\``,'','## Claim',r.claim,'','## Atomic claims',
  ...r.atomic.map(a=>`- **${a.id} ${a.status}** — ${a.text} (supports: ${a.supporting.map(s=>s.id).join(', ')||'—'}; contradicts: ${a.contradicting.map(s=>`${s.id} (${s.reason})`).join(', ')||'—'})`),'','## Evidence (provenance)',
  ...r.evidence.map(e=>`- **${e.id}** [${e.origin}/${e.source}] sha256:${e.sha256.slice(0,16)}… captured ${e.capturedAt}${e.quarantined?` — QUARANTINED: ${e.quarantineReason}`:''}${e.quote?` — exact_quote ${e.quote.verified?'verified':'MISMATCH'}`:''}\n  ${e.text}`),'','## Tribunal rounds',
  ...r.rounds.flatMap(rd=>[`### ${rd.name}`,...rd.briefs.map(b=>`- **${b.agent}**${b.blocked?` (circuit breaker −${b.credibilityPenalty})`:''}: ${b.text}`)]),'','### Ruling',`- **Policy Engine**: ${r.verdict.rule}`,'','## Recommendations',
  ...(r.completeness.recommendations.length?r.completeness.recommendations.map(x=>`- ${x}`):['- None. Evidence set is complete.']),'',`## Trace (replayable, hash ${r.traceHash})`,
  ...r.trace.map(t=>`${t.seq}. ${t.agent} — ${t.action}: ${t.detail}`)].join('\n');
}
// --- Anti-Fabrication Circuit Breaker (Tier1 invented EV, Tier2 fabricated quote) ---
export function circuitBreaker(briefs, evidence) {
  const knownMap = new Map(evidence.map(e => [e.id, e]));
  const known = new Set(knownMap.keys());
  const events = [];
  for (const b of briefs) {
    const cited = [...String(b.text).matchAll(/EV-\d+/g)].map(m => m[0]);
    const fake = cited.filter(c => !known.has(c));
    const quoteFakes = [];
    for (const m of String(b.text).matchAll(/"([^"]{8,})"\s*\(?(EV-\d+)\)?/g)) {
      const ev = knownMap.get(m[2]);
      if (ev && !ev.text.toLowerCase().includes(m[1].toLowerCase())) quoteFakes.push({ quote: m[1], ev: m[2] });
    }
    b.citations = cited; b.blocked = fake.length > 0 || quoteFakes.length > 0;
    b.credibilityPenalty = fake.length * 25 + quoteFakes.length * 25;
    if (fake.length) b.text = b.text.replace(new RegExp(fake.join('|'), 'g'), '[BLOCKED: UNGROUNDED CLAIM]');
    for (const q of quoteFakes) b.text = b.text.replace(`"${q.quote}"`, '[BLOCKED: FABRICATED QUOTE]');
    if (b.blocked) events.push({ agent: b.agent, fake, quoteFakes, penalty: b.credibilityPenalty });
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
  return { verdict, counts, confidence, rule: 'FAIL if any atomic claim fails; PASS only if every atomic claim passes; conflict yields CONTESTED, never a majority vote; otherwise UNKNOWN. Unknown is not pass.' };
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

export function audit({ claim, evidenceLines = [], extraBrief = '', now = new Date(), failAgents = [] }) {
  const t0 = Date.now(); const trace = [], failures = []; let seq = 0;
  const step = (agent, action, detail) => trace.push({ seq: ++seq, t: now.toISOString(), agent, action, detail });
  const runAgent = (name, fn, fallback) => {
    try { if (failAgents.includes(name)) throw new Error('injected failure'); return fn(); }
    catch (e) { failures.push({ agent: name, error: String(e.message || e) });
      step(name, 'AGENT FAILURE (isolated)', `${e.message || e} — degraded safely, verdict cannot PASS on this agent's word`); return fallback; }
  };
  const atomic = runAgent('Investigator', () => decompose(claim), [{ id: 'CL-01', text: String(claim) }]);
  step('Investigator', 'decompose', `${atomic.length} atomic claims`);
  const evidence = runAgent('Investigator', () => registerEvidence(evidenceLines, now), []);
  step('Investigator', 'register-evidence', `${evidence.length} evidence items hashed, ${evidence.filter(e=>e.quarantined).length} quarantined`);
  for (const e of evidence.filter(x=>x.injection.detected)) step('Injection Defense', 'QUARANTINED', `${e.id}: instruction-like content treated as untrusted data, excluded from assessment`);
  for (const e of evidence.filter(x=>x.quote && !x.quote.verified)) step('Quote Verification (Tier 2)', 'MISMATCH', `${e.id}: exact_quote absent from payload, evidence quarantined`);
  const assessed = runAgent('Verifier', () => assess(atomic, evidence), atomic.map(a=>({ ...a, status:'UNKNOWN', supporting:[], contradicting:[], bestScore:0 })));
  step('Verifier', 'assess', assessed.map(a=>`${a.id}:${a.status}`).join(' '));
  const rds = runAgent('Adversarial Auditor', () => rounds(assessed, evidence, extraBrief), [{name:'Opening',briefs:[]},{name:'Cross-Examination',briefs:[]}]);
  step('Tribunal', 'Opening', 'Verifier and Adversarial Auditor state positions with grounded citations');
  step('Tribunal', 'Cross-Examination', 'Each side answers the other; concessions and surviving challenges recorded');
  const bs = rds.flatMap(r=>r.briefs);
  const blocked = circuitBreaker(bs, evidence);
  step('Circuit Breaker', blocked.length ? 'BLOCKED ungrounded citation / fabricated quote' : 'citations grounded', blocked.length ? JSON.stringify(blocked) : 'all EV citations exist and quotes verify');
  const comp = completeness(assessed, evidence);
  step('Completeness', 'score', `${comp.score}/100, ${comp.recommendations.length} recommendation(s)`);
  let verdict = policy(assessed);
  if (failures.length && verdict.verdict === 'PASS') verdict = { ...verdict, verdict:'UNKNOWN', rule: verdict.rule + ' Agent failure isolated: PASS downgraded to UNKNOWN.' };
  step('Policy Engine', 'Ruling', `${verdict.verdict} (confidence ${verdict.confidence}%)`);
  const graph = { nodes:[...assessed.map(a=>({id:a.id,kind:'claim',label:a.text,status:a.status})), ...evidence.map(e=>({id:e.id,kind:'evidence',label:e.text.slice(0,90),source:e.source,quarantined:e.quarantined}))],
    edges: assessed.flatMap(a=>[...a.supporting.map(x=>({from:x.id,to:a.id,type:'supports',score:x.score})), ...a.contradicting.map(x=>({from:x.id,to:a.id,type:'contradicts',score:x.score,reason:x.reason}))]) };
  const result = { claim, atomic: assessed, evidence, rounds: rds, briefs: bs, blocked, verdict, completeness: comp, failures, graph, trace,
    traceHash: sha(JSON.stringify(trace.map(t=>[t.seq,t.agent,t.action,t.detail]))),
    auditHash: sha(JSON.stringify({ claim, evidence: evidence.map(e=>e.sha256), verdict: verdict.verdict, counts: verdict.counts })),
    ms: Date.now()-t0, mode:'deterministic' };
  result.reportMarkdown = exportMarkdown(result);
  return result;
}
