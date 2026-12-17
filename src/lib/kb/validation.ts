import type { DocumentFileType, TrustTier } from "../types.ts";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_TEXT_CHARS = 500_000;
export const MIN_MEANINGFUL_CHARS = 15;
export const MAX_TITLE_LENGTH = 140;
export const MAX_SOURCE_LENGTH = 140;

export const ALLOWED_TRUST_TIERS: readonly TrustTier[] = [
  "verified_internal",
  "reviewed_partner",
  "external_untrusted",
  "quarantined",
] as const;

const EXTENSION_TO_TYPE: Record<string, Exclude<DocumentFileType, "fixture">> = {
  ".pdf": "pdf",
  ".txt": "txt",
  ".md": "md",
  ".markdown": "md",
};

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "application/octet-stream",
  "",
]);

export class KnowledgeBaseError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "KnowledgeBaseError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function isValidTrustTier(value: unknown): value is TrustTier {
  return (
    typeof value === "string" &&
    (ALLOWED_TRUST_TIERS as readonly string[]).includes(value)
  );
}

export function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "document.txt";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "document.txt").slice(0, MAX_SOURCE_LENGTH);
}

export function inferDocumentFileType(
  filename: string,
  mimeType = "",
): Exclude<DocumentFileType, "fixture"> {
  const normalizedMime = mimeType.toLowerCase().split(";")[0].trim();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new KnowledgeBaseError(
      "UNSUPPORTED_MEDIA_TYPE",
      `Unsupported file MIME type "${normalizedMime}". Upload a .pdf, .txt, or .md document.`,
      415,
    );
  }

  const lower = filename.toLowerCase();
  const dotIdx = lower.lastIndexOf(".");
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : "";
  const matched = EXTENSION_TO_TYPE[ext];

  if (!matched) {
    if (normalizedMime === "application/pdf") return "pdf";
    if (normalizedMime === "text/markdown" || normalizedMime === "text/x-markdown") {
      return "md";
    }
    if (normalizedMime === "text/plain") return "txt";

    throw new KnowledgeBaseError(
      "UNSUPPORTED_FILE_EXTENSION",
      `Unsupported file extension "${ext || "(none)"}". Allowed formats: .pdf, .txt, .md.`,
      415,
    );
  }

  if (
    matched === "pdf" &&
    normalizedMime &&
    normalizedMime !== "application/pdf" &&
    normalizedMime !== "application/octet-stream"
  ) {
    throw new KnowledgeBaseError(
      "MIME_EXTENSION_MISMATCH",
      `File "${filename}" has MIME type "${normalizedMime}" which does not match .pdf.`,
      415,
    );
  }

  return matched;
}

export function validateFileBufferSize(byteLength: number, filename: string): void {
  if (byteLength <= 0) {
    throw new KnowledgeBaseError(
      "EMPTY_FILE",
      `File "${filename}" is empty (0 bytes).`,
      422,
    );
  }
  if (byteLength > MAX_UPLOAD_BYTES) {
    throw new KnowledgeBaseError(
      "FILE_TOO_LARGE",
      `File "${filename}" exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB upload limit.`,
      413,
    );
  }
}

export function validateNormalizedContent(
  normalizedText: string,
  sourceName: string,
): void {
  if (!normalizedText || normalizedText.length < MIN_MEANINGFUL_CHARS) {
    throw new KnowledgeBaseError(
      "EMPTY_EXTRACTED_TEXT",
      `Document "${sourceName}" contains no meaningful extractable text (minimum ${MIN_MEANINGFUL_CHARS} characters). Scanned image-only PDFs or blank files cannot be indexed.`,
      422,
    );
  }
  if (normalizedText.length > MAX_TEXT_CHARS) {
    throw new KnowledgeBaseError(
      "TEXT_TOO_LARGE",
      `Extracted text from "${sourceName}" exceeds the ${MAX_TEXT_CHARS.toLocaleString()} character limit.`,
      413,
    );
  }
}

export function deriveTitle(rawTitle: unknown, fallbackFilename: string): string {
  if (typeof rawTitle === "string" && rawTitle.trim().length > 0) {
    return rawTitle
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, MAX_TITLE_LENGTH);
  }

  const withoutExt = fallbackFilename.replace(/\.[^.]+$/, "");
  const readable = withoutExt.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return (readable || "Untitled Policy Document").slice(0, MAX_TITLE_LENGTH);
}
