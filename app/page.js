"use client";

import { useState } from "react";

const STAGES = [
  { key: "research", label: "Exhibit A — Field Research" },
  { key: "draft", label: "Exhibit B — Analyst's Draft" },
  { key: "critique", label: "Exhibit C — Cross-Examination" },
  { key: "final", label: "The Verdict" },
];

export default function Home() {
  const [companyName, setCompanyName] = useState("");
  const [ticker, setTicker] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [visibleCount, setVisibleCount] = useState(0);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!companyName.trim() || loading) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setVisibleCount(0);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          ticker: ticker.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed");

      setResult(data);
      // Reveal the four exhibits one at a time, like a case file being
      // unsealed, rather than dumping everything on screen at once.
      STAGES.forEach((_, i) => {
        setTimeout(() => setVisibleCount(i + 1), i * 450);
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="paper-texture min-h-screen flex flex-col items-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-2xl">
        {/* Folder tab header */}
        <div className="mb-2 flex justify-center">
          <div
            className="typed text-xs uppercase px-4 py-1 rounded-t-md"
            style={{ background: "var(--manila)", color: "var(--paper-card)" }}
          >
            Case File · Confidential
          </div>
        </div>

        <header className="case-card rounded-md px-6 py-8 sm:px-10 sm:py-10 text-center mb-8">
          <h1 className="typed text-3xl sm:text-4xl" style={{ color: "var(--ink)" }}>
            THE DOSSIER
          </h1>
          <p className="mt-3 text-base sm:text-lg" style={{ color: "var(--ink-faint)" }}>
            An AI analyst that builds an investment case — then cross-examines
            its own reasoning before signing the verdict.
          </p>
        </header>

        {/* Intake form */}
        <form
          onSubmit={handleSubmit}
          className="case-card rounded-md px-6 py-6 sm:px-8 sm:py-7 mb-8"
        >
          <label
            htmlFor="company"
            className="typed text-xs uppercase block mb-2"
            style={{ color: "var(--ink-faint)" }}
          >
            Subject of Inquiry
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="company"
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Zomato, Tesla, Infosys"
              className="flex-1 rounded-sm border px-4 py-3 bg-transparent focus:outline-none focus:ring-2"
              style={{
                borderColor: "var(--line)",
                color: "var(--ink)",
              }}
            />
            <input
              id="ticker"
              type="text"
              value={ticker}
              onChange={(e) => setTicker(e.target.value)}
              placeholder="Ticker (optional, e.g. TSLA)"
              className="sm:w-48 rounded-sm border px-4 py-3 bg-transparent focus:outline-none focus:ring-2"
              style={{
                borderColor: "var(--line)",
                color: "var(--ink)",
              }}
            />
            <button
              type="submit"
              disabled={loading}
              className="typed rounded-sm px-6 py-3 uppercase text-sm tracking-wide transition disabled:opacity-50"
              style={{ background: "var(--ink)", color: "var(--paper-card)" }}
            >
              {loading ? "Opening case…" : "Open Case"}
            </button>
          </div>
          <p className="mt-2 text-xs" style={{ color: "var(--ink-faint)" }}>
            Add a ticker to have this verdict tracked over time —{" "}
            <a href="/track-record" className="underline">
              see the agent&apos;s track record
            </a>
            .
          </p>
          {error && (
            <p className="mt-3 text-sm" style={{ color: "var(--redact)" }}>
              {error}
            </p>
          )}
        </form>

        {/* Exhibit A — Research */}
        {result && visibleCount >= 1 && (
          <section className="case-card rounded-md p-6 sm:p-8 mb-6 rise-in">
            <ExhibitLabel>{STAGES[0].label}</ExhibitLabel>
            {result.sources?.length ? (
              <ul className="mt-3 space-y-2 text-sm">
                {result.sources.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="font-mono" style={{ color: "var(--ink-faint)" }}>
                      [{i + 1}]
                    </span>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:no-underline"
                      style={{ color: "var(--ink)" }}
                    >
                      {s.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm" style={{ color: "var(--ink-faint)" }}>
                No sources were found — the verdict below should be treated as
                low-confidence.
              </p>
            )}
          </section>
        )}

        {/* Exhibit B — Draft */}
        {result && visibleCount >= 2 && (
          <section className="case-card rounded-md p-6 sm:p-8 mb-6 rise-in">
            <ExhibitLabel>{STAGES[1].label}</ExhibitLabel>
            <DecisionBlock decision={result.draft} />
          </section>
        )}

        {/* Exhibit C — Critique */}
        {result && visibleCount >= 3 && (
          <section className="case-card rounded-md p-6 sm:p-8 mb-6 rise-in">
            <ExhibitLabel>{STAGES[2].label}</ExhibitLabel>
            <p
              className="mt-3 text-sm whitespace-pre-line border-l-2 pl-4"
              style={{ color: "var(--redact)", borderColor: "var(--redact)" }}
            >
              {result.critique}
            </p>
          </section>
        )}

        {/* Verdict */}
        {result && visibleCount >= 4 && (
          <section className="case-card rounded-md p-6 sm:p-8 mb-12 rise-in relative overflow-hidden">
            <ExhibitLabel>{STAGES[3].label}</ExhibitLabel>
            <div className="flex flex-col sm:flex-row sm:items-start gap-6 mt-4">
              <div
                className="stamp text-2xl sm:text-3xl shrink-0"
                style={{
                  color: result.final.decision === "INVEST" ? "var(--approve)" : "var(--redact)",
                }}
              >
                {result.final.decision}
              </div>
              <DecisionBlock decision={result.final} />
            </div>
          </section>
        )}
      </div>

      <footer className="mt-auto pt-10 text-xs text-center" style={{ color: "var(--ink-faint)" }}>
        For educational use only. This is not financial advice — verify
        everything before risking real money.
      </footer>
    </main>
  );
}

function ExhibitLabel({ children }) {
  return (
    <h2 className="typed text-sm uppercase tracking-wide pb-3 border-b" style={{ color: "var(--ink-faint)", borderColor: "var(--line)" }}>
      {children}
    </h2>
  );
}

function DecisionBlock({ decision }) {
  if (!decision) return null;
  return (
    <div className="mt-1 flex-1">
      <div className="flex items-center gap-3 mb-3">
        <span
          className="typed text-xs uppercase px-2 py-1 rounded-sm"
          style={{
            background: decision.decision === "INVEST" ? "var(--approve)" : "var(--redact)",
            color: "var(--paper-card)",
          }}
        >
          {decision.decision}
        </span>
        <span className="font-mono text-sm" style={{ color: "var(--ink-faint)" }}>
          confidence: {decision.confidence}%
        </span>
      </div>
      <ul className="space-y-1.5 text-sm sm:text-base" style={{ color: "var(--ink)" }}>
        {decision.reasoning?.map((point, i) => (
          <li key={i} className="flex gap-2">
            <span style={{ color: "var(--manila)" }}>—</span>
            <span>{point}</span>
          </li>
        ))}
      </ul>
      {decision.keyRisk && (
        <p className="mt-3 text-sm italic" style={{ color: "var(--ink-faint)" }}>
          Key risk: {decision.keyRisk}
        </p>
      )}
    </div>
  );
}
