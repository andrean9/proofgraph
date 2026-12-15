# ProofGraph — Devpost submission draft (Open Agentic Web Challenge)

**Project name:** ProofGraph
**Tagline:** The trust layer for the agentic web: 4 agents audit claims, fabrications blocked in code, unknown never passes.

## Inspiration
Agents on the open web make claims about each other — capabilities, compliance, eligibility — with nothing checking them. ProofGraph is the trust layer: an agentified site whose job is auditing claims other agents and sites make.

## What it does
ProofGraph runs an adversarial evidence tribunal in the browser. An investigator splits a claim into atomic claims and registers evidence with full SHA-256 provenance; a verifier and an adversarial auditor argue over two rounds, grounded only in registered evidence; a deterministic policy engine rules PASS / FAIL / UNKNOWN / CONTESTED. Invented citations and fabricated quotes are blocked programmatically by an anti-fabrication circuit breaker. Missing evidence yields UNKNOWN, never a false green.

As an Open Agentic Web site it publishes `agent-manifest.json`, a 4-agent network definition (tribunal, investigator, verifier, adversarial auditor), `links.json` and MCP metadata with CORS `*`, so other agents can discover it and call its `audit_claim` website action. Contacting another site always asks the visitor first, and the visitor's key is never sent. Visitors bring their own router key (BYOK); the manual tribunal works with no key at all.

## How we built it
Zero-dependency Node engine (25 tests), static browser runtime, serverless audit/GitHub-evidence APIs, deterministic verdicts — no LLM decides the outcome. Validated with the agentic-web partner checker (`check_partner.mjs`): OK, callable from other sites.

## Challenges
Keeping verdicts deterministic while agents argue; blocking fabricated evidence citations in code, not prompts; consent-gated peer contact so auditing another site never leaks the visitor's key.

## Accomplishments
Anti-fabrication circuit breaker (invented EV ids and unverbatim quotes blocked live, −25 credibility each), injection quarantine, completeness scoring, replayable trace with audit hash, JSON/Markdown export.

## What's next
Peer-to-peer claim audits between agentified sites, signed verdict receipts, more live evidence connectors.

## Built with
JavaScript, Node.js, Vercel, Open Agentic Web runtime, BYOK router

## Proof a judge can check in 60 seconds (no key)
1. Open the live site — a DeFi claim with an invented citation auto-runs: verdict FAIL, 2 fabrications blocked, −50 credibility.
2. Click "Supply-chain release → PASS" and "Grey-area SLA → UNKNOWN": missing evidence never becomes a false green.
3. Export JSON/Markdown: replayable trace + audit hash. Engine: 25 tests, zero dependencies, no LLM decides the verdict.
4. Fetch `/agent-manifest.json` (CORS `*`): other agents can discover and call `audit_claim`; contacting another site asks the visitor first.

## Links
- Repo: https://github.com/andrean9/proofgraph
- Live site: https://express-alder-s15zv7l-musang-king.vercel.app (manifest verified 200, CORS *)
- Video: proofgraph-open-agentic-web-demo.mp4 (90s, English captions)

## Live peer demo (added 15 Dec 2026)
- Site A (tribunal): https://express-alder-s15zv7l-musang-king.vercel.app — section 3 "Live peer demo"
- Site B (peer agent site): https://proofgraph-peer-demo-musang-king.vercel.app — Northwind Stays Agent, manifest + claims.json, CORS *
- One click: A discovers B's manifest cross-origin, audits B's 3 claims against B's evidence. Expected: 2 PASS, 1 FAIL ("24 hours" support overclaim vs weekday-only evidence), replayable audit hash. No key.
