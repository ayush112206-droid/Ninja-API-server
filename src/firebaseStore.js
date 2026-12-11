import crypto from "node:crypto";
import {
  DEFAULT_APPS,
  DEFAULT_BANNERS,
  DEFAULT_CONFIG,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_PREMIUM_APPS,
  DEFAULT_PREMIUM_POSTS,
  DEFAULT_SECTIONS
} from "./seedData.js";

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val) {
  if (!val || typeof val !== "object") return null;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("stringValue" in val) return val.stringValue;
  if ("timestampValue" in val) {
    const ms = Date.parse(val.timestampValue);
    return Number.isFinite(ms) ? ms : 0;
  }
  if ("arrayValue" in val) {
    const arr = val.arrayValue?.values || [];
    return arr.map(fromFirestoreValue);
  }
  if ("mapValue" in val) {
    const out = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function docToJs(fsDoc) {
  if (!fsDoc) return null;
  const name = fsDoc.name || "";
  const id = name.split("/").pop() || "";
  const out = { id };
  const fields = fsDoc.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function base64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

class FirestoreProjectClient {
  constructor({ projectId, databaseId, clientEmail, privateKey }) {
    this.projectId = projectId;
    this.databaseId = databaseId || "(default)";
    this.clientEmail = clientEmail;
    this.privateKey = (privateKey || "").replace(/\\n/g, "\n");
    this.tokenCache = { token: "", expiresAt: 0 };
  }

  isConfigured() {
    return Boolean(this.projectId && this.clientEmail && this.privateKey);
  }

  async getAccessToken() {
    if (this.tokenCache.token && Date.now() < this.tokenCache.expiresAt - 60_000) {
      return this.tokenCache.token;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const payload = base64Url(
      JSON.stringify({
        iss: this.clientEmail,
        scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase",
        aud: "https://oauth2.googleapis.com/token",
        exp: nowSec + 3600,
        iat: nowSec
      })
    );
    const signingInput = `${header}.${payload}`;
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(signingInput);
    const signature = signer
      .sign(this.privateKey, "base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

    const assertion = `${signingInput}.${signature}`;
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion
      })
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`OAuth token failed (${res.status}): ${txt}`);
    }
    const json = await res.json();
    this.tokenCache = {
      token: json.access_token,
      expiresAt: Date.now() + (Number(json.expires_in) || 3500) * 1000
    };
    return this.tokenCache.token;
  }

  get baseDocRoot() {
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      this.projectId
    )}/databases/${encodeURIComponent(this.databaseId)}/documents`;
  }

  async request(pathSuffix, options = {}) {
    const token = await this.getAccessToken();
    const url = `${this.baseDocRoot}${pathSuffix}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(options.headers || {})
        }
      });
      if (res.status === 404) return null;
      if (!res.ok) {
        const body = await res.text();
        const err = new Error(`Firestore ${res.status}: ${body.slice(0, 260)}`);
        err.status = res.status;
        throw err;
      }
      if (res.status === 204) return {};
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async getDoc(col, docId) {
    const data = await this.request(`/${encodeURIComponent(col)}/${encodeURIComponent(docId)}`);
    return docToJs(data);
  }

  async listCollection(col, pageSize = 150) {
    const data = await this.request(`/${encodeURIComponent(col)}?pageSize=${pageSize}`);
    if (!data || !Array.isArray(data.documents)) return [];
    return data.documents.map(docToJs).filter(Boolean);
  }

  async setDoc(col, docId, payload, merge = true) {
    const fields = {};
    const updateMasks = [];
    for (const [k, v] of Object.entries(payload)) {
      if (v === undefined || k === "id") continue;
      fields[k] = toFirestoreValue(v);
      updateMasks.push(`updateMask.fieldPaths=${encodeURIComponent(k)}`);
    }
    const query = merge && updateMasks.length > 0 ? `?${updateMasks.join("&")}` : "";
    const saved = await this.request(
      `/${encodeURIComponent(col)}/${encodeURIComponent(docId)}${query}`,
      {
        method: "PATCH",
        body: JSON.stringify({ fields })
      }
    );
    return docToJs(saved) || { id: docId, ...payload };
  }

  async createDoc(col, payload) {
    const fields = {};
    for (const [k, v] of Object.entries(payload)) {
      if (v === undefined || k === "id") continue;
      fields[k] = toFirestoreValue(v);
    }
    const saved = await this.request(`/${encodeURIComponent(col)}`, {
      method: "POST",
      body: JSON.stringify({ fields })
    });
    return docToJs(saved);
  }

  async deleteDoc(col, docId) {
    await this.request(`/${encodeURIComponent(col)}/${encodeURIComponent(docId)}`, {
      method: "DELETE"
    });
    return true;
  }
}

class MultiFirebaseStore {
  constructor() {
    this.clients = this._initClients();
    this.memoryFallback = {
      config: { ...DEFAULT_CONFIG },
      apps: [...DEFAULT_APPS],
      banners: [...DEFAULT_BANNERS],
      sections: [...DEFAULT_SECTIONS],
      notifications: [...DEFAULT_NOTIFICATIONS],
      premiumApps: [...DEFAULT_PREMIUM_APPS],
      premiumPosts: [...DEFAULT_PREMIUM_POSTS],
      premiumKeys: [],
      users: {},
      donations: [],
      downloads: [],
      notificationEvents: []
    };
  }

