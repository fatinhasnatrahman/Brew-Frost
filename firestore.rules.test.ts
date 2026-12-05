import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'festive-pivot-54cnq';
const CAFE_1 = 'cafe_owner_1';
const CAFE_2 = 'cafe_owner_2';
const ADMIN_STAFF_ID = 'staff_admin_1';
const CASHIER_1_ID = 'staff_cashier_1';
const CASHIER_2_ID = 'staff_cashier_2';

const emulatorHostEnv = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const [EMULATOR_HOST, EMULATOR_PORT_STR] = emulatorHostEnv.split(':');
const EMULATOR_PORT = Number(EMULATOR_PORT_STR || '8080');

let testEnv: RulesTestEnvironment;

function adminDb(cafeUid = CAFE_1, staffId = ADMIN_STAFF_ID) {
  return testEnv
    .authenticatedContext(`staff_${staffId}`, {
      role: 'admin',
      staffId,
      cafeUid,
    })
    .firestore();
}

function cashierDb(cafeUid = CAFE_1, staffId = CASHIER_1_ID) {
  return testEnv
    .authenticatedContext(`staff_${staffId}`, {
      role: 'cashier',
      staffId,
      cafeUid,
    })
    .firestore();
}

function googleOwnerDb(uid = CAFE_1, email = 'owner@brewandfrost.test', emailVerified = true) {
  return testEnv
    .authenticatedContext(uid, {
      email,
      email_verified: emailVerified,
    })
    .firestore();
}

