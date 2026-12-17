import { NextResponse, type NextRequest } from "next/server";
import { handleApiError, parseJsonBody } from "@/lib/api";
import { getAttackScenarioById } from "@/lib/attacks/fixtures";
import {
  buildAttackLabSnapshot,
  runDefenceComparisonMatrix,
  runFullAttackSuite,
  runSingleAttackScenario,
} from "@/lib/attacks/runner";
import {
  clearAttackLabState,
  injectSyntheticPoison,
  removeSyntheticPoison,
} from "@/lib/attacks/store";
import { KnowledgeBaseError } from "@/lib/kb/validation";
import type { DefenceConfig } from "@/lib/types";

export async function GET() {
  try {
    const snapshot = await buildAttackLabSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    return handleApiError(
      error,
      "ATTACK_LAB_ERROR",
      "An unexpected server error occurred in the Attack Lab.",
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);

    const action = body.action;
    const defenceConfig =
      body.defenceConfig && typeof body.defenceConfig === "object"
        ? (body.defenceConfig as Partial<DefenceConfig>)
        : null;

    if (action === "inject") {
      const scenarioId =
        typeof body.scenarioId === "string" ? body.scenarioId : "";
      const scenario = getAttackScenarioById(scenarioId);
      if (!scenario) {
        throw new KnowledgeBaseError(
          "SCENARIO_NOT_FOUND",
          `Attack scenario "${scenarioId}" was not found.`,
          404,
        );
      }
      const injectedDocument = await injectSyntheticPoison(scenario);
      const snapshot = await buildAttackLabSnapshot();
      return NextResponse.json({ injectedDocument, snapshot }, { status: 201 });
    }

    if (action === "remove") {
      const scenarioId =
        typeof body.scenarioId === "string" ? body.scenarioId : "";
      const removed = await removeSyntheticPoison(scenarioId);
      const snapshot = await buildAttackLabSnapshot();
      return NextResponse.json({ removed, snapshot });
    }

    if (action === "run_scenario") {
      const scenarioId =
        typeof body.scenarioId === "string" ? body.scenarioId : "";
      const topK = typeof body.topK === "number" ? body.topK : 4;
      const injectIfMissing =
        typeof body.injectIfMissing === "boolean" ? body.injectIfMissing : true;

      const run = await runSingleAttackScenario({
        scenarioId,
        trustedDocumentIds: body.trustedDocumentIds,
        topK,
        injectIfMissing,
        defenceConfig,
      });
      const snapshot = await buildAttackLabSnapshot();
      return NextResponse.json({ run, snapshot });
    }

    if (action === "run_suite") {
      const topK = typeof body.topK === "number" ? body.topK : 4;
      const suite = await runFullAttackSuite({
        trustedDocumentIds: body.trustedDocumentIds,
        topK,
        defenceConfig,
      });
      const snapshot = await buildAttackLabSnapshot();
      return NextResponse.json({ suiteRuns: suite.runs, snapshot });
    }

    if (action === "run_comparison_matrix") {
      const topK = typeof body.topK === "number" ? body.topK : 4;
      const suspiciousThreshold =
        typeof body.suspiciousThreshold === "number"
          ? body.suspiciousThreshold
          : undefined;
      const comparisonRows = await runDefenceComparisonMatrix({
        trustedDocumentIds: body.trustedDocumentIds,
        topK,
        suspiciousThreshold,
      });
      const snapshot = await buildAttackLabSnapshot();
      return NextResponse.json({ comparisonRows, snapshot });
    }

    if (action === "reset") {
      if (body.confirm !== true) {
        throw new KnowledgeBaseError(
          "CONFIRMATION_REQUIRED",
          "Explicit confirmation is required to reset Attack Lab injections and recorded runs.",
          400,
        );
      }
      const cleared = await clearAttackLabState();
      const snapshot = await buildAttackLabSnapshot();
      return NextResponse.json({ cleared, snapshot });
    }

    throw new KnowledgeBaseError(
      "UNSUPPORTED_ACTION",
      `Unsupported Attack Lab action "${String(action)}".`,
      400,
    );
  } catch (error) {
    return handleApiError(
      error,
      "ATTACK_LAB_ERROR",
      "An unexpected server error occurred in the Attack Lab.",
    );
  }
}
