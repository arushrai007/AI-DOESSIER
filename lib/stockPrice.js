// lib/stockPrice.js
//
// Fetches one clean number: the current price for a ticker symbol.
// This is deliberately a separate, narrow tool from search.js - Tavily
// gives us text snippets about a company, this gives us an actual number
// we can do arithmetic on. Don't try to make one tool do both jobs.

const QUOTE_URL = "https://www.alphavantage.co/query";

/**
 * Returns the current price for a ticker, or null if it can't be found.
 * Tickers need an exchange suffix for non-US stocks, e.g. "INFY.BSE" for
 * Infosys on the BSE, "RELIANCE.BSE" for Reliance. US stocks need no suffix
 * (e.g. "TSLA", "AAPL").
 */
export async function getCurrentPrice(ticker) {
  const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
  if (!apiKey) {
    throw new Error(
      "ALPHA_VANTAGE_API_KEY is missing. Add it to .env.local."
    );
  }

  const url = `${QUOTE_URL}?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(
    ticker
  )}&apikey=${apiKey}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Alpha Vantage request failed (${res.status})`);
  }

  const data = await res.json();
  const quote = data["Global Quote"];
  const priceStr = quote?.["05. price"];

  if (!priceStr) {
    // Common causes: bad ticker symbol, or free-tier rate limit (25/day) hit
    return null;
  }

  return parseFloat(priceStr);
}