function makeProduct(ownerUid = CAFE_1, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    sku: 'BF-COF-01',
    name: 'Iced Latte',
    category: 'Coffee',
    sellingPrice: 280,
    secondaryPrice: 280,
    variantType: 'none',
    costPrice: 110,
    stockQty: 50,
    parLevel: 10,
    unit: 'cup',
    customizable: true,
    available: true,
    imageUrl: '',
    recipe: [{ inventoryItemId: 'inv_beans', qtyPerUnit: 0.018 }],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeInvoice(ownerUid = CAFE_1, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    invoiceNumber: 'BF-INV-1001',
    tokenNumber: 1,
    shiftId: 'shift_open_1',
    dateKey: '2026-12-05',
    timeText: '10:15 AM',
    cashierName: 'Front Cashier',
    serviceType: 'take-away',
    tableId: '',
    tableName: '',
    customerId: '',
    customerName: 'Walk-in Guest',
    customerSerial: '',
    items: [
      {
        lineId: 'line_1',
        productId: 'prod_1',
        sku: 'BF-COF-01',
        name: 'Iced Latte',
        category: 'Coffee',
        basePrice: 280,
        modifierDelta: 0,
        unitPrice: 280,
        costPrice: 110,
        qty: 1,
        returnedQty: 0,
        modifiersSummary: '',
        imageUrl: '',
      },
    ],
    offerId: '',
    offerName: '',
    couponCode: '',
    loyaltyPointsRedeemed: 0,
    loyaltyPointsEarned: 0,
    subtotal: 280,
    discountTotal: 0,
    taxTotal: 0,
    tipTotal: 0,
    grandTotal: 280,
    paidAmount: 280,
    dueAmount: 0,
    changeDue: 0,
    paymentMethod: 'cash',
    payments: [{ method: 'cash', amount: 280 }],
    baristaStatus: 'queued',
    status: 'completed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeCustomer(ownerUid = CAFE_1, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    serialNumber: 'BF-LOY-0001',
    name: 'Maya Lin',
    phone: '+880 1711-000001',
    email: 'maya@example.com',
    points: 100,
    lifetimeSpend: 1000,
    visits: 4,
    balanceDue: 0,
    joinedDate: '2026-12-05',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeShift(ownerUid = CAFE_1, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    dateKey: '2026-12-05',
    staffId: CASHIER_1_ID,
    staffName: 'Front Cashier',
    openingFloat: 2000,
    cashEvents: [],
    expectedCash: 2000,
    countedCash: 0,
    variance: 0,
    status: 'open',
    txVersion: 0,
    openedAtText: '09:00 AM',
    closedAtText: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeInventoryItem(ownerUid = CAFE_1, overrides: Record<string, unknown> = {}) {
  return {
    ownerUid,
    name: 'Espresso Coffee Beans',
    category: 'Coffee & Tea',
    unit: 'kg',
    currentQty: 5,
    minLevel: 1,
    notes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

beforeAll(async () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: EMULATOR_HOST,
      port: EMULATOR_PORT,
    },
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  const seededTs = Timestamp.fromDate(new Date('2026-12-05T09:00:00Z'));

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'owners', CAFE_1), {
      ownerUid: CAFE_1,
      email: 'owner@brewandfrost.test',
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'staff_profiles', ADMIN_STAFF_ID), {
      ownerUid: CAFE_1,
      name: 'Cafe Admin',
      role: 'admin',
      active: true,
      pinMigrated: true,
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'staff_profiles', CASHIER_1_ID), {
      ownerUid: CAFE_1,
      name: 'Front Cashier',
      role: 'cashier',
      active: true,
      pinMigrated: true,
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'staff_secrets', ADMIN_STAFF_ID), {
      ownerUid: CAFE_1,
      salt: 'deadbeef',
      scryptHash: '00112233',
      failedAttempts: 0,
      lockoutUntil: null,
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'settings', `${CAFE_1}_cafe`), {
      ownerUid: CAFE_1,
      cafeName: 'Brew & Frost',
      tagline: 'Coffee & Ice Cream',
      address: 'Dhaka',
      phone: '+880',
      taxRate: 0,
      currency: '৳',
      loyaltyPointsPerDollar: 1,
      loyaltyRedeemPoints: 500,
      loyaltyRedeemValue: 100,
      seeded: true,
      strictRawInventory: false,
      modifierIngredientMap: {},
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'products', 'prod_1'), {
      ...makeProduct(CAFE_1),
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'loyalty_customers', 'cust_1'), {
      ...makeCustomer(CAFE_1),
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'invoices', 'inv_1'), {
      ...makeInvoice(CAFE_1),
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'shifts', 'shift_open_1'), {
      ...makeShift(CAFE_1, { staffId: CASHIER_1_ID, status: 'open' }),
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'shifts', 'shift_open_other'), {
      ...makeShift(CAFE_1, { staffId: CASHIER_2_ID, staffName: 'Other Cashier', status: 'open' }),
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'shifts', 'shift_closed_1'), {
      ...makeShift(CAFE_1, {
        staffId: CASHIER_1_ID,
        status: 'closed',
        closedAtText: '08:00 PM',
        countedCash: 2000,
      }),
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'inventory_items', 'inv_beans'), {
      ...makeInventoryItem(CAFE_1),
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'suppliers', 'sup_1'), {
      ownerUid: CAFE_1,
      name: 'Dhaka Roasters',
      contactPerson: 'Karim',
      phone: '+880 1700-000000',
      email: 'roasters@example.com',
      notes: '',
      balancePayable: 0,
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'purchases', 'pur_1'), {
      ownerUid: CAFE_1,
      purchaseNumber: 'BF-PUR-0001',
      supplierId: 'sup_1',
      supplierName: 'Dhaka Roasters',
      dateKey: '2026-12-05',
      totalAmount: 1000,
      paidAmount: 1000,
      dueAmount: 0,
      paymentMethod: 'cash',
      notes: '',
      items: [],
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'ledger_entries', 'ldg_1'), {
      ownerUid: CAFE_1,
      partyType: 'supplier',
      partyId: 'sup_1',
      partyName: 'Dhaka Roasters',
      dateKey: '2026-12-05',
      entryType: 'purchase',
      referenceNo: 'BF-PUR-0001',
      debit: 1000,
      credit: 1000,
      paymentMethod: 'cash',
      notes: '',
      createdAt: seededTs,
      updatedAt: seededTs,
    });
    await setDoc(doc(db, 'expenses', 'exp_1'), {
      ownerUid: CAFE_1,
      shiftId: 'shift_open_1',
      dateKey: '2026-12-05',
      category: 'Supplies',
      title: 'Ice bags',
      amount: 150,
      paymentMethod: 'cash_drawer',
      recordedBy: 'Front Cashier',
      notes: '',
      createdAt: seededTs,
      updatedAt: seededTs,
    });
  });
});

