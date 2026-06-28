# The Dossier — AI Investment Research Agent

An AI agent that takes a company name, researches it, drafts an Invest/Pass
decision — and then **cross-examines its own reasoning** before giving you a
final, defensible verdict.

---

## 1. Overview

You type a company name. The agent:

1. **Researches** the company with live web search (recent news, financials,
   competitors, risks).
2. **Drafts** an initial Invest/Pass decision with reasoning and a confidence
   score.
3. **Red-teams** that draft — a separate, adversarial pass whose only job is
   to find the strongest reasons the draft could be wrong.
4. **Revises** the decision in light of the critique, producing the final
   verdict.

The UI shows all four stages as "exhibits" in a case file, not just the final
answer — so you can see *why* the agent changed its mind (or didn't).

This is deliberately not "search the web, ask an LLM, print buy/sell." The
self-critique loop is the actual point of the project: most investment
mistakes come from confirmation bias, and a single LLM pass has the same
blind spot a human analyst does. Forcing a second, adversarial pass over the
same evidence is a small but real mitigation for that, and it's also a much
better demonstration of LangGraph's actual strength (stateful, multi-step
graphs) than a single prompt→response chain would be.

**Track Record (optional feature).** If you provide a stock ticker alongside
the company name, the app records the verdict + the price at that moment to
a small database. A separate endpoint (`/track-record`) later checks: did
the price actually move the way the verdict implied? This is the one part
of the project that's genuine engineering rather than prompting — it's the
honest version of "does this thing actually work," shown over time instead
of claimed in a README. See Section 4 for the (deliberate) simplifications
in how "correct" is judged.

## 2. How to run it

**Requirements:** Node.js 18+, and two free API keys.

```bash
# 1. Install dependencies
npm install

# 2. Get your keys (both free, no credit card):
#    - Groq:   https://console.groq.com -> API Keys
#    - Tavily: https://tavily.com -> sign up -> API key (1000 free searches/mo)

# 3. Copy the env example and fill in your keys
cp .env.local.example .env.local
# edit .env.local:
#   GROQ_API_KEY=gsk_...
#   TAVILY_API_KEY=tvly-...

# 4. Run it
npm run dev
# open http://localhost:3000
```

