import {
  mapGitHubEventToAction,
  verifyGitHubSignature,
} from "../server/github-webhook.js";
import { STREAM_KEY, redisCommand } from "./_redis.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (req.readableEnded) {
      if (Buffer.isBuffer(req.body)) return resolve(req.body);
      if (typeof req.body === "string") return resolve(Buffer.from(req.body, "utf8"));
      if (req.body && typeof req.body === "object") {
        return resolve(Buffer.from(JSON.stringify(req.body), "utf8"));
      }
      return resolve(Buffer.alloc(0));
    }

    const chunks = [];
    let totalBytes = 0;
    const maxBytes = 5 * 1024 * 1024;
    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch (err) {
    return res.status(413).json({ ok: false, error: err.message });
  }

  const secret = process.env.GITHUB_WEBHOOK_SECRET || "";
  const signature = req.headers["x-hub-signature-256"];
  if (
    !verifyGitHubSignature(
      rawBody,
      typeof signature === "string" ? signature : "",
      secret,
    )
  ) {
    return res.status(401).json({ ok: false, error: "Invalid webhook signature" });
  }

  let payload = {};
  if (rawBody.length > 0) {
    const contentType = req.headers["content-type"] || "";
    const text = rawBody.toString("utf8");
    try {
      if (contentType.includes("application/x-www-form-urlencoded")) {
        const params = new URLSearchParams(text);
        const encoded = params.get("payload");
        payload = encoded ? JSON.parse(encoded) : {};
      } else {
        payload = JSON.parse(text);
      }
    } catch {
      return res.status(400).json({ ok: false, error: "Invalid JSON payload" });
    }
  }

  const eventName = String(req.headers["x-github-event"] || "");
  const deliveryId = String(req.headers["x-github-delivery"] || "");

  if (eventName.toLowerCase() === "ping") {
    return res.status(200).json({ ok: true, pong: true, deliveryId });
  }

  const sceneAction = mapGitHubEventToAction(eventName, payload);
  if (!sceneAction) {
    return res.status(200).json({
      ok: true,
      ignored: true,
      event: eventName,
      action: payload?.action ?? null,
    });
  }

  const message = {
    action: sceneAction,
    event: eventName,
    githubAction: payload?.action ?? null,
    deliveryId,
    timestamp: Date.now(),
  };

  try {
    const streamId = await redisCommand(
      "XADD",
      STREAM_KEY,
      "MAXLEN",
      "~",
      "100",
      "*",
      "data",
      JSON.stringify(message),
    );
    await redisCommand("EXPIRE", STREAM_KEY, "3600");
    return res
      .status(200)
      .json({ ok: true, triggered: sceneAction, id: streamId });
  } catch (err) {
    return res
      .status(500)
      .json({ ok: false, error: err?.message || "Failed to publish event" });
  }
}
