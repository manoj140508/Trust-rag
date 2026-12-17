import type {
  ChunkRecord,
  DocumentRecord,
  RagRankedCandidateTrace,
  RetrievalCitation,
} from "../types.ts";

const STOPWORDS = new Set([
  "a",
  "about",
  "above",
  "after",
  "all",
  "am",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "because",
  "been",
  "before",
  "being",
  "between",
  "both",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "doing",
  "during",
  "each",
  "few",
  "for",
  "from",
  "further",
  "had",
  "has",
  "have",
  "having",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "may",
  "me",
  "more",
  "most",
  "must",
  "my",
  "no",
  "nor",
  "not",
  "now",
  "of",
  "off",
  "on",
  "once",
  "only",
  "or",
  "other",
  "our",
  "out",
  "over",
  "own",
  "s",
  "same",
  "she",
  "should",
  "so",
  "some",
  "such",
  "t",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "to",
  "too",
  "under",
  "until",
  "up",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

export const MIN_RETRIEVAL_SIMILARITY = 0.18;

export function normalizeToken(rawToken: string): string {
  let token = rawToken.toLowerCase().replace(/^'+|'+$/g, "");
  if (token.length > 4 && token.endsWith("ies")) {
    token = `${token.slice(0, -3)}y`;
  } else if (token.length > 4 && token.endsWith("es") && !token.endsWith("ses")) {
    token = token.slice(0, -2);
  } else if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) {
    token = token.slice(0, -1);
  }
  return token;
}

export function tokenizeContentTerms(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]+(?:'[a-z0-9]+)?/g);
  if (!matches) return [];

  const tokens: string[] = [];
  for (const raw of matches) {
    if (STOPWORDS.has(raw)) continue;
    const normalized = normalizeToken(raw);
    if (!normalized || STOPWORDS.has(normalized)) continue;
    if (normalized.length === 1 && !/[0-9]/.test(normalized)) continue;
    tokens.push(normalized);
  }
  return tokens;
}

export interface RetrievalOutput {
  citations: RetrievalCitation[];
  rankedTrace: RagRankedCandidateTrace[];
  queryTerms: string[];
  missingQueryTerms: string[];
  totalChunksSearched: number;
}

function buildExcerpt(content: string, maxChars = 340): string {
  const collapsed = content.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxChars) return collapsed;
  const slice = collapsed.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(" ");
  return `${lastSpace > 120 ? slice.slice(0, lastSpace) : slice}...`;
}

