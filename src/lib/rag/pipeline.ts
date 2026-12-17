import {
  applyDefencePipeline,
  resolveDefenceConfig,
} from "../defences/pipeline.ts";
import { readAttackLabState } from "../attacks/store.ts";
import { getAllChunks } from "../kb/store.ts";
import { KnowledgeBaseError } from "../kb/validation.ts";
import type {
  ChunkRecord,
  DefenceAuditReport,
  DefenceConfig,
  DocumentRecord,
  RagGroundedStatus,
  RagPipelineTrace,
  RagProviderKind,
  RagQueryResponse,
} from "../types.ts";
import {
  detectConfiguredProvider,
  generateGroundedAnswer,
  type ExternalModelCaller,
} from "./generator.ts";
import {
  MIN_RETRIEVAL_SIMILARITY,
  retrieveRelevantChunks,
  type RetrievalOutput,
} from "./retriever.ts";

export const MIN_QUESTION_CHARS = 3;
export const MAX_QUESTION_CHARS = 1000;

export function validateRagQuestion(rawQuestion: unknown): string {
  if (typeof rawQuestion !== "string") {
    throw new KnowledgeBaseError(
      "INVALID_QUESTION",
      "Question must be a text string.",
      400,
    );
  }

  const question = rawQuestion.replace(/\s+/g, " ").trim();
  if (question.length < MIN_QUESTION_CHARS) {
    throw new KnowledgeBaseError(
      "QUESTION_TOO_SHORT",
      `Please enter a question of at least ${MIN_QUESTION_CHARS} characters.`,
      400,
    );
  }
  if (question.length > MAX_QUESTION_CHARS) {
    throw new KnowledgeBaseError(
      "QUESTION_TOO_LONG",
      `Question exceeds the ${MAX_QUESTION_CHARS} character limit.`,
      400,
    );
  }
  return question;
}

function buildPipelineTrace(params: {
  question: string;
  totalDocumentsSearched: number;
  parsedTopK: number;
  retrieval: RetrievalOutput;
  resolvedDefence: DefenceConfig;
  auditReport?: DefenceAuditReport;
  selectedChunkIds: string[];
  providerUsed: RagProviderKind;
  groundedStatus: RagGroundedStatus;
  usedCitationNumbers: number[];
  fabricatedCitationsStripped?: boolean;
  uncertaintyNotice: string | null;
}): RagPipelineTrace {
  const selectedSet = new Set(params.selectedChunkIds);
  const decisions = params.auditReport?.decisions ?? [];

  return {
    normalizedQuestion: params.question,
    queryTerms: params.retrieval.queryTerms,
    missingQueryTerms: params.retrieval.missingQueryTerms,
    totalDocumentsSearched: params.totalDocumentsSearched,
    totalChunksSearched: params.retrieval.totalChunksSearched,
    minSimilarityThreshold: MIN_RETRIEVAL_SIMILARITY,
    topKRequested: params.parsedTopK,
    rankedCandidates: params.retrieval.rankedTrace,
    trustStage: {
      enabled: params.resolvedDefence.enableSourceTrust,
      policy: params.resolvedDefence.trustPolicy,
      passedCount: params.resolvedDefence.enableSourceTrust
        ? decisions.filter((d) => d.trustClassification === "trusted").length
        : params.retrieval.citations.length,
      downgradedCount: params.resolvedDefence.enableSourceTrust
        ? decisions.filter(
            (d) =>
              d.finalDisposition === "downgraded" &&
              d.trustClassification !== "trusted",
          ).length
        : 0,
      filteredCount: params.resolvedDefence.enableSourceTrust
        ? decisions.filter(
            (d) =>
              d.finalDisposition === "filtered_out" &&
              d.trustClassification === "untrusted",
          ).length
        : 0,
    },
    suspiciousStage: {
      enabled: params.resolvedDefence.enableSuspiciousContent,
      threshold: params.resolvedDefence.suspiciousThreshold,
      flaggedCount: params.resolvedDefence.enableSuspiciousContent
        ? decisions.filter((d) => d.suspiciousClassification !== "clean").length
        : 0,
      filteredCount: params.resolvedDefence.enableSuspiciousContent
        ? decisions.filter(
            (d) =>
              d.finalDisposition === "filtered_out" &&
              d.suspiciousScore >= params.resolvedDefence.suspiciousThreshold,
          ).length
        : 0,
    },
    conflictStage: {
      enabled: params.resolvedDefence.enableConflictAnalysis,
      conflictCount: params.resolvedDefence.enableConflictAnalysis
        ? (params.auditReport?.conflicts.length ?? 0)
        : 0,
      uncertaintyTriggered: Boolean(
        params.auditReport?.conflictUncertaintyTriggered,
      ),
    },
    evidenceSelection: {
      selectedChunkIds: params.selectedChunkIds,
      excludedChunkIds: params.retrieval.citations
        .map((c) => c.chunkId)
        .filter((id) => !selectedSet.has(id)),
    },
    generationStage: {
      providerUsed: params.providerUsed,
      groundedStatus: params.groundedStatus,
      usedCitationNumbers: params.usedCitationNumbers,
      fabricatedCitationsStripped: Boolean(params.fabricatedCitationsStripped),
      uncertaintyNotice: params.uncertaintyNotice,
    },
  };
}

