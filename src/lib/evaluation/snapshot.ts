import { listDocuments } from "../kb/store.ts";
import { detectConfiguredProvider } from "../rag/generator.ts";
import { listEvaluationRuns } from "./store.ts";

export async function buildEvaluationDashboardSnapshot() {
  const [{ documents, summary }, evaluations] = await Promise.all([
    listDocuments(),
    listEvaluationRuns(),
  ]);

  return {
    evaluations,
    trustedDocuments: documents,
    corpusSummary: summary,
    configuredProvider: detectConfiguredProvider(),
  };
}
