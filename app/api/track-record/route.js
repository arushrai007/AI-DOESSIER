// app/api/track-record/route.js
//
// GET endpoint that does the actual "was the agent right?" check.
//
// Logic: any verdict at least MIN_AGE_DAYS old that hasn't been checked yet
// gets its current price looked up. We compare that to the price at the
// time of the verdict and label the outcome. Verdicts younger than
// MIN_AGE_DAYS are returned as-is, unchecked - judging a call after 1 day
// is mostly noise, not signal.
//
// IMPORTANT SIMPLIFICATION (documented honestly, see README): an INVEST
// verdict is "correct" if the price went up, "wrong" if it went down.
// A PASS verdict is "correct" if the price went down or stayed flat
// (we successfully avoided a loser), "wrong" if it rose a lot (we missed
// a winner). This is a simplification - PASS isn't really a prediction of
// decline, it's a decision not to act - but it gives a clear, honest signal
// rather than no signal at all.

import { getAllVerdicts, saveAllVerdicts } from "@/lib/store";
import { getCurrentPrice } from "@/lib/stockPrice";

const MIN_AGE_DAYS = 7;
const FLAT_BAND_PERCENT = 2; // moves smaller than this count as "flat", not a clear win/loss

function daysSince(isoString) {
  const ms = Date.now() - new Date(isoString).getTime();
  return ms / (1000 * 60 * 60 * 24);
}

function judgeOutcome(decision, percentChange) {
  if (Math.abs(percentChange) < FLAT_BAND_PERCENT) return "flat";
  if (decision === "INVEST") return percentChange > 0 ? "correct" : "wrong";
  // decision === "PASS"
  return percentChange < 0 ? "correct" : "wrong";
}

export async function GET() {
  let verdicts;
  try {
    verdicts = await getAllVerdicts();
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }

  let anyUpdated = false;

  for (const v of verdicts) {
    if (v.checked) continue;
    if (daysSince(v.createdAt) < MIN_AGE_DAYS) continue;

    try {
      const currentPrice = await getCurrentPrice(v.ticker);
      if (currentPrice === null) continue; // bad ticker or rate-limited; leave unchecked, try again later

      const percentChange =
        ((currentPrice - v.priceAtVerdict) / v.priceAtVerdict) * 100;

      v.checked = true;
      v.checkedAt = new Date().toISOString();
      v.priceAtCheck = currentPrice;
      v.percentChange = Math.round(percentChange * 100) / 100;
      v.outcome = judgeOutcome(v.decision, percentChange);
      anyUpdated = true;
    } catch (err) {
      // Likely an Alpha Vantage rate limit (25 req/day on free tier) -
      // leave this one unchecked, it'll be retried on a future call.
      console.error(`Could not check verdict for ${v.companyName}:`, err.message);
    }
  }

  if (anyUpdated) {
    try {
      await saveAllVerdicts(verdicts);
    } catch (err) {
      console.error("Failed to persist updated verdicts:", err.message);
    }
  }

  const checkedCount = verdicts.filter((v) => v.checked).length;
  const correctCount = verdicts.filter((v) => v.outcome === "correct").length;

  return Response.json({
    verdicts,
    summary: {
      total: verdicts.length,
      checked: checkedCount,
      correct: correctCount,
      accuracy: checkedCount > 0 ? Math.round((correctCount / checkedCount) * 100) : null,
    },
  });
}