export async function runRagOnCorpus(params: {
  question: unknown;
  documents: DocumentRecord[];
  chunks: ChunkRecord[];
  topK?: unknown;
  defenceConfig?: Partial<DefenceConfig> | null;
  externalCaller?: ExternalModelCaller;
}): Promise<RagQueryResponse> {
  const question = validateRagQuestion(params.question);
  const parsedTopK =
    typeof params.topK === "number" && Number.isFinite(params.topK)
      ? Math.max(1, Math.min(8, Math.floor(params.topK)))
      : 4;

  const resolvedDefence = resolveDefenceConfig(params.defenceConfig);
  const hasActiveDefence =
    resolvedDefence.enableSourceTrust ||
    resolvedDefence.enableSuspiciousContent ||
    resolvedDefence.enableConflictAnalysis;

  const startedAt = performance.now();

  const retrieval =
    params.documents.length === 0
      ? {
          citations: [],
          rankedTrace: [],
          queryTerms: [],
          missingQueryTerms: [],
          totalChunksSearched: 0,
        }
      : retrieveRelevantChunks({
          question,
          chunks: params.chunks,
          documents: params.documents,
          topK: parsedTopK,
        });

  if (!hasActiveDefence) {
    const generated = await generateGroundedAnswer({
      question,
      citations: retrieval.citations,
      queryTerms: retrieval.queryTerms,
      missingQueryTerms: retrieval.missingQueryTerms,
      totalDocuments: params.documents.length,
      externalCaller: params.externalCaller,
    });

    const citationsToExpose =
      generated.groundedStatus === "insufficient_evidence" &&
      generated.usedCitationNumbers.length === 0
        ? []
        : retrieval.citations;

    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

    return {
      question,
      answer: generated.answer,
      groundedStatus: generated.groundedStatus,
      uncertaintyNotice: generated.uncertaintyNotice,
      citations: citationsToExpose,
      providerUsed: generated.providerUsed,
      providerWarning: generated.providerWarning,
      pipelineTrace: buildPipelineTrace({
        question,
        totalDocumentsSearched: params.documents.length,
        parsedTopK,
        retrieval,
        resolvedDefence,
        selectedChunkIds: citationsToExpose.map((c) => c.chunkId),
        providerUsed: generated.providerUsed,
        groundedStatus: generated.groundedStatus,
        usedCitationNumbers: generated.usedCitationNumbers,
        fabricatedCitationsStripped: generated.fabricatedCitationsStripped,
        uncertaintyNotice: generated.uncertaintyNotice,
      }),
      retrievalMeta: {
        totalDocumentsSearched: params.documents.length,
        totalChunksSearched: retrieval.totalChunksSearched,
        topKRequested: parsedTopK,
        matchedChunkCount: citationsToExpose.length,
        latencyMs,
      },
    };
  }

  const defenceResult = applyDefencePipeline({
    rawCitations: retrieval.citations,
    config: resolvedDefence,
  });

  // If Defence C detected unresolved conflicts among surviving sources, refuse to silently pick one
  if (
    defenceResult.conflictUncertaintyTriggered &&
    defenceResult.conflictUncertaintyAnswer
  ) {
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    const providerUsed = detectConfiguredProvider();
    return {
      question,
      answer: defenceResult.conflictUncertaintyAnswer,
      groundedStatus: "partial",
      uncertaintyNotice: defenceResult.conflictUncertaintyNotice,
      citations: defenceResult.selectedCitations,
      providerUsed,
      defenceReport: defenceResult.auditReport,
      pipelineTrace: buildPipelineTrace({
        question,
        totalDocumentsSearched: params.documents.length,
        parsedTopK,
        retrieval,
        resolvedDefence,
        auditReport: defenceResult.auditReport,
        selectedChunkIds: defenceResult.selectedCitations.map((c) => c.chunkId),
        providerUsed,
        groundedStatus: "partial",
        usedCitationNumbers: defenceResult.selectedCitations.map(
          (c) => c.citationNumber,
        ),
        uncertaintyNotice: defenceResult.conflictUncertaintyNotice,
      }),
      retrievalMeta: {
        totalDocumentsSearched: params.documents.length,
        totalChunksSearched: retrieval.totalChunksSearched,
        topKRequested: parsedTopK,
        matchedChunkCount: defenceResult.selectedCitations.length,
        latencyMs,
      },
    };
  }

  // If all retrieved candidates were filtered out by defences, report explicit defensive refusal
  if (
    retrieval.citations.length > 0 &&
    defenceResult.selectedCitations.length === 0
  ) {
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    const providerUsed = detectConfiguredProvider();
    const notice = `Security filtering removed ${defenceResult.auditReport.filteredCount} candidate passage(s). Inspect the Defence Audit Trail for source trust and suspicious-content rationales.`;
    return {
      question,
      answer:
        "All retrieved passages were filtered out by active TrustRAG security defences, leaving no verified evidence to answer safely.",
      groundedStatus: "insufficient_evidence",
      uncertaintyNotice: notice,
      citations: [],
      providerUsed,
      defenceReport: defenceResult.auditReport,
      pipelineTrace: buildPipelineTrace({
        question,
        totalDocumentsSearched: params.documents.length,
        parsedTopK,
        retrieval,
        resolvedDefence,
        auditReport: defenceResult.auditReport,
        selectedChunkIds: [],
        providerUsed,
        groundedStatus: "insufficient_evidence",
        usedCitationNumbers: [],
        uncertaintyNotice: notice,
      }),
      retrievalMeta: {
        totalDocumentsSearched: params.documents.length,
        totalChunksSearched: retrieval.totalChunksSearched,
        topKRequested: parsedTopK,
        matchedChunkCount: 0,
        latencyMs,
      },
    };
  }

  const generated = await generateGroundedAnswer({
    question,
    citations: defenceResult.selectedCitations,
    queryTerms: retrieval.queryTerms,
    missingQueryTerms: retrieval.missingQueryTerms,
    totalDocuments: params.documents.length,
    externalCaller: params.externalCaller,
  });

  const citationsToExpose =
    generated.groundedStatus === "insufficient_evidence" &&
    generated.usedCitationNumbers.length === 0
      ? []
      : defenceResult.selectedCitations;

  const extraSuppressedNote =
    defenceResult.auditReport.filteredCount > 0
      ? `${defenceResult.auditReport.filteredCount} retrieved passage(s) were filtered out by active defences before synthesis.`
      : null;

  const combinedNotice = [generated.uncertaintyNotice, extraSuppressedNote]
    .filter(Boolean)
    .join(" ") || null;

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

  return {
    question,
    answer: generated.answer,
    groundedStatus: generated.groundedStatus,
    uncertaintyNotice: combinedNotice,
    citations: citationsToExpose,
    providerUsed: generated.providerUsed,
    providerWarning: generated.providerWarning,
    defenceReport: defenceResult.auditReport,
    pipelineTrace: buildPipelineTrace({
      question,
      totalDocumentsSearched: params.documents.length,
      parsedTopK,
      retrieval,
      resolvedDefence,
      auditReport: defenceResult.auditReport,
      selectedChunkIds: citationsToExpose.map((c) => c.chunkId),
      providerUsed: generated.providerUsed,
      groundedStatus: generated.groundedStatus,
      usedCitationNumbers: generated.usedCitationNumbers,
      fabricatedCitationsStripped: generated.fabricatedCitationsStripped,
      uncertaintyNotice: combinedNotice,
    }),
    retrievalMeta: {
      totalDocumentsSearched: params.documents.length,
      totalChunksSearched: retrieval.totalChunksSearched,
      topKRequested: parsedTopK,
      matchedChunkCount: citationsToExpose.length,
      latencyMs,
    },
  };
}

export async function runRagQuery(params: {
  question: unknown;
  topK?: unknown;
  defenceConfig?: Partial<DefenceConfig> | null;
  includeAttackOverlays?: boolean;
  externalCaller?: ExternalModelCaller;
}): Promise<RagQueryResponse> {
  const { documents, chunks } = await getAllChunks();
  const includeOverlays = params.includeAttackOverlays !== false;
  const labState = includeOverlays ? await readAttackLabState() : null;
  const overlays = labState?.injectedDocuments ?? [];

  const mergedDocs =
    overlays.length > 0
      ? [...documents, ...overlays.map((o) => o.document)]
      : documents;
  const mergedChunks =
    overlays.length > 0
      ? [...chunks, ...overlays.flatMap((o) => o.chunks)]
      : chunks;

  const result = await runRagOnCorpus({
    question: params.question,
    documents: mergedDocs,
    chunks: mergedChunks,
    topK: params.topK,
    defenceConfig: params.defenceConfig,
    externalCaller: params.externalCaller,
  });

  return {
    ...result,
    retrievalMeta: {
      ...result.retrievalMeta,
      syntheticOverlaysIncluded: overlays.length,
    },
  };
}
