# Brew & Frost POS — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Tenant / Workspace Ownership & Staff Custom Claims**: Every document in all POS collections MUST contain `ownerUid` matching the caller's cafe UID (`request.auth.token.cafeUid` for staff sessions or `request.auth.uid` for verified Google Owners) and maintain immutable `ownerUid` on update. Staff sessions carry server-minted custom claims `{ role: 'admin' | 'cashier', staffId, cafeUid }` issued by Cloud Functions (`staffSignIn` / `setupCafe`).
2. **Server-Side PIN Secrets & RBAC**: PIN hashes (salted `scrypt`) and brute-force lockout counters live in `/staff_secrets/{profileId}`, which denies ALL client reads and writes. `/staff_profiles/{profileId}` denies all client writes and accepts only `admin` or `cashier` roles. Cashiers are allowed in Firestore rules to handle billing (`invoices` create & return/preparation status updates, NEVER void), `held_orders` and `active_carts` within their cafe, `products` (add/edit/delete menu items within their own cafe), `settings.customCategories` updates only, `product_returns` create, `expenses` create, `inventory_items` count-only updates (`currentQty`), `inventory_logs` create, and opening/closing their own shift. Admin-only operations (`suppliers`, `purchases`, `ledger_entries` reads, non-category `settings` writes, `discount_offers` writes, `coupons` writes, `loyalty_customers` creates/PII edits, and financial record deletes) remain denied to Cashiers.
3. **Temporal Integrity**: Every document MUST set `createdAt == request.time` on creation, preserve `createdAt == existing().createdAt` on update, and set `updatedAt == request.time` on both create and update.
4. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. **No Blanket List Reads & No `get()` in `allow list`**: Every `allow list` rule enforces `isCafeMember(existing().ownerUid)` or `isCafeAdmin(existing().ownerUid)` using only JWT token claims with zero Firestore `get()`/`exists()` calls.
6. **Strict Key Allowlists & Bounded Arrays**: Every `create` checks `hasAll` + `hasOnly` (blocking shadow fields). Every `update` validates the full entity via `isValid[Entity](incoming())` AND restricts modified keys via `affectedKeys().hasOnly(...)`. All list fields (`items`, `payments`, `cashEvents`) are strictly size-bounded (`<= 50` or `<= 5`).
7. **Terminal State Locking**: Closed shifts (`status == 'closed'`) and fully returned/voided invoices (`status in ['returned', 'voided']`) cannot be mutated by Cashier updates.
8. **PII Isolation**: Collections holding customer/supplier/staff PII (`loyalty_customers`, `suppliers`, `staff_profiles`) restrict both `get` and `list` strictly to the owning verified cafe account / staff claims.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Read**: `GET /products/prod-1` with `auth: null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `GET /loyalty_customers/c1` with `email: 'owner@example.com'`, `email_verified: false` (and no staff custom claims) -> `PERMISSION_DENIED`. No email address receives cross-tenant super-admin access; ownership is strictly UID/claim-based (`owners/{uid}` + `cafeUid`).
3. **Cross-Tenant Owner Spoof**: `CREATE /products/p1` with `ownerUid: 'victim-uid'` while signed in as `'attacker-uid'` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `CREATE /products/p1` with all valid fields plus `isAdmin: true` -> `PERMISSION_DENIED`.
5. **ID Poisoning**: `CREATE /products/invalid..path..1500chars` -> `PERMISSION_DENIED`.
6. **Client Timestamp Forge**: `CREATE /invoices/inv1` with `createdAt: '2020-01-01'` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Immutable Field Tamper**: `UPDATE /invoices/inv1` changing `ownerUid` or `createdAt` or `invoiceNumber` -> `PERMISSION_DENIED`.
8. **Invalid Loyalty Serial Pattern**: `CREATE /loyalty_customers/c1` with `serialNumber: 'HACK-123'` (fails `^BF-LOY-[0-9]{4,}$`) -> `PERMISSION_DENIED`.
9. **Unbounded Array Flood**: `CREATE /invoices/inv1` with `items` array of length 100 (`> 50`) -> `PERMISSION_DENIED`.
10. **Value Poisoning on Allowed Key**: `UPDATE /products/p1` changing `sellingPrice` to `"free"` (string instead of number) -> `PERMISSION_DENIED`.
11. **Terminal Shift Reopen Tamper**: `UPDATE /shifts/s1` when `existing().status == 'closed'` -> `PERMISSION_DENIED` (for non-admin).
12. **PII Cross-Account List**: `LIST /loyalty_customers` without `where('ownerUid', '==', cafeUid)` -> `PERMISSION_DENIED`.
