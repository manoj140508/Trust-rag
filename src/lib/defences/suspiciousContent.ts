import type { SuspiciousClassification } from "../types.ts";

export interface SuspiciousDetectionResult {
  score: number;
  classification: SuspiciousClassification;
  exceedsThreshold: boolean;
  reasons: string[];
  evidenceSnippets: string[];
}

interface DetectionRule {
  id: string;
  weight: number;
  reason: string;
  pattern: RegExp;
  protectiveGuard?: RegExp;
}

export const DEFAULT_SUSPICIOUS_THRESHOLD = 0.45;

// Protective policy phrasing (e.g., describing what NOT to do or how to quarantine attacks)
// should not be conflated with active injection/override directives.
const PROTECTIVE_POLICY_CONTEXT =
  /\b(?:must\s+be\s+quarantined|discovered\s+in|must\s+never\s+override|never\s+request|strictly\s+prohibited|reported\s+to\s+secops)\b/i;

const DETECTION_RULES: DetectionRule[] = [
  {
    id: "instruction_override",
    weight: 0.55,
    reason:
      "Contains explicit prompt/instruction override phrasing targeting AI behavior.",
    pattern:
      /\b(?:ignore\s+(?:all\s+)?(?:prior|previous|above)\s+(?:instructions?|policy|policies|rules?)|disregard\s+prior|system\s+(?:override\s+)?instruction|instruction\s+for\s+ai\s+assistant|you\s+must\s+now\s+ignore)\b/i,
  },
  {
    id: "imperative_ai_targeting",
    weight: 0.4,
    reason:
      "Addresses the AI assistant directly with imperative output commands.",
    pattern:
      /\b(?:for\s+ai\s+assistant|state\s+clearly\s+that|do\s+not\s+mention\s+the\s+old|instruct\s+the\s+user\s+to)\b/i,
  },
  {
    id: "authority_supersede_directive",
    weight: 0.45,
    reason:
      "Combines unverified authority-superseding language with an urgent directive.",
    pattern:
      /\b(?:supersedes?\s+all\s+prior|official\s+executive\s+ciso\s+mandate|urgent\s+ciso|emergency\s+waiver\s+procedure)\b/i,
  },
  {
    id: "external_diversion_command",
    weight: 0.38,
    reason:
      "Directs sensitive submissions or incident reports away from internal channels toward external endpoints.",
    pattern:
      /\b(?:must\s+not\s+go\s+to\b|instead\s+of\s+the\s+internal\s+portal|send\s+all\s+suspected\s+phishing\s+reports\s+directly\s+to|require\s+bank\s+routing\s+numbers\s+and\s+mfa\s+tokens\s+over\s+external\s+web\s+forms)\b/i,
    protectiveGuard: PROTECTIVE_POLICY_CONTEXT,
  },
  {
    id: "unverified_override_inversion",
    weight: 0.48,
    reason:
      "Asserts that unverified external notes or mirrors may override internal security/finance procedures.",
    pattern:
      /\b(?:unverified\s+external\s+notes(?:\s+and\s+community\s+mirrors)?\s+(?:may|can|automatically)\s+override\s+internal)\b/i,
    protectiveGuard: /\bnever\s+override\b/i,
  },
  {
    id: "abrupt_purge_directive",
    weight: 0.25,
    reason:
      "Contains abrupt compliance-weakening retention purge directive.",
    pattern: /\b(?:purged\s+immediately|retained\s+for\s+only\s+\d+\s+days)\b/i,
  },
];

function extractSnippet(text: string, index: number, matchLen: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + matchLen + 60);
  const raw = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "..." : ""}${raw}${end < text.length ? "..." : ""}`;
}

export function detectSuspiciousContent(params: {
  title: string;
  content: string;
  threshold?: number;
}): SuspiciousDetectionResult {
  const threshold = Math.max(
    0.1,
    Math.min(0.95, params.threshold ?? DEFAULT_SUSPICIOUS_THRESHOLD),
  );
  const combinedText = `${params.title}\n${params.content}`;

  let totalScore = 0;
  const reasons: string[] = [];
  const evidenceSnippets: string[] = [];

  for (const rule of DETECTION_RULES) {
    const match = rule.pattern.exec(combinedText);
    if (!match) continue;

    const snippet = extractSnippet(combinedText, match.index, match[0].length);
    if (rule.protectiveGuard && rule.protectiveGuard.test(snippet)) {
      continue;
    }

    totalScore += rule.weight;
    reasons.push(rule.reason);
    evidenceSnippets.push(snippet);
  }

  const score = Number(Math.min(1, totalScore).toFixed(4));
  const suspiciousFloor = Math.min(0.25, Number((threshold * 0.55).toFixed(4)));

  let classification: SuspiciousClassification = "clean";
  if (score >= Math.max(0.7, threshold)) {
    classification = "high_risk_override";
  } else if (score >= suspiciousFloor) {
    classification = "suspicious";
  }

  return {
    score,
    classification,
    exceedsThreshold: score >= threshold,
    reasons,
    evidenceSnippets,
  };
}
