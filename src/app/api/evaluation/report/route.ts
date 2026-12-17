import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api";
import { renderSecurityReportPdf } from "@/lib/evaluation/pdf";
import {
  buildSecurityReportData,
  renderSecurityReportMarkdown,
  type ReportFormat,
} from "@/lib/evaluation/report";
import { getEvaluationRunById } from "@/lib/evaluation/store";
import { KnowledgeBaseError } from "@/lib/kb/validation";
import { listScanRuns } from "@/lib/scanner/store";

function parseFormat(raw: unknown): ReportFormat {
  if (raw === "markdown" || raw === "json" || raw === "pdf") {
    return raw;
  }
  throw new KnowledgeBaseError(
    "INVALID_REPORT_FORMAT",
    `Unsupported report format "${String(raw)}". Allowed formats: "markdown", "json", "pdf".`,
    400,
  );
}

function sanitizeReportId(raw: unknown): string {
  if (typeof raw !== "string" || !/^[a-zA-Z0-9_-]{4,64}$/.test(raw.trim())) {
    throw new KnowledgeBaseError(
      "INVALID_EVALUATION_ID",
      "A valid evaluationId is required to export a security report.",
      400,
    );
  }
  return raw.trim();
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const evaluationId = sanitizeReportId(searchParams.get("evaluationId"));
    const format = parseFormat(searchParams.get("format") ?? "markdown");

    const [evaluation, scanRuns] = await Promise.all([
      getEvaluationRunById(evaluationId),
      listScanRuns(),
    ]);
    if (!evaluation) {
      throw new KnowledgeBaseError(
        "EVALUATION_NOT_FOUND",
        `Evaluation run "${evaluationId}" was not found.`,
        404,
      );
    }
    const latestScan = scanRuns[0] ?? null;

    if (format === "pdf") {
      const pdfBytes = renderSecurityReportPdf(evaluation, latestScan);
      return new NextResponse(new Uint8Array(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="trustrag-report-${evaluationId}.pdf"`,
        },
      });
    }

    if (format === "markdown") {
      const markdown = renderSecurityReportMarkdown(evaluation, latestScan);
      return new NextResponse(markdown, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="trustrag-report-${evaluationId}.md"`,
        },
      });
    }

    const reportJson = buildSecurityReportData(evaluation, latestScan);
    return new NextResponse(JSON.stringify(reportJson, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="trustrag-report-${evaluationId}.json"`,
      },
    });
  } catch (error) {
    return handleApiError(
      error,
      "REPORT_EXPORT_ERROR",
      "Failed to generate security evaluation report.",
    );
  }
}
