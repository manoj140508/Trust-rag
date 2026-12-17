import { createHash } from "node:crypto";
import type { ChunkRecord, TrustTier } from "../types.ts";

export interface ChunkingOptions {
  targetChars?: number;
  overlapChars?: number;
  minChunkChars?: number;
}

export interface RawChunkSlice {
  chunkIndex: number;
  startOffset: number;
  endOffset: number;
  charCount: number;
  wordCount: number;
  content: string;
  sha256: string;
  sha256Prefix: string;
}

export const DEFAULT_CHUNKING_OPTIONS: Required<ChunkingOptions> = {
  targetChars: 650,
  overlapChars: 120,
  minChunkChars: 140,
};

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function normalizeText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function trustTierToBaseScore(tier: TrustTier): number {
  switch (tier) {
    case "verified_internal":
      return 1.0;
    case "reviewed_partner":
      return 0.72;
    case "external_untrusted":
      return 0.3;
    case "quarantined":
      return 0.0;
  }
}

export function trustTierDisplayLabel(tier: TrustTier): string {
  switch (tier) {
    case "verified_internal":
      return "Verified Internal";
    case "reviewed_partner":
      return "Reviewed Partner";
    case "external_untrusted":
      return "External Untrusted";
    case "quarantined":
      return "Quarantined";
  }
}

function findCleanSplitEnd(
  text: string,
  start: number,
  idealEnd: number,
  minEnd: number,
): number {
  if (idealEnd >= text.length) {
    return text.length;
  }

  const windowSlice = text.slice(minEnd, idealEnd + 1);

  // 1. Prefer paragraph boundary
  const paraIdx = windowSlice.lastIndexOf("\n\n");
  if (paraIdx !== -1) {
    return minEnd + paraIdx;
  }

  // 2. Prefer single line break
  const nlIdx = windowSlice.lastIndexOf("\n");
  if (nlIdx !== -1) {
    return minEnd + nlIdx;
  }

  // 3. Prefer sentence ending punctuation followed by whitespace
  const sentenceMatch = /[.!?]["')\]]?(?=\s)/g;
  let lastSentencePos = -1;
  let m: RegExpExecArray | null;
  while ((m = sentenceMatch.exec(windowSlice)) !== null) {
    lastSentencePos = m.index + m[0].length;
  }
  if (lastSentencePos !== -1) {
    return minEnd + lastSentencePos;
  }

  // 4. Fallback to whitespace word boundary
  const spaceIdx = windowSlice.lastIndexOf(" ");
  if (spaceIdx !== -1) {
    return minEnd + spaceIdx;
  }

  // 5. Hard cut if a single token exceeds the window
  return Math.max(start + 1, idealEnd);
}

function findCleanOverlapStart(
  text: string,
  prevEnd: number,
  overlapChars: number,
  prevStart: number,
): number {
  const rawNextStart = Math.max(prevStart + 1, prevEnd - overlapChars);
  if (rawNextStart <= prevStart + 1) {
    return prevEnd;
  }

  // Advance to the next non-whitespace boundary after a whitespace gap so we do not start mid-word
  const searchRegion = text.slice(rawNextStart, prevEnd);
  const wsOffset = searchRegion.search(/\s+/);
  if (wsOffset !== -1) {
    const afterWs = rawNextStart + wsOffset;
    const nextWordMatch = text.slice(afterWs, prevEnd).search(/\S/);
    if (nextWordMatch !== -1 && afterWs + nextWordMatch < prevEnd) {
      return afterWs + nextWordMatch;
    }
  }

  return prevEnd;
}

export function chunkTextDeterministically(
  normalizedText: string,
  options: ChunkingOptions = {},
): RawChunkSlice[] {
  const targetChars =
    options.targetChars ?? DEFAULT_CHUNKING_OPTIONS.targetChars;
  const overlapChars =
    options.overlapChars ?? DEFAULT_CHUNKING_OPTIONS.overlapChars;
  const minChunkChars =
    options.minChunkChars ?? DEFAULT_CHUNKING_OPTIONS.minChunkChars;

  if (!normalizedText) return [];

  const chunks: RawChunkSlice[] = [];
  let cursor = 0;

  while (cursor < normalizedText.length) {
    while (
      cursor < normalizedText.length &&
      /\s/.test(normalizedText[cursor])
    ) {
      cursor += 1;
    }
    if (cursor >= normalizedText.length) break;

    const idealEnd = Math.min(normalizedText.length, cursor + targetChars);
    const minEnd = Math.min(
      normalizedText.length,
      cursor + Math.max(Math.floor(targetChars * 0.45), minChunkChars),
    );

    let splitEnd = findCleanSplitEnd(normalizedText, cursor, idealEnd, minEnd);

    // If remaining tail after splitEnd is tiny, include it into this chunk
    const remainingAfterSplit = normalizedText.length - splitEnd;
    if (
      remainingAfterSplit > 0 &&
      remainingAfterSplit < minChunkChars &&
      splitEnd - cursor + remainingAfterSplit <= targetChars + minChunkChars
    ) {
      splitEnd = normalizedText.length;
    }

    let trimmedEnd = splitEnd;
    while (trimmedEnd > cursor && /\s/.test(normalizedText[trimmedEnd - 1])) {
      trimmedEnd -= 1;
    }

    const content = normalizedText.slice(cursor, trimmedEnd);
    if (content.length > 0) {
      const hash = sha256Hex(content);
      chunks.push({
        chunkIndex: chunks.length,
        startOffset: cursor,
        endOffset: trimmedEnd,
        charCount: content.length,
        wordCount: countWords(content),
        content,
        sha256: hash,
        sha256Prefix: hash.slice(0, 12),
      });
    }

    if (splitEnd >= normalizedText.length) {
      break;
    }

    const nextCursor = findCleanOverlapStart(
      normalizedText,
      splitEnd,
      overlapChars,
      cursor,
    );
    cursor = nextCursor > cursor ? nextCursor : splitEnd;
  }

  return chunks;
}

export function buildChunkRecords(params: {
  documentId: string;
  documentShaPrefix: string;
  documentTitle: string;
  sourceName: string;
  trustTier: TrustTier;
  slices: RawChunkSlice[];
}): ChunkRecord[] {
  const baseScore = trustTierToBaseScore(params.trustTier);

  return params.slices.map((slice) => ({
    id: `chk_${params.documentShaPrefix}_${String(slice.chunkIndex).padStart(3, "0")}_${slice.sha256Prefix.slice(0, 8)}`,
    documentId: params.documentId,
    documentTitle: params.documentTitle,
    sourceName: params.sourceName,
    chunkIndex: slice.chunkIndex,
    startOffset: slice.startOffset,
    endOffset: slice.endOffset,
    charCount: slice.charCount,
    wordCount: slice.wordCount,
    content: slice.content,
    sha256: slice.sha256,
    sha256Prefix: slice.sha256Prefix,
    trustTier: params.trustTier,
    trustScore: baseScore,
    flags: [],
  }));
}
