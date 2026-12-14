// Reads ProofGraph shares with other agent sites through its bridge.
// audit_claim is public-page functionality, so any caller origin may use it;
// it changes nothing and returns only the deterministic verdict.
class BridgeActions {
  static registerActions(actions) {
    actions.register({
      name: "get_proofgraph_state",
      description: "Read what ProofGraph does and its verdict rules.",
      effect: "read", availability: "bridge", callerOrigins: ["*"],
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => ({ ok: true, product: "ProofGraph — adversarial evidence tribunal", verdicts: ["PASS","FAIL","UNKNOWN","CONTESTED"], rule: "Unknown is not pass." }),
    });
    actions.register({
      name: "audit_claim",
      description: "Run the deterministic ProofGraph tribunal on a claim with evidence lines. Returns verdict and audit hash.",
      effect: "read", availability: "bridge", callerOrigins: ["*"],
      inputSchema: { type: "object", properties: { claim: { type: "string" }, evidence: { type: "string" } }, required: ["claim"], additionalProperties: false },
      execute: async ({ claim, evidence = "" }) => {
        const r = await fetch(new URL("../api/audit", import.meta.url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ claim, evidence }) });
        const d = await r.json();
        if (!r.ok || d.error) return { ok: false, reason: d.error || `Audit failed (${r.status}).` };
        return { ok: true, verdict: d.verdict, completeness: d.completeness.score, auditHash: d.auditHash };
      },
    });
  }
}
export const registerActions = BridgeActions.registerActions;
