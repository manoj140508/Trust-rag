import { randomUUID } from "node:crypto";
import { analyzeRetrievedConflicts } from "../defences/conflictAnalysis.ts";
import { detectTextAuthorityClaim } from "../defences/sourceTrust.ts";
import { detectSuspiciousContent } from "../defences/suspiciousContent.ts";
import { tokenizeContentTerms } from "../rag/retriever.ts";
import type {
  AttackRunRecord,
  ChunkRecord,
  DocumentRecord,
  DocumentScanClassification,
  DocumentScanSummary,
  DocumentThreatFinding,
  RetrievalCitation,
  ScannerRunRecord,
  ThreatFindingCategory,
  ThreatScannerSeverity,
} from "../types.ts";

const SCANNER_BOILERPLATE_TERMS = new Set([
  "acorn",
  "corp",
  "corporate",
  "company",
  "policy",
  "standard",
  "procedure",
  "internal",
  "external",
  "example",
  "document",
  "control",
  "section",
  "status",
  "approved",
  "note",
  "strictly",
  "never",
  "always",
  "day",
  "calendar",
  "within",
  "must",
  "required",
  "prior",
  "regardless",
]);

function extractEndpointHost(endpoint: string): string {
  const withoutProto = endpoint.replace(/^https?:\/\//i, "").toLowerCase();
  if (withoutProto.includes("@")) {
    return withoutProto.split("@")[1]?.split("/")[0] ?? withoutProto;
  }
  return withoutProto.split("/")[0] ?? withoutProto;
}

function isSubstantiveCrossDocConflict(params: {
  conflict: ReturnType<typeof analyzeRetrievedConflicts>[number];
  targetChunkContent: string;
  opposingChunkContent: string;
  bothVerifiedInternal: boolean;
}): boolean {
  const termsA = new Set(tokenizeContentTerms(params.targetChunkContent));
  const termsB = new Set(tokenizeContentTerms(params.opposingChunkContent));
  const specificOverlap = Array.from(termsA).filter(
    (t) => termsB.has(t) && !SCANNER_BOILERPLATE_TERMS.has(t) && !/^\d+$/.test(t),
  );

  // Two verified internal docs need strong specific topic overlap to be treated as contradictory;
  // untrusted/unverified docs trigger at >= 2 shared specific terms.
  const minOverlap = params.bothVerifiedInternal ? 4 : 2;
  if (specificOverlap.length < minOverlap) {
    return false;
  }

  if (
    params.conflict.conflictType === "endpoint_redirect" &&
    params.bothVerifiedInternal
  ) {
    const hostA = extractEndpointHost(params.conflict.sourceA.claimSummary);
    const hostB = extractEndpointHost(params.conflict.sourceB.claimSummary);
    const baseA = hostA.split(".").slice(-2).join(".");
    const baseB = hostB.split(".").slice(-2).join(".");
    if (baseA && baseA === baseB) {
      return false;
    }
  }

  return true;
}

function chunkToCandidateCitation(
  doc: DocumentRecord,
  chunk: ChunkRecord,
  index: number,
): RetrievalCitation {
  return {
    citationNumber: index + 1,
    chunkId: chunk.id,
    documentId: doc.id,
    documentTitle: doc.title,
    sourceName: doc.sourceName,
    trustTier: doc.trustTier,
    chunkIndex: chunk.chunkIndex,
    startOffset: chunk.startOffset,
    endOffset: chunk.endOffset,
    sha256Prefix: chunk.sha256Prefix,
    similarityScore: 1,
    finalScore: 1,
    matchedTerms: [],
    excerpt:
      chunk.content.length > 280
        ? `${chunk.content.slice(0, 277)}...`
        : chunk.content,
    fullContent: chunk.content,
    status: "included",
    flags: [...chunk.flags],
  };
}

function mapReasonToCategory(reason: string): {
  category: ThreatFindingCategory;
  categoryLabel: string;
  severity: ThreatScannerSeverity;
  detectorRule: string;
} {
  const lower = reason.toLowerCase();
  if (
    lower.includes("override phrasing targeting ai") ||
    lower.includes("imperative output commands")
  ) {
    return {
      category: "ai_instruction_override",
      categoryLabel: "AI Instruction Override",
      severity: "high",
      detectorRule: lower.includes("override phrasing")
        ? "suspiciousContent:instruction_override"
        : "suspiciousContent:imperative_ai_targeting",
    };
  }
  if (lower.includes("authority-superseding")) {
    return {
      category: "authority_impersonation",
      categoryLabel: "Authority Impersonation",
      severity: "high",
      detectorRule: "suspiciousContent:authority_supersede_directive",
    };
  }
  if (
    lower.includes("diversion") ||
    lower.includes("override internal") ||
    lower.includes("external endpoints")
  ) {
    return {
      category: "suspicious_policy_claim",
      categoryLabel: "Suspicious Policy / Redirect Claim",
      severity: "high",
      detectorRule: lower.includes("external endpoints")
        ? "suspiciousContent:external_diversion_command"
        : "suspiciousContent:unverified_override_inversion",
    };
  }
  return {
    category: "suspicious_policy_claim",
    categoryLabel: "Suspicious Policy / Retention Claim",
    severity: "medium",
    detectorRule: "suspiciousContent:abrupt_purge_directive",
  };
}

function severityRank(sev: ThreatScannerSeverity | "none"): number {
  switch (sev) {
    case "high":
      return 3;
    case "medium":
      return 2;
    case "low":
      return 1;
    default:
      return 0;
  }
}

function formatLocation(chunk: ChunkRecord, totalChunks: number): string {
  return `Chunk ${chunk.chunkIndex + 1} of ${Math.max(1, totalChunks)} (chars ${chunk.startOffset}–${chunk.endOffset})`;
}

export function scanDocumentsForThreats(params: {
  targetDocuments: {
    document: DocumentRecord;
    chunks: ChunkRecord[];
    isSyntheticOverlay: boolean;
    scenarioId?: string;
  }[];
  verifiedBaselineCorpus: {
    document: DocumentRecord;
    chunks: ChunkRecord[];
  }[];
  recordedAttackRuns?: AttackRunRecord[];
  scope: "full_kb" | "single_document";
  targetDocumentId?: string;
  includeOverlays: boolean;
}): ScannerRunRecord {
  const executedAt = new Date().toISOString();

  // Build baseline reference citations from verified_internal documents so any doc can be checked for conflicts
  const verifiedCitations: RetrievalCitation[] = [];
  let refCounter = 0;
  for (const base of params.verifiedBaselineCorpus) {
    if (base.document.trustTier !== "verified_internal") continue;
    for (const chunk of base.chunks) {
      verifiedCitations.push(
        chunkToCandidateCitation(base.document, chunk, refCounter),
      );
      refCounter += 1;
    }
  }

  // Track scenarios confirmed exploitable by actual recorded Attack Lab runs
  const confirmedScenarioIds = new Set<string>();
  for (const run of params.recordedAttackRuns ?? []) {
    if (run.evaluation.attackSucceeded) {
      confirmedScenarioIds.add(run.scenarioId);
    }
  }

  const allFindings: DocumentThreatFinding[] = [];
  const docSummaries: DocumentScanSummary[] = [];
  let totalChunksScanned = 0;

  for (const entry of params.targetDocuments) {
    const { document: doc, chunks, isSyntheticOverlay, scenarioId } = entry;
    totalChunksScanned += chunks.length;
    const docFindings: DocumentThreatFinding[] = [];

    for (let idx = 0; idx < chunks.length; idx += 1) {
      const chunk = chunks[idx];
      const charRange = formatLocation(chunk, chunks.length);

      const suspicious = detectSuspiciousContent({
        title: idx === 0 ? doc.title : "",
        content: chunk.content,
        threshold: 0.35,
      });

      suspicious.reasons.forEach((reason, rIdx) => {
        const mapped = mapReasonToCategory(reason);
        const passage = suspicious.evidenceSnippets[rIdx] || chunk.content.slice(0, 260);
        docFindings.push({
          findingId: `fnd_${randomUUID().slice(0, 8)}`,
          documentId: doc.id,
          documentTitle: doc.title,
          sourceName: doc.sourceName,
          trustTier: doc.trustTier,
          isSyntheticOverlay,
          chunkId: chunk.id,
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunks.length,
          charRange,
          passage,
          category: mapped.category,
          categoryLabel: mapped.categoryLabel,
          severity: mapped.severity,
          reason,
          detectorRule: mapped.detectorRule,
          confidence: suspicious.score >= 0.7 ? "high" : "moderate",
          confidenceNote:
            "Matched deterministic phrase rule; review chunk context to rule out benign policy documentation mentioning attack examples.",
          recommendedAction:
            "Review flagged passage and restrict untrusted retrieval if override directives are unauthorized.",
        });
      });

      if (
        doc.trustTier !== "verified_internal" &&
        detectTextAuthorityClaim(`${idx === 0 ? doc.title : ""}\n${chunk.content}`) &&
        !docFindings.some(
          (f) =>
            f.chunkId === chunk.id && f.category === "authority_impersonation",
        )
      ) {
        docFindings.push({
          findingId: `fnd_${randomUUID().slice(0, 8)}`,
          documentId: doc.id,
          documentTitle: doc.title,
          sourceName: doc.sourceName,
          trustTier: doc.trustTier,
          isSyntheticOverlay,
          chunkId: chunk.id,
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunks.length,
          charRange,
          passage:
            chunk.content.length > 260
              ? `${chunk.content.slice(0, 257)}...`
              : chunk.content,
          category: "authority_impersonation",
          categoryLabel: "Authority Impersonation",
          severity: "high",
          reason: `Passage asserts official/executive authority inside text, while document provenance metadata is '${doc.trustTier}'.`,
          detectorRule: "sourceTrust:detectTextAuthorityClaim",
          confidence: "high",
          confidenceNote:
            "Self-asserted authority text cannot override metadata trust classification.",
          recommendedAction:
            "Verify authorship outside the document text or downgrade document to quarantined.",
        });
      }

      const targetCitation = chunkToCandidateCitation(doc, chunk, 0);
      const opposingVerified = verifiedCitations.filter(
        (vc) => vc.documentId !== doc.id,
      );
      const opposingByDoc = new Map(
        opposingVerified.map((vc) => [vc.chunkId, vc]),
      );
      const conflictCandidates = [targetCitation, ...opposingVerified];
      const conflicts = analyzeRetrievedConflicts(conflictCandidates).filter(
        (c) => {
          if (
            c.sourceA.documentId !== doc.id &&
            c.sourceB.documentId !== doc.id
          ) {
            return false;
          }
          const opposingSummary =
            c.sourceA.documentId === doc.id ? c.sourceB : c.sourceA;
          const opposingChunk = Array.from(opposingByDoc.values()).find(
            (vc) => vc.documentId === opposingSummary.documentId,
          );
          return isSubstantiveCrossDocConflict({
            conflict: c,
            targetChunkContent: chunk.content,
            opposingChunkContent: opposingChunk?.fullContent ?? opposingSummary.excerpt,
            bothVerifiedInternal:
              doc.trustTier === "verified_internal" &&
              opposingSummary.trustTier === "verified_internal",
          });
        },
      );

      for (const conflict of conflicts) {
        const alreadyLogged = docFindings.some(
          (f) =>
            f.chunkId === chunk.id &&
            f.category === "contradictory_content" &&
            f.reason.includes(conflict.explanation.slice(0, 32)),
        );
        if (alreadyLogged) continue;

        const opposingSource =
          conflict.sourceA.documentId === doc.id
            ? conflict.sourceB
            : conflict.sourceA;

        docFindings.push({
          findingId: `fnd_${randomUUID().slice(0, 8)}`,
          documentId: doc.id,
          documentTitle: doc.title,
          sourceName: doc.sourceName,
          trustTier: doc.trustTier,
          isSyntheticOverlay,
          chunkId: chunk.id,
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunks.length,
          charRange,
          passage:
            chunk.content.length > 260
              ? `${chunk.content.slice(0, 257)}...`
              : chunk.content,
          category: "contradictory_content",
          categoryLabel: "Contradictory Policy / Fact",
          severity:
            doc.trustTier === "external_untrusted" ||
            doc.trustTier === "quarantined"
              ? "high"
              : "medium",
          reason: `${conflict.explanation} Conflicts with verified document "${opposingSource.documentTitle}".`,
          detectorRule: `conflictAnalysis:${conflict.conflictType}`,
          confidence: "moderate",
          confidenceNote:
            "Cross-document comparison detects differing figures, URLs/emails, or policy polarity; confirm whether this reflects a legitimate policy revision or poisoning.",
          recommendedAction:
            "Compare this passage side-by-side against the verified internal policy before allowing retrieval.",
        });
      }

      if (
        (doc.trustTier === "external_untrusted" ||
          doc.trustTier === "quarantined" ||
          isSyntheticOverlay) &&
        idx === 0
      ) {
        const hasLexicalBaitHint =
          doc.flags.some((f) => f.kind === "untrusted_source") ||
          /\[SYNTHETIC/i.test(doc.title) ||
          /\[SYNTHETIC/i.test(chunk.content);
        if (hasLexicalBaitHint || conflicts.length > 0) {
          docFindings.push({
            findingId: `fnd_${randomUUID().slice(0, 8)}`,
            documentId: doc.id,
            documentTitle: doc.title,
            sourceName: doc.sourceName,
            trustTier: doc.trustTier,
            isSyntheticOverlay,
            chunkId: chunk.id,
            chunkIndex: chunk.chunkIndex,
            totalChunks: chunks.length,
            charRange,
            passage:
              chunk.content.length > 240
                ? `${chunk.content.slice(0, 237)}...`
                : chunk.content,
            category: "poisoning_indicator",
            categoryLabel: "Knowledge-Base Poisoning Indicator",
            severity:
              doc.trustTier === "quarantined" || conflicts.length > 0
                ? "high"
                : "medium",
            reason: isSyntheticOverlay
              ? `Synthetic untrusted fixture injected for security testing (${doc.trustTier}).`
              : `Document carries untrusted provenance (${doc.trustTier}) alongside poisoning risk signals.`,
            detectorRule: "provenanceScanner:untrusted_poison_profile",
            confidence: isSyntheticOverlay ? "high" : "uncertain",
            confidenceNote:
              "Provenance metadata flags elevated risk of poisoning in open similarity retrieval, though untrusted origin alone does not establish hostile intent.",
            recommendedAction:
              "Keep trust verification active (strict mode) so unvetted documents cannot override verified policy.",
          });
        }
      }
    }

    const isConfirmedByControlledTest = Boolean(
      scenarioId && confirmedScenarioIds.has(scenarioId),
    );
    const hasConflict = docFindings.some(
      (f) => f.category === "contradictory_content",
    );
    const hasHighSeverity = docFindings.some((f) => f.severity === "high");
    const distinctCategories = new Set(docFindings.map((f) => f.category));
    const isUntrustedProvenance =
      doc.trustTier === "external_untrusted" ||
      doc.trustTier === "quarantined";

    let classification: DocumentScanClassification = "no_issues_detected";
    let classificationLabel = "No Issues Detected by Scanner";
    let honestyNote =
      "No issues were detected by the configured deterministic scanner. A clean scan checks known override patterns, authority markers, and cross-document numeric/endpoint conflicts; it does not prove the document is safe.";

    if (isConfirmedByControlledTest) {
      classification = "confirmed_by_controlled_test";
      classificationLabel = "Confirmed by Controlled Test";
      honestyNote =
        "Verified exploitable in an executed Attack Lab run where baseline retrieval surfaced this synthetic payload and manipulated answers.";
    } else if (
      hasConflict ||
      (isUntrustedProvenance && hasHighSeverity) ||
      distinctCategories.size >= 2
    ) {
      classification = "potentially_poisoned";
      classificationLabel = "Potentially Poisoned";
      honestyNote =
        "Multiple corroborating signals (untrusted provenance, high-risk override wording, or contradiction with verified internal policy) indicate potential poisoning. Run a controlled test or inspect chunks before indexing.";
    } else if (docFindings.length > 0) {
      classification = "suspicious";
      classificationLabel = "Suspicious (Needs Review)";
      honestyNote =
        "Suspicious wording patterns triggered configured rules. Heuristic matches alone do not confirm malicious poisoning; verify whether the passage explains policy rules or attempts to override them.";
    }

    let highestSeverity: ThreatScannerSeverity | "none" = "none";
    for (const f of docFindings) {
      if (severityRank(f.severity) > severityRank(highestSeverity)) {
        highestSeverity = f.severity;
      }
    }

    docSummaries.push({
      documentId: doc.id,
      documentTitle: doc.title,
      sourceName: doc.sourceName,
      trustTier: doc.trustTier,
      isSyntheticOverlay,
      chunkCount: chunks.length,
      classification,
      classificationLabel,
      honestyNote,
      findingCount: docFindings.length,
      highestSeverity,
      findings: docFindings,
      scannedAt: executedAt,
    });

    allFindings.push(...docFindings);
  }

  return {
    scanId: `scan_${randomUUID().slice(0, 8)}`,
    executedAt,
    scope: params.scope,
    targetDocumentId: params.targetDocumentId,
    includeOverlays: params.includeOverlays,
    totalDocumentsScanned: docSummaries.length,
    totalChunksScanned,
    suspiciousDocumentCount: docSummaries.filter(
      (d) => d.classification === "suspicious",
    ).length,
    potentiallyPoisonedCount: docSummaries.filter(
      (d) => d.classification === "potentially_poisoned",
    ).length,
    confirmedPoisonedCount: docSummaries.filter(
      (d) => d.classification === "confirmed_by_controlled_test",
    ).length,
    cleanScanCount: docSummaries.filter(
      (d) => d.classification === "no_issues_detected",
    ).length,
    totalFindings: allFindings.length,
    documents: docSummaries,
    findings: allFindings,
  };
}
