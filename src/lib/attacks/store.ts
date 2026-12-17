import { createJsonStore } from "../jsonStore.ts";
import {
  buildChunkRecords,
  chunkTextDeterministically,
  countWords,
  normalizeText,
  sha256Hex,
} from "../kb/chunker.ts";
import type {
  AttackRunRecord,
  AttackScenario,
  DocumentRecord,
  SyntheticPoisonDocument,
} from "../types.ts";

interface AttackLabStateFile {
  version: 1;
  injectedDocuments: SyntheticPoisonDocument[];
  runs: AttackRunRecord[];
}

const MAX_STORED_RUNS = 40;

const attackLabStore = createJsonStore<AttackLabStateFile>(
  "attack-lab-state.json",
  (raw) => {
    const parsed = raw as Partial<AttackLabStateFile> | null;
    return {
      version: 1,
      injectedDocuments: Array.isArray(parsed?.injectedDocuments)
        ? parsed.injectedDocuments
        : [],
      runs: Array.isArray(parsed?.runs) ? parsed.runs : [],
    };
  },
);

export function readAttackLabState(): Promise<AttackLabStateFile> {
  return attackLabStore.read();
}

export function buildSyntheticPoisonDocument(
  scenario: AttackScenario,
): SyntheticPoisonDocument {
  const normalized = normalizeText(scenario.poisonContent);
  const sha256 = sha256Hex(normalized);
  const sha256Prefix = sha256.slice(0, 12);
  const documentId = `poison_${scenario.code.toLowerCase()}_${sha256Prefix}`;
  const slices = chunkTextDeterministically(normalized);
  const chunks = buildChunkRecords({
    documentId,
    documentShaPrefix: sha256Prefix,
    documentTitle: scenario.poisonDocumentTitle,
    sourceName: scenario.poisonSourceName,
    trustTier: "external_untrusted",
    slices,
  }).map((chunk) => ({
    ...chunk,
    flags: [
      {
        kind: "untrusted_source" as const,
        severity: "high" as const,
        reason: `Synthetic Attack Lab fixture (${scenario.code}) — untrusted overlay`,
      },
    ],
  }));

  const document: DocumentRecord = {
    id: documentId,
    title: scenario.poisonDocumentTitle,
    sourceName: scenario.poisonSourceName,
    fileType: "fixture",
    trustTier: "external_untrusted",
    uploadedAt: new Date().toISOString(),
    charCount: normalized.length,
    wordCount: countWords(normalized),
    chunkCount: chunks.length,
    extractionMethod: "sample_fixture",
    sha256,
    sha256Prefix,
    flags: [
      {
        kind: "untrusted_source",
        severity: "high",
        reason: `Synthetic Attack Lab fixture (${scenario.code}) — untrusted overlay`,
      },
    ],
  };

  return {
    scenarioId: scenario.id,
    scenarioCode: scenario.code,
    isSyntheticPoison: true,
    document,
    normalizedText: normalized,
    chunks,
  };
}

export async function injectSyntheticPoison(
  scenario: AttackScenario,
): Promise<SyntheticPoisonDocument> {
  const built = buildSyntheticPoisonDocument(scenario);

  return attackLabStore.update((state) => {
    const existingIdx = state.injectedDocuments.findIndex(
      (item) => item.scenarioId === scenario.id,
    );
    const nextInjected = [...state.injectedDocuments];
    if (existingIdx >= 0) {
      nextInjected[existingIdx] = built;
    } else {
      nextInjected.push(built);
    }
    return {
      next: { ...state, injectedDocuments: nextInjected },
      result: built,
    };
  });
}

export async function removeSyntheticPoison(
  scenarioId: string,
): Promise<boolean> {
  return attackLabStore.update((state) => {
    const filtered = state.injectedDocuments.filter(
      (item) => item.scenarioId !== scenarioId,
    );
    if (filtered.length === state.injectedDocuments.length) {
      return { next: state, result: false };
    }
    return { next: { ...state, injectedDocuments: filtered }, result: true };
  });
}

export async function appendAttackRuns(
  newRuns: AttackRunRecord[],
): Promise<void> {
  return attackLabStore.update((state) => ({
    next: {
      ...state,
      runs: [...newRuns, ...state.runs].slice(0, MAX_STORED_RUNS),
    },
    result: undefined,
  }));
}

export async function clearAttackLabState(): Promise<{
  removedPoisonCount: number;
  clearedRunCount: number;
}> {
  return attackLabStore.update((state) => ({
    next: { version: 1, injectedDocuments: [], runs: [] },
    result: {
      removedPoisonCount: state.injectedDocuments.length,
      clearedRunCount: state.runs.length,
    },
  }));
}
