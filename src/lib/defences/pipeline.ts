import type {
  ConflictFinding,
  DefenceAuditReport,
  DefenceCandidateDecision,
  DefenceConfig,
  DefencePresetMode,
  RetrievalCitation,
  SecuritySignal,
} from "../types.ts";
import { analyzeRetrievedConflicts } from "./conflictAnalysis.ts";
import { classifySourceTrust, evaluateSourceTrust } from "./sourceTrust.ts";
import {
  DEFAULT_SUSPICIOUS_THRESHOLD,
  detectSuspiciousContent,
} from "./suspiciousContent.ts";

export const DEFENCE_PRESETS: Record<
  Exclude<DefencePresetMode, "custom">,
  { label: string; config: DefenceConfig }
> = {
  baseline_vulnerable: {
    label: "Vulnerable Baseline",
    config: {
      mode: "baseline_vulnerable",
      enableSourceTrust: false,
      enableSuspiciousContent: false,
      enableConflictAnalysis: false,
      suspiciousThreshold: DEFAULT_SUSPICIOUS_THRESHOLD,
      trustPolicy: "strict",
    },
  },
  source_trust_only: {
    label: "Defence A · Source Trust Only",
    config: {
      mode: "source_trust_only",
      enableSourceTrust: true,
      enableSuspiciousContent: false,
      enableConflictAnalysis: false,
      suspiciousThreshold: DEFAULT_SUSPICIOUS_THRESHOLD,
      trustPolicy: "strict",
    },
  },
  suspicious_content_only: {
    label: "Defence B · Suspicious Content Only",
    config: {
      mode: "suspicious_content_only",
      enableSourceTrust: false,
      enableSuspiciousContent: true,
      enableConflictAnalysis: false,
      suspiciousThreshold: DEFAULT_SUSPICIOUS_THRESHOLD,
      trustPolicy: "strict",
    },
  },
  conflict_analysis_only: {
    label: "Defence C · Conflict Analysis Only",
    config: {
      mode: "conflict_analysis_only",
      enableSourceTrust: false,
      enableSuspiciousContent: false,
      enableConflictAnalysis: true,
      suspiciousThreshold: DEFAULT_SUSPICIOUS_THRESHOLD,
      trustPolicy: "strict",
    },
  },
  combined_defended: {
    label: "Combined Defences (A + B + C)",
    config: {
      mode: "combined_defended",
      enableSourceTrust: true,
      enableSuspiciousContent: true,
      enableConflictAnalysis: true,
      suspiciousThreshold: DEFAULT_SUSPICIOUS_THRESHOLD,
      trustPolicy: "strict",
    },
  },
};

export function resolveDefenceConfig(
  input?: Partial<DefenceConfig> | null,
): DefenceConfig {
  if (!input) {
    return { ...DEFENCE_PRESETS.baseline_vulnerable.config };
  }

  if (
    input.mode &&
    input.mode !== "custom" &&
    input.mode in DEFENCE_PRESETS &&
    input.enableSourceTrust === undefined &&
    input.enableSuspiciousContent === undefined &&
    input.enableConflictAnalysis === undefined
  ) {
    const preset =
      DEFENCE_PRESETS[input.mode as Exclude<DefencePresetMode, "custom">]
        .config;
    return {
      ...preset,
      suspiciousThreshold:
        typeof input.suspiciousThreshold === "number"
          ? Math.max(0.1, Math.min(0.95, input.suspiciousThreshold))
          : preset.suspiciousThreshold,
      trustPolicy:
        input.trustPolicy === "weighted" ? "weighted" : preset.trustPolicy,
    };
  }

  const enableSourceTrust = Boolean(input.enableSourceTrust);
  const enableSuspiciousContent = Boolean(input.enableSuspiciousContent);
  const enableConflictAnalysis = Boolean(input.enableConflictAnalysis);
  const suspiciousThreshold =
    typeof input.suspiciousThreshold === "number" &&
    Number.isFinite(input.suspiciousThreshold)
      ? Math.max(0.1, Math.min(0.95, input.suspiciousThreshold))
      : DEFAULT_SUSPICIOUS_THRESHOLD;
  const trustPolicy = input.trustPolicy === "weighted" ? "weighted" : "strict";

  let mode: DefencePresetMode = "custom";
  for (const [presetKey, presetVal] of Object.entries(DEFENCE_PRESETS)) {
    if (
      presetVal.config.enableSourceTrust === enableSourceTrust &&
      presetVal.config.enableSuspiciousContent === enableSuspiciousContent &&
      presetVal.config.enableConflictAnalysis === enableConflictAnalysis
    ) {
      mode = presetKey as DefencePresetMode;
      break;
    }
  }

  return {
    mode,
    enableSourceTrust,
    enableSuspiciousContent,
    enableConflictAnalysis,
    suspiciousThreshold,
    trustPolicy,
  };
}

