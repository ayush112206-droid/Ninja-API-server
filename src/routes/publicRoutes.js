import crypto from "node:crypto";
import { cache } from "../cache.js";
import { firebaseStore } from "../firebaseStore.js";
import {
  DEFAULT_APPS,
  DEFAULT_BANNERS,
  DEFAULT_CONFIG,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_PREMIUM_APPS,
  DEFAULT_PREMIUM_POSTS,
  DEFAULT_SECTIONS
} from "../seedData.js";

const CONFIG_TTL = Math.max(5000, Number(process.env.CONFIG_CACHE_TTL_MS) || 60_000);
const CATALOG_TTL = Math.max(5000, Number(process.env.CATALOG_CACHE_TTL_MS) || 120_000);
const NOTIF_TTL = Math.max(5000, Number(process.env.NOTIF_CACHE_TTL_MS) || 60_000);

function normalizePayeeText(txt) {
  return String(txt || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function checkPayeeMatch(ocrLower, expectedPayee) {
  const candidates = [
    expectedPayee,
    "आयुष सिंह राणा",
    "ayush singh rana",
    "aayush singh rana",
    "ayush rana",
    "आयुष राणा"
  ]
    .map((x) => normalizePayeeText(x))
    .filter(Boolean);
  return candidates.some((c) => ocrLower.includes(c));
}

function checkPaymentSuccessCue(ocrLower) {
  const cues = [
    "paid",
    "payment successful",
    "paid successfully",
    "completed",
    "transaction successful",
    "sent",
    "debited",
    "bhim",
    "upi",
    "google pay",
    "gpay",
    "phonepe",
    "paytm",
    "utr",
    "सफल",
    "भुगतान"
  ];
  return cues.some((c) => ocrLower.includes(c));
}

function extractUtrFromText(text, explicitTxn) {
  const cleanExplicit = String(explicitTxn || "").trim();
  if (cleanExplicit.length >= 6) return cleanExplicit;
  const digitsMatch = String(text || "").match(/\b\d{12,18}\b/);
  return digitsMatch ? digitsMatch[0] : "";
}

function isValidImagePayload(base64Str) {
  const s = String(base64Str || "").trim();
  if (!s) return false;
  if (s.startsWith("data:image/") && s.includes(";base64,")) {
    return s.length >= 120;
  }
  return s.length >= 120;
}

export async function getCachedConfig() {
  const { data } = await cache.getOrLoad(
    "config:main",
    CONFIG_TTL,
    () => firebaseStore.getConfig(),
    DEFAULT_CONFIG
  );
  return { ...DEFAULT_CONFIG, ...(data || {}) };
}

export async function handlePublicRoute({ method, pathname, url, body, authUser, sendJson, req }) {
  // 1. Health Check
  if (method === "GET" && pathname === "/api/v1/health") {
    const cfg = await getCachedConfig();
    return sendJson(200, {
      status: "ok",
      service: "ninja-universe-api",
      domain: process.env.PUBLIC_DOMAIN || "https://ninja.codexraj.site",
      firebaseConnected: firebaseStore.hasFirebase(),
      catalogVersion: Number(cfg.catalogVersion) || 1,
      notifVersion: Number(cfg.notifVersion) || 1,
      timestamp: Date.now()
    });
  }

  // 2. Remote Config with ETag
  if (method === "GET" && pathname === "/api/v1/config") {
    const cfg = await getCachedConfig();
    const etag = `"cfg-${cfg.catalogVersion || 1}-${cfg.notifVersion || 1}-${cfg.updatedAt || 0}"`;
    if (req.headers["if-none-match"] === etag) {
      return sendJson(304, null, { ETag: etag });
    }
    return sendJson(
      200,
      {
        config: cfg,
        catalogVersion: Number(cfg.catalogVersion) || 1,
        notifVersion: Number(cfg.notifVersion) || 1
      },
      { ETag: etag, "Cache-Control": "public, max-age=30" }
    );
  }

  // 3. Home Feed (Config + Banners + Sections + Apps + Optional User Flags)
  if (method === "GET" && pathname === "/api/v1/home") {
    const cfg = await getCachedConfig();
    const [{ data: banners }, { data: apps }, { data: sections }] = await Promise.all([
      cache.getOrLoad("catalog:banners", CATALOG_TTL, () => firebaseStore.listCollection("banners", 40), DEFAULT_BANNERS),
      cache.getOrLoad("catalog:apps", CATALOG_TTL, () => firebaseStore.listCollection("apps", 150), DEFAULT_APPS),
      cache.getOrLoad("catalog:sections", CATALOG_TTL, () => firebaseStore.listCollection("sections", 30), DEFAULT_SECTIONS)
    ]);

    const sortedBanners = [...(banners || [])]
      .filter((b) => b.active !== false)
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));

    const sortedApps = [...(apps || [])]
      .filter((a) => a.active !== false)
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));

    const sortedSections = [...(sections && sections.length > 0 ? sections : DEFAULT_SECTIONS)]
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));

    const uid = authUser?.uid || url.searchParams.get("uid") || "";
    let userDoc = null;
    if (uid) {
      userDoc = await firebaseStore.getDoc("users", uid).catch(() => null);
    }

    return sendJson(200, {
      config: cfg,
      banners: sortedBanners,
      sections: sortedSections,
      apps: sortedApps,
      userFavorites: Array.isArray(userDoc?.favoriteAppIds) ? userDoc.favoriteAppIds : [],
      userReminders: Array.isArray(userDoc?.reminderAppIds) ? userDoc.reminderAppIds : [],
      user: userDoc || null
    });
  }

  // 4. Notifications
  if (method === "GET" && pathname === "/api/v1/notifications") {
    const cfg = await getCachedConfig();
    const { data: notifications } = await cache.getOrLoad(
      "notifications:list",
      NOTIF_TTL,
      () => firebaseStore.listCollection("notifications", 50),
      DEFAULT_NOTIFICATIONS
    );
    const active = [...(notifications || [])]
      .filter((n) => n.active !== false)
      .sort((a, b) => (Number(b.createdAtMillis || b.createdAt) || 0) - (Number(a.createdAtMillis || a.createdAt) || 0));

    return sendJson(200, {
      notifications: active,
      notifVersion: Number(cfg.notifVersion) || 1
    });
  }

  // 5. Premium Lounge Catalog
  if (method === "GET" && pathname === "/api/v1/premium") {
    const cfg = await getCachedConfig();
    const [{ data: apps }, { data: posts }] = await Promise.all([
      cache.getOrLoad("premium:apps", CATALOG_TTL, () => firebaseStore.listCollection("premiumApps", 80), DEFAULT_PREMIUM_APPS),
      cache.getOrLoad("premium:posts", CATALOG_TTL, () => firebaseStore.listCollection("premiumPosts", 80), DEFAULT_PREMIUM_POSTS)
    ]);

    return sendJson(200, {
      apps: [...(apps || [])].filter((a) => a.active !== false).sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)),
      posts: [...(posts || [])].filter((p) => p.active !== false).sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)),
      config: cfg
    });
  }

  // 6. Track App Open / Download
  const openMatch = pathname.match(/^\/api\/v1\/apps\/([^/]+)\/open$/);
  if (method === "POST" && openMatch) {
    const appId = decodeURIComponent(openMatch[1]);
    const uid = authUser?.uid || String(body.uid || "anon").trim();
    const dlDocId = `${uid}_${appId}`;
    const existingDl = await firebaseStore.getDoc("downloads", dlDocId).catch(() => null);
    const firstDownload = !existingDl;
    const opens = (Number(existingDl?.opens) || 0) + 1;

    await firebaseStore.upsertDoc("downloads", dlDocId, {
      uid,
      appId,
      opens,
      firstOpenedAt: existingDl?.firstOpenedAt || Date.now(),
      lastOpenedAt: Date.now()
    });

    const appDoc = await firebaseStore.getDoc("apps", appId).catch(() => null);
    let downloadsCount = Number(appDoc?.downloadsCount) || 0;
    let openCount = Number(appDoc?.openCount) || downloadsCount;
    if (appDoc) {
      if (firstDownload) downloadsCount += 1;
      openCount += 1;
      await firebaseStore.upsertDoc("apps", appId, { downloadsCount, openCount });
      cache.invalidate("catalog:apps");
    }

    if (uid && uid !== "anon") {
      const userDoc = await firebaseStore.getDoc("users", uid).catch(() => null);
      if (userDoc) {
        await firebaseStore.upsertDoc("users", uid, {
          totalAppOpens: (Number(userDoc.totalAppOpens) || 0) + 1,
          lastActive: Date.now()
        });
      }
    }

    return sendJson(200, {
      status: "ok",
      appId,
      firstDownload,
      downloadsCount,
      openCount
    });
  }

  // 7. User Sync (on login / startup)
  if (method === "POST" && pathname === "/api/v1/users/sync") {
    const uid = authUser?.uid || String(body.uid || "").trim();
    if (!uid) return sendJson(400, { error: "Missing uid or valid Bearer token" });

    const existing = await firebaseStore.getDoc("users", uid).catch(() => null);
    const payload = {
      uid,
      displayName: String(body.displayName || existing?.displayName || authUser?.name || "Ninja User").trim(),
      email: String(body.email || existing?.email || authUser?.email || "").trim().toLowerCase(),
      photoUrl: String(body.photoUrl || existing?.photoUrl || authUser?.picture || "").trim(),
      phoneNumber: String(body.phoneNumber ?? existing?.phoneNumber ?? "").trim(),
      device: String(body.device || existing?.device || "Android").trim(),
      appVersion: String(body.appVersion || existing?.appVersion || "2.0.0").trim(),
      theme: String(body.theme || existing?.theme || "dark").trim(),
      favoriteAppIds: Array.isArray(existing?.favoriteAppIds) ? existing.favoriteAppIds : [],
      reminderAppIds: Array.isArray(existing?.reminderAppIds) ? existing.reminderAppIds : [],
      totalAppOpens: Number(existing?.totalAppOpens) || 0,
      isPremium: Boolean(existing?.isPremium),
      premiumPlan: existing?.premiumPlan || "",
      premiumKey: existing?.premiumKey || "",
      premiumActivatedAtMillis: Number(existing?.premiumActivatedAtMillis) || 0,
      premiumExpiresAtMillis: Number(existing?.premiumExpiresAtMillis) || 0,
      createdAt: existing?.createdAt || Date.now(),
      lastActive: Date.now(),
      lastSeenAt: Date.now()
    };

    const saved = await firebaseStore.upsertDoc("users", uid, payload);
    return sendJson(200, { user: saved });
  }

  // 8. Get Profile
  if (method === "GET" && pathname === "/api/v1/users/profile") {
    const uid = authUser?.uid || url.searchParams.get("uid") || "";
    if (!uid) return sendJson(400, { error: "Missing uid" });
    const user = await firebaseStore.getDoc("users", uid);
    return sendJson(200, { user: user || null });
  }

  // 9. Update Profile
  if (method === "PUT" && pathname === "/api/v1/users/profile") {
    const uid = authUser?.uid || String(body.uid || "").trim();
    if (!uid) return sendJson(400, { error: "Missing uid" });
    const patch = { lastActive: Date.now() };
    if (body.displayName !== undefined) patch.displayName = String(body.displayName).trim().slice(0, 80);
    if (body.phoneNumber !== undefined) patch.phoneNumber = String(body.phoneNumber).trim().slice(0, 32);
    if (body.theme !== undefined) patch.theme = String(body.theme).trim().slice(0, 16);
    const user = await firebaseStore.upsertDoc("users", uid, patch);
    return sendJson(200, { user });
  }

  // 10. Heartbeat
  if (method === "POST" && pathname === "/api/v1/users/heartbeat") {
    const uid = authUser?.uid || String(body.uid || "").trim();
    if (!uid) return sendJson(200, { status: "ignored" });
    await firebaseStore.upsertDoc("users", uid, {
      lastActive: Date.now(),
      lastSeenAt: Date.now(),
      ...(body.theme ? { theme: String(body.theme) } : {})
    });
    return sendJson(200, { status: "ok" });
  }

  // 11. Toggle Favorite
  if (method === "POST" && pathname === "/api/v1/users/favorites") {
    const uid = authUser?.uid || String(body.uid || "").trim();
    const appId = String(body.appId || "").trim();
    const favorite = Boolean(body.favorite);
    if (!uid || !appId) return sendJson(400, { error: "Missing uid or appId" });

    const existing = (await firebaseStore.getDoc("users", uid).catch(() => null)) || { favoriteAppIds: [] };
    const set = new Set(Array.isArray(existing.favoriteAppIds) ? existing.favoriteAppIds : []);
    if (favorite) set.add(appId);
    else set.delete(appId);
    const favoriteAppIds = Array.from(set);
    await firebaseStore.upsertDoc("users", uid, { favoriteAppIds, lastActive: Date.now() });
    return sendJson(200, { favoriteAppIds });
  }

  // 12. Toggle Reminder
  if (method === "POST" && pathname === "/api/v1/users/reminders") {
    const uid = authUser?.uid || String(body.uid || "").trim();
    const appId = String(body.appId || "").trim();
    const notifyMe = Boolean(body.notifyMe);
    if (!uid || !appId) return sendJson(400, { error: "Missing uid or appId" });

    const existing = (await firebaseStore.getDoc("users", uid).catch(() => null)) || { reminderAppIds: [] };
    const set = new Set(Array.isArray(existing.reminderAppIds) ? existing.reminderAppIds : []);
    if (notifyMe) set.add(appId);
    else set.delete(appId);
    const reminderAppIds = Array.from(set);
    await firebaseStore.upsertDoc("users", uid, { reminderAppIds, lastActive: Date.now() });
    return sendJson(200, { reminderAppIds });
  }

  // 13. Delete Account
  if (method === "DELETE" && pathname === "/api/v1/users/account") {
    const uid = authUser?.uid || url.searchParams.get("uid") || String(body.uid || "");
    if (!uid) return sendJson(400, { error: "Missing uid" });
    await firebaseStore.deleteDoc("users", uid);
    return sendJson(200, { status: "deleted", uid });
  }

  // 14. Notification Event Analytics
  if (method === "POST" && pathname === "/api/v1/notifications/event") {
    const notifId = String(body.notifId || "").trim();
    const type = String(body.type || "delivered").trim();
    const uid = authUser?.uid || String(body.uid || "anon").trim();
    if (!notifId) return sendJson(400, { error: "Missing notifId" });
    await firebaseStore.addDoc("notificationEvents", {
      notifId,
      type,
      uid,
      createdAt: Date.now()
    });
    return sendJson(200, { status: "ok" });
  }

  // 15. Redeem Premium VIP Key
  if (method === "POST" && pathname === "/api/v1/premium/redeem") {
    const uid = authUser?.uid || String(body.uid || "").trim();
    const email = String(authUser?.email || body.email || "").trim().toLowerCase();
    const rawCode = String(body.keyCode || body.code || "").trim().toUpperCase();
    if (!uid) return sendJson(401, { error: "Please sign in with Google before redeeming a VIP key." });
    if (rawCode.length < 6) return sendJson(400, { error: "Invalid key format. Please enter a valid VIP key." });

    const keyDoc = await firebaseStore.getDoc("premiumKeys", rawCode);
    if (!keyDoc) {
      return sendJson(404, { error: "Key not found. Please check your key or contact Admin on Telegram." });
    }
    if (keyDoc.revoked || keyDoc.active === false) {
      return sendJson(403, { error: "This key has been revoked or deactivated." });
    }
    if (keyDoc.allowedEmail && email && String(keyDoc.allowedEmail).toLowerCase() !== email) {
      return sendJson(403, { error: `This key is reserved exclusively for ${keyDoc.allowedEmail}.` });
    }
    if (keyDoc.claimed && keyDoc.claimedByUid && keyDoc.claimedByUid !== uid) {
      return sendJson(409, { error: "This VIP key has already been claimed by another Google account." });
    }

    const durationDays = Math.max(0, Number(keyDoc.durationDays ?? 365));
    const now = Date.now();
    const expiresAtMillis =
      keyDoc.expiresAtMillis && keyDoc.claimedByUid === uid
        ? Number(keyDoc.expiresAtMillis)
        : durationDays > 0
          ? now + durationDays * 86_400_000
          : 0;
    const planLabel = String(keyDoc.planLabel || "VIP Pass");

    await firebaseStore.upsertDoc("premiumKeys", rawCode, {
      claimed: true,
      claimedByUid: uid,
      claimedByEmail: email,
      claimedAtMillis: keyDoc.claimedAtMillis || now,
      expiresAtMillis
    });

    const user = await firebaseStore.upsertDoc("users", uid, {
      uid,
      email,
      isPremium: true,
      premiumPlan: planLabel,
      premiumKey: rawCode,
      premiumActivatedAtMillis: now,
      premiumExpiresAtMillis: expiresAtMillis,
      lastActive: now
    });

    return sendJson(200, {
      status: "activated",
      planLabel,
      durationDays,
      expiresAtMillis,
      user
    });
  }

  // 16. Submit Donation Proof
  if (method === "POST" && pathname === "/api/v1/donations") {
    const uid = authUser?.uid || String(body.uid || "guest").trim();
    const name = String(body.name || "").trim();
    const email = String(body.email || authUser?.email || "").trim().toLowerCase();
    const transactionId = String(body.transactionId || "").trim();
    const amount = Number(body.amount) || 0;
    const planLabel = String(body.planLabel || "").trim();
    const message = String(body.message || "").trim();
    const screenshotBase64 = String(body.screenshotBase64 || "").trim();

    if (!name || !transactionId) {
      return sendJson(400, { error: "Name aur Transaction ID / UTR required hai." });
    }

    const saved = await firebaseStore.addDoc("donations", {
      uid,
      name,
      email,
      transactionId,
      amount,
      planLabel,
      message,
      screenshotBase64,
      kind: "donation",
      verificationStatus: "SUBMITTED",
      createdAt: Date.now()
    });
    return sendJson(201, { status: "submitted", id: saved.id });
  }

  // 17. Smart Payment Screenshot Verification (VIP Pass / Donate Proof)
  if (method === "POST" && pathname === "/api/v1/payment/verify-screenshot") {
    const cfg = await getCachedConfig();
    const uid = authUser?.uid || String(body.uid || "guest").trim();
    const email = String(authUser?.email || body.email || "").trim().toLowerCase();
    const displayName = String(body.name || authUser?.name || "Ninja User").trim();
    const kind = String(body.kind || "vip").toLowerCase();
    const planLabel = String(body.planLabel || "VIP Pass").trim();
    const expectedAmount = Number(body.expectedAmount) || 0;
    const ocrText = String(body.ocrText || "");
    const ocrLower = normalizePayeeText(ocrText);
    const screenshotBase64 = String(body.screenshotBase64 || "").trim();
    const utr = extractUtrFromText(ocrText, body.transactionId);

    if (!isValidImagePayload(screenshotBase64)) {
      return sendJson(400, {
        verified: false,
        status: "INVALID_IMAGE",
        message: "Valid payment screenshot upload karein."
      });
    }

    const payeeMatched = checkPayeeMatch(ocrLower, cfg.expectedPayeeName);
    const cueMatched = checkPaymentSuccessCue(ocrLower);
    const amountMatched =
      expectedAmount <= 0 ||
      new RegExp(`(?:₹|rs\\.?|inr|\\s|^)${expectedAmount}(?:\\.00|\\b)`, "i").test(ocrText);

    // Check duplicate UTR
    const existingDonations = await firebaseStore.listCollection("donations", 100).catch(() => []);
    const duplicateUtr =
      utr.length >= 8 &&
      existingDonations.some(
        (d) =>
          String(d.transactionId || "").trim().toUpperCase() === utr.toUpperCase() &&
          d.uid !== uid
      );

    if (duplicateUtr) {
      return sendJson(409, {
        verified: false,
        status: "DUPLICATE_UTR",
        message: "Ye Transaction ID / UTR pehle se use ho chuki hai. Real naya payment screenshot upload karein."
      });
    }

    const allVerified = payeeMatched && cueMatched && amountMatched && utr.length >= 6;
    const verificationStatus = allVerified ? "VERIFIED_BY_SYSTEM" : "PENDING_ADMIN_REVIEW";
    const proofId = `proof_${crypto.randomUUID().slice(0, 10)}`;

    await firebaseStore.upsertDoc("donations", proofId, {
      uid,
      name: displayName,
      email,
      transactionId: utr || "OCR_PENDING",
      amount: expectedAmount,
      planLabel,
      message: String(body.message || `Payment Proof (${verificationStatus})`).trim(),
      ocrExcerpt: ocrText.slice(0, 400),
      payeeMatched,
      amountMatched,
      cueMatched,
      screenshotBase64,
      kind: kind === "vip" ? "vip_verification" : "donation",
      verificationStatus,
      createdAt: Date.now()
    });

    if (allVerified) {
      let autoUnlocked = false;
      if (kind === "vip" && uid && uid !== "guest") {
        const now = Date.now();
        const durationDays = expectedAmount >= (Number(cfg.premiumQr2Amount) || 400) ? 365 : 180;
        const expiresAtMillis = now + durationDays * 86_400_000;
        await firebaseStore.upsertDoc("users", uid, {
          uid,
          email,
          isPremium: true,
          premiumPlan: planLabel,
          premiumKey: `UPI-${utr.slice(-8)}`,
          premiumActivatedAtMillis: now,
          premiumExpiresAtMillis: expiresAtMillis,
          lastActive: now
        });
        autoUnlocked = true;
      }

      return sendJson(200, {
        verified: true,
        autoUnlocked,
        status: "VERIFIED",
        proofId,
        utr,
        payeeName: cfg.expectedPayeeName || "आयुष सिंह राणा",
        message: autoUnlocked
          ? "Payment Verified! Payee (आयुष सिंह राणा), amount aur UTR match ho gaya — VIP Pass aapke Gmail par activate ho gaya!"
          : "Payment Verified! Payee (आयुष सिंह राणा), amount aur UTR match ho gaya. Proof save ho gaya hai!"
      });
    }

    const reasons = [];
    if (!payeeMatched) reasons.push(`Payee "${cfg.expectedPayeeName || "आयुष सिंह राणा"}"`);
    if (!amountMatched && expectedAmount > 0) reasons.push(`Amount ₹${expectedAmount}`);
    if (!cueMatched) reasons.push("Payment Success status");
    if (utr.length < 6) reasons.push("12-digit UTR/Ref number");

    return sendJson(200, {
      verified: false,
      status: "PENDING_REVIEW",
      proofId,
      utr,
      missingChecks: reasons,
      message:
        reasons.length > 0
          ? `Screenshot submit ho gaya (Admin Review): Missing clear check for ${reasons.join(", ")}.`
          : "Screenshot submit ho gaya. Admin verify karke VIP activate kar denge."
    });
  }

  return false;
}
