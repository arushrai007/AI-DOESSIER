// lib/graph.js
//
// THE CORE AGENT.
//
// LangGraph models an agent as a *graph of nodes that share one state object*.
// Each node is just a function: (state) => partial state update.
// LangGraph merges that partial update into the shared state and passes it
// to the next node. This is different from a plain LangChain "chain" because
// the flow isn't fixed top-to-bottom - you could add branches, loops, retries.
// We use a straight line here on purpose (see README "Key decisions") but the
// same graph could later grow a loop, e.g. "if confidence < 50%, redo research".
//
// Our graph:
//
//   START -> research -> draftDecision -> redTeam -> reviseDecision -> END
//
// Each node's job:
// - research:        gather real, current facts about the company (tool call)
// - draftDecision:    LLM forms an initial Invest/Pass opinion from the facts
// - redTeam:          a DIFFERENT prompt persona attacks the draft, looking
//                     for the strongest reasons it could be wrong
// - reviseDecision:   LLM sees draft + attack, decides what survives scrutiny,
//                     and outputs the final, defensible verdict

import { StateGraph, START, END, Annotation } from "@langchain/langgraph";
import { ChatGroq } from "@langchain/groq";
import { z } from "zod";
import { researchCompany } from "./search.js";

// ---------------------------------------------------------------------------
// 1. STATE SCHEMA
// ---------------------------------------------------------------------------
// This is the "shared memory" that flows through every node. Annotation.Root
// defines each field and how updates are merged. We use the default
// "overwrite" reducer for everything here since each node fully replaces its
// own field rather than appending to it.
const AgentState = Annotation.Root({
  companyName: Annotation(),
  researchNotes: Annotation(), // string: condensed facts with source URLs
  sources: Annotation(), // array of {title, url}
  draft: Annotation(), // object: {decision, reasoning, confidence}
  critique: Annotation(), // string: the red-team attack on the draft
  final: Annotation(), // object: {decision, reasoning, confidence, whatChanged}
});

// ---------------------------------------------------------------------------
// 2. MODEL
// ---------------------------------------------------------------------------
// Groq serves open-weight models (Llama 3.3 70B here) at very high speed and
// has a generous free tier - ideal for an agent that makes 3 separate LLM
// calls per run. temperature is kept low-ish since we want grounded, repeatable
// financial reasoning rather than creative variety.
function getModel() {
  return new ChatGroq({
    apiKey: process.env.GROQ_API_KEY,
    model: "llama-3.3-70b-versatile",
    temperature: 0.3,
  });
}