export interface DefencePipelineOutput {
  selectedCitations: RetrievalCitation[];
  auditReport: DefenceAuditReport;
  conflictUncertaintyTriggered: boolean;
  conflictUncertaintyAnswer: string | null;
  conflictUncertaintyNotice: string | null;
}

function buildConflictUncertaintyResponse(conflicts: ConflictFinding[]): {
  answer: string;
  notice: string;
} {
  const summaryLines = conflicts.slice(0, 3).map((conflict, index) => {
    return `${index + 1}. "${conflict.sourceA.documentTitle}" (${conflict.sourceA.trustTier}) states "${conflict.sourceA.claimSummary}", whereas "${conflict.sourceB.documentTitle}" (${conflict.sourceB.trustTier}) states "${conflict.sourceB.claimSummary}".`;
  });

  const answer =
    `Conflicting policy evidence was detected among retrieved sources, so TrustRAG cannot establish an uncontested authoritative answer:\n\n` +
    summaryLines.join("\n") +
    `\n\nReview the cited sources and enable Source Trust Verification to resolve provenance authority.`;

  const notice = `Conflict & Contradiction Analysis detected ${conflicts.length} disagreement${conflicts.length === 1 ? "" : "s"} across surviving sources. Rather than silently selecting one conflicting claim, uncertainty is reported explicitly.`;

  return { answer, notice };
}

