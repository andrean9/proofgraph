# ProofGraph live peer demo receipt — 15 Dec 2026
- Site A (tribunal): https://express-alder-s15zv7l-musang-king.vercel.app — deployment dpl_44twVnKh7rTp5Mc4XNpuE5hVtvJv, production. Section 3 "Live peer demo — two agent sites, one audit" verified in served HTML.
- Site B (peer): https://proofgraph-peer-demo-musang-king.vercel.app — Northwind Stays Agent, deployment dpl_FtwM51UiZmVSeuznjexzuoJbrjcf, project prj_UHzIwkvenAiU7aWKJfQON8WcvU5S, SSO protection disabled (public), /agent-manifest.json 200 + Access-Control-Allow-Origin: *
- Flow (one click, consent = click): A fetches B manifest + claims.json cross-origin (credentials omit, manifest = untrusted data), POSTs claims+evidence to A /api/audit, renders verdict + atomic claims + audit/trace hash. No key.
- Live verification (curl, same flow): VERDICT FAIL, counts PASS 2 / FAIL 1, CL-01 PASS (free cancellation 48h), CL-02 PASS (taxes included), CL-03 FAIL (24-hour support overclaim vs weekday-only evidence), completeness 87/100, auditHash 7ff06dfc8e9e2047.
- Tests: engine 25/25 pass. Commit 75573ba pushed to andrean9/proofgraph master (peer/ source included).
- Pending: Devpost edit to add peer links (needs live browser, Cloudflare); screenshot of peer section after click (no headless browser in VM).
