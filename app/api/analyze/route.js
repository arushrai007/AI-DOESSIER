// app/api/analyze/route.js
//
// A single POST endpoint: { companyName, ticker? } in -> full agent trace out.
// Kept deliberately simple (no streaming) for v1 - see README "What I'd
// improve" for why streaming per-node updates would be the natural next step.
//
// If a ticker is provided, we also record the verdict + current price to
// Redis, so /api/track-record can later check whether the agent was right.
// Recording is wrapped in its own try/catch - a failed recording should
// never break the actual analysis the user is waiting for.

import { runInvestmentAgent } from "@/lib/graph";
import { getCurrentPrice } from "@/lib/stockPrice";
import { saveVerdict } from "@/lib/store";

export async function POST(request) {
  let companyName, ticker;
  try {
    const body = await request.json();
    companyName = body.companyName?.trim();
    ticker = body.ticker?.trim() || null;
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!companyName) {
    return Response.json(
      { error: "companyName is required" },
      { status: 400 }
    );
  }

  let result;
  try {
    result = await runInvestmentAgent(companyName);
  } catch (err) {
    console.error("Agent run failed:", err);
    return Response.json(
      {
        error:
          err.message ||
          "Something went wrong while analyzing this company. Check your API keys and try again.",
      },
      { status: 500 }
    );
  }

  if (ticker) {
    try {
      const priceAtVerdict = await getCurrentPrice(ticker);
      if (priceAtVerdict !== null) {
        await saveVerdict({
          companyName,
          ticker,
          decision: result.final.decision,
          confidence: result.final.confidence,
          priceAtVerdict,
          checked: false, // becomes true once /api/track-record evaluates it
        });
      }
    } catch (err) {
      // Don't let a tracking failure ruin the user's actual result
      console.error("Failed to record verdict for tracking:", err.message);
    }
  }

  return Response.json(result);
}

