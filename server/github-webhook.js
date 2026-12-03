import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const sseClients = new Set();
const activityHistory = [];
const MAX_HISTORY = 50;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/**
 * Map an incoming GitHub webhook event and parsed payload to a scene action.
 */
export function mapGitHubEventToAction(eventName, payload) {
  const event = (eventName || "").toLowerCase();
  const action = payload?.action;

  if (event === "issues" && action === "opened") {
    return "avalanche";
  }
  if (event === "pull_request" && action === "opened") {
    return "aurora";
  }
  if ((event === "star" && action === "created") || (event === "watch" && action === "started")) {
    return "snow";
  }
  if (event === "fork") {
    return "glowTree";
  }
  if (event === "push" && !payload?.deleted) {
    return "glowRiver";
  }
  return null;
}

/**
 * Verify X-Hub-Signature-256 against the raw payload buffer when a secret is set.
 */
export function verifyGitHubSignature(rawBody, signatureHeader, secret) {
  if (!secret) return true;
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expected =
    "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const actualBuf = Buffer.from(signatureHeader);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Build a standardized scene-action & activity payload from a GitHub webhook.
 */
export function buildSceneMessage(sceneAction, eventName, payload, deliveryId = "") {
  const actor =
    payload?.sender?.login ||
    payload?.pusher?.name ||
    payload?.forkee?.owner?.login ||
    "";
  const repo = payload?.repository?.full_name || "";
  let title = sceneAction;
  let detail = repo;

  if (sceneAction === "avalanche") {
    const num = payload?.issue?.number ? ` #${payload.issue.number}` : "";
    title = `Issue Opened${num}`;
    detail = payload?.issue?.title || repo || "Avalanche triggered";
  } else if (sceneAction === "aurora") {
    const num = payload?.pull_request?.number
      ? ` #${payload.pull_request.number}`
      : "";
    title = `Pull Request Opened${num}`;
    detail = payload?.pull_request?.title || repo || "Aurora illuminated";
  } else if (sceneAction === "snow") {
    title = "Repository Starred";
    detail = repo || "Snowfall awakened";
  } else if (sceneAction === "glowTree") {
    title = "Repository Forked";
    detail = payload?.forkee?.full_name || repo || "Golden tree glowing";
  } else if (sceneAction === "glowRiver") {
    const branch = payload?.ref ? payload.ref.replace(/^refs\/heads\//, "") : "";
    const commitMsg = payload?.head_commit?.message?.split("\n")[0] || "";
    title = branch ? `Push to ${branch}` : "New Push";
    detail = commitMsg || repo || "Frozen river awakened";
  }

  return {
    id: deliveryId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    action: sceneAction,
    event: eventName,
    githubAction: payload?.action ?? null,
    deliveryId,
    title,
    detail,
    actor,
    repo,
    timestamp: Date.now(),
  };
}

/**
 * Broadcast a scene action payload to all connected SSE listeners.
 */
export function broadcastAction(payload) {
  activityHistory.unshift(payload);
  if (activityHistory.length > MAX_HISTORY) {
    activityHistory.length = MAX_HISTORY;
  }
  const frame = `event: scene-action\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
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

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function handleSseRequest(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*",
  });
  res.write("event: connected\ndata: {\"ok\":true}\n\n");
  sseClients.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(": keepalive\n\n");
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(res);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
}

async function handleWebhookRequest(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method Not Allowed" });
    return;
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch (err) {
    sendJson(res, 413, { ok: false, error: err.message });
    return;
  }

  const secret = process.env.GITHUB_WEBHOOK_SECRET || "";
  const signature = req.headers["x-hub-signature-256"];
  if (!verifyGitHubSignature(rawBody, typeof signature === "string" ? signature : "", secret)) {
    sendJson(res, 401, { ok: false, error: "Invalid webhook signature" });
    return;
  }

  let payload = {};
  if (rawBody.length > 0) {
    const contentType = req.headers["content-type"] || "";
    const text = rawBody.toString("utf8");
    try {
      if (contentType.includes("application/x-www-form-urlencoded")) {
        const params = new URLSearchParams(text);
        const encodedPayload = params.get("payload");
        payload = encodedPayload ? JSON.parse(encodedPayload) : {};
      } else {
        payload = JSON.parse(text);
      }
    } catch {
      sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
      return;
    }
  }

  const eventName = String(req.headers["x-github-event"] || "");
  const deliveryId = String(req.headers["x-github-delivery"] || "");

  if (eventName.toLowerCase() === "ping") {
    sendJson(res, 200, { ok: true, pong: true, deliveryId });
    return;
  }

  const sceneAction = mapGitHubEventToAction(eventName, payload);
  if (!sceneAction) {
    sendJson(res, 200, { ok: true, ignored: true, event: eventName, action: payload?.action ?? null });
    return;
  }

  const message = buildSceneMessage(sceneAction, eventName, payload, deliveryId);
  broadcastAction(message);
  sendJson(res, 200, { ok: true, triggered: sceneAction, listeners: sseClients.size });
}

/**
 * Handle /api/events and /api/github-webhook (plus /webhook alias).
 * Returns true if the request was handled.
 */
export async function handleWebhookMiddleware(req, res) {
  const parsed = new URL(req.url || "/", "http://localhost");
  const pathname = parsed.pathname;

  if (pathname === "/api/events") {
    if (parsed.searchParams.get("history") === "1") {
      sendJson(res, 200, { ok: true, activities: activityHistory });
      return true;
    }
    handleSseRequest(req, res);
    return true;
  }
  if (pathname === "/api/github-webhook" || pathname === "/webhook") {
    await handleWebhookRequest(req, res);
    return true;
  }
  return false;
}

function serveStaticDist(req, res, distDir) {
  if (!fs.existsSync(distDir)) {
    res.writeHead(404);
    res.end("Not Found");
    return;
  }
  const urlPath = new URL(req.url || "/", "http://localhost").pathname;
  const relativePath = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const resolved = path.resolve(distDir, relativePath);
  if (!resolved.startsWith(distDir + path.sep) && resolved !== path.join(distDir, "index.html")) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  const target = fs.existsSync(resolved) && fs.statSync(resolved).isFile()
    ? resolved
    : path.join(distDir, "index.html");
  const ext = path.extname(target);
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(target).pipe(res);
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  const port = Number(process.env.PORT || 3001);
  const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
  const server = http.createServer(async (req, res) => {
    try {
      const handled = await handleWebhookMiddleware(req, res);
      if (!handled) {
        serveStaticDist(req, res, distDir);
      }
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: err?.message || "Internal error" });
      }
    }
  });
  server.listen(port, () => {
    console.log(`GitHub webhook server listening on http://localhost:${port}`);
    console.log(`Webhook endpoint: POST http://localhost:${port}/api/github-webhook`);
  });
}
