// Live GitHub evidence connector — public API, no key required.
// Returns evidence lines with provenance; failures are isolated, never fabricated.
export function parseRepo(input) {
  const s = String(input || '').trim();
  const m = s.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/) || s.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

export async function verifyGitHubRepo(input, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const parsed = parseRepo(input);
  if (!parsed) return { ok: false, error: 'Expected owner/repo or a github.com URL', evidenceLines: [] };
  const { owner, repo } = parsed;
  const api = `https://api.github.com/repos/${owner}/${repo}`;
  try {
    const r = await fetchImpl(api, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'ProofGraph/2.0' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.status === 404) return { ok: true, found: false, owner, repo, evidenceLines: [
      `GitHub repository ${owner}/${repo} not found or not public (API 404) ${api}`] };
    if (!r.ok) return { ok: false, error: `GitHub API HTTP ${r.status}`, evidenceLines: [] };
    const j = await r.json();
    const lines = [
      `GitHub repository ${j.full_name} is ${j.private ? 'private' : 'public'} and visible ${j.html_url}`,
      `Repository license is ${j.license?.spdx_id || 'none declared'} for ${j.full_name} ${api}`,
      `Repository default branch ${j.default_branch} last pushed ${j.pushed_at} stars ${j.stargazers_count} forks ${j.forks_count} ${api}`,
    ];
    if (j.archived) lines.push(`Repository ${j.full_name} is archived and closed to changes ${api}`);
    return { ok: true, found: true, owner, repo, private: !!j.private, license: j.license?.spdx_id || null,
      pushedAt: j.pushed_at, evidenceLines: lines };
  } catch (e) {
    return { ok: false, error: `GitHub lookup failed (isolated): ${e.message || e}`, evidenceLines: [] };
  }
}
