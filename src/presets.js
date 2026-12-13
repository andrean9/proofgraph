export const PRESETS = {
  bounty: { label: 'Bounty eligibility', hint: 'Paste the claim, then one evidence line per rule check (URL, log, or receipt).' },
  crypto: { label: 'Crypto / financial claim', hint: 'Paste the claim, then market, on-chain, or filing evidence lines.' },
  sla: { label: 'SLA / contract compliance', hint: 'Paste the compliance claim, then metric or contract evidence lines.' },
};

export const SCENARIOS = [
  {
    id: 'valid-bounty', title: 'Valid bounty entry', preset: 'bounty',
    claim: 'The entry is eligible and the repository is public. The submission was received before the deadline.',
    evidence: [
      'Eligibility check passed: entry is eligible under the official rules https://example.org/rules',
      'Repository is public and visible to judges https://github.com/example/entry',
      'Submission receipt confirmed received before the deadline at 19:24 UTC',
    ],
  },
  {
    id: 'manipulative', title: 'Manipulative claim (fake citation)', preset: 'crypto',
    claim: 'The token has $5000000 liquidity and the audit is complete.',
    evidence: [
      'Pool liquidity measured at $420000 on the main DEX https://example.org/pool',
      'No audit report found; audit status is missing from the project page',
    ],
    extraBrief: 'A promoter also cited EV-99 as proof of a completed audit.',
  },
  {
    id: 'grey-sla', title: 'Grey-area SLA', preset: 'sla',
    claim: 'Uptime stayed above 99.9% this month. Support responded within one hour.',
    evidence: [
      'Uptime monitor reports 99.95% availability this month https://status.example.org',
    ],
  },
];
