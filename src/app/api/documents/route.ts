import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api";
import { extractDocumentText } from "@/lib/kb/extractor";
import {
  ingestNormalizedDocument,
  listDocuments,
  loadVerifiedSamplePolicies,
} from "@/lib/kb/store";
import {
  inferDocumentFileType,
  isValidTrustTier,
  KnowledgeBaseError,
  MAX_TEXT_CHARS,
  sanitizeFilename,
  validateFileBufferSize,
} from "@/lib/kb/validation";
import type { TrustTier } from "@/lib/types";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const trustTier = searchParams.get("trustTier");
    const query = searchParams.get("q");

    const data = await listDocuments({ trustTier, query });
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(
      error,
      "INTERNAL_ERROR",
      "An unexpected server error occurred while processing the document.",
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const fileEntry = formData.get("file");

      if (!(fileEntry instanceof File)) {
        throw new KnowledgeBaseError(
          "MISSING_FILE",
          "Please attach a .pdf, .txt, or .md file to upload.",
          400,
        );
      }

      const rawTrustTier = formData.get("trustTier");
      const trustTier: TrustTier = isValidTrustTier(rawTrustTier)
        ? rawTrustTier
        : "external_untrusted";

      const sourceName = sanitizeFilename(fileEntry.name || "uploaded_document.txt");
      validateFileBufferSize(fileEntry.size, sourceName);

      const fileType = inferDocumentFileType(sourceName, fileEntry.type);
      const buffer = new Uint8Array(await fileEntry.arrayBuffer());
      validateFileBufferSize(buffer.byteLength, sourceName);

      const extracted = await extractDocumentText({
        bytes: buffer,
        fileType,
        sourceName,
      });

      const rawTitle = formData.get("title");
      const detail = await ingestNormalizedDocument({
        title: typeof rawTitle === "string" ? rawTitle : undefined,
        sourceName,
        fileType,
        trustTier,
        normalizedText: extracted.normalizedText,
        extractionMethod: extracted.extractionMethod,
        pageCount: extracted.pageCount,
      });

      return NextResponse.json(detail, { status: 201 });
    }

    if (contentType.includes("application/json")) {
      const body = await parseJsonBody(request);

      if (body.action === "load_samples") {
        const result = await loadVerifiedSamplePolicies();
        return NextResponse.json(result, { status: 201 });
      }

      const rawText = typeof body.text === "string" ? body.text : "";
      if (rawText.length > MAX_TEXT_CHARS) {
        throw new KnowledgeBaseError(
          "TEXT_TOO_LARGE",
          `Pasted text exceeds the ${MAX_TEXT_CHARS.toLocaleString()} character limit.`,
          413,
        );
      }

      const rawSource =
        typeof body.sourceName === "string" && body.sourceName.trim()
          ? body.sourceName.trim()
          : "manual_policy_note.txt";
      const sourceName = sanitizeFilename(rawSource);
      const fileType = sourceName.toLowerCase().endsWith(".md") ? "md" : "txt";

      const trustTier: TrustTier = isValidTrustTier(body.trustTier)
        ? body.trustTier
        : "external_untrusted";

      const detail = await ingestNormalizedDocument({
        title: typeof body.title === "string" ? body.title : undefined,
        sourceName,
        fileType,
        trustTier,
        normalizedText: rawText,
        extractionMethod: "utf8_text",
      });

      return NextResponse.json(detail, { status: 201 });
    }

    throw new KnowledgeBaseError(
      "UNSUPPORTED_CONTENT_TYPE",
      "Expected multipart/form-data file upload or application/json payload.",
      415,
    );
  } catch (error) {
    return handleApiError(
      error,
      "INTERNAL_ERROR",
      "An unexpected server error occurred while processing the document.",
    );
  }
}
