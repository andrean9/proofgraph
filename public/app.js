const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let meta, extraBrief = '', last = null;

async function init() {
  meta = await (await fetch('/api/meta')).json();
  $('mode').textContent = meta.llm ? 'deterministic + Gemini summary' : 'deterministic engine (no key needed)';
  $('preset').innerHTML = Object.entries(meta.presets).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  const hint = () => $('hint').textContent = meta.presets[$('preset').value].hint;
  $('preset').onchange = hint; hint();
  $('scenarios').innerHTML = meta.scenarios.map((s, i) => `<button data-i="${i}">▶ ${esc(s.title)}</button>`).join('');
  document.querySelectorAll('#scenarios button').forEach(b => b.onclick = () => {
    const s = meta.scenarios[b.dataset.i];
    $('preset').value = s.preset; hint();
    $('claim').value = s.claim; $('evidence').value = s.evidence.join('\n'); extraBrief = s.extraBrief || '';
    run();
  });
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
async function run() {
  const r = await fetch('/api/audit', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ claim: $('claim').value, evidence: $('evidence').value, extraBrief }) });
  const d = await r.json();
  if (d.error) { alert(d.error); return; }
  last = d;
  $('result').hidden = false;
  const c = d.verdict.counts;
  $('exec').innerHTML = `<div class="verdict ${d.verdict.verdict}">${d.verdict.verdict} · ${d.verdict.confidence}% decided</div>
    <div class="execgrid">
      <div><b>${d.completeness.score}/100</b><span>evidence completeness</span></div>
      <div><b>${c.PASS}✓ ${c.FAIL}✗ ${c.CONTESTED}⚖ ${c.UNKNOWN}?</b><span>atomic claims</span></div>
      <div><b>${d.evidence.filter(e => e.quarantined).length}</b><span>quarantined evidence</span></div>
      <div><b>${d.blocked.length}</b><span>fabrications blocked</span></div>
    </div><p class="hint">${esc(d.verdict.rule)}</p>`;
  $('llm').textContent = d.llmSummary || '';
  $('atomic').innerHTML = d.atomic.map(a => `<div class="claim"><span class="tag">${a.id} ${a.status}</span> ${esc(a.text)}<div class="hint">supports: ${a.supporting.map(s => s.id).join(', ') || '—'} · contradicts: ${a.contradicting.map(s => `${s.id} (${s.reason})`).join(', ') || '—'}</div></div>`).join('');
  $('comp').innerHTML = `<div class="meter"><i style="width:${d.completeness.score}%"></i></div>` +
    (d.completeness.recommendations.length ? '<ul>' + d.completeness.recommendations.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : '<p class="hint">Evidence set is complete.</p>');
  $('rounds').innerHTML = d.rounds.map(rd => `<h4>${esc(rd.name)}</h4>` + rd.briefs.map(b =>
    `<div class="brief"><b>${esc(b.agent)}</b>${b.blocked ? ` <span class="blocked">circuit breaker: -${b.credibilityPenalty} credibility</span>` : ''}<br>${esc(b.text)}</div>`).join('')).join('') +
    `<h4>Ruling</h4><div class="brief"><b>Policy Engine</b><br>${esc(d.verdict.verdict)} — ${esc(d.verdict.rule)}</div>`;
  $('trace').innerHTML = d.trace.map(t => `<li><b>${esc(t.agent)}</b> ${esc(t.action)} — ${esc(t.detail)}</li>`).join('');
  $('hash').textContent = `Audit hash ${d.auditHash} · trace hash ${d.traceHash} · ${d.ms} ms · mode ${d.mode}`;
  drawGraph(d.graph);
}
function drawGraph(g) {
  const claims = g.nodes.filter(n => n.kind === 'claim'), evs = g.nodes.filter(n => n.kind === 'evidence');
  const pos = {};
  evs.forEach((n, i) => pos[n.id] = [110, 40 + i * (280 / Math.max(1, evs.length))]);
  claims.forEach((n, i) => pos[n.id] = [590, 50 + i * (240 / Math.max(1, claims.length))]);
  const color = s => s === 'PASS' ? '#4ade80' : s === 'FAIL' ? '#f87171' : '#fbbf24';
  $('graph').innerHTML =
    g.edges.map(e => `<line x1="${pos[e.from][0]}" y1="${pos[e.from][1]}" x2="${pos[e.to][0]}" y2="${pos[e.to][1]}" stroke="${e.type === 'supports' ? '#4ade80' : '#f87171'}" stroke-width="${1 + e.score * 3}" opacity=".7"/>`).join('') +
    evs.map(n => `<circle cx="${pos[n.id][0]}" cy="${pos[n.id][1]}" r="17" fill="#16224a" stroke="${n.quarantined ? '#f87171' : '#2f7bff'}" stroke-dasharray="${n.quarantined ? '4 3' : ''}"/><text x="${pos[n.id][0]}" y="${pos[n.id][1] + 4}" text-anchor="middle">${n.id}</text><text x="${pos[n.id][0] - 24}" y="${pos[n.id][1] + 4}" text-anchor="end">${esc(n.source)}${n.quarantined ? ' ⛔' : ''}</text>`).join('') +
    claims.map(n => `<rect x="${pos[n.id][0] - 42}" y="${pos[n.id][1] - 17}" width="84" height="34" rx="9" fill="#111a33" stroke="${color(n.status)}"/><text x="${pos[n.id][0]}" y="${pos[n.id][1] + 4}" text-anchor="middle">${n.id} ${n.status}</text>`).join('');
}
$('run').onclick = () => { extraBrief = ''; run(); };
$('dljson').onclick = () => last && download('proofgraph-report.json', JSON.stringify(last, null, 2), 'application/json');
$('dlmd').onclick = () => last && download('proofgraph-report.md', last.reportMarkdown, 'text/markdown');
$('gh').onclick = async () => {
  $('ghmsg').textContent = 'Verifying live…';
  const r = await fetch('/api/github', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ repo: $('repo').value }) });
  const d = await r.json();
  if (d.evidenceLines?.length) {
    $('evidence').value = ($('evidence').value.trim() + '\n' + d.evidenceLines.join('\n')).trim();
    $('ghmsg').textContent = d.found ? `✓ ${d.owner}/${d.repo} ${d.private ? 'private' : 'public'}, license ${d.license || 'none'}` : 'Repo not found/public — evidence line added.';
  } else $('ghmsg').textContent = d.error || 'Lookup failed (isolated).';
};
const PEER = 'https://proofgraph-peer-demo-musang-king.vercel.app';
$('peerrun').onclick = async () => {
  const out = $('peerout');
  out.innerHTML = '<p class="hint">Discovering peer manifest cross-origin…</p>';
  try {
    const man = await (await fetch(PEER + '/agent-manifest.json', { credentials: 'omit' })).json();
    const ev = await (await fetch(PEER + '/claims.json', { credentials: 'omit' })).json();
    const claim = man.claims.join('. ') + '.';
    const evidence = ev.evidence.map(e => `${e} ${PEER}/claims.json`).join('\n');
    const d = await (await fetch('/api/audit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ claim, evidence }) })).json();
    if (d.error) throw new Error(d.error);
    out.innerHTML = `<p class="hint">Discovered <b>${esc(man.brand)}</b> at ${PEER} · ${man.claims.length} claims · ${ev.evidence.length} evidence lines · manifest treated as untrusted data</p>
      <div class="verdict ${d.verdict.verdict}">${d.verdict.verdict} · ${d.verdict.counts.PASS} PASS · ${d.verdict.counts.FAIL} FAIL · completeness ${d.completeness.score}/100</div>` +
      d.atomic.map(a => `<div class="claim"><span class="tag">${a.id} ${a.status}</span> ${esc(a.text)}<div class="hint">supports: ${a.supporting.map(s => s.id).join(', ') || '—'} · contradicts: ${a.contradicting.map(s => `${s.id} (${s.reason})`).join(', ') || '—'}</div></div>`).join('') +
      `<p class="hint">Audit hash ${d.auditHash} · trace hash ${d.traceHash} · replayable receipt, no LLM decided this verdict.</p>`;
  } catch (e) { out.innerHTML = `<p class="hint">Peer audit failed: ${esc(e.message)}</p>`; }
};
init().then(() => {
  const q = new URLSearchParams(location.search).get('scenario');
  const s = meta.scenarios.find(x => x.id === q) || meta.scenarios.find(x => x.id === 'defi-fail');
  if (s) { $('preset').value = s.preset; $('hint').textContent = meta.presets[s.preset].hint; $('claim').value = s.claim; $('evidence').value = s.evidence.join('\n'); extraBrief = s.extraBrief || ''; run(); }
});
