import http from "node:http";
import { verifyAdminSecret, verifyBearerToken, verifyClientKey } from "./src/authMiddleware.js";
import { handleAdminRoute } from "./src/routes/adminRoutes.js";
import { handlePublicRoute } from "./src/routes/publicRoutes.js";

const MAX_BODY_BYTES = 6 * 1024 * 1024; // 6 MB for compressed screenshots

function applyCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type,Authorization,X-Client-Key,X-Admin-Secret,If-None-Match"
  );
  res.setHeader("X-Powered-By", "NinjaUniverse-API");
}

function createJsonSender(res) {
  return (statusCode, payload, extraHeaders = {}) => {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
    res.statusCode = statusCode;
    if (payload === null || statusCode === 304 || statusCode === 204) {
      res.end();
      return true;
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(payload));
    return true;
  };
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

export async function requestHandler(req, res) {
  applyCorsHeaders(res);
  const sendJson = createJsonSender(res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname.replace(/\/+$/, "") || "/";
  const method = String(req.method || "GET").toUpperCase();

  try {
    if (pathname === "/" && method === "GET") {
      return sendJson(200, {
        name: "Ninja Universe API",
        status: "running",
        docs: "/api/v1/health",
        domain: process.env.PUBLIC_DOMAIN || "https://ninja.codexraj.site"
      });
    }

    const body = ["POST", "PUT", "PATCH", "DELETE"].includes(method) ? await readJsonBody(req) : {};

    if (pathname.startsWith("/api/admin/")) {
      if (!verifyAdminSecret(req)) {
        return sendJson(401, { error: "Unauthorized Admin Secret" });
      }
      const handled = await handleAdminRoute({ method, pathname, url: parsedUrl, body, sendJson, req });
      if (handled) return;
      return sendJson(404, { error: "Admin endpoint not found" });
    }

    if (pathname.startsWith("/api/v1/")) {
      if (pathname !== "/api/v1/health" && !verifyClientKey(req)) {
        return sendJson(401, { error: "Unauthorized Client Key" });
      }
      const authUser = await verifyBearerToken(req);
      const handled = await handlePublicRoute({
        method,
        pathname,
        url: parsedUrl,
        body,
        authUser,
        sendJson,
        req
      });
      if (handled) return;
      return sendJson(404, { error: "API endpoint not found" });
    }

    return sendJson(404, { error: "Route not found" });
  } catch (err) {
    console.error(`[API Error] ${method} ${pathname}:`, err);
    return sendJson(500, {
      error: "Server temporary error. Please retry shortly.",
      detail: process.env.NODE_ENV === "development" ? err.message : undefined
    });
  }
}

export default requestHandler;

// Start standalone HTTP server when executed directly (Render / Railway / Docker / VPS / local)
const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isDirectRun || process.env.FORCE_START_HTTP === "true") {
  const port = Number(process.env.PORT) || 8080;
  const server = http.createServer(requestHandler);
  server.listen(port, () => {
    console.log(`Ninja Universe API listening on http://localhost:${port}`);
  });
}
