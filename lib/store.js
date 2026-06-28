// lib/store.js
//
// Persists every verdict the agent makes so we can check, later, whether it
// was actually right. This is the piece most student projects skip — it's
// real engineering (a database), not a prompt trick.
//
// We use Upstash Redis specifically because its REST API works over plain
// HTTP requests, which fits serverless functions perfectly: there's no
// persistent connection to manage, no connection pool to exhaust. Each call
// here is just a fetch(), same pattern as lib/search.js.

const BASE_URL = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

async function redisCommand(commandParts) {
  if (!BASE_URL || !TOKEN) {
    throw new Error(
      "Upstash Redis is not configured. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to .env.local."
    );
  }
  // Upstash's REST API takes a Redis command as a URL path, e.g.
  // POST {BASE_URL}/lpush/verdicts/<value>
  const url = `${BASE_URL}/${commandParts.map(encodeURIComponent).join("/")}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!res.ok) {
    throw new Error(`Redis command failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.result;
}

/**
 * Saves a new verdict to a Redis list called "verdicts".
 * We store each record as a JSON string - Redis itself doesn't know about
 * our object shape, it just stores text.
 */
export async function saveVerdict(record) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fullRecord = { id, ...record, createdAt: new Date().toISOString() };
  await redisCommand(["lpush", "verdicts", JSON.stringify(fullRecord)]);
  return fullRecord;
}

/**
 * Returns every stored verdict, newest first (since lpush adds to the front).
 */
export async function getAllVerdicts() {
  // lrange key 0 -1 means "get the whole list"
  const raw = await redisCommand(["lrange", "verdicts", "0", "-1"]);
  if (!raw) return [];
  return raw.map((item) => JSON.parse(item));
}

/**
 * Replaces the entire stored list with an updated version.
 * Used after we recompute outcomes (e.g. "checked: yes, was it correct").
 * Simpler than updating a single item in a Redis list, and our verdict
 * count is small enough that rewriting the whole list is cheap.
 */
export async function saveAllVerdicts(records) {
  await redisCommand(["del", "verdicts"]);
  // records is already newest-first (from getAllVerdicts). rpush appends to
  // the tail, so pushing in this same order keeps that same newest-first
  // order intact in the rebuilt list.
  for (const record of records) {
    await redisCommand(["rpush", "verdicts", JSON.stringify(record)]);
  }
}
