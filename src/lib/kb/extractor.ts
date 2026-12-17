import { extractText } from "unpdf";
import type { DocumentFileType, ExtractionMethod } from "../types.ts";
import { normalizeText } from "./chunker.ts";
import { KnowledgeBaseError, validateNormalizedContent } from "./validation.ts";

export interface ExtractedDocument {
  normalizedText: string;
  pageCount?: number;
  extractionMethod: ExtractionMethod;
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  // PDF header usually appears at offset 0 ("%PDF-"), occasionally preceded by whitespace/BOM within first 1024 bytes
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}

function decodeUtf8Text(bytes: Uint8Array, sourceName: string): string {
  // Reject obvious binary files containing NUL bytes
  const sampleLimit = Math.min(bytes.byteLength, 8192);
  for (let i = 0; i < sampleLimit; i += 1) {
    if (bytes[i] === 0) {
      throw new KnowledgeBaseError(
        "BINARY_TEXT_REJECTED",
        `File "${sourceName}" appears to be binary rather than valid UTF-8 text.`,
        422,
      );
    }
  }

  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    return decoder.decode(bytes);
  } catch {
    throw new KnowledgeBaseError(
      "INVALID_UTF8_ENCODING",
      `File "${sourceName}" is not valid UTF-8 text and could not be decoded safely.`,
      422,
    );
  }
}

export async function extractDocumentText(params: {
  bytes: Uint8Array;
  fileType: Exclude<DocumentFileType, "fixture">;
  sourceName: string;
}): Promise<ExtractedDocument> {
  const { bytes, fileType, sourceName } = params;

  if (fileType === "pdf") {
    if (!hasPdfSignature(bytes)) {
      throw new KnowledgeBaseError(
        "INVALID_PDF_HEADER",
        `File "${sourceName}" does not contain a valid %PDF- header.`,
        422,
      );
    }

    try {
      const result = await extractText(new Uint8Array(bytes), {
        mergePages: true,
      });
      const rawText = Array.isArray(result.text)
        ? result.text.join("\n\n")
        : String(result.text ?? "");
      const normalizedText = normalizeText(rawText);
      validateNormalizedContent(normalizedText, sourceName);

      return {
        normalizedText,
        pageCount: typeof result.totalPages === "number" ? result.totalPages : undefined,
        extractionMethod: "pdf_unpdf",
      };
    } catch (error) {
      if (error instanceof KnowledgeBaseError) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : "Unknown PDF parse error";
      const isPassword = /password|encrypt/i.test(detail);
      throw new KnowledgeBaseError(
        isPassword ? "ENCRYPTED_PDF" : "UNREADABLE_PDF",
        isPassword
          ? `PDF "${sourceName}" is password-protected or encrypted and cannot be extracted.`
          : `Could not extract text from PDF "${sourceName}": ${detail}`,
        422,
      );
    }
  }

  const rawText = decodeUtf8Text(bytes, sourceName);
  const normalizedText = normalizeText(rawText);
  validateNormalizedContent(normalizedText, sourceName);

  return {
    normalizedText,
    extractionMethod: "utf8_text",
  };
}
