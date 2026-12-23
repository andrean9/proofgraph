// ProofGraph server — Node built-ins only. Optional Gemini enrichment via GEMINI_API_KEY.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { audit } from './src/engine.js';
import { PRESETS, SCENARIOS } from './src/presets.js';
import { verifyGitHubRepo } from './src/github.js';

const PORT = process.env.PORT || 4173;
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.txt': 'text/plain', '.md': 'text/markdown' };
const CORS_FILES = new Set(['agent-manifest.json', 'proofgraph.network.json', 'links.json', 'agent-mcp.json', 'proof-log.json']);

async function geminiSummary(result) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${key}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: `Summarize this audit verdict in 2 sentences, citing only evidence IDs that exist: ${JSON.stringify({ verdict: result.verdict, atomic: result.atomic.map(a => [a.id, a.status]), evidence: result.evidence.map(e => e.id) })}` }] }] }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json();
    return j?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch { return null; }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const json = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (url.pathname === '/api/github' && req.method === 'POST') {
    let body=''; for await (const c of req) body+=c;
    try { const { repo } = JSON.parse(body||'{}'); return json(200, await verifyGitHubRepo(String(repo||'').slice(0,200))); }
    catch(e){ return json(400,{error:String(e.message||e)}); }
  }
  if (url.pathname === '/api/meta') return json(200, { presets: PRESETS, scenarios: SCENARIOS, llm: !!process.env.GEMINI_API_KEY });
  if (url.pathname === '/api/audit' && req.method === 'POST') {
    let body = ''; for await (const c of req) body += c;
    try {
      const { claim, evidence = '', extraBrief = '' } = JSON.parse(body || '{}');
      if (!claim || String(claim).length < 8) return json(400, { error: 'claim required' });
      const result = audit({ claim: String(claim).slice(0, 2000), evidenceLines: String(evidence).split('\n'), extraBrief: String(extraBrief).slice(0, 500) });
      if (url.searchParams.get('format') === 'md') { res.writeHead(200,{'content-type':'text/markdown','content-disposition':'attachment; filename="proofgraph-report.md"'}); return res.end(result.reportMarkdown); }
      result.llmSummary = await geminiSummary(result);
      if (result.llmSummary) result.mode = 'deterministic+gemini-summary';
      return json(200, result);
    } catch (e) { return json(400, { error: String(e.message || e) }); }
  }
  const file = url.pathname === '/' ? 'index.html' : url.pathname === '/proof' ? 'proof.html' : url.pathname.slice(1);
  // Serve the full public/ tree (runtime/, .well-known/, bridge/) like production,
  // with a traversal guard so nothing outside public/ is reachable.
  const publicDir = join(import.meta.dirname, 'public');
  const target = normalize(join(publicDir, file));
  if (!/^[\w./-]+$/.test(file) || (target !== publicDir && !target.startsWith(publicDir + sep))) { res.writeHead(404); return res.end('not found'); }
  try {
    const data = await readFile(target);
    const headers = { 'content-type': TYPES[extname(file)] || 'text/plain' };
    if (CORS_FILES.has(file) || file.startsWith('.well-known/')) headers['access-control-allow-origin'] = '*';
    res.writeHead(200, headers); res.end(data);
  } catch { res.writeHead(404); res.end('not found'); }
});
server.listen(PORT, () => console.log(`ProofGraph on http://localhost:${PORT}`));