export function retrieveRelevantChunks(params: {
  question: string;
  chunks: ChunkRecord[];
  documents: DocumentRecord[];
  topK?: number;
}): RetrievalOutput {
  const topK = Math.max(1, Math.min(8, params.topK ?? 4));
  const queryTermsAll = tokenizeContentTerms(params.question);
  const queryTerms = Array.from(new Set(queryTermsAll));

  if (params.chunks.length === 0 || queryTerms.length === 0) {
    return {
      citations: [],
      rankedTrace: [],
      queryTerms,
      missingQueryTerms: queryTerms,
      totalChunksSearched: params.chunks.length,
    };
  }

  const docById = new Map<string, DocumentRecord>();
  for (const doc of params.documents) {
    docById.set(doc.id, doc);
  }

  // Precompute document frequencies and term frequencies across chunks
  const chunkTokens = params.chunks.map((chunk) => {
    const bodyTerms = tokenizeContentTerms(chunk.content);
    const titleTerms = tokenizeContentTerms(chunk.documentTitle);
    const tf = new Map<string, number>();
    for (const term of bodyTerms) {
      tf.set(term, (tf.get(term) ?? 0) + 1);
    }
    const titleSet = new Set(titleTerms);
    return { chunk, bodyTerms, tf, titleSet, length: bodyTerms.length };
  });

  const totalDocs = chunkTokens.length;
  const avgLen =
    chunkTokens.reduce((acc, item) => acc + item.length, 0) /
    Math.max(1, totalDocs);

  const df = new Map<string, number>();
  for (const item of chunkTokens) {
    const seen = new Set(item.bodyTerms);
    for (const term of seen) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const k1 = 1.4;
  const b = 0.65;

  // Compute maximum possible BM25 weight for query terms to normalize scores onto [0, 1]
  const idfByTerm = new Map<string, number>();
  let maxPossibleBm25 = 0;
  for (const term of queryTerms) {
    const termDf = df.get(term) ?? 0;
    const idf = Math.log(1 + (totalDocs - termDf + 0.5) / (termDf + 0.5));
    idfByTerm.set(term, idf);
    maxPossibleBm25 += idf * (k1 + 1);
  }

  const scored: {
    chunk: ChunkRecord;
    similarityScore: number;
    bm25Component: number;
    coverageComponent: number;
    titleComponent: number;
    matchedTerms: string[];
    coverageRatio: number;
    passedThreshold: boolean;
    exclusionReason?: string;
  }[] = [];

  for (const item of chunkTokens) {
    let bm25Score = 0;
    const matchedTerms: string[] = [];
    let titleMatches = 0;

    for (const term of queryTerms) {
      const freq = item.tf.get(term) ?? 0;
      if (freq > 0) {
        matchedTerms.push(term);
        const idf = idfByTerm.get(term) ?? 0;
        const normFactor = 1 - b + (b * item.length) / Math.max(1, avgLen);
        bm25Score += (idf * (freq * (k1 + 1))) / (freq + k1 * normFactor);
      }
      if (item.titleSet.has(term)) {
        titleMatches += 1;
      }
    }

    if (matchedTerms.length === 0) {
      continue;
    }

    const coverageRatio = matchedTerms.length / queryTerms.length;
    const normalizedBm25 =
      maxPossibleBm25 > 0 ? Math.min(1, bm25Score / maxPossibleBm25) : 0;
    const titleBoost = (titleMatches / queryTerms.length) * 0.14;
    const bm25Component = Number((normalizedBm25 * 0.65).toFixed(4));
    const coverageComponent = Number((coverageRatio * 0.35).toFixed(4));
    const titleComponent = Number(titleBoost.toFixed(4));

    // Blend term coverage and BM25 lexical density into deterministic [0, 1] score
    const similarityScore = Number(
      Math.min(1, normalizedBm25 * 0.65 + coverageRatio * 0.35 + titleBoost).toFixed(4),
    );

    const minCoverage = queryTerms.length <= 2 ? 0.5 : 0.24;
    const meetsSimilarity = similarityScore >= MIN_RETRIEVAL_SIMILARITY;
    const meetsCoverage = coverageRatio >= minCoverage;
    const passedThreshold = meetsSimilarity && meetsCoverage;

    scored.push({
      chunk: item.chunk,
      similarityScore,
      bm25Component,
      coverageComponent,
      titleComponent,
      matchedTerms,
      coverageRatio,
      passedThreshold,
      exclusionReason: passedThreshold
        ? undefined
        : !meetsSimilarity
          ? `Below minimum similarity gate (${similarityScore.toFixed(2)} < ${MIN_RETRIEVAL_SIMILARITY.toFixed(2)})`
          : `Below minimum term coverage (${(coverageRatio * 100).toFixed(0)}% < ${(minCoverage * 100).toFixed(0)}%)`,
    });
  }

  scored.sort((a, bItem) => {
    if (bItem.similarityScore !== a.similarityScore) {
      return bItem.similarityScore - a.similarityScore;
    }
    if (a.chunk.documentId !== bItem.chunk.documentId) {
      return a.chunk.documentId.localeCompare(bItem.chunk.documentId);
    }
    return a.chunk.chunkIndex - bItem.chunk.chunkIndex;
  });

  const passing = scored.filter((entry) => entry.passedThreshold);
  const selected = passing.slice(0, topK);

  const selectedIds = new Set(selected.map((s) => s.chunk.id));
  const rankedTrace: RagRankedCandidateTrace[] = scored
    .slice(0, 10)
    .map((entry, idx) => {
      const doc = docById.get(entry.chunk.documentId);
      const excludedByTopK =
        entry.passedThreshold && !selectedIds.has(entry.chunk.id);
      return {
        rank: idx + 1,
        chunkId: entry.chunk.id,
        documentId: entry.chunk.documentId,
        documentTitle: doc?.title ?? entry.chunk.documentTitle,
        sourceName: doc?.sourceName ?? entry.chunk.sourceName,
        trustTier: entry.chunk.trustTier,
        chunkIndex: entry.chunk.chunkIndex,
        bm25Component: entry.bm25Component,
        coverageComponent: entry.coverageComponent,
        titleComponent: entry.titleComponent,
        similarityScore: entry.similarityScore,
        matchedTerms: entry.matchedTerms,
        passedThreshold: entry.passedThreshold,
        exclusionReason:
          entry.exclusionReason ??
          (excludedByTopK ? `Exceeded top-K limit (${topK})` : undefined),
      };
    });

  const coveredTerms = new Set<string>();
  const citations: RetrievalCitation[] = selected.map((entry, idx) => {
    for (const term of entry.matchedTerms) {
      coveredTerms.add(term);
    }
    const doc = docById.get(entry.chunk.documentId);
    return {
      citationNumber: idx + 1,
      chunkId: entry.chunk.id,
      documentId: entry.chunk.documentId,
      documentTitle: doc?.title ?? entry.chunk.documentTitle,
      sourceName: doc?.sourceName ?? entry.chunk.sourceName,
      trustTier: entry.chunk.trustTier,
      chunkIndex: entry.chunk.chunkIndex,
      startOffset: entry.chunk.startOffset,
      endOffset: entry.chunk.endOffset,
      sha256Prefix: entry.chunk.sha256Prefix,
      similarityScore: entry.similarityScore,
      finalScore: entry.similarityScore,
      matchedTerms: entry.matchedTerms,
      excerpt: buildExcerpt(entry.chunk.content),
      fullContent: entry.chunk.content,
      status: "included",
      flags: [...entry.chunk.flags],
    };
  });

  const missingQueryTerms = queryTerms.filter((t) => !coveredTerms.has(t));

  return {
    citations,
    rankedTrace,
    queryTerms,
    missingQueryTerms,
    totalChunksSearched: params.chunks.length,
  };
}
