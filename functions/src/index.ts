import * as crypto from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { CallableRequest, HttpsError, onCall } from 'firebase-functions/v2/https';

const app = initializeApp();
const databaseId = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-78c8ecb7-9c4a-4b09-8655-4f10f8323e88';
const db = databaseId === '(default)' ? getFirestore(app) : getFirestore(app, databaseId);
const auth = getAuth(app);

type StaffRole = 'admin' | 'cashier';

interface StaffSecretDoc {
  ownerUid: string;
  salt: string;
  scryptHash: string;
  failedAttempts: number;
  lockoutUntil: Timestamp | null;
  updatedAt?: FirebaseFirestore.Timestamp;
}

interface StaffProfileDoc {
  ownerUid: string;
  name: string;
  role: StaffRole;
  active: boolean;
  pinMigrated?: boolean;
  pinHash?: string; // Legacy SHA-256 field removed upon migration
}

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const SCRYPT_KEYLEN = 64;
const MAX_FREE_ATTEMPTS = 5;

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function makeSafeId(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex');
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function hashPinScrypt(pin: string): { salt: string; scryptHash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin.trim(), salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return { salt, scryptHash: derived.toString('hex') };
}

function verifyPinScrypt(pin: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(pin.trim(), salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Verifies legacy SHA-256 hashes strictly for one-time automatic migration to scrypt.
 */
function verifyLegacySha256(pin: string, ownerUid: string, expectedHex: string): boolean {
  try {
    const input = `brew-and-frost:${ownerUid}:${pin.trim()}`;
    const candidate = crypto.createHash('sha256').update(input, 'utf8').digest('hex');
    const a = Buffer.from(candidate, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function computeLockoutMs(failedAttempts: number): number {
  if (failedAttempts >= 10) return 15 * 60 * 1000;
  if (failedAttempts >= 8) return 5 * 60 * 1000;
  if (failedAttempts >= MAX_FREE_ATTEMPTS) return 60 * 1000;
  return 0;
}

interface CallerContext {
  cafeUid: string;
  isGoogleOwner: boolean;
  isAdmin: boolean;
  staffId: string | null;
}

function requireCaller(req: CallableRequest<unknown>): CallerContext {
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const token = req.auth.token as Record<string, unknown>;
  const tokenCafeUid = typeof token.cafeUid === 'string' ? token.cafeUid : null;
  const tokenRole = typeof token.role === 'string' ? token.role : null;
  const tokenStaffId = typeof token.staffId === 'string' ? token.staffId : null;

  if (tokenCafeUid && (tokenRole === 'admin' || tokenRole === 'cashier') && tokenStaffId) {
    return {
      cafeUid: tokenCafeUid,
      isGoogleOwner: false,
      isAdmin: tokenRole === 'admin',
      staffId: tokenStaffId,
    };
  }

  if (token.email_verified === true) {
    return {
      cafeUid: req.auth.uid,
      isGoogleOwner: true,
      isAdmin: true,
      staffId: null,
    };
  }

  throw new HttpsError('permission-denied', 'Verified cafe owner or staff session required.');
}

function requireAdminCaller(req: CallableRequest<unknown>): CallerContext {
  const ctx = requireCaller(req);
  if (!ctx.isAdmin) {
    throw new HttpsError('permission-denied', 'Admin privileges required.');
  }
  return ctx;
}

function validatePin(pin: unknown): string {
  if (typeof pin !== 'string' || pin.trim().length < 4 || pin.trim().length > 32) {
    throw new HttpsError('invalid-argument', 'PIN/password must be between 4 and 32 characters.');
  }
  return pin.trim();
}

function validateRole(role: unknown): StaffRole {
  if (role !== 'admin' && role !== 'cashier') {
    throw new HttpsError('invalid-argument', 'Role must be admin or cashier.');
  }
  return role;
}

function validateProfileId(id: unknown): string {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    throw new HttpsError('invalid-argument', 'Invalid staff profile ID.');
  }
  return id;
}

async function mintStaffToken(
  cafeUid: string,
  profileId: string,
  role: StaffRole,
): Promise<string> {
  const staffUid = `staff_${cafeUid}_${profileId}`;
  return auth.createCustomToken(staffUid, {
    role,
    staffId: profileId,
    cafeUid,
  });
}

/**
 * Bootstraps a new cafe workspace for a verified Google Owner.
 * Creates owners/{uid}, initial Admin & Cashier profiles (without pinHash),
 * salted scrypt secrets in staff_secrets/, counters, and default settings.
 */
export const setupCafe = onCall({ cors: true }, async (req) => {
  const caller = requireCaller(req);
  if (!caller.isGoogleOwner) {
    throw new HttpsError('permission-denied', 'Only the verified Google owner can initialize a cafe.');
  }

  const data = (req.data || {}) as {
    adminName?: string;
    adminPin?: string;
    cashierName?: string;
    cashierPin?: string;
    loadStarterData?: boolean;
  };

  const adminName = (typeof data.adminName === 'string' ? data.adminName.trim() : '') || 'Cafe Admin';
  const cashierName =
    (typeof data.cashierName === 'string' ? data.cashierName.trim() : '') || 'Front Cashier';
  const adminPin = validatePin(data.adminPin);
  const cashierPin = validatePin(data.cashierPin);
  const loadStarterData = Boolean(data.loadStarterData);
  const ownerUid = caller.cafeUid;
  const ownerEmail =
    typeof req.auth?.token.email === 'string' ? req.auth.token.email.slice(0, 120) : '';

  const existingStaff = await db
    .collection('staff_profiles')
    .where('ownerUid', '==', ownerUid)
    .limit(1)
    .get();
  if (!existingStaff.empty) {
    throw new HttpsError('already-exists', 'Cafe staff profiles are already set up.');
  }

  const adminId = makeSafeId('staff_admin');
  const cashierId = makeSafeId('staff_cashier');
  const adminSecret = hashPinScrypt(adminPin);
  const cashierSecret = hashPinScrypt(cashierPin);

  const batch = db.batch();
  const now = FieldValue.serverTimestamp();

  batch.set(db.doc(`owners/${ownerUid}`), {
    ownerUid,
    email: ownerEmail,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(db.doc(`staff_profiles/${adminId}`), {
    ownerUid,
    name: adminName.slice(0, 80),
    role: 'admin',
    active: true,
    pinMigrated: true,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(db.doc(`staff_secrets/${adminId}`), {
    ownerUid,
    salt: adminSecret.salt,
    scryptHash: adminSecret.scryptHash,
    failedAttempts: 0,
    lockoutUntil: null,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(db.doc(`staff_profiles/${cashierId}`), {
    ownerUid,
    name: cashierName.slice(0, 80),
    role: 'cashier',
    active: true,
    pinMigrated: true,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(db.doc(`staff_secrets/${cashierId}`), {
    ownerUid,
    salt: cashierSecret.salt,
    scryptHash: cashierSecret.scryptHash,
    failedAttempts: 0,
    lockoutUntil: null,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(
    db.doc(`counters/${ownerUid}_seq`),
    {
      ownerUid,
      invoiceSeq: 1000,
      loyaltySeq: 0,
      purchaseSeq: 0,
      returnSeq: 0,
      createdAt: now,
      updatedAt: now,
    },
    { merge: true },
  );

  batch.set(
    db.doc(`settings/${ownerUid}_cafe`),
    {
      ownerUid,
      cafeName: 'Brew & Frost',
      tagline: 'Coffee & Ice Cream',
      address: 'Dhaka, Bangladesh',
      phone: '+880 1700-000000',
      taxRate: 0,
      currency: '৳',
      loyaltyPointsPerDollar: 1,
      loyaltyRedeemPoints: 500,
      loyaltyRedeemValue: 100,
      seeded: loadStarterData,
      receiptHeader: 'COFFEE & ICE CREAM',
      receiptFooter: 'Thank you for visiting Brew & Frost! All prices in BDT.',
      receiptFontSize: 'standard',
      receiptPaperWidth: '80mm',
      showLogo: true,
      showAddress: true,
      showCashier: true,
      showCustomer: true,
      showModifiers: true,
      showLoyalty: true,
      showFooter: true,
      autoPrintReceipt: true,
      createdAt: now,
      updatedAt: now,
    },
    { merge: true },
  );

  await batch.commit();

  const customToken = await mintStaffToken(ownerUid, adminId, 'admin');
  return {
    customToken,
    profile: {
      id: adminId,
      ownerUid,
      name: adminName.slice(0, 80),
      role: 'admin' as StaffRole,
      active: true,
      pinMigrated: true,
    },
  };
});

/**
 * Verifies a staff member's PIN server-side with salted scrypt & rate-limit lockout,
 * seamlessly migrates legacy SHA-256 hashes on first login, and returns a Firebase custom token
 * carrying { role, staffId, cafeUid }.
 */
export const staffSignIn = onCall({ cors: true }, async (req) => {
  const caller = requireCaller(req);
  const data = (req.data || {}) as { profileId?: string; pin?: string };
  const profileId = validateProfileId(data.profileId);
  const pin = validatePin(data.pin);
  const cafeUid = caller.cafeUid;

  const profileRef = db.doc(`staff_profiles/${profileId}`);
  const secretRef = db.doc(`staff_secrets/${profileId}`);

  const result = await db.runTransaction(async (tx) => {
    const [profileSnap, secretSnap] = await Promise.all([
      tx.get(profileRef),
      tx.get(secretRef),
    ]);

    if (!profileSnap.exists) {
      throw new HttpsError('not-found', 'Staff profile not found.');
    }
    const profile = profileSnap.data() as StaffProfileDoc;
    if (profile.ownerUid !== cafeUid || !profile.active) {
      throw new HttpsError('permission-denied', 'This staff account is inactive or belongs to another cafe.');
    }

    const nowMs = Date.now();
    const secret = secretSnap.exists ? (secretSnap.data() as StaffSecretDoc) : null;

    if (secret?.lockoutUntil && secret.lockoutUntil.toMillis() > nowMs) {
      const waitSec = Math.ceil((secret.lockoutUntil.toMillis() - nowMs) / 1000);
      throw new HttpsError(
        'resource-exhausted',
        `Account temporarily locked due to repeated failed attempts. Try again in ${waitSec}s.`,
      );
    }

    let valid = false;
    let migratedLegacyPin = false;

    if (secret && secret.salt && secret.scryptHash) {
      valid = verifyPinScrypt(pin, secret.salt, secret.scryptHash);
    } else if (typeof profile.pinHash === 'string' && profile.pinHash.length >= 16) {
      valid = verifyLegacySha256(pin, cafeUid, profile.pinHash);
      if (valid) {
        migratedLegacyPin = true;
      }
    }

    if (!valid) {
      const nextFails = (secret?.failedAttempts || 0) + 1;
      const lockMs = computeLockoutMs(nextFails);
      const lockoutUntil = lockMs > 0 ? Timestamp.fromMillis(nowMs + lockMs) : null;
      if (secretSnap.exists) {
        tx.update(secretRef, {
          failedAttempts: nextFails,
          lockoutUntil,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.set(secretRef, {
          ownerUid: cafeUid,
          salt: '',
          scryptHash: '',
          failedAttempts: nextFails,
          lockoutUntil,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      const remaining = Math.max(0, MAX_FREE_ATTEMPTS - nextFails);
      const msg =
        lockMs > 0
          ? `Too many failed attempts. Account locked for ${Math.ceil(lockMs / 1000)} seconds.`
          : `Incorrect password (${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining before lockout).`;
      throw new HttpsError('permission-denied', msg);
    }

    // Success: upgrade legacy hash if needed and clear failedAttempts
    if (migratedLegacyPin) {
      const fresh = hashPinScrypt(pin);
      tx.set(secretRef, {
        ownerUid: cafeUid,
        salt: fresh.salt,
        scryptHash: fresh.scryptHash,
        failedAttempts: 0,
        lockoutUntil: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(profileRef, {
        pinHash: FieldValue.delete(),
        pinMigrated: true,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (secretSnap.exists && ((secret?.failedAttempts || 0) > 0 || secret?.lockoutUntil)) {
      tx.update(secretRef, {
        failedAttempts: 0,
        lockoutUntil: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Ensure owners/{cafeUid} exists for existing cafes upgrading cleanly
    const ownerRef = db.doc(`owners/${cafeUid}`);
    const ownerSnap = await tx.get(ownerRef);
    if (!ownerSnap.exists) {
      tx.set(ownerRef, {
        ownerUid: cafeUid,
        email: typeof req.auth?.token.email === 'string' ? req.auth.token.email.slice(0, 120) : '',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      profile: {
        id: profileId,
        ownerUid: cafeUid,
        name: profile.name,
        role: profile.role,
        active: profile.active,
        pinMigrated: true,
      },
      migratedLegacyPin,
    };
  });

  // For Admin logins, also report any remaining legacy staff profiles that still need re-hashing
  let unmigratedProfiles: Array<{ id: string; name: string; role: StaffRole }> = [];
  if (result.profile.role === 'admin') {
    const allStaffSnap = await db
      .collection('staff_profiles')
      .where('ownerUid', '==', cafeUid)
      .get();
    unmigratedProfiles = allStaffSnap.docs
      .filter((d) => {
        const pd = d.data() as StaffProfileDoc;
        return Boolean(pd.pinHash) || pd.pinMigrated !== true;
      })
      .map((d) => {
        const pd = d.data() as StaffProfileDoc;
        return { id: d.id, name: pd.name, role: pd.role };
      });
  }

  const customToken = await mintStaffToken(cafeUid, profileId, result.profile.role);
  return {
    customToken,
    profile: result.profile,
    migratedLegacyPin: result.migratedLegacyPin,
    unmigratedProfiles,
  };
});

/**
 * Admin-only callable to create a new staff account with salted scrypt PIN in staff_secrets.
 */
export const createStaff = onCall({ cors: true }, async (req) => {
  const caller = requireAdminCaller(req);
  const data = (req.data || {}) as {
    name?: string;
    role?: StaffRole;
    pin?: string;
    active?: boolean;
  };
  const name = typeof data.name === 'string' ? data.name.trim().slice(0, 80) : '';
  if (!name) {
    throw new HttpsError('invalid-argument', 'Staff name is required.');
  }
  const role = validateRole(data.role);
  const pin = validatePin(data.pin);
  const active = data.active !== false;

  const profileId = makeSafeId('staff');
  const secret = hashPinScrypt(pin);
  const now = FieldValue.serverTimestamp();

  const batch = db.batch();
  batch.set(db.doc(`staff_profiles/${profileId}`), {
    ownerUid: caller.cafeUid,
    name,
    role,
    active,
    pinMigrated: true,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(db.doc(`staff_secrets/${profileId}`), {
    ownerUid: caller.cafeUid,
    salt: secret.salt,
    scryptHash: secret.scryptHash,
    failedAttempts: 0,
    lockoutUntil: null,
    createdAt: now,
    updatedAt: now,
  });
  await batch.commit();

  return {
    id: profileId,
    ownerUid: caller.cafeUid,
    name,
    role,
    active,
    pinMigrated: true,
  };
});

/**
 * Admin-only callable to update staff name, role, active state, or reset PIN (re-hashing with scrypt).
 */
export const updateStaff = onCall({ cors: true }, async (req) => {
  const caller = requireAdminCaller(req);
  const data = (req.data || {}) as {
    profileId?: string;
    name?: string;
    role?: StaffRole;
    pin?: string;
    active?: boolean;
  };
  const profileId = validateProfileId(data.profileId);
  const name = typeof data.name === 'string' ? data.name.trim().slice(0, 80) : '';
  if (!name) {
    throw new HttpsError('invalid-argument', 'Staff name is required.');
  }
  const role = validateRole(data.role);
  const active = data.active !== false;
  const newPin = data.pin && data.pin.trim().length > 0 ? validatePin(data.pin) : null;

  const allStaffSnap = await db
    .collection('staff_profiles')
    .where('ownerUid', '==', caller.cafeUid)
    .get();
  const targetDoc = allStaffSnap.docs.find((d) => d.id === profileId);
  if (!targetDoc) {
    throw new HttpsError('not-found', 'Staff profile not found.');
  }
  const existing = targetDoc.data() as StaffProfileDoc;

  if (existing.role === 'admin' && existing.active) {
    const wouldLoseAdmin = role !== 'admin' || !active;
    const otherActiveAdmins = allStaffSnap.docs.filter((d) => {
      if (d.id === profileId) return false;
      const p = d.data() as StaffProfileDoc;
      return p.role === 'admin' && p.active;
    });
    if (wouldLoseAdmin && otherActiveAdmins.length === 0) {
      throw new HttpsError(
        'failed-precondition',
        'Cannot deactivate or demote the last active Admin account.',
      );
    }
  }

  const batch = db.batch();
  const now = FieldValue.serverTimestamp();
  const profilePatch: Record<string, unknown> = {
    name,
    role,
    active,
    updatedAt: now,
  };
  if (newPin) {
    const secret = hashPinScrypt(newPin);
    profilePatch.pinHash = FieldValue.delete();
    profilePatch.pinMigrated = true;
    batch.set(db.doc(`staff_secrets/${profileId}`), {
      ownerUid: caller.cafeUid,
      salt: secret.salt,
      scryptHash: secret.scryptHash,
      failedAttempts: 0,
      lockoutUntil: null,
      createdAt: now,
      updatedAt: now,
    });
  }
  batch.update(db.doc(`staff_profiles/${profileId}`), profilePatch);
  await batch.commit();

  return { ok: true };
});

/**
 * Admin-only callable to delete a staff profile and its secret document.
 */
export const deleteStaff = onCall({ cors: true }, async (req) => {
  const caller = requireAdminCaller(req);
  const data = (req.data || {}) as { profileId?: string };
  const profileId = validateProfileId(data.profileId);

  const allStaffSnap = await db
    .collection('staff_profiles')
    .where('ownerUid', '==', caller.cafeUid)
    .get();
  const targetDoc = allStaffSnap.docs.find((d) => d.id === profileId);
  if (!targetDoc) {
    throw new HttpsError('not-found', 'Staff profile not found.');
  }
  const existing = targetDoc.data() as StaffProfileDoc;

  if (existing.role === 'admin' && existing.active) {
    const otherActiveAdmins = allStaffSnap.docs.filter((d) => {
      if (d.id === profileId) return false;
      const p = d.data() as StaffProfileDoc;
      return p.role === 'admin' && p.active;
    });
    if (otherActiveAdmins.length === 0) {
      throw new HttpsError('failed-precondition', 'Cannot delete the last active Admin account.');
    }
  }

  const batch = db.batch();
  batch.delete(db.doc(`staff_profiles/${profileId}`));
  batch.delete(db.doc(`staff_secrets/${profileId}`));
  await batch.commit();

  return { ok: true };
});

/**
 * Owner recovery path: allows the verified Google cafe owner (when signed in directly via Google)
 * to reset an Admin PIN if all Admin PINs are forgotten.
 */
export const ownerResetAdminPin = onCall({ cors: true }, async (req) => {
  const caller = requireCaller(req);
  if (!caller.isGoogleOwner) {
    throw new HttpsError(
      'permission-denied',
      'Sign in directly with the cafe owner Google account to recover an Admin PIN.',
    );
  }
  const data = (req.data || {}) as { profileId?: string; newPin?: string };
  const profileId = validateProfileId(data.profileId);
  const newPin = validatePin(data.newPin);

  const profileRef = db.doc(`staff_profiles/${profileId}`);
  const profileSnap = await profileRef.get();
  if (!profileSnap.exists) {
    throw new HttpsError('not-found', 'Staff profile not found.');
  }
  const profile = profileSnap.data() as StaffProfileDoc;
  if (profile.ownerUid !== caller.cafeUid) {
    throw new HttpsError('permission-denied', 'Profile does not belong to your cafe.');
  }

  const secret = hashPinScrypt(newPin);
  const now = FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.set(db.doc(`staff_secrets/${profileId}`), {
    ownerUid: caller.cafeUid,
    salt: secret.salt,
    scryptHash: secret.scryptHash,
    failedAttempts: 0,
    lockoutUntil: null,
    createdAt: now,
    updatedAt: now,
  });
  batch.update(profileRef, {
    pinHash: FieldValue.delete(),
    pinMigrated: true,
    active: true,
    updatedAt: now,
  });
  await batch.commit();

  return { ok: true };
});

/**
 * Server-side Admin password verification with rate limiting.
 * Supports action: 'verify_only' (e.g., reset confirmation) and action: 'void_invoice'
 * (executes atomic invoice void on the server so cashiers never have direct void rules access).
 */
export const verifyAdminAction = onCall({ cors: true }, async (req) => {
  const caller = requireCaller(req);
  const data = (req.data || {}) as {
    password?: string;
    action?: 'verify_only' | 'void_invoice';
    invoiceId?: string;
    reason?: string;
    restockItems?: boolean;
    voidedBy?: string;
  };
  const password = validatePin(data.password);
  const action = data.action || 'verify_only';
  const cafeUid = caller.cafeUid;

  // Fetch all active Admin profiles for this cafe
  const adminsSnap = await db
    .collection('staff_profiles')
    .where('ownerUid', '==', cafeUid)
    .where('role', '==', 'admin')
    .where('active', '==', true)
    .get();

  if (adminsSnap.empty) {
    throw new HttpsError('failed-precondition', 'No active Admin account found for this cafe.');
  }

  const nowMs = Date.now();
  let matchedAdmin: { id: string; name: string } | null = null;
  let allLockedWaitSec = 0;

  for (const adminDoc of adminsSnap.docs) {
    const adminProfile = adminDoc.data() as StaffProfileDoc;
    const secretRef = db.doc(`staff_secrets/${adminDoc.id}`);
    const secretSnap = await secretRef.get();
    const secret = secretSnap.exists ? (secretSnap.data() as StaffSecretDoc) : null;

    if (secret?.lockoutUntil && secret.lockoutUntil.toMillis() > nowMs) {
      const rem = Math.ceil((secret.lockoutUntil.toMillis() - nowMs) / 1000);
      allLockedWaitSec = Math.max(allLockedWaitSec, rem);
      continue;
    }

    let ok = false;
    let migrated = false;
    if (secret && secret.salt && secret.scryptHash) {
      ok = verifyPinScrypt(password, secret.salt, secret.scryptHash);
    } else if (typeof adminProfile.pinHash === 'string' && adminProfile.pinHash.length >= 16) {
      ok = verifyLegacySha256(password, cafeUid, adminProfile.pinHash);
      migrated = ok;
    }

    if (ok) {
      matchedAdmin = { id: adminDoc.id, name: adminProfile.name };
      if (migrated) {
        const fresh = hashPinScrypt(password);
        const b = db.batch();
        b.set(secretRef, {
          ownerUid: cafeUid,
          salt: fresh.salt,
          scryptHash: fresh.scryptHash,
          failedAttempts: 0,
          lockoutUntil: null,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        b.update(adminDoc.ref, {
          pinHash: FieldValue.delete(),
          pinMigrated: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
        await b.commit();
      } else if (secretSnap.exists && ((secret?.failedAttempts || 0) > 0 || secret?.lockoutUntil)) {
        await secretRef.update({
          failedAttempts: 0,
          lockoutUntil: null,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      break;
    }
  }

  if (!matchedAdmin) {
    if (allLockedWaitSec > 0) {
      throw new HttpsError(
        'resource-exhausted',
        `Admin verification temporarily locked. Try again in ${allLockedWaitSec}s.`,
      );
    }
    // Increment failedAttempts on the primary admin secret to throttle brute-force attempts
    const primaryAdminId = adminsSnap.docs[0].id;
    const primarySecretRef = db.doc(`staff_secrets/${primaryAdminId}`);
    await db.runTransaction(async (tx) => {
      const s = await tx.get(primarySecretRef);
      const currFails = s.exists ? Number(s.data()?.failedAttempts || 0) : 0;
      const nextFails = currFails + 1;
      const lockMs = computeLockoutMs(nextFails);
      const lockoutUntil = lockMs > 0 ? Timestamp.fromMillis(nowMs + lockMs) : null;
      if (s.exists) {
        tx.update(primarySecretRef, {
          failedAttempts: nextFails,
          lockoutUntil,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.set(primarySecretRef, {
          ownerUid: cafeUid,
          salt: '',
          scryptHash: '',
          failedAttempts: nextFails,
          lockoutUntil,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });
    throw new HttpsError('permission-denied', 'Invalid Admin password.');
  }

  if (action === 'verify_only') {
    return { ok: true, adminId: matchedAdmin.id, adminName: matchedAdmin.name };
  }

  if (action === 'void_invoice') {
    const invoiceId = validateProfileId(data.invoiceId);
    const cleanReason =
      (typeof data.reason === 'string' ? data.reason.trim() : '').slice(0, 200) || 'Order voided';
    const restockItems = Boolean(data.restockItems);
    const voidedBy =
      (typeof data.voidedBy === 'string' ? data.voidedBy.trim() : '').slice(0, 80) || 'Cashier';

    const invRef = db.doc(`invoices/${invoiceId}`);
    const preSnap = await invRef.get();
    if (!preSnap.exists) {
      throw new HttpsError('not-found', 'Invoice not found.');
    }
    const preInv = preSnap.data() as Record<string, unknown>;
    if (preInv.ownerUid !== cafeUid) {
      throw new HttpsError('permission-denied', 'Invoice does not belong to this cafe.');
    }

    const prevReturnsSnap = await db
      .collection('product_returns')
      .where('ownerUid', '==', cafeUid)
      .where('invoiceId', '==', invoiceId)
      .get();
    const prevTotalRefunded = roundMoney(
      prevReturnsSnap.docs.reduce((s, d) => s + Number(d.data().totalRefund || 0), 0),
    );
    const prevCashRefunded = roundMoney(
      prevReturnsSnap.docs
        .filter((d) => d.data().refundMethod === 'cash')
        .reduce((s, d) => s + Number(d.data().totalRefund || 0), 0),
    );

    const couponCode = typeof preInv.couponCode === 'string' ? preInv.couponCode : '';
    let matchedCouponRef: FirebaseFirestore.DocumentReference | null = null;
    if (couponCode) {
      const cSnap = await db
        .collection('coupons')
        .where('ownerUid', '==', cafeUid)
        .where('code', '==', couponCode.toUpperCase())
        .limit(1)
        .get();
      if (!cSnap.empty) {
        matchedCouponRef = cSnap.docs[0].ref;
      }
    }

    const rawItems = Array.isArray(preInv.items)
      ? (preInv.items as Array<{
          productId: string;
          qty: number;
          returnedQty?: number;
          modifiers?: { size?: string; milk?: string; shots?: string; syrup?: string };
        }>)
      : [];
    const productIds = restockItems
      ? Array.from(new Set(rawItems.map((it) => it.productId).filter(Boolean)))
      : [];

    // Precompute which raw-material inventory docs need to be read inside the transaction
    const rawRestockIds = new Set<string>();
    let modifierMap: Record<string, { inventoryItemId: string; qty: number }> = {};
    if (restockItems) {
      const settingsSnap = await db.doc(`settings/${cafeUid}_cafe`).get();
      if (settingsSnap.exists && settingsSnap.data()?.modifierIngredientMap) {
        modifierMap = settingsSnap.data()!.modifierIngredientMap as Record<
          string,
          { inventoryItemId: string; qty: number }
        >;
      }
      const preProdSnaps = await Promise.all(
        productIds.map((pid) => db.doc(`products/${pid}`).get()),
      );
      for (const ps of preProdSnaps) {
        const rec = ps.exists ? ps.data()?.recipe : null;
        if (Array.isArray(rec)) {
          for (const ing of rec) {
            if (ing && typeof ing.inventoryItemId === 'string' && ing.inventoryItemId) {
              rawRestockIds.add(ing.inventoryItemId);
            }
          }
        }
      }
      for (const rule of Object.values(modifierMap)) {
        if (rule && typeof rule.inventoryItemId === 'string' && rule.inventoryItemId) {
          rawRestockIds.add(rule.inventoryItemId);
        }
      }
    }
    const rawIdList = Array.from(rawRestockIds);

    const shiftId = typeof preInv.shiftId === 'string' ? preInv.shiftId : '';
    const customerId = typeof preInv.customerId === 'string' ? preInv.customerId : '';
    const nowDate = new Date();
    const dateKey = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
    const timeText = nowDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const voidedAtText = `${dateKey} ${timeText}`;

    await db.runTransaction(async (tx) => {
      const invSnap = await tx.get(invRef);
      if (!invSnap.exists) {
        throw new HttpsError('not-found', 'Invoice not found.');
      }
      const liveInv = invSnap.data() as Record<string, unknown>;
      if (liveInv.status === 'voided') {
        throw new HttpsError('failed-precondition', 'This order is already voided.');
      }

      const prodSnaps = await Promise.all(
        productIds.map((pid) => tx.get(db.doc(`products/${pid}`))),
      );
      const rawSnaps = await Promise.all(
        rawIdList.map((invId) => tx.get(db.doc(`inventory_items/${invId}`))),
      );
      const couponSnap = matchedCouponRef ? await tx.get(matchedCouponRef) : null;
      const custSnap = customerId ? await tx.get(db.doc(`loyalty_customers/${customerId}`)) : null;
      const shiftSnap = shiftId ? await tx.get(db.doc(`shifts/${shiftId}`)) : null;

      const now = FieldValue.serverTimestamp();
      tx.update(invRef, {
        status: 'voided',
        paidAmount: 0,
        dueAmount: 0,
        voidReason: cleanReason,
        voidedBy,
        voidAuthorizedBy: matchedAdmin!.name,
        voidedAtText,
        updatedAt: now,
      });

      if (restockItems) {
        const qtyByProd = new Map<string, number>();
        const liveItems = Array.isArray(liveInv.items)
          ? (liveInv.items as Array<{
              productId: string;
              qty: number;
              returnedQty?: number;
              modifiers?: { size?: string; milk?: string; shots?: string; syrup?: string };
            }>)
          : [];
        for (const it of liveItems) {
          const rem = Math.max(0, Number(it.qty || 0) - Number(it.returnedQty || 0));
          if (rem > 0) {
            qtyByProd.set(it.productId, roundMoney((qtyByProd.get(it.productId) || 0) + rem));
          }
        }
        const prodRecipeById = new Map<string, Array<{ inventoryItemId: string; qtyPerUnit: number }>>();
        for (let i = 0; i < productIds.length; i++) {
          const pid = productIds[i];
          const addQty = qtyByProd.get(pid) || 0;
          const pSnap = prodSnaps[i];
          if (pSnap.exists) {
            const pData = pSnap.data()!;
            if (Array.isArray(pData.recipe)) {
              prodRecipeById.set(
                pid,
                pData.recipe as Array<{ inventoryItemId: string; qtyPerUnit: number }>,
              );
            }
            if (addQty > 0) {
              const liveStock = Number(pData.stockQty || 0);
              tx.update(db.doc(`products/${pid}`), {
                stockQty: roundMoney(liveStock + addQty),
                available: true,
                updatedAt: now,
              });
            }
          }
        }

        // Aggregate raw-material usage to restock
        const rawAddMap = new Map<string, number>();
        const addRaw = (id: string, q: number) => {
          if (!id || !Number.isFinite(q) || q <= 0) return;
          rawAddMap.set(id, Math.round(((rawAddMap.get(id) || 0) + q + Number.EPSILON) * 10000) / 10000);
        };
        for (const it of liveItems) {
          const rem = Math.max(0, Number(it.qty || 0) - Number(it.returnedQty || 0));
          if (rem <= 0) continue;
          const rec = prodRecipeById.get(it.productId) || [];
          for (const ing of rec) {
            addRaw(ing.inventoryItemId, Number(ing.qtyPerUnit || 0) * rem);
          }
          if (it.modifiers) {
            const m = it.modifiers;
            const keys: string[] = [];
            if (m.milk && m.milk !== 'Whole Milk' && m.milk !== 'None') keys.push(`milk:${m.milk}`);
            if (m.shots && m.shots !== 'Standard' && m.shots !== 'Decaf') keys.push(`shots:${m.shots}`);
            if (m.syrup && m.syrup !== 'None') keys.push(`syrup:${m.syrup}`);
            if (m.size === 'Large') keys.push('size:Large');
            for (const k of keys) {
              const rule = modifierMap[k];
              if (rule && rule.inventoryItemId && Number(rule.qty) > 0) {
                addRaw(rule.inventoryItemId, Number(rule.qty) * rem);
              }
            }
          }
        }

        const invNumStr = String(liveInv.invoiceNumber || '');
        for (let i = 0; i < rawIdList.length; i++) {
          const invId = rawIdList[i];
          const addQty = rawAddMap.get(invId) || 0;
          const rSnap = rawSnaps[i];
          if (addQty > 0 && rSnap.exists) {
            const live = rSnap.data()!;
            const prevQty = Math.round((Number(live.currentQty || 0) + Number.EPSILON) * 10000) / 10000;
            const nextQty = Math.round((prevQty + addQty + Number.EPSILON) * 10000) / 10000;
            tx.update(db.doc(`inventory_items/${invId}`), {
              currentQty: nextQty,
              updatedAt: now,
            });
            tx.set(db.doc(`inventory_logs/${makeSafeId(`invlog_void_${i}`)}`), {
              ownerUid: cafeUid,
              itemId: invId,
              itemName: String(live.name || 'Supply').slice(0, 100),
              category: String(live.category || 'Other').slice(0, 50),
              unit: String(live.unit || 'unit').slice(0, 24),
              action: 'return_restock',
              changeQty: addQty,
              previousQty: prevQty,
              newQty: nextQty,
              dateKey,
              timeText: timeText.slice(0, 24),
              updatedBy: matchedAdmin!.name.slice(0, 80),
              referenceNo: `VOID-${invNumStr}`.slice(0, 40),
              notes: `Restocked from voided order ${invNumStr} (${cleanReason})`.slice(0, 200),
              createdAt: now,
              updatedAt: now,
            });
          }
        }
      }

      if (matchedCouponRef && couponSnap && couponSnap.exists) {
        const liveUsed = Number(couponSnap.data()?.usedCount || 0);
        if (liveUsed > 0) {
          tx.update(matchedCouponRef, {
            usedCount: Math.max(0, liveUsed - 1),
            updatedAt: now,
          });
        }
      }

      if (customerId) {
        const remainingSpend = roundMoney(
          Math.max(0, Number(liveInv.grandTotal || 0) - prevTotalRefunded),
        );
        const liveDueOnInv = roundMoney(Number(liveInv.dueAmount || 0));
        if (custSnap && custSnap.exists) {
          const cData = custSnap.data()!;
          tx.update(db.doc(`loyalty_customers/${customerId}`), {
            points: Math.max(
              0,
              Number(cData.points || 0) -
                Number(liveInv.loyaltyPointsEarned || 0) +
                Number(liveInv.loyaltyPointsRedeemed || 0),
            ),
            visits: Math.max(0, Number(cData.visits || 0) - 1),
            lifetimeSpend: roundMoney(Math.max(0, Number(cData.lifetimeSpend || 0) - remainingSpend)),
            balanceDue: roundMoney(Math.max(0, Number(cData.balanceDue || 0) - liveDueOnInv)),
            updatedAt: now,
          });
        }
        tx.set(db.doc(`ledger_entries/${makeSafeId('ldg_void')}`), {
          ownerUid: cafeUid,
          partyType: 'customer',
          partyId: customerId,
          partyName: String(liveInv.customerName || 'Customer').slice(0, 100),
          dateKey,
          entryType: 'return_credit',
          referenceNo: `VOID-${String(liveInv.invoiceNumber || '')}`.slice(0, 40),
          debit: 0,
          credit: liveDueOnInv > 0 ? liveDueOnInv : 0,
          paymentMethod: String(liveInv.paymentMethod || 'cash').slice(0, 32),
          notes: `Voided order (${cleanReason}) · Auth: ${matchedAdmin!.name}`.slice(0, 200),
          createdAt: now,
          updatedAt: now,
        });
      }

      if (shiftId && shiftSnap && shiftSnap.exists && shiftSnap.data()?.status === 'open') {
        const payments = Array.isArray(liveInv.payments)
          ? (liveInv.payments as Array<{ method: string; amount: number }>)
          : [];
        const cashPaid = payments
          .filter((p) => p.method === 'cash')
          .reduce((s, p) => s + Number(p.amount || 0), 0);
        const netCash = roundMoney(
          Math.max(0, cashPaid - Number(liveInv.changeDue || 0) - prevCashRefunded),
        );
        const liveExpected = Number(shiftSnap.data()?.expectedCash || 0);
        const nextTxVersion = Number(shiftSnap.data()?.txVersion || 0) + 1;
        tx.update(db.doc(`shifts/${shiftId}`), {
          ...(netCash > 0 ? { expectedCash: roundMoney(liveExpected - netCash) } : {}),
          txVersion: nextTxVersion,
          updatedAt: now,
        });
      }
    });

    return { ok: true, adminId: matchedAdmin.id, adminName: matchedAdmin.name };
  }

  throw new HttpsError('invalid-argument', 'Unsupported admin action.');
});
