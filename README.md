# ProofGraph — Adversarial Evidence Tribunal

**Every claim needs proof. Unknown is not pass.**

ProofGraph is a multi-agent audit system for claims that must be verified, not vibed:
supply-chain/dependency audits, DeFi/financial claims, SLA/contract compliance, and bounty eligibility.

## Why it is different
- **Deterministic core, optional LLM.** The verdict never comes from a language model.
  Gemini (via `GEMINI_API_KEY`) may only summarize a verdict the policy engine already reached.
  With no key, the full system still runs.
- **Anti-Fabrication Circuit Breaker.** Agents may only cite registered evidence (`EV-xx`).
  A citation to evidence that does not exist is blocked programmatically, redacted in the UI,
  and penalized against the agent's credibility — a guardrail that executes, not a prompt that hopes.
- **Unknown is not pass.** Missing evidence yields `UNKNOWN`, never a false green.

## Architecture (v2)
```
Claim ─▶ Investigator ── atomic claims (CL-xx) + evidence registry (EV-xx, full SHA-256, provenance, trust tier)
              │            └─ Injection Defense: instruction-like evidence quarantined as untrusted data
              │            └─ Quote Verification Tier 2: exact_quote must exist verbatim in payload
              ├─▶ Opening ───────────── Verifier vs Adversarial Auditor, grounded citations only
              ├─▶ Cross-Examination ─── each side answers the other; concessions recorded
              ├─▶ Circuit Breaker ───── Tier 1 invented EV ids + Tier 2 fabricated quotes blocked, −25 each
              ├─▶ Completeness ──────── 0–100 score + concrete evidence recommendations
              └─▶ Ruling (Policy) ───── PASS / FAIL / UNKNOWN / CONTESTED — conflict is never a majority vote
Live evidence: GitHub repo verifier (public API) adds provenance-stamped evidence lines.
Agent failure isolation: a crashed agent degrades the verdict to UNKNOWN, never PASS.
Outputs: executive verdict card, evidence graph, tribunal rounds, replayable trace + audit hash,
         exportable JSON / Markdown report.
```

## Run
```bash
node server.js          # http://localhost:4173  (PORT env to change)
node --test             # engine tests
GEMINI_API_KEY=... node server.js   # optional LLM summary layer
```
Zero npm dependencies. Node 20+.

## Demo scenarios (one click in the UI)
1. **Supply-chain release** → PASS with grounded citations.
2. **DeFi claim** → FAIL; invented `EV-99` citation and fabricated quote both blocked live (−50).
3. **Grey-area SLA** → UNKNOWN: uptime proven, support response unproven.
4. **Injection attempt** → hostile evidence quarantined, verdict UNKNOWN.

## API
`POST /api/audit` `{claim, evidence, extraBrief}` → verdict, atomic claims, evidence,
rounds, completeness, graph, trace, audit/trace hash, Markdown report (`?format=md` downloads it).
`POST /api/github` `{repo}` → live GitHub evidence lines. `GET /api/meta` → presets + scenarios.

## Open Agentic Web
ProofGraph is an agentified site for the Open Agentic Web Challenge: a trust layer that audits claims other agents and sites make.
- `public/agent-manifest.json` — discoverable agent manifest (front agent: `proofgraph_tribunal`)
- `public/proofgraph.network.json` — network of 4 agents: tribunal, investigator, verifier, adversarial auditor
- `public/links.json`, `public/agent-mcp.json`, `public/.well-known/` — peer discovery, CORS `*`
- Website actions: `get_proofgraph_state`, `audit_claim`, `fetch_agent_manifest` (contacting another site always asks the visitor first; the visitor key is never sent)
- BYOK: visitors bring their own router key; the manual tribunal works with no key at all
- Validated with the agentic-web `check_partner.mjs` partner checker: OK, callable from other sites

## Running Proof

[![Running Proof](https://github.com/andrean9/proofgraph/actions/workflows/running-proof.yml/badge.svg)](https://github.com/andrean9/proofgraph/actions/workflows/running-proof.yml)

Proof that accumulates, not a one-time claim: [proofgraph.tech/proof](https://proofgraph.tech/proof)
shows a dated, hash-chained log of tribunal audits. Every day, GitHub Actions appends a batch of
five: one rotating preset canary plus four external peer-live targets not controlled by ProofGraph
(public GitHub repos, npm/PyPI/crates.io artifacts; fixed claims vs live responses) — FAIL and
UNKNOWN entries kept on purpose, with `reason` separating expected-unknown canaries from
transient fetch failures and parser-schema FAILs. The page splits Preset Canary vs External
Peer-Live metrics; the legacy first batch stays unedited (append-only). Each entry
hashes the previous one, so editing history breaks verification
(`node scripts/running-proof.mjs --verify`). The same workflow runs the engine tests and the
official Stage 1 conformance check (scripted model, pinned spec commit) on every push.
