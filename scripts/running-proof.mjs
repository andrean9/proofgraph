// Running Proof — dated, hash-chained audit log.
// Each run audits the 4 built-in scenarios plus the live peer site and appends
// one entry per audit to public/proof-log.json. FAIL/UNKNOWN results are kept:
// a log that only shows wins is marketing. Entries are hash-chained
// (hash = SHA-256(prevHash + canonical entry)) so edits are detectable.
// Usage: node scripts/running-proof.mjs           append today's batch (idempotent per UTC day)
//        node scripts/running-proof.mjs --verify  verify the chain, exit 1 on tamper/gap
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { audit } from '../src/engine.js';
import { SCENARIOS } from '../src/presets.js';

const LOG_URL = new URL('../public/proof-log.json', import.meta.url);
const PEER = 'https://proofgraph-peer-demo-musang-king.vercel.app';
export const GENESIS = 'proofgraph-running-proof-genesis-v1';

// Canonical form: fixed key order, hash excluded. proof.html recomputes the same way.
export function canonical(e) {
  return JSON.stringify({
    seq: e.seq, date: e.date, recordedAt: e.recordedAt, kind: e.kind, title: e.title,
    expected: e.expected, verdict: e.verdict, counts: e.counts, completeness: e.completeness,
    auditHash: e.auditHash, source: e.source, note: e.note, prevHash: e.prevHash,
  });
}
export const entryHash = e => createHash('sha256').update(e.prevHash + '\n' + canonical(e)).digest('hex');

export function verifyLog(log) {
  const errors = [];
  if (!log || !Array.isArray(log.entries)) return ['log has no entries array'];
  let prev = GENESIS;
  log.entries.forEach((e, i) => {
    if (e.seq !== i + 1) errors.push(`entry ${i}: seq ${e.seq} != ${i + 1}`);
    if (e.prevHash !== prev) errors.push(`entry ${e.seq}: prevHash does not match previous entry hash`);
    if (entryHash(e) !== e.hash) errors.push(`entry ${e.seq}: hash mismatch (tampered or corrupted)`);
    if (i && e.date < log.entries[i - 1].date) errors.push(`entry ${e.seq}: date goes backwards`);
    prev = e.hash;
  });
  return errors;
}

async function peerAudit(now) {
  try {
    const man = await (await fetch(PEER + '/agent-manifest.json', { signal: AbortSignal.timeout(10000) })).json();
    const ev = await (await fetch(PEER + '/claims.json', { signal: AbortSignal.timeout(10000) })).json();
    const claim = man.claims.join('. ') + '.';
    const evidence = ev.evidence.map(x => `${x} ${PEER}/claims.json`);
    const r = audit({ claim, evidenceLines: evidence, now });
    return { kind: 'peer-live', title: 'Northwind Stays peer claims (live cross-origin)', expected: 'FAIL',
      verdict: r.verdict.verdict, counts: r.verdict.counts, completeness: r.completeness.score,
      auditHash: r.auditHash, source: PEER, note: 'Peer manifest + claims fetched live; manifest treated as untrusted data.' };
  } catch (err) {
    // Honest negative: an unreachable peer is recorded, never silently skipped.
    return { kind: 'peer-live', title: 'Northwind Stays peer claims (live cross-origin)', expected: 'FAIL',
      verdict: 'UNKNOWN', counts: { PASS: 0, FAIL: 0, UNKNOWN: 1, CONTESTED: 0 }, completeness: 0,
      auditHash: null, source: PEER, note: `Peer unreachable this run: ${String(err.message || err).slice(0, 160)}` };
  }
}

async function main() {
  let log;
  try { log = JSON.parse(await readFile(LOG_URL, 'utf8')); }
  catch { log = { version: 1, description: 'ProofGraph Running Proof: dated tribunal audits, hash-chained. FAIL and UNKNOWN entries are kept on purpose.', entries: [] }; }

  if (process.argv.includes('--verify')) {
    const errors = verifyLog(log);
    if (errors.length) { console.error('PROOF LOG INVALID:\n' + errors.join('\n')); process.exit(1); }
    const fails = log.entries.filter(e => e.verdict === 'FAIL').length;
    console.log(`Proof log OK: ${log.entries.length} dated audits, ${fails} FAILs caught, chain verified.`);
    return;
  }

  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  if (log.entries.some(e => e.date === date)) {
    console.log(`Batch for ${date} already recorded (${log.entries.filter(e => e.date === date).length} entries); nothing appended.`);
    return;
  }

  const batch = SCENARIOS.map(s => {
    const r = audit({ claim: s.claim, evidenceLines: s.evidence, extraBrief: s.extraBrief || '', now });
    return { kind: 'scenario', title: s.title, expected: s.expected, verdict: r.verdict.verdict,
      counts: r.verdict.counts, completeness: r.completeness.score, auditHash: r.auditHash,
      source: 'src/presets.js scenario ' + s.id, note: r.verdict.verdict === s.expected ? 'Verdict matches expected.' : 'Verdict differs from expected — kept as recorded.' };
  });
  batch.push(await peerAudit(now));

  let prev = log.entries.length ? log.entries[log.entries.length - 1].hash : GENESIS;
  for (const b of batch) {
    const e = { seq: log.entries.length + 1, date, recordedAt: now.toISOString(), ...b, prevHash: prev };
    e.hash = entryHash(e);
    log.entries.push(e);
    prev = e.hash;
    console.log(`${e.date} #${e.seq} ${e.title} -> ${e.verdict} (expected ${e.expected}) completeness ${e.completeness}`);
  }
  const errors = verifyLog(log);
  if (errors.length) { console.error('Refusing to write invalid log:\n' + errors.join('\n')); process.exit(1); }
  await writeFile(LOG_URL, JSON.stringify(log, null, 1) + '\n');
  console.log(`Appended ${batch.length} entries; log now ${log.entries.length} dated audits.`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
