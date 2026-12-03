import { STREAM_KEY, redisCommand } from "./_redis.js";

const POLL_INTERVAL_MS = 1000;
const KEEPALIVE_INTERVAL_MS = 15000;
const MAX_STREAM_MS = 45000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseStreamEntries(xreadResult) {
  if (!Array.isArray(xreadResult)) return [];
  const entries = [];
  for (const streamEntry of xreadResult) {
    const items = streamEntry?.[1];
    if (!Array.isArray(items)) continue;
    for (const [id, fields] of items) {
      let dataJson = null;
      if (Array.isArray(fields)) {
        for (let i = 0; i < fields.length; i += 2) {
          if (fields[i] === "data") {
            dataJson = fields[i + 1];
            break;
          }
        }
      }
      if (dataJson) {
        entries.push({ id, dataJson });
      }
    }
  }
  return entries;
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const parsedUrl = new URL(req.url || "/", "http://localhost");
  if (parsedUrl.searchParams.get("history") === "1") {
    try {
      const rows = await redisCommand("XREVRANGE", STREAM_KEY, "+", "-", "COUNT", "50");
      const activities = [];
      if (Array.isArray(rows)) {
        for (const [id, fields] of rows) {
          if (!Array.isArray(fields)) continue;
          for (let i = 0; i < fields.length; i += 2) {
            if (fields[i] === "data") {
              try {
                const parsed = JSON.parse(fields[i + 1]);
                activities.push({ id, ...parsed });
              } catch {}
              break;
            }
          }
        }
      }
      return res.status(200).json({ ok: true, activities });
    } catch (err) {
      return res.status(200).json({ ok: true, activities: [], warning: err?.message });
    }
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  res.write('retry: 1500\nevent: connected\ndata: {"ok":true}\n\n');

  let closed = false;
  req.on("close", () => {
    closed = true;
  });

  let lastId =
    typeof req.headers["last-event-id"] === "string" &&
    req.headers["last-event-id"].trim()
      ? req.headers["last-event-id"].trim()
      : null;

  try {
    if (!lastId) {
      const latest = await redisCommand("XREVRANGE", STREAM_KEY, "+", "-", "COUNT", "1");
      lastId = Array.isArray(latest) && latest.length > 0 ? latest[0][0] : "0-0";
    }

    const startedAt = Date.now();
    let lastKeepAliveAt = startedAt;

    while (!closed && Date.now() - startedAt < MAX_STREAM_MS) {
      const result = await redisCommand(
        "XREAD",
        "COUNT",
        "20",
        "STREAMS",
        STREAM_KEY,
        lastId,
      );
      if (closed) break;

      const entries = parseStreamEntries(result);
      if (entries.length > 0) {
        for (const { id, dataJson } of entries) {
          res.write(`id: ${id}\nevent: scene-action\ndata: ${dataJson}\n\n`);
          lastId = id;
        }
        lastKeepAliveAt = Date.now();
      } else if (Date.now() - lastKeepAliveAt >= KEEPALIVE_INTERVAL_MS) {
        res.write(": keepalive\n\n");
        lastKeepAliveAt = Date.now();
      }

      await sleep(POLL_INTERVAL_MS);
    }
  } catch (err) {
    if (!closed) {
      res.write(
        `event: error\ndata: ${JSON.stringify({ error: err?.message || "Stream error" })}\n\n`,
      );
    }
  } finally {
    if (!closed) {
      res.end();
    }
  }
}
