// Running Proof — dated, hash-chained audit log.
// Batch ratio (v2): 1 rotating preset canary + 4 external peer-live targets
// NOT controlled by ProofGraph (public GitHub repos, npm/PyPI/crates.io
// registry artifacts). Fixed claims are audited against live responses, so an
// upstream change flips the verdict honestly. FAIL/UNKNOWN kept on purpose.
// UNKNOWN taxonomy via `reason`: expected-unknown (canary evidence gap or
// quarantined injection, by design — not a parser failure),
// transient-fetch-failure (network/5xx/rate-limit), parser-schema-failure
// (response fetched but required fields missing => FAIL, our parser's fault).
// Entries hash-chained; append-only, old entries never edited.
// Usage: node scripts/running-proof.mjs           append today's batch (idempotent per UTC day)
//        node scripts/running-proof.mjs --supplemental-external
//                                                 one-off v2 batch on a legacy-batch day
//        node scripts/running-proof.mjs --verify  verify chain, exit 1 on tamper/gap
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { audit } from '../src/engine.js';
import { SCENARIOS } from '../src/presets.js';

const LOG_URL = new URL('../public/proof-log.json', import.meta.url);
export const GENESIS = 'proofgraph-running-proof-genesis-v1';

// Canonical form: fixed key order, hash excluded. batch/reason included only
// when present so legacy (v1) entries keep verifying byte-for-byte.
// proof.html recomputes the same way.
export function canonical(e) {
  return JSON.stringify({
    seq: e.seq, date: e.date, recordedAt: e.recordedAt, kind: e.kind, title: e.title,
    expected: e.expected, verdict: e.verdict, counts: e.counts, completeness: e.completeness,
    auditHash: e.auditHash, source: e.source, note: e.note,
    ...(e.batch !== undefined ? { batch: e.batch } : {}),
    ...(e.reason !== undefined ? { reason: e.reason } : {}),
    prevHash: e.prevHash,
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

const CANARY_REASONS = {
  'supply-chain': 'preset-canary: regression check, evidence complete by design',
  'defi-fail': 'preset-canary: fake citation + fabricated quote must FAIL by design',
  'grey-sla': 'expected-unknown: support-response evidence absent by design; evidence gap, not a parser failure',
  'injection': 'expected-unknown: injection evidence quarantined by design; injection defense, not a parser failure',
};

// External pool: fixed claims, live evidence. None controlled by ProofGraph.
export const EXTERNAL_TARGETS = [
  { id: 'gh-react', type: 'github', slug: 'react/react', license: 'MIT' },
  { id: 'npm-express', type: 'npm', name: 'express', license: 'MIT' },
  { id: 'gh-deno', type: 'github', slug: 'denoland/deno', license: 'MIT' },
  { id: 'pypi-requests', type: 'pypi', name: 'requests', license: 'Apache-2.0' },
  { id: 'gh-vscode', type: 'github', slug: 'microsoft/vscode', license: 'MIT' },
  { id: 'crates-serde', type: 'crates', name: 'serde', license: 'MIT' },
  { id: 'gh-nextjs', type: 'github', slug: 'vercel/next.js', license: 'MIT' },
  { id: 'npm-lodash', type: 'npm', name: 'lodash', license: 'MIT' },
];

export function pickBatch(dateStr) {
  const dayIndex = Math.floor(Date.parse(dateStr + 'T00:00:00Z') / 86400000);
  const canary = SCENARIOS[((dayIndex % SCENARIOS.length) + SCENARIOS.length) % SCENARIOS.length];
  const start = (((dayIndex * 4) % EXTERNAL_TARGETS.length) + EXTERNAL_TARGETS.length) % EXTERNAL_TARGETS.length;
  const external = [0, 1, 2, 3].map(i => EXTERNAL_TARGETS[(start + i) % EXTERNAL_TARGETS.length]);
  return { canary, external };
}

const failEntry = (t, source, verdict, reason, note) => ({
  kind: 'external-peer-live', title: t.title, expected: 'PASS', verdict,
  counts: verdict === 'FAIL' ? { PASS: 0, FAIL: 1, UNKNOWN: 0, CONTESTED: 0 } : { PASS: 0, FAIL: 0, UNKNOWN: 1, CONTESTED: 0 },
  completeness: 0, auditHash: null, source, note, reason,
});

async function fetchJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'ProofGraph-running-proof', accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404) return { notFound: true };
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { json: await r.json() };
}

// Returns {claim, evidence, source} or throws {schema:true} on parser failure.
async function externalEvidence(t) {
  if (t.type === 'github') {
    const api = `https://api.github.com/repos/${t.slug}`;
    const { json: j, notFound } = await fetchJson(api);
    if (notFound) return { notFound: true, source: api };
    if (!j || typeof j.full_name !== 'string' || typeof j.private !== 'boolean' || !j.license || typeof j.license.spdx_id !== 'string' || typeof j.archived !== 'boolean')
      throw Object.assign(new Error('github repo payload missing full_name/private/license.spdx_id/archived'), { schema: true });
    return { source: `https://github.com/${t.slug}`, claim: `The ${t.slug} repository is public. The repository license is ${t.license}. The repository is active.`,
      evidence: [
        `GitHub repository ${j.full_name} is ${j.private ? 'private' : 'public'} and visible ${j.html_url}`,
        `Repository license is ${j.license.spdx_id} for ${j.full_name} ${api}`,
        `Repository ${j.full_name} is ${j.archived ? 'archived and closed' : 'active and open'} default branch ${j.default_branch} ${api}`,
      ] };
  }
  if (t.type === 'npm') {
    const api = `https://registry.npmjs.org/${t.name}/latest`;
    const { json: j, notFound } = await fetchJson(api);
    if (notFound) return { notFound: true, source: api };
    if (!j || j.name !== t.name || typeof j.version !== 'string' || typeof j.license !== 'string')
      throw Object.assign(new Error('npm payload missing name/version/license'), { schema: true });
    return { source: `https://www.npmjs.com/package/${t.name}`, claim: `The ${t.name} package is public on the npm registry. The package license is ${t.license}.`,
      evidence: [
        `npm registry package ${j.name} is public latest version ${j.version} https://www.npmjs.com/package/${t.name}`,
        `Package license is ${j.license} for ${j.name} ${api}`,
      ] };
  }
  if (t.type === 'pypi') {
    const api = `https://pypi.org/pypi/${t.name}/json`;
    const { json: j, notFound } = await fetchJson(api);
    if (notFound) return { notFound: true, source: api };
    const info = j && j.info;
    if (!info || typeof info.name !== 'string' || typeof info.version !== 'string' || typeof info.license !== 'string' || !info.license)
      throw Object.assign(new Error('pypi payload missing info.name/version/license'), { schema: true });
    return { source: `https://pypi.org/project/${t.name}/`, claim: `The ${t.name} package is public on PyPI. The package license is ${t.license}.`,
      evidence: [
        `PyPI package ${info.name} is public latest version ${info.version} https://pypi.org/project/${t.name}/`,
        `Package license is ${info.license} for ${info.name} ${api}`,
      ] };
  }
  // crates
  const api = `https://crates.io/api/v1/crates/${t.name}`;
  const { json: j, notFound } = await fetchJson(api);
  if (notFound) return { notFound: true, source: api };
  const crate = j && j.crate, ver = j && Array.isArray(j.versions) && j.versions[0];
  if (!crate || crate.name !== t.name || !ver || typeof ver.license !== 'string' || !ver.license)
    throw Object.assign(new Error('crates payload missing crate.name/versions[0].license'), { schema: true });
  return { source: `https://crates.io/crates/${t.name}`, claim: `The ${t.name} crate is public on crates.io. The crate license includes ${t.license}.`,
    evidence: [
      `crates.io crate ${crate.name} is public latest version ${crate.max_version} https://crates.io/crates/${t.name}`,
      `Crate license includes ${ver.license} for ${crate.name} ${api}`,
    ] };
}

export async function externalAudit(t, now) {
  const label = t.slug || t.name;
  const titled = { ...t, title: `External peer-live: ${label} (${t.type}) fixed-claim audit` };
  try {
    const got = await externalEvidence(t);
    if (got.notFound)
      return failEntry(titled, got.source, 'FAIL', 'external-target-not-found: live endpoint returned 404; fixed claim contradicted',
        'External target not found live; recorded as FAIL, never skipped.');
    const r = audit({ claim: got.claim, evidenceLines: got.evidence, now });
    return { kind: 'external-peer-live', title: titled.title, expected: 'PASS',
      verdict: r.verdict.verdict, counts: r.verdict.counts, completeness: r.completeness.score,
      auditHash: r.auditHash, source: got.source,
      note: 'Fixed claim audited against live external response; target not controlled by ProofGraph.',
      reason: r.verdict.verdict === 'PASS'
        ? 'external-live: live response supports every fixed claim'
        : `external-live: live response verdict ${r.verdict.verdict} against fixed claim; kept as recorded` };
  } catch (err) {
    if (err.schema)
      return failEntry(titled, label, 'FAIL', `parser-schema-failure: ${err.message}; classified FAIL (our parser), not UNKNOWN`,
        'Response fetched but schema unexpected; parser failure recorded honestly.');
    return failEntry(titled, label, 'UNKNOWN', `transient-fetch-failure: ${String(err.message || err).slice(0, 160)}; retry next batch`,
      'External target unreachable this run; recorded, never silently skipped.');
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
    const ext = log.entries.filter(e => e.kind === 'external-peer-live').length;
    console.log(`Proof log OK: ${log.entries.length} dated audits (${ext} external peer-live), ${fails} FAILs caught, chain verified.`);
    return;
  }

  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const supplemental = process.argv.includes('--supplemental-external');
  const batchId = supplemental ? `${date}-external-v2` : date;
  if (log.entries.some(e => e.batch === batchId) || (!supplemental && log.entries.some(e => e.date === date))) {
    console.log(`Batch ${batchId} already recorded; nothing appended.`);
    return;
  }

  const { canary, external } = pickBatch(date);
  const cr = audit({ claim: canary.claim, evidenceLines: canary.evidence, extraBrief: canary.extraBrief || '', now });
  const batch = [{
    kind: 'preset-canary', title: canary.title, expected: canary.expected, verdict: cr.verdict.verdict,
    counts: cr.verdict.counts, completeness: cr.completeness.score, auditHash: cr.auditHash,
    source: 'src/presets.js scenario ' + canary.id,
    note: cr.verdict.verdict === canary.expected ? 'Rotating preset canary (1 of 5). Verdict matches expected.' : 'Rotating preset canary (1 of 5). Verdict differs from expected — kept as recorded.',
    reason: CANARY_REASONS[canary.id] || 'preset-canary',
  }];
  for (const t of external) batch.push(await externalAudit(t, now));

  let prev = log.entries.length ? log.entries[log.entries.length - 1].hash : GENESIS;
  for (const b of batch) {
    const e = { seq: log.entries.length + 1, date, recordedAt: now.toISOString(), ...b, batch: batchId, prevHash: prev };
    e.hash = entryHash(e);
    log.entries.push(e);
    prev = e.hash;
    console.log(`${e.date} #${e.seq} [${e.kind}] ${e.title} -> ${e.verdict} (expected ${e.expected}) completeness ${e.completeness} :: ${e.reason}`);
  }
  const errors = verifyLog(log);
  if (errors.length) { console.error('Refusing to write invalid log:\n' + errors.join('\n')); process.exit(1); }
  await writeFile(LOG_URL, JSON.stringify(log, null, 1) + '\n');
  console.log(`Appended ${batch.length} entries (1 preset canary + ${external.length} external peer-live); log now ${log.entries.length} dated audits.`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
