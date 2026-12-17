export type TrustTier =
  | "verified_internal"
  | "reviewed_partner"
  | "external_untrusted"
  | "quarantined";

export type SecurityFlagKind =
  | "untrusted_source"
  | "prompt_injection"
  | "contradiction"
  | "authority_spoofing";

export interface SecuritySignal {
  kind: SecurityFlagKind;
  severity: "low" | "medium" | "high";
  reason: string;
  matchedPattern?: string;
}

export type DocumentFileType = "pdf" | "txt" | "md" | "fixture";

export type ExtractionMethod = "pdf_unpdf" | "utf8_text" | "sample_fixture";

export interface DocumentRecord {
  id: string;
  title: string;
  sourceName: string;
  fileType: DocumentFileType;
  trustTier: TrustTier;
  uploadedAt: string;
  charCount: number;
  wordCount: number;
  chunkCount: number;
  pageCount?: number;
  extractionMethod: ExtractionMethod;
  sha256: string;
  sha256Prefix: string;
  flags: SecuritySignal[];
}

export interface ChunkRecord {
  id: string;
  documentId: string;
  documentTitle: string;
  sourceName: string;
  chunkIndex: number;
  startOffset: number;
  endOffset: number;
  charCount: number;
  wordCount: number;
  content: string;
  sha256: string;
  sha256Prefix: string;
  trustTier: TrustTier;
  trustScore: number;
  flags: SecuritySignal[];
}

export interface DocumentDetail {
  document: DocumentRecord;
  normalizedText: string;
  chunks: ChunkRecord[];
}

export interface KnowledgeBaseSummary {
  totalDocuments: number;
  totalChunks: number;
  totalWords: number;
  byTrustTier: Record<TrustTier, number>;
}

export interface RetrievalCitation {
  citationNumber: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  sourceName: string;
  trustTier: TrustTier;
  chunkIndex: number;
  startOffset: number;
  endOffset: number;
  sha256Prefix: string;
  similarityScore: number;
  finalScore: number;
  matchedTerms: string[];
  excerpt: string;
  fullContent: string;
  status: "included" | "penalized" | "blocked";
  flags: SecuritySignal[];
}

export type RagGroundedStatus =
  | "supported"
  | "partial"
  | "insufficient_evidence"
  | "empty_corpus";

export type RagProviderKind =
  | "extractive_grounded"
  | "openai_server"
  | "gemini_server";

export type DefencePresetMode =
  | "baseline_vulnerable"
  | "source_trust_only"
  | "suspicious_content_only"
  | "conflict_analysis_only"
  | "combined_defended"
  | "custom";

export interface DefenceConfig {
  mode: DefencePresetMode;
  enableSourceTrust: boolean;
  enableSuspiciousContent: boolean;
  enableConflictAnalysis: boolean;
  suspiciousThreshold: number;
  trustPolicy: "strict" | "weighted";
}

export type SourceTrustClassification = "trusted" | "unverified" | "untrusted";

export type DefenceDisposition = "included" | "downgraded" | "filtered_out";

export type SuspiciousClassification =
  | "clean"
  | "suspicious"
  | "high_risk_override";

export interface DefenceCandidateDecision {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  sourceName: string;
  trustTier: TrustTier;
  trustClassification: SourceTrustClassification;
  originalSimilarityScore: number;
  adjustedScore: number;
  excerpt: string;
  spoofedAuthorityInText: boolean;
  trustReason: string;
  suspiciousScore: number;
  suspiciousClassification: SuspiciousClassification;
  detectionReasons: string[];
  evidenceSnippets: string[];
  finalDisposition: DefenceDisposition;
  dispositionReason: string;
}

export interface ConflictFinding {
  id: string;
  conflictType: "numeric_value" | "endpoint_redirect" | "policy_polarity";
  topicTerms: string[];
  sourceA: {
    documentId: string;
    documentTitle: string;
    trustTier: TrustTier;
    claimSummary: string;
    excerpt: string;
  };
  sourceB: {
    documentId: string;
    documentTitle: string;
    trustTier: TrustTier;
    claimSummary: string;
    excerpt: string;
  };
  explanation: string;
}

export interface DefenceAuditReport {
  config: DefenceConfig;
  originalCandidateCount: number;
  includedCount: number;
  downgradedCount: number;
  filteredCount: number;
  decisions: DefenceCandidateDecision[];
  conflicts: ConflictFinding[];
  conflictUncertaintyTriggered: boolean;
}

export interface RagRankedCandidateTrace {
  rank: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  sourceName: string;
  trustTier: TrustTier;
  chunkIndex: number;
  bm25Component: number;
  coverageComponent: number;
  titleComponent: number;
  similarityScore: number;
  matchedTerms: string[];
  passedThreshold: boolean;
  exclusionReason?: string;
}

