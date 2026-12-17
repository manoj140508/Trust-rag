export interface NavItem {
  href: string;
  label: string;
  description: string;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Observatory",
    description: "Live security posture, evaluation history, and overview",
  },
  {
    href: "/knowledge-base",
    label: "Knowledge Base",
    description: "Add documents, assign trust tiers, and inspect chunks",
  },
  {
    href: "/scanner",
    label: "Threat Scanner",
    description: "Scan documents for prompt overrides and policy conflicts",
  },
  {
    href: "/ask",
    label: "Ask & Explain",
    description: "Ask questions, verify citations, and trace pipeline stages",
  },
  {
    href: "/attack-lab",
    label: "Red vs Blue",
    description: "Test poisoning attacks against configurable defences",
  },
  {
    href: "/evaluation",
    label: "Reports",
    description: "Compare benchmark results and export PDF/Markdown reports",
  },
];

export const WORKFLOW_JOURNEY_STEPS: { label: string; href: string }[] = [
  { label: "Add Documents", href: "/knowledge-base" },
  { label: "Ask Questions", href: "/ask" },
  { label: "Inspect Evidence", href: "/ask" },
  { label: "Scan for Threats", href: "/scanner" },
  { label: "Run Security Tests", href: "/attack-lab" },
  { label: "Compare Defences", href: "/attack-lab" },
  { label: "View Report", href: "/evaluation" },
];
