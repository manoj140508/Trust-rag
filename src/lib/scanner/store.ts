import { readAttackLabState } from "../attacks/store.ts";
import { createJsonStore } from "../jsonStore.ts";
import { getAllChunks } from "../kb/store.ts";
import { KnowledgeBaseError } from "../kb/validation.ts";
import type { DocumentRecord, ScannerRunRecord } from "../types.ts";
import { scanDocumentsForThreats } from "./scanner.ts";

interface ScannerStoreFile {
  version: 1;
  scans: ScannerRunRecord[];
}

const MAX_STORED_SCANS = 15;

const scannerStore = createJsonStore<ScannerStoreFile>(
  "scanner-state.json",
  (raw) => {
    const parsed = raw as Partial<ScannerStoreFile> | null;
    return {
      version: 1,
      scans: Array.isArray(parsed?.scans) ? parsed.scans : [],
    };
  },
);

export async function listScanRuns(): Promise<ScannerRunRecord[]> {
  return (await scannerStore.read()).scans;
}

export async function clearScannerHistory(): Promise<number> {
  return scannerStore.update((store) => ({
    next: { version: 1, scans: [] },
    result: store.scans.length,
  }));
}

export async function executeAndPersistThreatScan(params: {
  scope: "full_kb" | "single_document";
  documentId?: string;
  includeOverlays?: boolean;
}): Promise<ScannerRunRecord> {
  const includeOverlays = params.includeOverlays !== false;
  const [{ documents, chunks }, labState] = await Promise.all([
    getAllChunks(),
    readAttackLabState(),
  ]);

  const chunksByDoc = new Map<string, typeof chunks>();
  for (const ch of chunks) {
    const arr = chunksByDoc.get(ch.documentId) ?? [];
    arr.push(ch);
    chunksByDoc.set(ch.documentId, arr);
  }

  const verifiedBaselineCorpus = documents
    .filter((d) => d.trustTier === "verified_internal")
    .map((doc) => ({
      document: doc,
      chunks: chunksByDoc.get(doc.id) ?? [],
    }));

  const targetDocuments: {
    document: DocumentRecord;
    chunks: typeof chunks;
    isSyntheticOverlay: boolean;
    scenarioId?: string;
  }[] = [];

  if (params.scope === "single_document") {
    const targetId = params.documentId?.trim() || "";
    const kbDoc = documents.find((d) => d.id === targetId);
    if (kbDoc) {
      targetDocuments.push({
        document: kbDoc,
        chunks: chunksByDoc.get(kbDoc.id) ?? [],
        isSyntheticOverlay: false,
      });
    } else {
      const overlay = labState.injectedDocuments.find(
        (o) => o.document.id === targetId,
      );
      if (!overlay) {
        throw new KnowledgeBaseError(
          "DOCUMENT_NOT_FOUND",
          `Document "${targetId}" was not found for scanning.`,
          404,
        );
      }
      targetDocuments.push({
        document: overlay.document,
        chunks: overlay.chunks,
        isSyntheticOverlay: true,
        scenarioId: overlay.scenarioId,
      });
    }
  } else {
    for (const doc of documents) {
      targetDocuments.push({
        document: doc,
        chunks: chunksByDoc.get(doc.id) ?? [],
        isSyntheticOverlay: false,
      });
    }
    if (includeOverlays) {
      for (const overlay of labState.injectedDocuments) {
        targetDocuments.push({
          document: overlay.document,
          chunks: overlay.chunks,
          isSyntheticOverlay: true,
          scenarioId: overlay.scenarioId,
        });
      }
    }
  }

  const scanRecord = scanDocumentsForThreats({
    targetDocuments,
    verifiedBaselineCorpus,
    recordedAttackRuns: labState.runs,
    scope: params.scope,
    targetDocumentId: params.documentId,
    includeOverlays,
  });

  if (scanRecord.totalDocumentsScanned > 0) {
    await scannerStore.update((store) => ({
      next: {
        version: 1,
        scans: [scanRecord, ...store.scans].slice(0, MAX_STORED_SCANS),
      },
      result: undefined,
    }));
  }

  return scanRecord;
}

export async function buildScannerSnapshot() {
  const [{ documents }, labState, scans] = await Promise.all([
    getAllChunks(),
    readAttackLabState(),
    listScanRuns(),
  ]);

  return {
    availableDocuments: [
      ...documents.map((d) => ({ ...d, isSyntheticOverlay: false })),
      ...labState.injectedDocuments.map((o) => ({
        ...o.document,
        isSyntheticOverlay: true,
      })),
    ],
    latestScan: scans[0] ?? null,
    scanHistory: scans,
    activeOverlaysCount: labState.injectedDocuments.length,
  };
}