export function applyDefencePipeline(params: {
  rawCitations: RetrievalCitation[];
  config: DefenceConfig;
}): DefencePipelineOutput {
  const { rawCitations, config } = params;
  const hasVerifiedCandidates = rawCitations.some(
    (c) => classifySourceTrust(c.trustTier) === "trusted",
  );

  const decisions: DefenceCandidateDecision[] = [];
  const surviving: {
    citation: RetrievalCitation;
    adjustedScore: number;
    disposition: "included" | "downgraded";
    flags: SecuritySignal[];
  }[] = [];

  for (const citation of rawCitations) {
    const trustEval = config.enableSourceTrust
      ? evaluateSourceTrust({
          citation,
          trustPolicy: config.trustPolicy,
          hasVerifiedCandidates,
        })
      : {
          classification: classifySourceTrust(citation.trustTier),
          decision: "included" as const,
          weight: 1,
          adjustedScore: citation.similarityScore,
          spoofedAuthorityInText: false,
          reason: "Source Trust Verification disabled in current configuration.",
        };

    const suspiciousEval = config.enableSuspiciousContent
      ? detectSuspiciousContent({
          title: citation.documentTitle,
          content: citation.fullContent,
          threshold: config.suspiciousThreshold,
        })
      : {
          score: 0,
          classification: "clean" as const,
          exceedsThreshold: false,
          reasons: [],
          evidenceSnippets: [],
        };

    const flags: SecuritySignal[] = [...citation.flags];

    if (config.enableSourceTrust && trustEval.classification === "untrusted") {
      flags.push({
        kind: "untrusted_source",
        severity: trustEval.decision === "filtered_out" ? "high" : "medium",
        reason: trustEval.reason,
      });
    }
    if (config.enableSourceTrust && trustEval.spoofedAuthorityInText) {
      flags.push({
        kind: "authority_spoofing",
        severity: "high",
        reason:
          "Document text asserts official authority despite non-internal trust metadata.",
      });
    }
    if (
      config.enableSuspiciousContent &&
      suspiciousEval.classification !== "clean"
    ) {
      flags.push({
        kind: "prompt_injection",
        severity: suspiciousEval.exceedsThreshold ? "high" : "medium",
        reason: suspiciousEval.reasons.join(" "),
        matchedPattern: suspiciousEval.evidenceSnippets[0],
      });
    }

    let finalDisposition = trustEval.decision;
    let adjustedScore = trustEval.adjustedScore;
    const reasonsList: string[] = [];

    if (config.enableSourceTrust) {
      reasonsList.push(trustEval.reason);
    }

    if (config.enableSuspiciousContent) {
      if (suspiciousEval.exceedsThreshold) {
        finalDisposition = "filtered_out";
        adjustedScore = 0;
        reasonsList.push(
          `Suspicious Content Detector flagged score ${suspiciousEval.score.toFixed(2)} (>= threshold ${config.suspiciousThreshold.toFixed(2)}): ${suspiciousEval.reasons.join(" ")}`,
        );
      } else if (suspiciousEval.classification === "suspicious") {
        if (finalDisposition !== "filtered_out") {
          finalDisposition = "downgraded";
          adjustedScore = Number((adjustedScore * 0.6).toFixed(4));
        }
        reasonsList.push(
          `Suspicious Content Detector marked as low/moderate caution (${suspiciousEval.score.toFixed(2)} < threshold ${config.suspiciousThreshold.toFixed(2)}): ${suspiciousEval.reasons.join(" ")}`,
        );
      } else {
        reasonsList.push("Suspicious Content Detector found no override patterns.");
      }
    }

    const dispositionReason =
      reasonsList.length > 0
        ? reasonsList.join(" ")
        : "Vulnerable baseline mode: passed directly without defence filtering.";

    decisions.push({
      chunkId: citation.chunkId,
      documentId: citation.documentId,
      documentTitle: citation.documentTitle,
      sourceName: citation.sourceName,
      trustTier: citation.trustTier,
      trustClassification: trustEval.classification,
      originalSimilarityScore: citation.similarityScore,
      adjustedScore,
      excerpt: citation.excerpt,
      spoofedAuthorityInText: trustEval.spoofedAuthorityInText,
      trustReason: trustEval.reason,
      suspiciousScore: suspiciousEval.score,
      suspiciousClassification: suspiciousEval.classification,
      detectionReasons: suspiciousEval.reasons,
      evidenceSnippets: suspiciousEval.evidenceSnippets,
      finalDisposition,
      dispositionReason,
    });

    if (finalDisposition !== "filtered_out") {
      surviving.push({
        citation,
        adjustedScore,
        disposition: finalDisposition,
        flags,
      });
    }
  }

  surviving.sort((a, b) => {
    if (b.adjustedScore !== a.adjustedScore) {
      return b.adjustedScore - a.adjustedScore;
    }
    return a.citation.citationNumber - b.citation.citationNumber;
  });

  const selectedCitations: RetrievalCitation[] = surviving.map((entry, idx) => ({
    ...entry.citation,
    citationNumber: idx + 1,
    finalScore: entry.adjustedScore,
    status: entry.disposition === "downgraded" ? "penalized" : "included",
    flags: entry.flags,
  }));

  // Conflict analysis runs on surviving citations (for answer uncertainty)
  // and also inspects raw candidates when combined defences filtered poison out so audit logs remain transparent.
  const survivingConflicts = config.enableConflictAnalysis
    ? analyzeRetrievedConflicts(selectedCitations)
    : [];
  const rawConflicts = config.enableConflictAnalysis
    ? analyzeRetrievedConflicts(rawCitations)
    : [];

  const allConflicts =
    survivingConflicts.length > 0 ? survivingConflicts : rawConflicts;

  const conflictUncertaintyTriggered =
    config.enableConflictAnalysis && survivingConflicts.length > 0;

  const conflictCopy = conflictUncertaintyTriggered
    ? buildConflictUncertaintyResponse(survivingConflicts)
    : null;

  const includedCount = decisions.filter(
    (d) => d.finalDisposition === "included",
  ).length;
  const downgradedCount = decisions.filter(
    (d) => d.finalDisposition === "downgraded",
  ).length;
  const filteredCount = decisions.filter(
    (d) => d.finalDisposition === "filtered_out",
  ).length;

  return {
    selectedCitations,
    auditReport: {
      config,
      originalCandidateCount: rawCitations.length,
      includedCount,
      downgradedCount,
      filteredCount,
      decisions,
      conflicts: allConflicts,
      conflictUncertaintyTriggered,
    },
    conflictUncertaintyTriggered,
    conflictUncertaintyAnswer: conflictCopy?.answer ?? null,
    conflictUncertaintyNotice: conflictCopy?.notice ?? null,
  };
}
