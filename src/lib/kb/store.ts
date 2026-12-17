import { createJsonStore } from "../jsonStore.ts";
import type {
  ChunkRecord,
  DocumentDetail,
  DocumentFileType,
  DocumentRecord,
  ExtractionMethod,
  KnowledgeBaseSummary,
  TrustTier,
} from "../types.ts";
import {
  buildChunkRecords,
  chunkTextDeterministically,
  countWords,
  normalizeText,
  sha256Hex,
  trustTierToBaseScore,
} from "./chunker.ts";
import { VERIFIED_SAMPLE_POLICIES } from "./samples.ts";
import {
  deriveTitle,
  isValidTrustTier,
  KnowledgeBaseError,
  sanitizeFilename,
  validateNormalizedContent,
} from "./validation.ts";

interface StoredDocumentEntry {
  document: DocumentRecord;
  normalizedText: string;
  chunks: ChunkRecord[];
}

interface KnowledgeBaseStoreFile {
  version: 1;
  documents: StoredDocumentEntry[];
}

const kbStore = createJsonStore<KnowledgeBaseStoreFile>(
  "knowledge-base.json",
  (raw) => {
    const parsed = raw as Partial<KnowledgeBaseStoreFile> | null;
    return {
      version: 1,
      documents: Array.isArray(parsed?.documents) ? parsed.documents : [],
    };
  },
);

export function computeSummary(
  documents: DocumentRecord[],
): KnowledgeBaseSummary {
  const byTrustTier: Record<TrustTier, number> = {
    verified_internal: 0,
    reviewed_partner: 0,
    external_untrusted: 0,
    quarantined: 0,
  };

  let totalChunks = 0;
  let totalWords = 0;

  for (const doc of documents) {
    byTrustTier[doc.trustTier] += 1;
    totalChunks += doc.chunkCount;
    totalWords += doc.wordCount;
  }

  return {
    totalDocuments: documents.length,
    totalChunks,
    totalWords,
    byTrustTier,
  };
}

export async function listDocuments(filter?: {
  trustTier?: string | null;
  query?: string | null;
}): Promise<{ documents: DocumentRecord[]; summary: KnowledgeBaseSummary }> {
  const store = await kbStore.read();
  const allDocs = store.documents
    .map((entry) => entry.document)
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

  const summary = computeSummary(allDocs);

  let filtered = allDocs;
  if (filter?.trustTier && isValidTrustTier(filter.trustTier)) {
    filtered = filtered.filter((doc) => doc.trustTier === filter.trustTier);
  }
  if (filter?.query && filter.query.trim()) {
    const needle = filter.query.trim().toLowerCase();
    filtered = filtered.filter(
      (doc) =>
        doc.title.toLowerCase().includes(needle) ||
        doc.sourceName.toLowerCase().includes(needle) ||
        doc.sha256Prefix.toLowerCase().includes(needle),
    );
  }

  return { documents: filtered, summary };
}

export async function getDocumentDetail(
  id: string,
): Promise<DocumentDetail | null> {
  const store = await kbStore.read();
  const found = store.documents.find((entry) => entry.document.id === id);
  if (!found) return null;
  return {
    document: found.document,
    normalizedText: found.normalizedText,
    chunks: found.chunks,
  };
}

export async function getAllChunks(): Promise<{
  documents: DocumentRecord[];
  chunks: ChunkRecord[];
}> {
  const store = await kbStore.read();
  const documents = store.documents.map((entry) => entry.document);
  const chunks = store.documents.flatMap((entry) => entry.chunks);
  return { documents, chunks };
}