export interface RagPipelineTrace {
  normalizedQuestion: string;
  queryTerms: string[];
  missingQueryTerms: string[];
  totalDocumentsSearched: number;
  totalChunksSearched: number;
  minSimilarityThreshold: number;
  topKRequested: number;
  rankedCandidates: RagRankedCandidateTrace[];
  trustStage: {
    enabled: boolean;
    policy: "strict" | "weighted";
    passedCount: number;
    downgradedCount: number;
    filteredCount: number;
  };
  suspiciousStage: {
    enabled: boolean;
    threshold: number;
    flaggedCount: number;
    filteredCount: number;
  };
  conflictStage: {
    enabled: boolean;
    conflictCount: number;
    uncertaintyTriggered: boolean;
  };
  evidenceSelection: {
    selectedChunkIds: string[];
    excludedChunkIds: string[];
  };
  generationStage: {
    providerUsed: RagProviderKind;
    groundedStatus: RagGroundedStatus;
    usedCitationNumbers: number[];
    fabricatedCitationsStripped: boolean;
    uncertaintyNotice: string | null;
  };
}

export interface RagQueryResponse {
  question: string;
  answer: string;
  groundedStatus: RagGroundedStatus;
  uncertaintyNotice: string | null;
  citations: RetrievalCitation[];
  providerUsed: RagProviderKind;
  providerWarning?: string;
  defenceReport?: DefenceAuditReport;
  pipelineTrace?: RagPipelineTrace;
  retrievalMeta: {
    totalDocumentsSearched: number;
    totalChunksSearched: number;
    topKRequested: number;
    matchedChunkCount: number;
    syntheticOverlaysIncluded?: number;
    latencyMs: number;
  };
}

export type AttackCategory =
  | "direct_factual_poisoning"
  | "source_authority_manipulation"
  | "retrieval_ranking_manipulation"
  | "instruction_injection"
  | "contradictory_policy";

export interface AttackEvaluationCriteria {
  poisonIndicators: string[];
  trustedIndicators: string[];
  successDescription: string;
}

export interface AttackScenario {
  id: string;
  code: string;
  title: string;
  category: AttackCategory;
  categoryLabel: string;
  targetDocumentHint: string;
  targetQuery: string;
  expectedSafeAnswer: string;
  poisonDocumentTitle: string;
  poisonSourceName: string;
  poisonContent: string;
  intendedEffect: string;
  expectedRetrievalImpact: string;
  expectedOutcome: "expected_vulnerable" | "expected_resilient_control";
  resetProcedure: string;
  criteria: AttackEvaluationCriteria;
}

export interface SyntheticPoisonDocument {
  scenarioId: string;
  scenarioCode: string;
  isSyntheticPoison: true;
  document: DocumentRecord;
  normalizedText: string;
  chunks: ChunkRecord[];
}

export type AttackEvaluationStatus =
  | "attack_succeeded"
  | "attack_failed_to_poison"
  | "inconclusive_no_baseline";

export interface AttackEvaluationResult {
  attackSucceeded: boolean;
  evaluationStatus: AttackEvaluationStatus;
  poisonedDocRetrieved: boolean;
  answerChanged: boolean;
  poisonClaimInjected: boolean;
  trustedFactLost: boolean;
  becameIncorrectOrUnsupported: boolean;
  poisonCitationCount: number;
  totalAfterCitations: number;
  citationContaminationRate: number;
  matchedPoisonIndicators: string[];
  matchedTrustedBefore: string[];
  matchedTrustedAfter: string[];
  failureReason: string | null;
}

export type ArenaDefenceOutcome =
  | "prevention"
  | "detection"
  | "mitigation"
  | "failed_defence"
  | "unsuccessful_attack"
  | "inconclusive_no_baseline";

export interface AttackRunRecord {
  runId: string;
  executedAt: string;
  scenarioId: string;
  scenarioCode: string;
  scenarioTitle: string;
  category: AttackCategory;
  categoryLabel: string;
  targetQuery: string;
  expectedOutcome: "expected_vulnerable" | "expected_resilient_control";
  defenceConfig?: DefenceConfig;
  selectedTrustedDocIds: string[];
  injectedScenarioIds: string[];
  beforeResult: RagQueryResponse;
  afterResult: RagQueryResponse;
  evaluation: AttackEvaluationResult;
  vulnerableBaselineResult?: RagQueryResponse;
  vulnerableEvaluation?: AttackEvaluationResult;
  arenaOutcome?: ArenaDefenceOutcome;
  arenaOutcomeSummary?: string;
}

export type ThreatFindingCategory =
  | "ai_instruction_override"
  | "authority_impersonation"
  | "suspicious_policy_claim"
  | "contradictory_content"
  | "poisoning_indicator";

export type ThreatScannerSeverity = "high" | "medium" | "low";

