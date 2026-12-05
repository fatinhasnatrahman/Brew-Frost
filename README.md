# Brew & Frost POS

Cloud Point of Sale and café operations suite for **Brew & Frost** (Dhaka, currency `৳`), built with React 19, TypeScript, Vite, Tailwind CSS 4, Firebase Authentication, Cloud Firestore, and Firebase Cloud Functions (Blaze plan).

## Features & Hardened Architecture

- **Server-Enforced Staff Auth & RBAC (Cloud Functions + Custom Claims)**
  - Google Sign-In authenticates the café owner / terminal bootstrap session (`owners/{ownerUid}`).
  - Staff sign-in (`staffSignIn`), creation (`createStaff`), updates (`updateStaff`), deletion (`deleteStaff`), owner PIN recovery (`ownerResetAdminPin`), and sensitive admin overrides (`verifyAdminAction`) run in TypeScript Cloud Functions (`/functions`).
  - PINs are salted per user and hashed with `crypto.scryptSync` inside server-only `staff_secrets/{profileId}` (denied to all clients in `firestore.rules`). Brute-force attempts are rate-limited with lockout after repeated failures.
  - `staffSignIn` mints a Firebase custom token carrying `{ role: 'admin' | 'cashier', staffId, cafeUid }`. Firestore security rules enforce admin vs. cashier permissions directly from `request.auth.token`.
- **Multi-Tenant Owner Isolation**
  - No email addresses are hard-coded in `firestore.rules`. Ownership is data-driven via `owners/{ownerUid}` created during first-owner setup.
- **Synced Counter State**
  - Held orders (`held_orders`) and active carts (`active_carts`) sync to Firestore with `localStorage` as an instant cache.
- **Raw-Material Recipe Auto-Deduction**
  - Menu products support optional raw-material `recipe` ingredients (`inventory_items`) and configurable modifier deductions (`modifierIngredientMap`).
  - Sales atomically deduct raw materials inside the checkout transaction and write `inventory_logs` (`action: 'sale'`, `referenceNo`). Restocked returns and voids reverse deductions (`action: 'return_restock'`).
  - Configurable **Strict** (block sale when raw ingredient is short) vs. **Loose** (warn and clamp at `0`) mode in **Settings → Menu**.
- **Offline Checkout & Persistent Local Cache**
  - Firestore runs with IndexedDB `persistentLocalCache` and multi-tab support.
  - Offline orders queue in IndexedDB with idempotency keys and provisional receipt numbers (`OFF-<deviceId>-<n>`), print a `*** PROVISIONAL — OFFLINE ORDER ***` slip, and replay sequentially on reconnect without duplicates. Failed replays remain queued for Manager review.
- **Transactional Shifts & Z-Reports**
  - `closeShift` runs inside a Firestore `runTransaction` reading live server `expectedCash`, verifying `status === 'open'`, and using a `txVersion` conflict counter incremented by every shift-linked invoice, return, void, expense, purchase, or cash event.

---

## Local Development

### Prerequisites
- Node.js 20+
- Firebase CLI (`npm install -g firebase-tools`) for deploying Cloud Functions, rules, or running the Firestore Emulator (requires Java 17+ for the emulator).

### Install & Run
```bash
# Install web app dependencies
npm install

# Install Cloud Functions dependencies
npm --prefix functions install

# Start Vite dev server on port 3000
npm run dev
```

### Verification Commands
```bash
# Type-check frontend
npm run lint

# Build production bundle (dist/)
npm run build

# Build Cloud Functions
npm --prefix functions run build

# Lint Firestore security rules
npx eslint firestore.rules

# Run automated Firestore security rules tests (requires Firebase Emulator + Java)
firebase emulators:exec --only firestore "npm run test:rules"
```

---

## Production Deployment (Recommended Order)

> **Important:** Because the updated `firestore.rules` enforces custom claims minted by Cloud Functions, **always deploy Cloud Functions BEFORE deploying `firestore.rules` and the web app.**

1. **Upgrade Firebase project to Blaze plan** (required for Cloud Functions v2):
   - Project: `festive-pivot-54cnq`
   - Firestore Database ID: `ai-studio-78c8ecb7-9c4a-4b09-8655-4f10f8323e88`
2. **Authenticate Firebase CLI**:
   ```bash
   firebase login
   firebase use festive-pivot-54cnq
   ```
3. **Deploy Cloud Functions first**:
   ```bash
   firebase deploy --only functions
   ```
4. **Deploy Firestore Security Rules second**:
   ```bash
   firebase deploy --only firestore:rules
   ```
5. **Build & deploy Web App third**:
   - **Option A — Firebase Hosting**:
     ```bash
     npm run build
     firebase deploy --only hosting
     ```
   - **Option B — cPanel / Static Apache Hosting**:
     ```bash
     npm run build
     ```
     Upload the entire contents of `dist/` (including `dist/.htaccess`, automatically copied from `public/.htaccess` for SPA fallback routing) to your domain's `public_html/` folder.
     Add your custom domain to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In popup works on your domain.

---

## First-Owner Setup, Legacy PIN Migration & Recovery

1. **New Café Setup**:
   - Open the POS URL and sign in with the café owner's Google account.
   - Complete the **Set Up Café** screen to create the first Admin and Cashier profiles. This creates `owners/{ownerUid}`, `staff_profiles/*`, and server-only `staff_secrets/*`.
2. **Upgrading an Existing Café (Legacy SHA-256 PINs)**:
   - On the first sign-in after deployment, `staffSignIn` automatically verifies each staff member's existing legacy SHA-256 PIN, upgrades it to a salted `scrypt` hash in `staff_secrets/{profileId}`, and removes the legacy `pinHash` field from `staff_profiles/{profileId}`.
   - Admins are notified in **Settings → Users** of any remaining unmigrated staff accounts.
3. **Owner Admin PIN Recovery**:
   - If an Admin forgets their PIN or gets locked out after failed attempts, sign in with the café owner's Google account and use **Owner PIN Recovery** on the lock screen (`ownerResetAdminPin`) to set a new Admin PIN and clear any lockout immediately.

---

## Production Security Follow-Up: Firebase App Check

Before scaling or exposing the POS URL publicly, enable **Firebase App Check** to protect Cloud Firestore and callable Cloud Functions from automated abuse:

1. Open **Firebase Console → Build → App Check**.
2. Register your web app with **reCAPTCHA Enterprise** (or **reCAPTCHA v3**).
3. Initialize App Check in `src/lib/firebase.ts` (`initializeAppCheck(app, { provider: new ReCaptchaV3Provider(siteKey), isTokenAutoRefreshEnabled: true })`).
4. Set `{ enforceAppCheck: true }` on callable functions in `functions/src/index.ts` and enforce App Check for Cloud Firestore in the Firebase Console once verified.
