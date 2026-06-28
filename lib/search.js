// lib/search.js
//
// A thin wrapper around the Tavily Search API.
// Tavily is built specifically for LLM agents: instead of raw HTML, it returns
// clean, already-summarized snippets with source URLs - exactly what we want
// to feed into an LLM's context window.
//
// Why not a generic Google/Bing API? Tavily's results are pre-cleaned for LLM
// consumption (no ads, nav bars, cookie banners) which means fewer tokens
// wasted and less hallucination risk from messy HTML.

const TAVILY_URL = "https://api.tavily.com/search";

/**
 * Runs a single Tavily search query.
 * @param {string} query - natural language search query
 * @param {number} maxResults - how many results to return (default 5)
 * @returns {Promise<{title: string, url: string, content: string}[]>}
 */
export async function tavilySearch(query, maxResults = 5) {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new Error(
      "TAVILY_API_KEY is missing. Add it to .env.local (see .env.local.example)."
    );
  }

  const response = await fetch(TAVILY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "advanced",
      max_results: maxResults,
      include_answer: false,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Tavily search failed (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return (data.results || []).map((r) => ({
    title: r.title,
    url: r.url,
    // Truncate each snippet. This research block gets pasted into THREE
    // separate LLM prompts (draft, red-team, revise) within seconds of each
    // other - untruncated Tavily snippets can run 1000+ characters each,
    // and with up to ~16 results that adds up fast against a per-minute
    // token limit (Groq's free tier is 12,000 tokens/min). Capping length
    // here keeps the same useful signal at a fraction of the token cost.
    content: r.content?.slice(0, 500) || "",
  }));
}

/**
 * Runs the small fixed set of research queries we use for every company.
 * Returns one flat list of {title, url, content} results, deduplicated by URL.
 *
 * We deliberately use multiple narrow queries instead of one broad query
 * ("tell me about Company X") because narrow queries return more relevant,
 * higher-signal snippets - a broad query tends to surface generic Wikipedia-
 * style content rather than the recent, decision-relevant info we need.
 */
export async function researchCompany(companyName) {
  const queries = [
    `${companyName} latest financial results revenue profit`,
    `${companyName} news 2026`,
    `${companyName} competitors market position`,
    `${companyName} risks controversy lawsuit regulatory`,
  ];

  const resultsPerQuery = await Promise.all(
    queries.map((q) => tavilySearch(q, 3).catch((err) => {
      // If one query fails (rate limit, etc.) don't kill the whole research
      // step - just return no results for that query.
      console.error(`Search failed for "${q}":`, err.message);
      return [];
    }))
  );

  const seen = new Set();
  const merged = [];
  for (const list of resultsPerQuery) {
    for (const item of list) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        merged.push(item);
      }
    }
  }
  // Cap the total even after dedup - 4 queries x 3 results could still be
  // up to 12 snippets, which is more than the agent needs and more tokens
  // than the free-tier rate limit comfortably allows across 3 LLM calls.
  return merged.slice(0, 10);
}