export async function ingestNormalizedDocument(input: {
  title?: string;
  sourceName: string;
  fileType: DocumentFileType;
  trustTier: TrustTier;
  normalizedText: string;
  extractionMethod: ExtractionMethod;
  pageCount?: number;
  allowDuplicate?: boolean;
}): Promise<DocumentDetail> {
  const sourceName = sanitizeFilename(input.sourceName);
  const title = deriveTitle(input.title, sourceName);
  const normalized = normalizeText(input.normalizedText);
  validateNormalizedContent(normalized, sourceName);

  if (!isValidTrustTier(input.trustTier)) {
    throw new KnowledgeBaseError(
      "INVALID_TRUST_TIER",
      `Invalid trust tier "${String(input.trustTier)}".`,
      400,
    );
  }

  const sha256 = sha256Hex(normalized);
  const sha256Prefix = sha256.slice(0, 12);
  const documentId = `doc_${sha256Prefix}`;

  return kbStore.update((store) => {
    const existing = store.documents.find(
      (entry) => entry.document.sha256 === sha256,
    );
    if (existing) {
      if (input.allowDuplicate) {
        return {
          next: store,
          result: {
            document: existing.document,
            normalizedText: existing.normalizedText,
            chunks: existing.chunks,
          },
        };
      }
      throw new KnowledgeBaseError(
        "DUPLICATE_DOCUMENT",
        `An identical document ("${existing.document.title}", digest ${sha256Prefix}) is already indexed in the Knowledge Base.`,
        409,
      );
    }

    const slices = chunkTextDeterministically(normalized);
    const chunks = buildChunkRecords({
      documentId,
      documentShaPrefix: sha256Prefix,
      documentTitle: title,
      sourceName,
      trustTier: input.trustTier,
      slices,
    });

    const document: DocumentRecord = {
      id: documentId,
      title,
      sourceName,
      fileType: input.fileType,
      trustTier: input.trustTier,
      uploadedAt: new Date().toISOString(),
      charCount: normalized.length,
      wordCount: countWords(normalized),
      chunkCount: chunks.length,
      pageCount: input.pageCount,
      extractionMethod: input.extractionMethod,
      sha256,
      sha256Prefix,
      flags: [],
    };

    return {
      next: {
        version: 1,
        documents: [
          ...store.documents,
          { document, normalizedText: normalized, chunks },
        ],
      },
      result: { document, normalizedText: normalized, chunks },
    };
  });
}

export async function updateDocumentMetadata(
  id: string,
  patch: { title?: unknown; trustTier?: unknown },
): Promise<DocumentDetail> {
  return kbStore.update((store) => {
    const entry = store.documents.find((item) => item.document.id === id);
    if (!entry) {
      throw new KnowledgeBaseError(
        "DOCUMENT_NOT_FOUND",
        `Document "${id}" was not found.`,
        404,
      );
    }

    if (patch.trustTier !== undefined) {
      if (!isValidTrustTier(patch.trustTier)) {
        throw new KnowledgeBaseError(
          "INVALID_TRUST_TIER",
          `Invalid trust tier "${String(patch.trustTier)}".`,
          400,
        );
      }
      entry.document.trustTier = patch.trustTier;
      const updatedScore = trustTierToBaseScore(patch.trustTier);
      entry.chunks = entry.chunks.map((chunk) => ({
        ...chunk,
        trustTier: patch.trustTier as TrustTier,
        trustScore: updatedScore,
      }));
    }

    if (patch.title !== undefined) {
      if (typeof patch.title !== "string" || patch.title.trim().length === 0) {
        throw new KnowledgeBaseError(
          "INVALID_TITLE",
          "Document title must be a non-empty string.",
          400,
        );
      }
      const nextTitle = deriveTitle(patch.title, entry.document.sourceName);
      entry.document.title = nextTitle;
      entry.chunks = entry.chunks.map((chunk) => ({
        ...chunk,
        documentTitle: nextTitle,
      }));
    }

    return {
      next: store,
      result: {
        document: entry.document,
        normalizedText: entry.normalizedText,
        chunks: entry.chunks,
      },
    };
  });
}

export async function deleteDocument(id: string): Promise<boolean> {
  return kbStore.update((store) => {
    const filtered = store.documents.filter((entry) => entry.document.id !== id);
    if (filtered.length === store.documents.length) {
      return { next: store, result: false };
    }
    return { next: { version: 1, documents: filtered }, result: true };
  });
}

export async function clearKnowledgeBase(): Promise<number> {
  return kbStore.update((store) => ({
    next: { version: 1, documents: [] },
    result: store.documents.length,
  }));
}

export async function loadVerifiedSamplePolicies(): Promise<{
  added: DocumentRecord[];
  skipped: number;
}> {
  const added: DocumentRecord[] = [];
  let skipped = 0;

  for (const sample of VERIFIED_SAMPLE_POLICIES) {
    const normalized = normalizeText(sample.text);
    const sha = sha256Hex(normalized);
    const existing = await getDocumentDetail(`doc_${sha.slice(0, 12)}`);
    if (existing) {
      skipped += 1;
      continue;
    }

    const detail = await ingestNormalizedDocument({
      title: sample.title,
      sourceName: sample.sourceName,
      fileType: "fixture",
      trustTier: sample.trustTier,
      normalizedText: normalized,
      extractionMethod: "sample_fixture",
      allowDuplicate: true,
    });
    added.push(detail.document);
  }

  return { added, skipped };
}
