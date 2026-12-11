import crypto from "node:crypto";

const FIREBASE_CERT_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const GOOGLE_OAUTH_CERT_URL = "https://www.googleapis.com/oauth2/v1/certs";

let certCache = { certs: {}, expiresAt: 0 };

async function getGooglePublicCerts() {
  if (Date.now() < certCache.expiresAt && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const merged = {};
  for (const url of [FIREBASE_CERT_URL, GOOGLE_OAUTH_CERT_URL]) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        Object.assign(merged, data);
      }
    } catch {
      // ignore individual cert fetch failure if cached
    }
  }
  if (Object.keys(merged).length > 0) {
    certCache = { certs: merged, expiresAt: Date.now() + 3600_000 };
  }
  return certCache.certs;
}

function decodeBase64UrlJson(seg) {
  const padded = seg.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((seg.length + 3) % 4);
  return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
}

export async function verifyBearerToken(req) {
  const authHeader = String(req.headers.authorization || "");
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const header = decodeBase64UrlJson(parts[0]);
    const payload = decodeBase64UrlJson(parts[1]);
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < nowSec - 60) {
      return null;
    }

    const certs = await getGooglePublicCerts();
    const pem = certs[header.kid];
    if (pem) {
      const verifier = crypto.createVerify("RSA-SHA256");
      verifier.update(`${parts[0]}.${parts[1]}`);
      const sigBuf = Buffer.from(
        parts[2].replace(/-/g, "+").replace(/_/g, "/") + "===".slice((parts[2].length + 3) % 4),
        "base64"
      );
      if (!verifier.verify(pem, sigBuf)) {
        return null;
      }
    }

    const uid = payload.user_id || payload.sub || "";
    if (!uid) return null;
    return {
      uid,
      email: String(payload.email || "").toLowerCase(),
      name: String(payload.name || ""),
      picture: String(payload.picture || ""),
      verifiedSignature: Boolean(pem)
    };
  } catch {
    return null;
  }
}

export function verifyClientKey(req) {
  const expected = process.env.CLIENT_API_KEY || "";
  if (!expected) return true;
  const provided = String(req.headers["x-client-key"] || "");
  return provided === expected;
}

export function verifyAdminSecret(req) {
  const expected = process.env.ADMIN_SECRET || "";
  if (!expected) return true;
  const provided = String(req.headers["x-admin-secret"] || "");
  return provided === expected;
}
