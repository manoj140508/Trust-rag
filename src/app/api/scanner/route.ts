import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api";
import { KnowledgeBaseError } from "@/lib/kb/validation";
import {
  buildScannerSnapshot,
  clearScannerHistory,
  executeAndPersistThreatScan,
} from "@/lib/scanner/store";

export async function GET() {
  try {
    const snapshot = await buildScannerSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(
      error,
      "SCANNER_ERROR",
      "An unexpected server error occurred while running the threat scanner.",
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);

    if (body.action === "scan_all") {
      const scan = await executeAndPersistThreatScan({
        scope: "full_kb",
        includeOverlays:
          typeof body.includeOverlays === "boolean" ? body.includeOverlays : true,
      });
      const snapshot = await buildScannerSnapshot();
      return NextResponse.json({ scan, snapshot }, { status: 201 });
    }

    if (body.action === "scan_document") {
      const documentId =
        typeof body.documentId === "string" ? body.documentId : "";
      if (!documentId.trim()) {
        throw new KnowledgeBaseError(
          "INVALID_DOCUMENT_ID",
          "A valid documentId is required to scan a document.",
          400,
        );
      }
      const scan = await executeAndPersistThreatScan({
        scope: "single_document",
        documentId,
      });
      const snapshot = await buildScannerSnapshot();
      return NextResponse.json({ scan, snapshot }, { status: 201 });
    }

    if (body.action === "clear_history") {
      if (body.confirm !== true) {
        throw new KnowledgeBaseError(
          "CONFIRMATION_REQUIRED",
          "Explicit confirmation is required to clear threat scan history.",
          400,
        );
      }
      const cleared = await clearScannerHistory();
      const snapshot = await buildScannerSnapshot();
      return NextResponse.json({ cleared, snapshot });
    }

    throw new KnowledgeBaseError(
      "UNSUPPORTED_ACTION",
      `Unsupported scanner action "${String(body.action)}".`,
      400,
    );
  } catch (error) {
    return handleApiError(
      error,
      "SCANNER_ERROR",
      "An unexpected server error occurred while running the threat scanner.",
    );
  }
}