// ---------------------------------------------------------------------------
// RETRY HELPER
// ---------------------------------------------------------------------------
// Groq's free tier has a per-minute token limit. Since our graph makes 3
// LLM calls in quick succession (draft, red-team, revise), a busy run can
// hit that limit mid-graph. Rather than let the whole agent run crash with
// a raw 429, we catch it specifically and retry after a short wait - Groq's
// error message tells us exactly how long to wait (e.g. "try again in
// 4.56s"), so we read that instead of guessing.
async function invokeWithRetry(model, prompt, maxRetries = 3) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await model.invoke(prompt);
    } catch (err) {
      const message = err?.message || "";
      const isRateLimit =
        err?.status === 429 || message.includes("rate_limit_exceeded");

      if (!isRateLimit || attempt === maxRetries) throw err;

      // Pull the suggested wait time out of Groq's error message if present
      // (e.g. "Please try again in 4.56s"), otherwise back off exponentially.
      const match = message.match(/try again in ([\d.]+)s/);
      const waitMs = match
        ? Math.ceil(parseFloat(match[1]) * 1000) + 250 // +250ms safety margin
        : 1000 * 2 ** attempt;

      console.warn(
        `Rate limited - waiting ${waitMs}ms before retry ${attempt + 1}/${maxRetries}`
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

// Structured output schema shared by the draft and revise nodes, so the
// frontend always receives the same predictable shape regardless of which
// node produced it.
const decisionSchema = z.object({
  decision: z.enum(["INVEST", "PASS"]),
  confidence: z.number().min(0).max(100).describe("0-100 confidence in this decision"),
  reasoning: z
    .array(z.string())
    .describe("3-6 short bullet points justifying the decision"),
  keyRisk: z.string().describe("The single biggest risk to this thesis"),
});

// ---------------------------------------------------------------------------
// 3. NODES
// ---------------------------------------------------------------------------

async function researchNode(state) {
  const results = await researchCompany(state.companyName);

  if (results.length === 0) {
    return {
      researchNotes:
        "No search results were found for this company. Treat any decision as low-confidence.",
      sources: [],
    };
  }

  const researchNotes = results
    .map((r, i) => `[${i + 1}] ${r.title}\n${r.content}`)
    .join("\n\n");

  const sources = results.map((r) => ({ title: r.title, url: r.url }));

  return { researchNotes, sources };
}

async function draftDecisionNode(state) {
  const model = getModel().withStructuredOutput(decisionSchema, {
    name: "investment_decision",
  });

  const prompt = `You are an investment analyst. Based ONLY on the research notes below
about "${state.companyName}", form an initial Invest or Pass decision.

Research notes (numbered sources):
${state.researchNotes}

Be specific and cite facts from the notes in your reasoning. If the notes are
thin or contradictory, reflect that with a lower confidence score.`;

  const draft = await invokeWithRetry(model, prompt);
  return { draft };
}

async function redTeamNode(state) {
  const model = getModel();

  const prompt = `You are a skeptical, adversarial senior partner reviewing a junior
analyst's investment draft on "${state.companyName}". Your only job is to find
the strongest reasons this draft could be WRONG.

The draft decision: ${state.draft.decision} (confidence: ${state.draft.confidence}%)
The draft's reasoning:
${state.draft.reasoning.map((r) => `- ${r}`).join("\n")}
Key risk it identified: ${state.draft.keyRisk}

Original research notes:
${state.researchNotes}

Write a tight, 3-5 bullet point critique. Look specifically for: cherry-picked
facts, ignored risks present in the research notes, overconfidence, or
recent news that contradicts the thesis. Do not soften your critique - be the
toughest, most useful critic you can be. If the draft genuinely holds up,
say so plainly instead of inventing weak objections.`;

  const response = await invokeWithRetry(model, prompt);
  return { critique: response.content };
}

async function reviseDecisionNode(state) {
  const model = getModel().withStructuredOutput(decisionSchema, {
    name: "final_investment_decision",
  });

  const prompt = `You are the same investment analyst, now finalizing your decision
after a senior partner's critique.

Your original draft: ${state.draft.decision} (confidence: ${state.draft.confidence}%)
Reasoning: ${state.draft.reasoning.join(" | ")}

Senior partner's critique:
${state.critique}

Research notes (for reference):
${state.researchNotes}

Decide what survives the critique and what doesn't. You may keep your original
decision, change it, or change your confidence level. Produce your FINAL,
defensible decision. Your reasoning bullets should reflect the post-critique
view, not just repeat the original draft.`;

  const final = await invokeWithRetry(model, prompt);
  return { final };
}

// ---------------------------------------------------------------------------
// 4. WIRE THE GRAPH
// ---------------------------------------------------------------------------
const workflow = new StateGraph(AgentState)
  .addNode("research", researchNode)
  .addNode("draftDecision", draftDecisionNode)
  .addNode("redTeam", redTeamNode)
  .addNode("reviseDecision", reviseDecisionNode)
  .addEdge(START, "research")
  .addEdge("research", "draftDecision")
  .addEdge("draftDecision", "redTeam")
  .addEdge("redTeam", "reviseDecision")
  .addEdge("reviseDecision", END);

export const agentGraph = workflow.compile();

/**
 * Runs the full graph for a company and returns every intermediate stage -
 * not just the final answer - so the UI can show the agent "thinking."
 */
export async function runInvestmentAgent(companyName) {
  const result = await agentGraph.invoke({ companyName });
  return {
    companyName,
    researchNotes: result.researchNotes,
    sources: result.sources,
    draft: result.draft,
    critique: result.critique,
    final: result.final,
  };
}
