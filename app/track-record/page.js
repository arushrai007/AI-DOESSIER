"use client";

import { useEffect, useState } from "react";

export default function TrackRecord() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch("/api/track-record")
      .then((res) => res.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setData(d);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="paper-texture min-h-screen flex flex-col items-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-3xl">
        <a
          href="/"
          className="typed text-xs uppercase underline"
          style={{ color: "var(--ink-faint)" }}
        >
          ← Back to case intake
        </a>

        <header className="case-card rounded-md px-6 py-8 sm:px-10 sm:py-10 text-center mb-8 mt-4">
          <h1 className="typed text-3xl" style={{ color: "var(--ink)" }}>
            TRACK RECORD
          </h1>
          <p className="mt-3 text-base" style={{ color: "var(--ink-faint)" }}>
            Every verdict the agent has made with a tracked ticker, checked
            against what actually happened. No cherry-picking — this is the
            full list.
          </p>
        </header>

        {loading && (
          <p className="text-center" style={{ color: "var(--ink-faint)" }}>
            Pulling the record…
          </p>
        )}

        {error && (
          <p className="text-center" style={{ color: "var(--redact)" }}>
            {error}
          </p>
        )}

        {data && (
          <>
            <div className="case-card rounded-md p-6 mb-6 flex flex-wrap gap-6 justify-center text-center">
              <Stat label="Total verdicts" value={data.summary.total} />
              <Stat label="Old enough to judge" value={data.summary.checked} />
              <Stat
                label="Accuracy so far"
                value={
                  data.summary.accuracy === null
                    ? "—"
                    : `${data.summary.accuracy}%`
                }
              />
            </div>

            {data.verdicts.length === 0 && (
              <p className="text-center" style={{ color: "var(--ink-faint)" }}>
                No tracked verdicts yet — analyze a company with a ticker
                filled in to start building a track record.
              </p>
            )}

            <div className="space-y-3">
              {data.verdicts.map((v) => (
                <VerdictRow key={v.id} v={v} />
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <div className="typed text-2xl" style={{ color: "var(--ink)" }}>
        {value}
      </div>
      <div className="text-xs uppercase" style={{ color: "var(--ink-faint)" }}>
        {label}
      </div>
    </div>
  );
}

function VerdictRow({ v }) {
  const outcomeColor =
    v.outcome === "correct"
      ? "var(--approve)"
      : v.outcome === "wrong"
      ? "var(--redact)"
      : "var(--manila)";

  return (
    <div className="case-card rounded-md p-4 flex items-center justify-between gap-4 flex-wrap">
      <div>
        <span className="font-medium">{v.companyName}</span>{" "}
        <span className="font-mono text-sm" style={{ color: "var(--ink-faint)" }}>
          ({v.ticker})
        </span>
        <div className="text-xs mt-1" style={{ color: "var(--ink-faint)" }}>
          Called {v.decision} at {v.priceAtVerdict} on{" "}
          {new Date(v.createdAt).toLocaleDateString()}
        </div>
      </div>
      <div className="text-right">
        {v.checked ? (
          <>
            <div
              className="typed text-xs uppercase px-2 py-1 rounded-sm inline-block"
              style={{ background: outcomeColor, color: "var(--paper-card)" }}
            >
              {v.outcome}
            </div>
            <div className="text-xs mt-1" style={{ color: "var(--ink-faint)" }}>
              {v.percentChange > 0 ? "+" : ""}
              {v.percentChange}% since the call
            </div>
          </>
        ) : (
          <span className="text-xs" style={{ color: "var(--ink-faint)" }}>
            too soon to judge
          </span>
        )}
      </div>
    </div>
  );
}
