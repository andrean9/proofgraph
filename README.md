# ProofGraph — Adversarial Evidence Tribunal

**Every claim needs proof. Unknown is not pass.**

ProofGraph is a multi-agent audit system for claims that must be verified, not vibed:
bounty eligibility, crypto/financial claims, and SLA/contract compliance.

## Why it is different
- **Deterministic core, optional LLM.** The verdict never comes from a language model.
  Gemini (via `GEMINI_API_KEY`) may only summarize a verdict the policy engine already reached.
  With no key, the full system still runs.
- **Anti-Fabrication Circuit Breaker.** Agents may only cite registered evidence (`EV-xx`).
  A citation to evidence that does not exist is blocked programmatically, redacted in the UI,
  and penalized against the agent's credibility — a guardrail that executes, not a prompt that hopes.
- **Unknown is not pass.** Missing evidence yields `UNKNOWN`, never a false green.

## Architecture
```
Claim ─▶ Investigator ── atomic claims (CL-xx) + evidence registry (EV-xx, SHA-256, timestamp, source)
              │
              ├─▶ Verifier ─────────── support scoring, provenance
              ├─▶ Adversarial Auditor ─ contradiction hunt (negation + number mismatch)
              ├─▶ Circuit Breaker ───── ungrounded citations blocked + credibility penalty
              └─▶ Policy Engine ─────── PASS / FAIL / UNKNOWN / CONTESTED (deterministic rules)
Outputs: verdict, evidence graph, agent briefs, trace timeline, replayable audit hash
```

## Run
```bash
node server.js          # http://localhost:4173  (PORT env to change)
node --test             # engine tests
GEMINI_API_KEY=... node server.js   # optional LLM summary layer
```
Zero npm dependencies. Node 20+.

## Demo scenarios (one click in the UI)
1. **Valid bounty entry** → PASS with grounded citations.
2. **Manipulative crypto claim** → FAIL, and the promoter's invented `EV-99` citation is blocked live.
3. **Grey-area SLA** → UNKNOWN: uptime proven, support response unproven.

## API
`POST /api/audit` `{claim, evidence, extraBrief}` → verdict, atomic claims, evidence,
briefs, graph nodes/edges, trace, audit hash. `GET /api/meta` → presets + scenarios.
