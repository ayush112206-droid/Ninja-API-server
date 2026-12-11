# Ninja Universe Backend API (`https://ninja.codexraj.site`)

Yeh standalone Node.js (v18/20+) server hai jo **Firebase Firestore ko sirf Server-Side par use karta hai**. Android app aur Admin Panel seedha is API se connect hote hain — isse Firebase client quota kabhi exhaust nahi hota aur app fast + zero-downtime chalta hai!

## Key Features
- **Zero External Dependency Core**: Ultra-fast cold start (~15ms on Vercel Serverless / Render / VPS).
- **3-Tier Resilient Cache**: RAM TTL cache + `/tmp` disk snapshot + seeded defaults (agar Firebase busy ho toh stale cache se server chalta rehta hai).
- **Multi-Firebase Failover**: `FIREBASE_SERVICE_ACCOUNT_JSON` + optional `FIREBASE_BACKUP_POOL_JSON`.
- **Smart Payment Proof Verification**: `/api/v1/payment/verify-screenshot` payee name (`आयुष सिंह राणा`), exact amount (`₹299`/`₹400`), payment success markers aur duplicate UTR check karta hai.

---

## Option 1: Vercel par Deploy Karein (Recommended for `ninja.codexraj.site`)
1. `backend-server-api` folder ko GitHub repo me push karein ya Vercel CLI run karein:
   ```bash
   cd backend-server-api
   npx vercel --prod
   ```
2. Vercel Project Settings → **Environment Variables** me add karein:
   - `FIREBASE_PROJECT_ID` = `gen-lang-client-0878302267`
   - `FIREBASE_DATABASE_ID` = `ai-studio-android-ninjauni-5348abea-d7ca-4ee4-ae91-9131587f81e9`
   - `FIREBASE_SERVICE_ACCOUNT_JSON` = *(Firebase Console → Project Settings → Service Accounts → Generate new private key JSON content single-line)*
   - `ADMIN_SECRET` = *(Apna strong admin password/secret)*
   - `PUBLIC_DOMAIN` = `https://ninja.codexraj.site`
3. Vercel Settings → **Domains** me `ninja.codexraj.site` add karein aur Cloudflare/DNS par CNAME point karein.

## Option 2: Render / Railway / VPS
- `render.yaml` ready hai — Render me **New Blueprint** ya **Web Service** (`node index.js`) select karein aur same Environment Variables set karein.
- Local check karne ke liye:
  ```bash
  node test/api.test.js
  node index.js
  ```
