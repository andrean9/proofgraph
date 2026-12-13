const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let meta, extraBrief = '';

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
async function run() {
  const r = await fetch('/api/audit', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ claim: $('claim').value, evidence: $('evidence').value, extraBrief }) });
  const d = await r.json();
  if (d.error) { alert(d.error); return; }
  $('result').hidden = false;
  $('verdict').innerHTML = `<div class="verdict ${d.verdict.verdict}">${d.verdict.verdict} · ${d.verdict.confidence}% decided</div><p class="hint">${esc(d.verdict.rule)}</p>`;
  $('llm').textContent = d.llmSummary || '';
  $('atomic').innerHTML = d.atomic.map(a => `<div class="claim"><span class="tag">${a.id} ${a.status}</span> ${esc(a.text)}<div class="hint">supports: ${a.supporting.map(s => s.id).join(', ') || '—'} · contradicts: ${a.contradicting.map(s => `${s.id} (${s.reason})`).join(', ') || '—'}</div></div>`).join('');
  $('briefs').innerHTML = d.briefs.map(b => `<div class="brief"><b>${esc(b.agent)}</b>${b.blocked ? ` <span class="blocked">circuit breaker: -${b.credibilityPenalty} credibility</span>` : ''}<br>${esc(b.text)}</div>`).join('');
  $('trace').innerHTML = d.trace.map(t => `<li><b>${esc(t.agent)}</b> ${esc(t.action)} — ${esc(t.detail)}</li>`).join('');
  $('hash').textContent = `Replayable audit hash ${d.auditHash} · ${d.ms} ms · mode ${d.mode}`;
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
    evs.map(n => `<circle cx="${pos[n.id][0]}" cy="${pos[n.id][1]}" r="17" fill="#16224a" stroke="#2f7bff"/><text x="${pos[n.id][0]}" y="${pos[n.id][1] + 4}" text-anchor="middle">${n.id}</text><text x="${pos[n.id][0] - 24}" y="${pos[n.id][1] + 4}" text-anchor="end">${esc(n.source)}</text>`).join('') +
    claims.map(n => `<rect x="${pos[n.id][0] - 42}" y="${pos[n.id][1] - 17}" width="84" height="34" rx="9" fill="#111a33" stroke="${color(n.status)}"/><text x="${pos[n.id][0]}" y="${pos[n.id][1] + 4}" text-anchor="middle">${n.id} ${n.status}</text>`).join('');
}
$('run').onclick = () => { extraBrief = ''; run(); };
init().then(() => {
  const q = new URLSearchParams(location.search).get('scenario');
  const s = meta.scenarios.find(x => x.id === q);
  if (s) { $('preset').value = s.preset; $('claim').value = s.claim; $('evidence').value = s.evidence.join('\n'); extraBrief = s.extraBrief || ''; run(); }
});