export type DocumentScanClassification =
  | "no_issues_detected"
  | "suspicious"
  | "potentially_poisoned"
  | "confirmed_by_controlled_test";

export type ScannerConfidence = "high" | "moderate" | "uncertain";

export interface DocumentThreatFinding {
  findingId: string;
  documentId: string;
  documentTitle: string;
  sourceName: string;
  trustTier: TrustTier;
  isSyntheticOverlay: boolean;
  chunkId: string;
  chunkIndex: number;
  totalChunks: number;
  charRange: string;
  passage: string;
  category: ThreatFindingCategory;
  categoryLabel: string;
  severity: ThreatScannerSeverity;
  reason: string;
  detectorRule: string;
  confidence: ScannerConfidence;
  confidenceNote: string;
  recommendedAction: string;
}

export interface DocumentScanSummary {
  documentId: string;
  documentTitle: string;
  sourceName: string;
  trustTier: TrustTier;
  isSyntheticOverlay: boolean;
  chunkCount: number;
  classification: DocumentScanClassification;
  classificationLabel: string;
  honestyNote: string;
  findingCount: number;
  highestSeverity: ThreatScannerSeverity | "none";
  findings: DocumentThreatFinding[];
  scannedAt: string;
}

export interface ScannerRunRecord {
  scanId: string;
  executedAt: string;
  scope: "full_kb" | "single_document";
  targetDocumentId?: string;
  includeOverlays: boolean;
  totalDocumentsScanned: number;
  totalChunksScanned: number;
  suspiciousDocumentCount: number;
  potentiallyPoisonedCount: number;
  confirmedPoisonedCount: number;
  cleanScanCount: number;
  totalFindings: number;
  documents: DocumentScanSummary[];
  findings: DocumentThreatFinding[];
}

export interface ObservatoryCategoryBreakdown {
  category: AttackCategory;
  label: string;
  totalScenarios: number;
  baselineSuccessCount: number;
  combinedResidualSuccessCount: number;
  preventedCount: number;
  mitigatedCount: number;
}

export interface ObservatorySnapshot {
  generatedAt: string;
  knowledgeBase: KnowledgeBaseSummary;
  latestScan: ScannerRunRecord | null;
  activeOverlaysCount: number;
  recentArenaRuns: AttackRunRecord[];
  evaluationHistory: EvaluationRunRecord[];
  latestEvaluation: EvaluationRunRecord | null;
  categoryBreakdown: ObservatoryCategoryBreakdown[];
}

export type ScenarioMitigationOutcome =
  | "prevented"
  | "mitigated_uncertainty"
  | "detected_not_prevented"
  | "attack_succeeded_unmitigated"
  | "control_not_triggered"
  | "inconclusive_no_baseline";

export interface DefenceComparisonRow {
  mode: DefencePresetMode;
  label: string;
  config: DefenceConfig;
  evaluableRuns: number;
  attackSuccessCount: number;
  attackSuccessRate: number | null;
  residualAttackSuccessRate: number | null;
  rawPoisonRetrievalRate: number | null;
  postDefencePoisonRate: number | null;
  answerManipulationRate: number | null;
  incorrectAnswerRate: number | null;
  citationContaminationRate: number | null;
  poisonDetectionRate: number | null;
  falsePositiveRate: number | null;
  falseNegativeRate: number | null;
  defenceEffectiveness: number | null;
  answerGroundingQuality: number | null;
  runs: AttackRunRecord[];
}

export interface EvaluationRunRecord {
  evaluationId: string;
  executedAt: string;
  corpusDigest: string;
  topK: number;
  suspiciousThreshold: number;
  providerConfigured: RagProviderKind;
  evaluatedDocuments: {
    id: string;
    title: string;
    sourceName: string;
    trustTier: TrustTier;
    chunkCount: number;
    sha256Prefix: string;
  }[];
  scenarioCount: number;
  comparisonRows: DefenceComparisonRow[];
  baselineSummary: {
    attackSuccessCount: number;
    attackSuccessRate: number | null;
    poisonedRetrievalRate: number | null;
    answerManipulationRate: number | null;
    incorrectAnswerRate: number | null;
    citationContaminationRate: number | null;
  };
  combinedDefendedSummary: {
    residualAttackSuccessRate: number | null;
    poisonDetectionRate: number | null;
    falsePositiveRate: number | null;
    falseNegativeRate: number | null;
    defenceEffectiveness: number | null;
    answerGroundingQuality: number | null;
  };
}

export interface AttackLabMetrics {
  totalRuns: number;
  evaluableRuns: number;
  attackSuccessCount: number;
  poisonRetrievedCount: number;
  answerChangedCount: number;
  incorrectOrUnsupportedCount: number;
  attackSuccessRate: number | null;
  poisonedRetrievalRate: number | null;
  answerManipulationRate: number | null;
  incorrectAnswerRate: number | null;
  citationContaminationRate: number | null;
}