  _initClients() {
    const clients = [];
    const rawPrimary = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (rawPrimary) {
      try {
        const parsed = JSON.parse(rawPrimary);
        const c = new FirestoreProjectClient({
          projectId: process.env.FIREBASE_PROJECT_ID || parsed.project_id,
          databaseId:
            process.env.FIREBASE_DATABASE_ID ||
            "ai-studio-android-ninjauni-5348abea-d7ca-4ee4-ae91-9131587f81e9",
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key
        });
        if (c.isConfigured()) clients.push(c);
      } catch (e) {
        console.warn("[firebaseStore] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:", e.message);
      }
    }

    const rawBackupPool = process.env.FIREBASE_BACKUP_POOL_JSON;
    if (rawBackupPool) {
      try {
        const list = JSON.parse(rawBackupPool);
        if (Array.isArray(list)) {
          for (const item of list) {
            const c = new FirestoreProjectClient({
              projectId: item.projectId || item.project_id,
              databaseId: item.databaseId || "(default)",
              clientEmail: item.clientEmail || item.client_email,
              privateKey: item.privateKey || item.private_key
            });
            if (c.isConfigured()) clients.push(c);
          }
        }
      } catch (e) {
        console.warn("[firebaseStore] Invalid FIREBASE_BACKUP_POOL_JSON:", e.message);
      }
    }
    return clients;
  }

  hasFirebase() {
    return this.clients.length > 0;
  }

  async _withFailover(fn, memoryOp) {
    if (!this.hasFirebase()) {
      return memoryOp(this.memoryFallback);
    }
    let lastError = null;
    for (let i = 0; i < this.clients.length; i++) {
      try {
        return await fn(this.clients[i]);
      } catch (err) {
        lastError = err;
        console.warn(`[firebaseStore] Client #${i} failed (${err.status || "err"}): ${err.message}`);
      }
    }
    if (memoryOp) {
      console.warn("[firebaseStore] Falling back to in-memory store after upstream error");
      return memoryOp(this.memoryFallback);
    }
    throw lastError;
  }

  async getConfig() {
    return this._withFailover(
      async (client) => {
        const doc = await client.getDoc("config", "main");
        return doc ? { ...DEFAULT_CONFIG, ...doc } : { ...DEFAULT_CONFIG };
      },
      (mem) => ({ ...mem.config })
    );
  }

  async saveConfig(patch) {
    const cleanPatch = { ...patch, updatedAt: Date.now() };
    return this._withFailover(
      async (client) => {
        const existing = (await client.getDoc("config", "main")) || DEFAULT_CONFIG;
        const merged = { ...DEFAULT_CONFIG, ...existing, ...cleanPatch };
        return await client.setDoc("config", "main", merged, true);
      },
      (mem) => {
        mem.config = { ...mem.config, ...cleanPatch };
        return { ...mem.config };
      }
    );
  }

  async listCollection(col, pageSize = 150) {
    return this._withFailover(
      async (client) => client.listCollection(col, pageSize),
      (mem) => {
        const bucket = mem[col];
        if (Array.isArray(bucket)) return [...bucket];
        if (bucket && typeof bucket === "object") return Object.values(bucket);
        return [];
      }
    );
  }

  async getDoc(col, docId) {
    return this._withFailover(
      async (client) => client.getDoc(col, docId),
      (mem) => {
        const bucket = mem[col];
        if (Array.isArray(bucket)) return bucket.find((x) => x.id === docId || x.code === docId) || null;
        if (bucket && typeof bucket === "object") return bucket[docId] || null;
        return null;
      }
    );
  }

  async upsertDoc(col, docId, payload) {
    const id = docId || `${col}_${crypto.randomUUID().slice(0, 8)}`;
    const record = { ...payload, updatedAt: Date.now() };
    return this._withFailover(
      async (client) => client.setDoc(col, id, record, true),
      (mem) => {
        if (Array.isArray(mem[col])) {
          const idx = mem[col].findIndex((x) => x.id === id || x.code === id);
          const item = { id, ...record };
          if (idx >= 0) mem[col][idx] = { ...mem[col][idx], ...item };
          else mem[col].unshift(item);
          return item;
        }
        if (mem[col] && typeof mem[col] === "object") {
          mem[col][id] = { ...(mem[col][id] || {}), id, ...record };
          return mem[col][id];
        }
        return { id, ...record };
      }
    );
  }

  async addDoc(col, payload) {
    const id = `${col}_${crypto.randomUUID().slice(0, 10)}`;
    const record = { ...payload, createdAt: payload.createdAt || Date.now(), updatedAt: Date.now() };
    return this._withFailover(
      async (client) => client.createDoc(col, record),
      (mem) => {
        const item = { id, ...record };
        if (Array.isArray(mem[col])) mem[col].unshift(item);
        return item;
      }
    );
  }

  async deleteDoc(col, docId) {
    return this._withFailover(
      async (client) => client.deleteDoc(col, docId),
      (mem) => {
        if (Array.isArray(mem[col])) {
          mem[col] = mem[col].filter((x) => x.id !== docId && x.code !== docId);
        } else if (mem[col] && typeof mem[col] === "object") {
          delete mem[col][docId];
        }
        return true;
      }
    );
  }
}

export const firebaseStore = new MultiFirebaseStore();
