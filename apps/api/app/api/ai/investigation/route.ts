
import { NextResponse } from "next/server";
import { runInvestigation } from "@/lib/agents/investigation.graph";

/** Runs the investigation graph for the supplied customer message. */
export async function POST(request: Request) {
  try {
    const body = await request.json();

    const result = await runInvestigation({
      customerId: body.customerId,
      message: body.message,
      transactionReference: body.transactionReference,
    });

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Investigation graph error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Investigation graph failed",
      },
      { status: 500 }
    );
  }
}
