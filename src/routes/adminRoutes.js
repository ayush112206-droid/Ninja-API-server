import { cache } from "../cache.js";
import { firebaseStore } from "../firebaseStore.js";

function bumpCatalogCache() {
  cache.invalidate("catalog:");
  cache.invalidate("premium:");
  cache.invalidate("config:");
}

export async function handleAdminRoute({ method, pathname, body, sendJson }) {
  // 1. Dashboard Snapshot (aggregated in 1 single API call)
  if (method === "GET" && pathname === "/api/admin/dashboard") {
    const [
      config,
      users,
      apps,
      notifications,
      notificationEvents,
      downloads,
      banners,
      donations,
      premiumKeys,
      premiumApps,
      premiumPosts
    ] = await Promise.all([
      firebaseStore.getConfig(),
      firebaseStore.listCollection("users", 120),
      firebaseStore.listCollection("apps", 150),
      firebaseStore.listCollection("notifications", 50),
      firebaseStore.listCollection("notificationEvents", 80),
      firebaseStore.listCollection("downloads", 40),
      firebaseStore.listCollection("banners", 40),
      firebaseStore.listCollection("donations", 80),
      firebaseStore.listCollection("premiumKeys", 120),
      firebaseStore.listCollection("premiumApps", 80),
      firebaseStore.listCollection("premiumPosts", 80)
    ]);

    return sendJson(200, {
      config,
      users,
      apps: [...apps].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)),
      notifications: [...notifications].sort((a, b) => (Number(b.createdAtMillis || b.createdAt) || 0) - (Number(a.createdAtMillis || a.createdAt) || 0)),
      notificationEvents,
      downloads: [...downloads].sort((a, b) => (Number(b.lastOpenedAt) || 0) - (Number(a.lastOpenedAt) || 0)),
      banners: [...banners].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)),
      donations: [...donations].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)),
      premiumKeys,
      premiumApps: [...premiumApps].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)),
      premiumPosts: [...premiumPosts].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
    });
  }

  // 2. Save Global / QR / Premium Config
  if (method === "POST" && pathname === "/api/admin/config") {
    const saved = await firebaseStore.saveConfig(body || {});
    bumpCatalogCache();
    return sendJson(200, { config: saved });
  }

  // 3. Apps CRUD
  if (method === "POST" && pathname === "/api/admin/apps") {
    const id = String(body.id || "").trim();
    const payload = { ...body };
    delete payload.id;
    const saved = id
      ? await firebaseStore.upsertDoc("apps", id, payload)
      : await firebaseStore.addDoc("apps", payload);
    const cfg = await firebaseStore.getConfig();
    await firebaseStore.saveConfig({ catalogVersion: (Number(cfg.catalogVersion) || 1) + 1 });
    bumpCatalogCache();
    return sendJson(200, { app: saved });
  }

  const appDelMatch = pathname.match(/^\/api\/admin\/apps\/([^/]+)$/);
  if (method === "DELETE" && appDelMatch) {
    await firebaseStore.deleteDoc("apps", decodeURIComponent(appDelMatch[1]));
    const cfg = await firebaseStore.getConfig();
    await firebaseStore.saveConfig({ catalogVersion: (Number(cfg.catalogVersion) || 1) + 1 });
    bumpCatalogCache();
    return sendJson(200, { status: "deleted" });
  }

  // 4. Banners CRUD
  if (method === "POST" && pathname === "/api/admin/banners") {
    const id = String(body.id || "").trim();
    const payload = { ...body };
    delete payload.id;
    const saved = id
      ? await firebaseStore.upsertDoc("banners", id, payload)
      : await firebaseStore.addDoc("banners", payload);
    const cfg = await firebaseStore.getConfig();
    await firebaseStore.saveConfig({ catalogVersion: (Number(cfg.catalogVersion) || 1) + 1 });
    bumpCatalogCache();
    return sendJson(200, { banner: saved });
  }

  const bannerDelMatch = pathname.match(/^\/api\/admin\/banners\/([^/]+)$/);
  if (method === "DELETE" && bannerDelMatch) {
    await firebaseStore.deleteDoc("banners", decodeURIComponent(bannerDelMatch[1]));
    bumpCatalogCache();
    return sendJson(200, { status: "deleted" });
  }

  // 5. Notifications CRUD
  if (method === "POST" && pathname === "/api/admin/notifications") {
    const saved = await firebaseStore.addDoc("notifications", {
      ...body,
      createdAtMillis: body.createdAtMillis || Date.now(),
      active: body.active !== false
    });
    const cfg = await firebaseStore.getConfig();
    await firebaseStore.saveConfig({ notifVersion: (Number(cfg.notifVersion) || 1) + 1 });
    cache.invalidate("notifications:");
    cache.invalidate("config:");
    return sendJson(200, { notification: saved });
  }

  const notifDelMatch = pathname.match(/^\/api\/admin\/notifications\/([^/]+)$/);
  if (method === "DELETE" && notifDelMatch) {
    await firebaseStore.deleteDoc("notifications", decodeURIComponent(notifDelMatch[1]));
    cache.invalidate("notifications:");
    return sendJson(200, { status: "deleted" });
  }

  // 6. Premium Apps CRUD
  if (method === "POST" && pathname === "/api/admin/premium-apps") {
    const id = String(body.id || "").trim();
    const payload = { ...body };
    delete payload.id;
    const saved = id
      ? await firebaseStore.upsertDoc("premiumApps", id, payload)
      : await firebaseStore.addDoc("premiumApps", payload);
    bumpCatalogCache();
    return sendJson(200, { app: saved });
  }

  const pAppDelMatch = pathname.match(/^\/api\/admin\/premium-apps\/([^/]+)$/);
  if (method === "DELETE" && pAppDelMatch) {
    await firebaseStore.deleteDoc("premiumApps", decodeURIComponent(pAppDelMatch[1]));
    bumpCatalogCache();
    return sendJson(200, { status: "deleted" });
  }

  // 7. Premium Posts CRUD
  if (method === "POST" && pathname === "/api/admin/premium-posts") {
    const id = String(body.id || "").trim();
    const payload = { ...body };
    delete payload.id;
    const saved = id
      ? await firebaseStore.upsertDoc("premiumPosts", id, payload)
      : await firebaseStore.addDoc("premiumPosts", payload);
    bumpCatalogCache();
    return sendJson(200, { post: saved });
  }

  const pPostDelMatch = pathname.match(/^\/api\/admin\/premium-posts\/([^/]+)$/);
  if (method === "DELETE" && pPostDelMatch) {
    await firebaseStore.deleteDoc("premiumPosts", decodeURIComponent(pPostDelMatch[1]));
    bumpCatalogCache();
    return sendJson(200, { status: "deleted" });
  }

  // 8. Premium Keys CRUD
  if (method === "POST" && pathname === "/api/admin/premium-keys") {
    const code = String(body.code || "").trim().toUpperCase();
    if (code.length < 6) return sendJson(400, { error: "Key must be >= 6 characters" });
    const saved = await firebaseStore.upsertDoc("premiumKeys", code, { ...body, code });
    return sendJson(200, { key: saved });
  }

  const keyPatchMatch = pathname.match(/^\/api\/admin\/premium-keys\/([^/]+)$/);
  if (method === "PATCH" && keyPatchMatch) {
    const code = decodeURIComponent(keyPatchMatch[1]);
    const saved = await firebaseStore.upsertDoc("premiumKeys", code, body || {});
    return sendJson(200, { key: saved });
  }

  if (method === "DELETE" && keyPatchMatch) {
    await firebaseStore.deleteDoc("premiumKeys", decodeURIComponent(keyPatchMatch[1]));
    return sendJson(200, { status: "deleted" });
  }

  // 9. Toggle / Extend User VIP Status
  const userVipMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/vip$/);
  if (method === "POST" && userVipMatch) {
    const uid = decodeURIComponent(userVipMatch[1]);
    const now = Date.now();
    const extendDays = Number(body.extendDays) || 0;
    if (extendDays > 0) {
      const existing = await firebaseStore.getDoc("users", uid).catch(() => null);
      const base = Math.max(now, Number(existing?.premiumExpiresAtMillis || 0));
      const nextExp = base + extendDays * 86_400_000;
      const user = await firebaseStore.upsertDoc("users", uid, {
        isPremium: true,
        premiumPlan: existing?.premiumPlan || String(body.planLabel || "Extended VIP Pass"),
        premiumExpiresAtMillis: nextExp,
        lastActive: now
      });
      return sendJson(200, { user });
    }
    const grant = Boolean(body.grant);
    const durationDays = Math.max(0, Number(body.durationDays ?? 365));
    const patch = grant
      ? {
          isPremium: true,
          premiumPlan: String(body.planLabel || "Admin Direct VIP Pass"),
          premiumKey: String(body.keyCode || "ADMIN-DIRECT"),
          premiumActivatedAtMillis: now,
          premiumExpiresAtMillis: durationDays > 0 ? now + durationDays * 86_400_000 : 0,
          lastActive: now
        }
      : {
          isPremium: false,
          premiumPlan: "",
          premiumKey: "",
          premiumExpiresAtMillis: 0,
          lastActive: now
        };
    const user = await firebaseStore.upsertDoc("users", uid, patch);
    return sendJson(200, { user });
  }

  // 10. Donations Delete
  const donDelMatch = pathname.match(/^\/api\/admin\/donations\/([^/]+)$/);
  if (method === "DELETE" && donDelMatch) {
    await firebaseStore.deleteDoc("donations", decodeURIComponent(donDelMatch[1]));
    return sendJson(200, { status: "deleted" });
  }

  return false;
}
