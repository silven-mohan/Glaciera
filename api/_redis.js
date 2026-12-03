export const STREAM_KEY = "valley:events";

function getRedisConfig() {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";

  if (!url || !token) {
    throw new Error(
      "Missing Redis REST credentials (KV_REST_API_URL / KV_REST_API_TOKEN).",
    );
  }
  return { url: url.replace(/\/+$/, ""), token };
}

/**
 * Execute a single Redis command via the Upstash / Vercel KV REST API.
 */
export async function redisCommand(...args) {
  const { url, token } = getRedisConfig();
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data.error || `Redis REST error (${res.status})`);
  }
  return data.result;
}
