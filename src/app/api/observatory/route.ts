import { NextResponse } from "next/server";
import { buildObservatorySnapshot } from "@/lib/observatory/snapshot";

export async function GET() {
  try {
    const snapshot = await buildObservatorySnapshot();
    return NextResponse.json(snapshot);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "OBSERVATORY_ERROR",
          message: "Unable to aggregate Live RAG Security Observatory data.",
        },
      },
      { status: 500 },
    );
  }
}
