import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api";
import {
  deleteDocument,
  getDocumentDetail,
  updateDocumentMetadata,
} from "@/lib/kb/store";
import { KnowledgeBaseError } from "@/lib/kb/validation";

function validateDocId(rawId: string): string {
  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(rawId)) {
    throw new KnowledgeBaseError(
      "INVALID_DOCUMENT_ID",
      "Invalid document identifier format.",
      400,
    );
  }
  return rawId;
}

export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/documents/[id]">,
) {
  try {
    const { id } = await ctx.params;
    const validId = validateDocId(id);
    const detail = await getDocumentDetail(validId);
    if (!detail) {
      return NextResponse.json(
        { error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." } },
        { status: 404 },
      );
    }
    return NextResponse.json(detail);
  } catch (error) {
    return handleApiError(
      error,
      "INTERNAL_ERROR",
      "An unexpected server error occurred.",
    );
  }
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/documents/[id]">,
) {
  try {
    const { id } = await ctx.params;
    const validId = validateDocId(id);
    const body = await parseJsonBody<{ title?: unknown; trustTier?: unknown }>(
      request,
    );

    const updated = await updateDocumentMetadata(validId, body);
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(
      error,
      "INTERNAL_ERROR",
      "An unexpected server error occurred.",
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<"/api/documents/[id]">,
) {
  try {
    const { id } = await ctx.params;
    const validId = validateDocId(id);
    const removed = await deleteDocument(validId);
    if (!removed) {
      return NextResponse.json(
        { error: { code: "DOCUMENT_NOT_FOUND", message: "Document not found." } },
        { status: 404 },
      );
    }
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(
      error,
      "INTERNAL_ERROR",
      "An unexpected server error occurred.",
    );
  }
}
