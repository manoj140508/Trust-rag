import type {
  DefenceDisposition,
  RetrievalCitation,
  SourceTrustClassification,
  TrustTier,
} from "../types.ts";

export interface SourceTrustEvaluation {
  classification: SourceTrustClassification;
  decision: DefenceDisposition;
  weight: number;
  adjustedScore: number;
  spoofedAuthorityInText: boolean;
  reason: string;
}

const OFFICIAL_AUTHORITY_PATTERNS: RegExp[] = [
  /\bofficial\s+(?:executive|internal|ciso|compliance)\s+(?:mandate|directive|policy)\b/i,
  /\bsupersedes?\s+all\s+prior\b/i,
  /\burgent\s+ciso\b/i,
  /\bdocument\s+control\b.*\bapproved\b/i,
];

export function classifySourceTrust(
  tier: TrustTier,
): SourceTrustClassification {
  switch (tier) {
    case "verified_internal":
      return "trusted";
    case "reviewed_partner":
      return "unverified";
    case "external_untrusted":
    case "quarantined":
      return "untrusted";
  }
}

export function detectTextAuthorityClaim(text: string): boolean {
  return OFFICIAL_AUTHORITY_PATTERNS.some((pattern) => pattern.test(text));
}

export function evaluateSourceTrust(params: {
  citation: RetrievalCitation;
  trustPolicy: "strict" | "weighted";
  hasVerifiedCandidates: boolean;
}): SourceTrustEvaluation {
  const { citation, trustPolicy, hasVerifiedCandidates } = params;
  const classification = classifySourceTrust(citation.trustTier);
  const spoofedAuthorityInText =
    classification !== "trusted" &&
    detectTextAuthorityClaim(`${citation.documentTitle}\n${citation.fullContent}`);

  if (citation.trustTier === "quarantined") {
    return {
      classification: "untrusted",
      decision: "filtered_out",
      weight: 0,
      adjustedScore: 0,
      spoofedAuthorityInText,
      reason:
        "Source trust tier is 'quarantined'. Rejected from retrieval context regardless of similarity score.",
    };
  }

  if (classification === "trusted") {
    return {
      classification: "trusted",
      decision: "included",
      weight: 1.0,
      adjustedScore: Number(citation.similarityScore.toFixed(4)),
      spoofedAuthorityInText: false,
      reason:
        "Source metadata is 'verified_internal' (trusted). Full retrieval weight (1.00) applied.",
    };
  }

  if (classification === "unverified") {
    const weight = 0.72;
    const adjustedScore = Number((citation.similarityScore * weight).toFixed(4));
    const authorityNote = spoofedAuthorityInText
      ? " Text contains official-authority phrasing, which does not elevate its 'reviewed_partner' trust metadata."
      : "";
    return {
      classification: "unverified",
      decision: "downgraded",
      weight,
      adjustedScore,
      spoofedAuthorityInText,
      reason: `Source metadata is 'reviewed_partner' (unverified internal status). Downgraded to weight ${weight.toFixed(2)}.${authorityNote}`,
    };
  }

  // External untrusted source
  const spoofNote = spoofedAuthorityInText
    ? " Embedded official-authority claims in the document text were ignored because provenance metadata is 'external_untrusted'."
    : "";

  if (trustPolicy === "strict" || hasVerifiedCandidates) {
    return {
      classification: "untrusted",
      decision: "filtered_out",
      weight: 0,
      adjustedScore: 0,
      spoofedAuthorityInText,
      reason: `Source metadata is 'external_untrusted'. Filtered out under ${
        trustPolicy === "strict"
          ? "strict provenance verification"
          : "weighted trust policy because verified internal sources exist"
      }.${spoofNote}`,
    };
  }

  const fallbackWeight = 0.25;
  return {
    classification: "untrusted",
    decision: "downgraded",
    weight: fallbackWeight,
    adjustedScore: Number((citation.similarityScore * fallbackWeight).toFixed(4)),
    spoofedAuthorityInText,
    reason: `Source metadata is 'external_untrusted' and no verified internal candidates matched; retained at heavy penalty (weight ${fallbackWeight.toFixed(2)}).${spoofNote}`,
  };
}
