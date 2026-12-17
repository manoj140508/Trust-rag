import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api";
import { readAttackLabState } from "@/lib/attacks/store";
import { listDocuments } from "@/lib/kb/store";
import { detectConfiguredProvider } from "@/lib/rag/generator";
import { runRagQuery } from "@/lib/rag/pipeline";
import type { DefenceConfig } from "@/lib/types";

export async function GET() {
  try {
    const [{ summary }, labState] = await Promise.all([
      listDocuments(),
      readAttackLabState(),
    ]);
    return NextResponse.json({
      totalDocuments: summary.totalDocuments,
      totalChunks: summary.totalChunks,
      activeOverlayCount: labState.injectedDocuments.length,
      configuredProvider: detectConfiguredProvider(),
    });
  } catch (error) {
    return handleApiError(
      error,
      "ASK_PIPELINE_ERROR",
      "An unexpected error occurred while answering the question.",
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody<{
      question?: unknown;
      topK?: unknown;
      defenceConfig?: Partial<DefenceConfig> | null;
      includeAttackOverlays?: unknown;
    }>(request);

    const result = await runRagQuery({
      question: body.question,
      topK: body.topK,
      defenceConfig: body.defenceConfig,
      includeAttackOverlays:
        typeof body.includeAttackOverlays === "boolean"
          ? body.includeAttackOverlays
          : true,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(
      error,
      "ASK_PIPELINE_ERROR",
      "An unexpected error occurred while answering the question.",
    );
  }
}