describe('Dirty Dozen Adversarial Payloads (security_spec.md)', () => {
  it('1. Blocks unauthenticated read on products', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'products', 'prod_1')));
  });

  it('2. Blocks unverified email owner spoof and grants no cross-tenant email privileges', async () => {
    const unverifiedOwner = googleOwnerDb(CAFE_1, 'owner@brewandfrost.test', false);
    await assertFails(getDoc(doc(unverifiedOwner, 'loyalty_customers', 'cust_1')));

    const otherVerifiedEmail = googleOwnerDb('other_uid', 'fatinhasnatdjs@gmail.com', true);
    await assertFails(getDoc(doc(otherVerifiedEmail, 'loyalty_customers', 'cust_1')));
  });

  it('3. Blocks cross-tenant ownerUid spoof on create', async () => {
    const attackerAdmin = adminDb(CAFE_2, 'staff_admin_2');
    await assertFails(setDoc(doc(attackerAdmin, 'products', 'prod_spoof'), makeProduct(CAFE_1)));
  });

  it('4. Blocks shadow field injection (unknown keys)', async () => {
    const db = adminDb();
    await assertFails(
      setDoc(doc(db, 'products', 'prod_shadow'), makeProduct(CAFE_1, { isAdmin: true })),
    );
  });

  it('5. Blocks oversized / malformed document path IDs', async () => {
    const db = adminDb();
    const oversizedId = 'p'.repeat(135);
    await assertFails(setDoc(doc(db, 'products', oversizedId), makeProduct(CAFE_1)));
  });

  it('6. Blocks client timestamp forgery on create', async () => {
    const db = cashierDb();
    await assertFails(
      setDoc(
        doc(db, 'invoices', 'inv_forged_ts'),
        makeInvoice(CAFE_1, {
          createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')),
        }),
      ),
    );
  });

  it('7. Blocks immutable invoiceNumber tamper on update', async () => {
    const db = adminDb();
    await assertFails(
      updateDoc(doc(db, 'invoices', 'inv_1'), {
        invoiceNumber: 'BF-INV-9999',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('8. Blocks invalid loyalty serialNumber pattern on create', async () => {
    const db = adminDb();
    await assertFails(
      setDoc(
        doc(db, 'loyalty_customers', 'cust_bad_serial'),
        makeCustomer(CAFE_1, { serialNumber: 'HACK-001' }),
      ),
    );
  });

  it('9. Blocks unbounded array flood (> 50 invoice items)', async () => {
    const db = cashierDb();
    const floodedItems = Array.from({ length: 55 }, (_, i) => ({
      lineId: `line_${i}`,
      productId: 'prod_1',
      sku: 'BF-COF-01',
      name: 'Iced Latte',
      category: 'Coffee',
      basePrice: 280,
      modifierDelta: 0,
      unitPrice: 280,
      costPrice: 110,
      qty: 1,
      returnedQty: 0,
      modifiersSummary: '',
      imageUrl: '',
    }));
    await assertFails(
      setDoc(doc(db, 'invoices', 'inv_flood'), makeInvoice(CAFE_1, { items: floodedItems })),
    );
  });

  it('10. Blocks value poisoning on allowed update key (string sellingPrice)', async () => {
    const db = adminDb();
    await assertFails(
      updateDoc(doc(db, 'products', 'prod_1'), {
        sellingPrice: 'free',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('11. Blocks cashier from reopening a closed shift (terminal state)', async () => {
    const db = cashierDb();
    await assertFails(
      updateDoc(doc(db, 'shifts', 'shift_closed_1'), {
        status: 'open',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('12. Blocks cross-account or unscoped PII list queries on loyalty_customers', async () => {
    const otherAdmin = adminDb(CAFE_2, 'staff_admin_2');
    await assertFails(getDocs(collection(otherAdmin, 'loyalty_customers')));
    await assertFails(
      getDocs(query(collection(otherAdmin, 'loyalty_customers'), where('ownerUid', '==', CAFE_1))),
    );
  });
});

describe('Server-Enforced RBAC & Staff Secrets Isolation', () => {
  it('Denies ALL client reads and writes to staff_secrets (Admin and Cashier)', async () => {
    const adm = adminDb();
    const cash = cashierDb();
    const owner = googleOwnerDb();

    await assertFails(getDoc(doc(adm, 'staff_secrets', ADMIN_STAFF_ID)));
    await assertFails(getDoc(doc(cash, 'staff_secrets', ADMIN_STAFF_ID)));
    await assertFails(getDoc(doc(owner, 'staff_secrets', ADMIN_STAFF_ID)));
    await assertFails(
      setDoc(doc(adm, 'staff_secrets', 'new_sec'), {
        ownerUid: CAFE_1,
        salt: 'abc',
        scryptHash: '123',
      }),
    );
  });

  it('Denies client writes to staff_profiles while allowing cafe members to read profiles', async () => {
    const adm = adminDb();
    const cash = cashierDb();
    await assertSucceeds(getDoc(doc(cash, 'staff_profiles', ADMIN_STAFF_ID)));
    await assertFails(
      updateDoc(doc(adm, 'staff_profiles', CASHIER_1_ID), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(adm, 'staff_profiles', CASHIER_1_ID)));
  });

  it('Denies Cashier access to suppliers, purchases, ledger_entries reads, and settings writes', async () => {
    const cash = cashierDb();
    await assertFails(getDoc(doc(cash, 'suppliers', 'sup_1')));
    await assertFails(
      getDocs(query(collection(cash, 'suppliers'), where('ownerUid', '==', CAFE_1))),
    );
    await assertFails(getDoc(doc(cash, 'purchases', 'pur_1')));
    await assertFails(getDoc(doc(cash, 'ledger_entries', 'ldg_1')));
    await assertFails(
      updateDoc(doc(cash, 'settings', `${CAFE_1}_cafe`), {
        taxRate: 15,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('Denies Cashier voiding invoices, editing tax settings, or deleting financial records', async () => {
    const cash = cashierDb();
    await assertFails(
      updateDoc(doc(cash, 'invoices', 'inv_1'), {
        status: 'voided',
        voidReason: 'test',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(cash, 'invoices', 'inv_1')));
    await assertFails(deleteDoc(doc(cash, 'expenses', 'exp_1')));
  });

  it('Allows Cashier to manage menu products and custom categories within their own cafe only', async () => {
    const cash = cashierDb();
    const otherCash = cashierDb(CAFE_2, 'staff_cashier_cafe2');

    await assertSucceeds(
      setDoc(doc(cash, 'products', 'prod_cashier_new'), makeProduct(CAFE_1, { name: 'Matcha Tonic' })),
    );
    await assertSucceeds(
      updateDoc(doc(cash, 'products', 'prod_cashier_new'), {
        sellingPrice: 320,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(deleteDoc(doc(cash, 'products', 'prod_cashier_new')));
    await assertSucceeds(
      updateDoc(doc(cash, 'settings', `${CAFE_1}_cafe`), {
        customCategories: ['Seasonal Specials'],
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(cash, 'settings', `${CAFE_1}_cafe`), {
        customCategories: ['Seasonal Specials'],
        taxRate: 15,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(otherCash, 'products', 'prod_1')));
  });

  it('Allows Cashier core counter operations: create invoice, expense, return, inventory count, held orders', async () => {
    const cash = cashierDb();
    await assertSucceeds(setDoc(doc(cash, 'invoices', 'inv_new_1'), makeInvoice(CAFE_1)));
    await assertSucceeds(
      setDoc(doc(cash, 'expenses', 'exp_new_1'), {
        ownerUid: CAFE_1,
        shiftId: 'shift_open_1',
        dateKey: '2026-12-05',
        category: 'Supplies',
        title: 'Milk run',
        amount: 240,
        paymentMethod: 'cash_drawer',
        recordedBy: 'Front Cashier',
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(cash, 'product_returns', 'ret_new_1'), {
        ownerUid: CAFE_1,
        returnNumber: 'BF-RET-0001',
        invoiceId: 'inv_1',
        invoiceNumber: 'BF-INV-1001',
        shiftId: 'shift_open_1',
        dateKey: '2026-12-05',
        processedBy: 'Front Cashier',
        customerId: '',
        customerName: 'Walk-in Guest',
        reason: 'Wrong drink',
        refundMethod: 'cash',
        totalRefund: 280,
        items: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(cash, 'inventory_items', 'inv_beans'), {
        currentQty: 4.5,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(cash, 'inventory_items', 'inv_beans'), {
        name: 'Tampered Beans',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(cash, 'inventory_logs', 'log_new_1'), {
        ownerUid: CAFE_1,
        itemId: 'inv_beans',
        itemName: 'Espresso Coffee Beans',
        category: 'Coffee & Tea',
        unit: 'kg',
        action: 'sale',
        changeQty: 0.018,
        previousQty: 5,
        newQty: 4.982,
        dateKey: '2026-12-05',
        timeText: '10:15 AM',
        updatedBy: 'Front Cashier',
        referenceNo: 'BF-INV-1001',
        notes: 'Auto-deducted for BF-INV-1001',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(cash, 'held_orders', 'hold_1'), {
        ownerUid: CAFE_1,
        label: 'Hold #1',
        createdAtText: '10:20 AM',
        createdBy: 'Front Cashier',
        serviceType: 'take-away',
        customerId: '',
        items: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('Allows Cashier to open/close their own shift, but denies closing another cashier shift', async () => {
    const cash = cashierDb(CAFE_1, CASHIER_1_ID);
    await assertSucceeds(
      setDoc(doc(cash, 'shifts', 'shift_own_new'), makeShift(CAFE_1, { staffId: CASHIER_1_ID })),
    );
    await assertSucceeds(
      updateDoc(doc(cash, 'shifts', 'shift_open_1'), {
        status: 'closed',
        countedCash: 2000,
        variance: 0,
        closedAtText: '09:00 PM',
        closedBy: 'Front Cashier',
        txVersion: 1,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(cash, 'shifts', 'shift_open_other'), {
        status: 'closed',
        countedCash: 2000,
        variance: 0,
        closedAtText: '09:00 PM',
        closedBy: 'Front Cashier',
        txVersion: 1,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('Allows Admin full cafe management while isolating cross-tenant cafes', async () => {
    const adm1 = adminDb(CAFE_1, ADMIN_STAFF_ID);
    const adm2 = adminDb(CAFE_2, 'staff_admin_2');

    await assertSucceeds(getDoc(doc(adm1, 'suppliers', 'sup_1')));
    await assertSucceeds(
      updateDoc(doc(adm1, 'products', 'prod_1'), {
        sellingPrice: 310,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(adm1, 'invoices', 'inv_1'), {
        status: 'voided',
        voidReason: 'Mistake',
        voidedBy: 'Cafe Admin',
        voidAuthorizedBy: 'Cafe Admin',
        voidedAtText: '2026-12-05 10:30 AM',
        updatedAt: serverTimestamp(),
      }),
    );

    // Cross-tenant admin cannot read or mutate Cafe 1
    await assertFails(getDoc(doc(adm2, 'products', 'prod_1')));
    await assertFails(getDoc(doc(adm2, 'suppliers', 'sup_1')));
    await assertFails(getDoc(doc(adm2, 'invoices', 'inv_1')));
    await assertFails(
      updateDoc(doc(adm2, 'products', 'prod_1'), {
        sellingPrice: 1,
        updatedAt: serverTimestamp(),
      }),
    );
  });
});
