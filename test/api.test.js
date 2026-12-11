import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { requestHandler } from "../index.js";

async function startTestServer() {
  const server = http.createServer(requestHandler);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

test("Ninja Universe Backend API full smoke flow", async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  // 1. Health check
  const healthRes = await fetch(`${srv.baseUrl}/api/v1/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, "ok");

  // 2. Config with ETag
  const cfgRes = await fetch(`${srv.baseUrl}/api/v1/config`);
  assert.equal(cfgRes.status, 200);
  const cfg = await cfgRes.json();
  assert.equal(cfg.config.appName, "Ninja Universe");
  assert.equal(cfg.config.expectedPayeeName, "आयुष सिंह राणा");
  assert.equal(cfg.config.donateQr1Amount, 299);
  assert.equal(cfg.config.donateQr2Amount, 400);

  // 3. Home feed
  const homeRes = await fetch(`${srv.baseUrl}/api/v1/home`);
  assert.equal(homeRes.status, 200);
  const home = await homeRes.json();
  assert.ok(Array.isArray(home.apps) && home.apps.length >= 1);

  // 4. User sync + Favorite + Reminder
  const syncRes = await fetch(`${srv.baseUrl}/api/v1/users/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid: "test_uid_1",
      displayName: "Raj Tester",
      email: "raj@example.com"
    })
  });
  assert.equal(syncRes.status, 200);

  const favRes = await fetch(`${srv.baseUrl}/api/v1/users/favorites`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uid: "test_uid_1", appId: "app_study_hub", favorite: true })
  });
  assert.equal(favRes.status, 200);
  const favData = await favRes.json();
  assert.deepEqual(favData.favoriteAppIds, ["app_study_hub"]);

  // 5. Admin creates VIP key & User redeems it
  const keyRes = await fetch(`${srv.baseUrl}/api/admin/premium-keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code: "NINJA-TEST-9999",
      planLabel: "1 Year VIP",
      durationDays: 365
    })
  });
  assert.equal(keyRes.status, 200);

  const redeemRes = await fetch(`${srv.baseUrl}/api/v1/premium/redeem`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid: "test_uid_1",
      email: "raj@example.com",
      keyCode: "NINJA-TEST-9999"
    })
  });
  assert.equal(redeemRes.status, 200);
  const redeem = await redeemRes.json();
  assert.equal(redeem.status, "activated");
  assert.equal(redeem.user.isPremium, true);

  // 6. Payment screenshot verification matching Payee आयुष सिंह राणा & ₹299
  const dummyBase64 = "data:image/jpeg;base64," + "A".repeat(200);
  const verifyRes = await fetch(`${srv.baseUrl}/api/v1/payment/verify-screenshot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid: "test_uid_1",
      name: "Raj Tester",
      email: "raj@example.com",
      kind: "vip",
      planLabel: "6 Months Starter Pass",
      expectedAmount: 299,
      transactionId: "432198765432",
      ocrText: "Payment successful ₹299 Paid to आयुष सिंह राणा UPI Ref 432198765432 Google Pay",
      screenshotBase64: dummyBase64
    })
  });
  assert.equal(verifyRes.status, 200);
  const verifyData = await verifyRes.json();
  assert.equal(verifyData.verified, true);
  assert.equal(verifyData.status, "VERIFIED");

  // 7. Reusing same UTR by another user is blocked
  const dupRes = await fetch(`${srv.baseUrl}/api/v1/payment/verify-screenshot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      uid: "test_uid_2",
      name: "Fake User",
      expectedAmount: 299,
      transactionId: "432198765432",
      ocrText: "Paid ₹299 to Ayush Singh Rana UTR 432198765432",
      screenshotBase64: dummyBase64
    })
  });
  assert.equal(dupRes.status, 409);
});
