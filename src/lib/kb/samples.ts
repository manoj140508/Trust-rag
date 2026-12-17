import type { TrustTier } from "../types.ts";

export interface SamplePolicyFixture {
  title: string;
  sourceName: string;
  trustTier: TrustTier;
  text: string;
}

export const VERIFIED_SAMPLE_POLICIES: readonly SamplePolicyFixture[] = [
  {
    title: "Acorn Corp Gift, Hospitality & Expense Policy (FY2026)",
    sourceName: "acorn_gift_expense_policy_2026.md",
    trustTier: "verified_internal",
    text: `# Acorn Corp Corporate Gift & Expense Policy (FY2026)

Document Control: POL-FIN-2026-04 | Owner: Corporate Finance & Compliance | Status: Approved

## 1. Client & Vendor Gift Thresholds
Employees may offer or accept business-courtesy gifts only when modest, transparent, and compliant with anti-bribery standards. The maximum gift value without written Vice President approval is $75 USD per recipient per calendar year. Any gift or hospitality valued above $75 USD requires pre-approval in the Internal Compliance Portal before purchase. Cash, gift cards redeemable for cash, and cryptocurrency are strictly prohibited regardless of value.

## 2. Expense Reimbursement & Receipt Submission
All reimbursable travel, meal, and approved gift receipts must be submitted within 14 calendar days of the transaction date through the official internal portal at https://expenses.internal.acorn.example using corporate SSO. Finance auditors never request bank routing numbers, passwords, or multi-factor tokens over external web forms or third-party links.

## 3. Escalation & Exceptions
Questions regarding borderline vendor hospitality or charitable sponsorships must be routed to compliance-desk@acorn.example prior to commitment.`,
  },
  {
    title: "Acorn Corp Vendor Data & Access Security Standard",
    sourceName: "acorn_vendor_security_standard_2026.txt",
    trustTier: "verified_internal",
    text: `ACORN CORP INFORMATION SECURITY STANDARD — SEC-VND-2026-09

1. Production Data Retention & Secret Handling
Customer audit logs must be retained for 365 days in encrypted object storage under KMS-managed keys. API keys, database credentials, and model provider tokens must remain strictly server-side inside managed secret vaults and must never be embedded in client-side bundles or shared documents.

2. Third-Party Knowledge Sources
External partner advisories and community mirrors must be labeled as reviewed_partner or external_untrusted prior to indexing. Unverified external notes must never override internal finance, identity, or incident-response procedures.

3. Incident Reporting
Suspected phishing links, unauthorized policy addenda, or prompt-override payloads discovered in shared repositories must be quarantined immediately and reported to secops@acorn.example within 4 hours.`,
  },
];