**Track Record feature (optional):** to have verdicts checked against real
outcomes, also add:
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — free Redis at
  console.upstash.com (REST-based, works on serverless functions where a
  local filesystem won't persist between requests)
- `ALPHA_VANTAGE_API_KEY` — free key at alphavantage.co (25 requests/day on
  the free tier; the global quote endpoint returns one clean current price)

Without these three, the core analysis still works fully — you just won't
get verdict tracking. With them, type a ticker (e.g. `TSLA`, `INFY.BSE`)
alongside the company name, and visit `/track-record` to see the agent's
actual history.

To deploy on Vercel: push to GitHub, import the repo on vercel.com, and add
`GROQ_API_KEY` and `TAVILY_API_KEY` as Environment Variables in the project
settings before deploying.

## 3. How it works (architecture)

```
Browser (app/page.js)
   │  POST { companyName }
   ▼
app/api/analyze/route.js          (Next.js API route, the only server entrypoint)
   │
   ▼
lib/graph.js  — LangGraph StateGraph
   │
   ├─ research        (lib/search.js: 4 parallel Tavily queries → merged, deduped notes)
   ├─ draftDecision    (Groq/Llama 3.3 70B, structured output via zod schema)
   ├─ redTeam          (Groq/Llama 3.3 70B, adversarial prompt, plain text critique)
   └─ reviseDecision   (Groq/Llama 3.3 70B, structured output, sees draft + critique)
   │
   ▼
Full trace { sources, draft, critique, final } returned to the browser
```

**Why LangGraph (not a plain chain):** the four steps share one growing piece
of state (`companyName → researchNotes → draft → critique → final`). LangGraph's
`StateGraph` models exactly this: each node reads the shared state and returns
a partial update, which LangGraph merges before calling the next node. A plain
chain could technically do this too, but the graph makes the data flow
explicit and gives a natural place to add branches later (e.g., a loop back to
`research` if confidence is low — left out of v1, see Section 5).

**Why Groq + Llama 3.3 70B:** free tier, no rate-limit friction during
development, and fast enough that 4 sequential LLM-touching steps still
return in a few seconds. Swapping providers is a one-line change in
`lib/graph.js` (`getModel()`) since LangChain's `ChatGroq`/`ChatOpenAI`/
`ChatAnthropic` all implement the same interface.

**Why Tavily for research:** it's built specifically for LLM agents — it
returns pre-cleaned snippets with source URLs instead of raw HTML, which
means less prompt-token waste and less risk of the LLM choking on nav-bar
junk. Four narrow queries (financials / news / competitors / risks) are run
in parallel and merged rather than one broad query, because narrow queries
return more decision-relevant snippets than a single generic "tell me about
X" search.

**Why structured output (zod) for decisions, but plain text for critique:**
the draft and final decision need a predictable shape so the UI can render a
confidence bar, a stamp, etc. The critique is consumed only by the *next LLM
call*, not rendered into structured UI fields, so forcing it into a schema
would only add latency and a chance of truncation for no benefit.

## 4. Key decisions & trade-offs

- **Linear graph, not a loop.** The graph is a straight line
  (research → draft → critique → revise → end) rather than a loop that could
  re-research if confidence stays low. A loop is the more "agentic" version
  of this, but it adds non-determinism and cost (multiple research rounds)
  that's hard to demo and debug in a week. Noted as the top thing I'd add
  next (Section 5).
- **No streaming.** The API route returns the full result in one response;
  the frontend fakes a "stage by stage" reveal with staggered timeouts after
  the fact, rather than streaming each node's output as it completes. This
  was the right trade for a 7-day window — true per-node streaming (Server-
  Sent Events or LangGraph's `.stream()`) is straightforward to add later but
  would have eaten time better spent on the agent logic itself.
- **No persistent memory / database.** Each analysis is stateless — there's
  no history of past companies, no vector DB. I considered this as the
  "unique" feature but chose self-critique instead because it's a deeper,
  more LangGraph-native pattern to demonstrate than "store and retrieve."
  Memory across runs is a natural v2 feature (Section 5).
- **One fixed LLM (Groq/Llama 3.3 70B) for all four steps**, rather than
  using a stronger model for the critique step specifically. A stronger
  "critic" model would likely produce sharper red-teaming, but adds a second
  provider/API key and cost for a take-home project. Documented as a known
  limitation rather than hidden.
- **Tavily over a finance-specific API** (e.g. Alpha Vantage). General news
  search is broader and catches qualitative risk (lawsuits, controversies)
  that a pure financial-statements API would miss, which matters more for a
  reasoning agent than precise historical price data does. Trade-off: numeric
  financial data (exact revenue figures, P/E ratios) is less reliable than it
  would be from a dedicated financial data API.
- **No login/auth/rate-limiting.** Out of scope for a take-home demo; flagged
  as a requirement before any real deployment beyond a demo link.
- **Track Record "correctness" is a simplification, stated plainly.** An
  INVEST verdict is judged "correct" if the price rose, "wrong" if it fell.
  A PASS is judged "correct" if the price fell or stayed flat, "wrong" if it
  rose a lot. This isn't really right — a PASS is a decision not to act, not
  a prediction of decline — but it gives a clear, honest signal rather than
  no signal at all. Moves smaller than 2% are labeled "flat" rather than
  forced into correct/wrong, since that's noise, not signal. Verdicts are
  only judged after 7 days, to avoid grading a call on same-week volatility.
  This whole feature is intentionally the most "exposed" honesty check in
  the project: it's the one place where the agent's actual track record is
  visible, not just claimed.

## 5. What I'd improve with more time

- **Stream node-by-node** using LangGraph's `.stream()` so the UI updates as
  each stage actually finishes, instead of waiting for the whole graph and
  faking the reveal.
- **Add a conditional loop**: if the final confidence is below a threshold,
  route back to `research` with a more targeted query (e.g., "what does the
  critique say is missing?") instead of ending immediately.
- **Add a dedicated financial-data tool** (e.g., Alpha Vantage or Financial
  Modeling Prep) alongside Tavily, so numeric claims (revenue, margins) come
  from structured data rather than search snippets.
- **Persist past analyses** (Postgres or a vector store) so the agent can
  say "this looks like Company X, which I analyzed before" — the memory
  direction I scoped out for v1.
- **Use a stronger/different model specifically for the red-team node**,
  since an adversarial critique benefits more from raw reasoning strength
  than the drafting step does.
- **Tests** around the zod schema and a couple of golden-path API tests —
  skipped for time, but the structured-output boundary is the highest-value
  place to add them.

## 6. Example runs

See `EXAMPLE_RUNS.md` for full output traces. Companies tested: a profitable
large-cap, a high-growth-but-unprofitable company, and a company with recent
negative press — chosen to check the agent gives different verdicts and that
the red-team step behaves differently depending on how strong the underlying
case actually is.

## 7. AI chat logs

See `/chat-logs` for the full transcript of the AI conversation used while
building this project, as required by the assignment.

---

*This tool is for educational/demo purposes. Its output is not financial
advice — always verify independently before making real investment decisions.*
