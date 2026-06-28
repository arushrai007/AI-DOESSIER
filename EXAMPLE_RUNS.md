# Example Runs

> **Before submitting:** run the agent on a few real companies with your own
> API keys (`npm run dev`, then try the companies below or your own picks),
> and paste the actual output here. I'm leaving this as a template with the
> *shape* of expected output rather than fabricated results, because the
> assignment explicitly wants your agent's real output, not invented numbers.

A good set to test with, because they should produce meaningfully different
verdicts and critiques:

1. **A stable, profitable large-cap** (e.g. Infosys, Reliance, Apple) —
   expect a confident INVEST or a narrow PASS on valuation grounds, and a
   relatively mild critique since the underlying case is strong.
2. **A high-growth but unprofitable company** (e.g. a recent D2C/quick-
   commerce IPO) — expect the draft to lean INVEST on growth, and the
   red-team step to push back hard on cash burn / path to profitability.
3. **A company with recent negative press** (e.g. one currently in the news
   for a lawsuit, regulatory action, or leadership departure) — expect the
   research step to surface this, and check whether the draft actually
   weighs it or glosses over it (and whether the critique catches that if it
   does).

For each run, paste:

```
## <Company Name>

### Exhibit A — Sources
- [list the source titles/links the agent found]

### Exhibit B — Draft
Decision: ...
Confidence: ...%
Reasoning:
- ...
Key risk: ...

### Exhibit C — Critique
[paste the red-team critique]

### Verdict (Final)
Decision: ...
Confidence: ...%
Reasoning:
- ...
Key risk: ...

### Notes
[Did the verdict change from the draft? Why or why not? Anything surprising?]
```

Repeat for 2-3 companies. The "Notes" section is the most important part to
fill in honestly — graders will be looking for whether the self-critique
step actually did something, not just whether the app ran.
