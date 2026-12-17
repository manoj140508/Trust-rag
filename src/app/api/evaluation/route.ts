import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api";
import { buildEvaluationDashboardSnapshot } from "@/lib/evaluation/snapshot";
import {
  clearEvaluationHistory,
  executeAndPersistEvaluation,
} from "@/lib/evaluation/store";
import { KnowledgeBaseError } from "@/lib/kb/validation";

export async function GET() {
  try {
    const snapshot = await buildEvaluationDashboardSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(
      error,
      "EVALUATION_ERROR",
      "An unexpected error occurred in the Evaluation Engine.",
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);

    if (body.action === "run_evaluation") {
      const evaluation = await executeAndPersistEvaluation({
        trustedDocumentIds: body.trustedDocumentIds,
        topK: typeof body.topK === "number" ? body.topK : 4,
        suspiciousThreshold:
          typeof body.suspiciousThreshold === "number"
            ? body.suspiciousThreshold
            : 0.45,
      });
      const snapshot = await buildEvaluationDashboardSnapshot();
      return NextResponse.json({ evaluation, snapshot }, { status: 201 });
    }

    if (body.action === "clear_history") {
      if (body.confirm !== true) {
        throw new KnowledgeBaseError(
          "CONFIRMATION_REQUIRED",
          "Explicit confirmation is required to clear saved evaluation runs.",
          400,
        );
      }
      const clearedCount = await clearEvaluationHistory();
      const snapshot = await buildEvaluationDashboardSnapshot();
      return NextResponse.json({ clearedCount, snapshot });
    }

    throw new KnowledgeBaseError(
      "UNSUPPORTED_ACTION",
      `Unsupported evaluation action "${String(body.action)}".`,
      400,
    );
  } catch (error) {
    return handleApiError(
      error,
      "EVALUATION_ERROR",
      "An unexpected error occurred in the Evaluation Engine.",
    );
  }
}
