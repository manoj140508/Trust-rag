import { NextResponse, type NextRequest } from "next/server";
import { KnowledgeBaseError } from "@/lib/kb/validation";

export function handleApiError(
  error: unknown,
  fallbackCode: string,
  fallbackMessage: string,
) {
  if (error instanceof KnowledgeBaseError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.statusCode },
    );
  }
  return NextResponse.json(
    { error: { code: fallbackCode, message: fallbackMessage } },
    { status: 500 },
  );
}

export async function parseJsonBody<
  T extends Record<string, unknown> = Record<string, unknown>,
>(request: NextRequest): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new KnowledgeBaseError(
      "INVALID_JSON",
      "Request body must be valid JSON.",
      400,
    );
  }
}
