import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  auth,
  db,
  functions,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  resolveProductImage,
  STARTER_COUPONS,
  STARTER_INVENTORY_ITEMS,
  STARTER_OFFERS,
  STARTER_PRODUCTS,
  STARTER_SUPPLIERS,
} from '../lib/seedData';
import { computeShiftSummary } from '../components/ShiftZReportModal';
import {
  enqueueOfflineOrder,
  listQueuedOrders,
  putQueuedOrder,
  QueuedOfflineOrder,
  removeQueuedOrder,
} from '../lib/offlineQueue';
import { computeOrderIngredientUsage, roundQty } from '../lib/recipes';
import {
  calculateLoyaltyPointsEarned,
  formatInvoiceNumber,
  formatLoyaltySerial,
  formatPurchaseNumber,
  formatReturnNumber,
  getCurrentTimeText,
  getTodayDateKey,
  makeSafeId,
  roundMoney,
} from '../lib/utils';
import {
  ActiveCartDoc,
  CafeSettings,
  CartItem,
  CheckoutPayload,
  Coupon,
  DiscountOffer,
  Expense,
  ExpenseCategory,
  HeldOrder,
  InventoryItem,
  InventoryLog,
  Invoice,
  LedgerEntry,
  LoyaltyCustomer,
  PaymentSplit,
  Product,
  PRODUCT_CATEGORIES,
  ProductCategory,
  ProductReturn,
  Purchase,
  PurchaseLineItem,
  ReturnLineItem,
  ShiftCashEvent,
  ShiftSession,
  StaffProfile,
  StaffRole,
  Supplier,
} from '../types/pos';

interface CompleteInvoiceOptions {
  allowOfflineQueue?: boolean;
  idempotencyKey?: string;
  provisionalNumber?: string;
  dateKey?: string;
  timeText?: string;
  cashierName?: string;
  shiftId?: string;
  silentToast?: boolean;
}

interface ReturnPayload {
  invoice: Invoice;
  items: ReturnLineItem[];
  reason: string;
  refundMethod: 'cash' | 'bkash' | 'nagad' | 'card' | 'ledger_credit';
}

interface PurchasePayload {
  supplier: Supplier;
  dateKey: string;
  items: PurchaseLineItem[];
  paidAmount: number;
  paymentMethod: 'cash' | 'bank_card' | 'credit';
  notes: string;
}

interface PosContextValue {
  firebaseUser: User | null;
  cafeUid: string | null;
  isGoogleOwner: boolean;
  authLoading: boolean;
  dataReady: boolean;
  isOnline: boolean;
  activeStaff: StaffProfile | null;
  staffProfiles: StaffProfile[];
  unmigratedStaff: StaffProfile[];
  settings: CafeSettings | null;
  products: Product[];
  invoices: Invoice[];
  returns: ProductReturn[];
  suppliers: Supplier[];
  purchases: Purchase[];
  expenses: Expense[];
  customers: LoyaltyCustomer[];
  coupons: Coupon[];
  offers: DiscountOffer[];
  ledgerEntries: LedgerEntry[];
  shifts: ShiftSession[];
  activeShift: ShiftSession | null;
  inventoryItems: InventoryItem[];
  inventoryLogs: InventoryLog[];
  heldOrders: HeldOrder[];
  activeCartDoc: ActiveCartDoc | null;
  queuedOrders: QueuedOfflineOrder[];
  syncingQueue: boolean;
  toast: { id: number; message: string; tone: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  signInWithGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  lockStation: () => void;
  setupInitialStaffAndCafe: (payload: {
    adminName: string;
    adminPin: string;
    cashierName: string;
    cashierPin: string;
    loadStarterData: boolean;
  }) => Promise<void>;
  verifyStaffPin: (profileId: string, pin: string) => Promise<{ ok: boolean; error?: string }>;
  verifyAdminPassword: (password: string) => Promise<StaffProfile | null>;
  ownerRecoverAdminPin: (
    profileId: string,
    newPin: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  saveStaffProfile: (
    data: { id?: string; name: string; role: StaffRole; pin?: string; active: boolean },
  ) => Promise<boolean>;
  deleteStaffProfile: (id: string) => Promise<boolean>;
  seedStarterCafeData: () => Promise<void>;
  syncOfficialBrewAndFrostMenu: () => Promise<void>;
  applyMenuPhotosToAllProducts: () => Promise<void>;
  resetStoreData: (payload: {
    scope: 'transactions_only' | 'full_reset';
    adminPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateCafeSettings: (patch: Partial<CafeSettings>) => Promise<void>;
  allCategories: string[];
  addCategory: (name: string) => Promise<void>;
  removeCategory: (name: string) => Promise<void>;
  completeInvoice: (payload: CheckoutPayload) => Promise<Invoice>;
  updateBaristaStatus: (
    invoiceId: string,
    status: Invoice['baristaStatus'],
  ) => Promise<void>;
  toggleProductAvailable: (productId: string, available: boolean) => Promise<void>;
  saveProduct: (
    data: Omit<Product, 'id' | 'ownerUid'> & { id?: string },
  ) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;
  adjustProductStock: (productId: string, newQty: number) => Promise<void>;
  processProductReturn: (payload: ReturnPayload) => Promise<ProductReturn>;
  voidInvoice: (payload: {
    invoice: Invoice;
    reason: string;
    restockItems: boolean;
    adminPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  saveSupplier: (
    data: Omit<Supplier, 'id' | 'ownerUid' | 'balancePayable'> & { id?: string; balancePayable?: number },
  ) => Promise<void>;
  deleteSupplier: (supplierId: string) => Promise<void>;
  createPurchase: (payload: PurchasePayload) => Promise<Purchase>;
  createExpense: (data: {
    dateKey: string;
    category: ExpenseCategory;
    title: string;
    amount: number;
    paymentMethod: 'cash_drawer' | 'bank_card';
    notes: string;
  }) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  enrollLoyaltyCustomer: (data: {
    name: string;
    phone: string;
    email: string;
    initialPoints?: number;
  }) => Promise<LoyaltyCustomer>;
  updateLoyaltyCustomer: (
    customerId: string,
    patch: Partial<Pick<LoyaltyCustomer, 'name' | 'phone' | 'email' | 'points' | 'balanceDue'>>,
  ) => Promise<void>;
  deleteLoyaltyCustomer: (customerId: string) => Promise<void>;
  saveCoupon: (data: Omit<Coupon, 'id' | 'ownerUid' | 'usedCount'> & { id?: string; usedCount?: number }) => Promise<void>;
  deleteCoupon: (couponId: string) => Promise<void>;
  saveOffer: (data: Omit<DiscountOffer, 'id' | 'ownerUid'> & { id?: string }) => Promise<void>;
  deleteOffer: (offerId: string) => Promise<void>;
  recordLedgerPayment: (payload: {
    partyType: 'customer' | 'supplier';
    partyId: string;
    partyName: string;
    amount: number;
    paymentMethod: string;
    notes: string;
  }) => Promise<void>;
  openShift: (openingFloat: number) => Promise<void>;
  addShiftCashEvent: (type: 'pay_in' | 'pay_out', amount: number, reason: string) => Promise<void>;
  closeShift: (countedCash: number, expectedCash: number) => Promise<ShiftSession | null>;
  saveInventoryItem: (data: {
    id?: string;
    name: string;
    category: string;
    unit: string;
    currentQty: number;
    minLevel: number;
    notes?: string;
  }) => Promise<void>;
  deleteInventoryItem: (itemId: string) => Promise<void>;
  recordInventoryUpdate: (payload: {
    item: InventoryItem;
    action: 'add' | 'use' | 'set';
    qty: number;
    notes?: string;
  }) => Promise<void>;
  seedStarterInventoryItems: () => Promise<void>;
  saveHeldOrder: (held: Omit<HeldOrder, 'ownerUid'>) => Promise<void>;
  deleteHeldOrder: (heldOrderId: string) => Promise<void>;
  syncActiveCart: (payload: {
    serviceType: 'dine-in' | 'take-away';
    selectedCustomerId: string;
    selectedOfferId: string;
    appliedCouponId: string;
    items: CartItem[];
    updatedAtMs: number;
  }) => Promise<void>;
  syncOfflineQueue: () => Promise<void>;
  retryQueuedOrder: (orderId: string, useCurrentShift?: boolean) => Promise<void>;
  discardQueuedOrder: (orderId: string) => Promise<void>;
  attachCustomerId: string | null;
  setAttachCustomerId: (customerId: string | null) => void;
}

const PosContext = createContext<PosContextValue | null>(null);

export function PosProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cafeUid, setCafeUid] = useState<string | null>(null);
  const [tokenRole, setTokenRole] = useState<StaffRole | null>(null);
  const [tokenStaffId, setTokenStaffId] = useState<string | null>(null);
  const [isGoogleOwner, setIsGoogleOwner] = useState(false);
  const [stationLocked, setStationLocked] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataReady, setDataReady] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [activeStaff, setActiveStaff] = useState<StaffProfile | null>(null);

  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>([]);
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [returns, setReturns] = useState<ProductReturn[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [customers, setCustomers] = useState<LoyaltyCustomer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [offers, setOffers] = useState<DiscountOffer[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [shifts, setShifts] = useState<ShiftSession[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
  const [activeCarts, setActiveCarts] = useState<ActiveCartDoc[]>([]);
  const [queuedOrders, setQueuedOrders] = useState<QueuedOfflineOrder[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const syncLockRef = useRef(false);

  const [attachCustomerId, setAttachCustomerId] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!cafeUid) {
      setQueuedOrders([]);
      return;
    }
    let cancelled = false;
    void listQueuedOrders(cafeUid).then((rows) => {
      if (!cancelled) setQueuedOrders(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [cafeUid]);

  const showToast = (message: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr && curr.id === id ? null : curr));
    }, 3400);
  };

  useEffect(() => {
    let cancelled = false;
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      if (!user) {
        setFirebaseUser(null);
        setCafeUid(null);
        setTokenRole(null);
        setTokenStaffId(null);
        setIsGoogleOwner(false);
        setStationLocked(false);
        setActiveStaff(null);
        setDataReady(false);
        setAuthLoading(false);
        return;
      }

      try {
        const tokenResult = await user.getIdTokenResult();
        if (cancelled) return;
        const claims = tokenResult.claims as Record<string, unknown>;
        const claimedRole =
          claims.role === 'admin' || claims.role === 'cashier' ? (claims.role as StaffRole) : null;
        const claimedStaffId = typeof claims.staffId === 'string' ? claims.staffId : null;
        const claimedCafeUid = typeof claims.cafeUid === 'string' ? claims.cafeUid : null;

        setFirebaseUser(user);
        if (claimedRole && claimedCafeUid && claimedStaffId) {
          setCafeUid(claimedCafeUid);
          setTokenRole(claimedRole);
          setTokenStaffId(claimedStaffId);
          setIsGoogleOwner(false);
        } else {
          setCafeUid(user.uid);
          setTokenRole(null);
          setTokenStaffId(null);
          setIsGoogleOwner(Boolean(user.emailVerified));
          setActiveStaff(null);
        }
      } catch {
        if (cancelled) return;
        setFirebaseUser(user);
        setCafeUid(user.uid);
        setTokenRole(null);
        setTokenStaffId(null);
        setIsGoogleOwner(Boolean(user.emailVerified));
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const isAdminSession = isGoogleOwner || tokenRole === 'admin';

  // Subscribe to all active scoped Firestore collections once authenticated
  useEffect(() => {
    if (!firebaseUser || !cafeUid) {
      setStaffProfiles([]);
      setSettings(null);
      setProducts([]);
      setInvoices([]);
      setReturns([]);
      setSuppliers([]);
      setPurchases([]);
      setExpenses([]);
      setCustomers([]);
      setCoupons([]);
      setOffers([]);
      setLedgerEntries([]);
      setShifts([]);
      setInventoryItems([]);
      setInventoryLogs([]);
      setHeldOrders([]);
      setActiveCarts([]);
      return;
    }

    const uid = cafeUid;
    let staffLoaded = false;
    let settingsLoaded = false;
    const markReady = () => {
      if (staffLoaded && settingsLoaded) {
        setDataReady(true);
      }
    };

    const sub = <T,>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortFn?: (a: T, b: T) => number,
      onFirst?: () => void,
    ) => {
      const q = query(collection(db, colName), where('ownerUid', '==', uid));
      return onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T);
          if (sortFn) rows.sort(sortFn);
          setter(rows);
          if (onFirst) onFirst();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, colName),
      );
    };

    const unsubs = [
      sub<StaffProfile>(
        'staff_profiles',
        setStaffProfiles,
        (a, b) => a.role.localeCompare(b.role),
        () => {
          staffLoaded = true;
          markReady();
        },
      ),
      onSnapshot(
        query(collection(db, 'settings'), where('ownerUid', '==', uid)),
        (snap) => {
          if (!snap.empty) {
            const d = snap.docs[0];
            setSettings({ id: d.id, ...(d.data() as Omit<CafeSettings, 'id'>) });
          } else {
            setSettings(null);
          }
          settingsLoaded = true;
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'settings'),
      ),
      sub<Product>('products', setProducts, (a, b) => a.sku.localeCompare(b.sku)),
      sub<Invoice>('invoices', setInvoices, (a, b) => {
        const diff = extractSeqNum(b.invoiceNumber) - extractSeqNum(a.invoiceNumber);
        if (diff !== 0) return diff;
        return b.dateKey.localeCompare(a.dateKey);
      }),
      sub<ProductReturn>('product_returns', setReturns, (a, b) => {
        const diff = extractSeqNum(b.returnNumber) - extractSeqNum(a.returnNumber);
        if (diff !== 0) return diff;
        return b.dateKey.localeCompare(a.dateKey);
      }),
      sub<Expense>('expenses', setExpenses, (a, b) => b.dateKey.localeCompare(a.dateKey)),
      sub<LoyaltyCustomer>('loyalty_customers', setCustomers, (a, b) =>
        extractSeqNum(a.serialNumber) - extractSeqNum(b.serialNumber),
      ),
      sub<Coupon>('coupons', setCoupons, (a, b) => a.code.localeCompare(b.code)),
      sub<DiscountOffer>('discount_offers', setOffers, (a, b) => a.name.localeCompare(b.name)),
      sub<ShiftSession>('shifts', setShifts, (a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        const dateCmp = b.dateKey.localeCompare(a.dateKey);
        if (dateCmp !== 0) return dateCmp;
        return (b.closedAtText || b.openedAtText).localeCompare(
          a.closedAtText || a.openedAtText,
        );
      }),
      sub<InventoryItem>('inventory_items', setInventoryItems, (a, b) =>
        a.name.localeCompare(b.name),
      ),
      sub<InventoryLog>('inventory_logs', setInventoryLogs, (a, b) => {
        const d = b.dateKey.localeCompare(a.dateKey);
        if (d !== 0) return d;
        return b.id.localeCompare(a.id);
      }),
      sub<HeldOrder>('held_orders', setHeldOrders, (a, b) => b.id.localeCompare(a.id)),
      sub<ActiveCartDoc>('active_carts', setActiveCarts, (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
    ];

    if (isAdminSession) {
      unsubs.push(
        sub<Supplier>('suppliers', setSuppliers, (a, b) => a.name.localeCompare(b.name)),
        sub<Purchase>('purchases', setPurchases, (a, b) => {
          const diff = extractSeqNum(b.purchaseNumber) - extractSeqNum(a.purchaseNumber);
          if (diff !== 0) return diff;
          return b.dateKey.localeCompare(a.dateKey);
        }),
        sub<LedgerEntry>('ledger_entries', setLedgerEntries, (a, b) =>
          b.dateKey.localeCompare(a.dateKey),
        ),
      );
    } else {
      setSuppliers([]);
      setPurchases([]);
      setLedgerEntries([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, cafeUid, isAdminSession]);

  // Restore staff session on browser refresh & keep activeStaff synced when profiles update
  useEffect(() => {
    if (stationLocked) return;
    if (activeStaff) {
      const latest = staffProfiles.find((p) => p.id === activeStaff.id);
      if (latest && latest.active) {
        if (
          latest.name !== activeStaff.name ||
          latest.role !== activeStaff.role ||
          latest.pinMigrated !== activeStaff.pinMigrated
        ) {
          setActiveStaff(latest);
        }
      } else if (staffProfiles.length > 0 && !latest) {
        setActiveStaff(null);
      }
      return;
    }

    if (tokenStaffId && tokenRole && staffProfiles.length > 0) {
      const matched = staffProfiles.find((p) => p.id === tokenStaffId && p.active);
      if (matched) {
        setActiveStaff(matched);
      }
    }
  }, [staffProfiles, activeStaff, tokenStaffId, tokenRole, stationLocked]);

  const unmigratedStaff = useMemo(
    () => staffProfiles.filter((p) => p.active && p.pinMigrated !== true),
    [staffProfiles],
  );

  const activeShift = useMemo(
    () => shifts.find((s) => s.status === 'open') || null,
    [shifts],
  );

  const activeCartDoc = useMemo(() => {
    if (!cafeUid) return null;
    const staffKey = (activeStaff?.id || 'counter').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'counter';
    const docId = `cart_${cafeUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}_${staffKey}`;
    return activeCarts.find((c) => c.id === docId) || null;
  }, [activeCarts, cafeUid, activeStaff?.id]);

  const requireUid = () => {
    if (!firebaseUser || !cafeUid) throw new Error('Not signed in');
    return cafeUid;
  };

  const requireAdmin = (actionLabel = 'perform this action') => {
    if (activeStaff?.role !== 'admin') {
      const msg = `Admin permission required to ${actionLabel}.`;
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const signInWithGoogle = async () => {
    setStationLocked(false);
    await signInWithPopup(auth, googleProvider);
  };

  const signOutGoogle = async () => {
    setStationLocked(false);
    setActiveStaff(null);
    await signOut(auth);
  };

  const lockStation = () => {
    setStationLocked(true);
    setActiveStaff(null);
  };

  const ensureCountersDoc = async (uid: string) => {
    const counterRef = doc(db, 'counters', `${uid}_seq`);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        if (!snap.exists()) {
          tx.set(counterRef, {
            ownerUid: uid,
            invoiceSeq: 1000,
            loyaltySeq: 0,
            purchaseSeq: 0,
            returnSeq: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `counters/${uid}_seq`);
    }
  };

  const seedStarterCafeData = async () => {
    const uid = requireUid();
    await ensureCountersDoc(uid);

    try {
      const batch = writeBatch(db);
      const today = getTodayDateKey();

      if (products.length === 0) {
        STARTER_PRODUCTS.forEach((p, idx) => {
          const ref = doc(db, 'products', makeSafeId(`prod${idx}`));
          batch.set(ref, {
            ...p,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }

      if (inventoryItems.length === 0) {
        STARTER_INVENTORY_ITEMS.forEach((invItem, idx) => {
          const ref = doc(db, 'inventory_items', makeSafeId(`invitem${idx}`));
          batch.set(ref, {
            ...invItem,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }

      if (suppliers.length === 0) {
        STARTER_SUPPLIERS.forEach((s, idx) => {
          const ref = doc(db, 'suppliers', makeSafeId(`sup${idx}`));
          batch.set(ref, {
            ...s,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }

      if (offers.length === 0) {
        STARTER_OFFERS.forEach((o, idx) => {
          const ref = doc(db, 'discount_offers', makeSafeId(`off${idx}`));
          batch.set(ref, {
            ...o,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }

      if (coupons.length === 0) {
        STARTER_COUPONS.forEach((c, idx) => {
          const ref = doc(db, 'coupons', makeSafeId(`cpn${idx}`));
          batch.set(ref, {
            ...c,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }

      if (customers.length === 0) {
        const sampleMembers = [
          {
            serialNumber: formatLoyaltySerial(1),
            name: 'Maya Lin',
            phone: '+880 1711-482190',
            email: 'maya.lin@example.com',
            points: 180,
            lifetimeSpend: 1250,
            visits: 6,
            balanceDue: 0,
            joinedDate: today,
          },
          {
            serialNumber: formatLoyaltySerial(2),
            name: 'Daniel Brooks',
            phone: '+880 1812-731664',
            email: 'daniel.b@example.com',
            points: 95,
            lifetimeSpend: 740,
            visits: 3,
            balanceDue: 0,
            joinedDate: today,
          },
        ];
        sampleMembers.forEach((m, idx) => {
          const ref = doc(db, 'loyalty_customers', makeSafeId(`cust${idx}`));
          batch.set(ref, {
            ...m,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        batch.update(doc(db, 'counters', `${uid}_seq`), {
          loyaltySeq: 2,
          updatedAt: serverTimestamp(),
        });
      }

      if (!activeShift && shifts.length === 0) {
        const shiftRef = doc(db, 'shifts', makeSafeId('shift'));
        batch.set(shiftRef, {
          ownerUid: uid,
          dateKey: today,
          staffId: activeStaff?.id || '',
          staffName: activeStaff?.name || 'Admin',
          openingFloat: 2000,
          cashEvents: [],
          expectedCash: 2000,
          countedCash: 0,
          variance: 0,
          status: 'open',
          txVersion: 0,
          openedAtText: getCurrentTimeText(),
          closedAtText: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const settingsRef = doc(db, 'settings', `${uid}_cafe`);
      if (settings) {
        batch.update(settingsRef, {
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(settingsRef, {
          ownerUid: uid,
          cafeName: 'Brew & Frost',
          tagline: 'Coffee & Ice Cream',
          address: 'Dhaka, Bangladesh',
          phone: '+880 1700-000000',
          taxRate: 0,
          currency: '৳',
          loyaltyPointsPerDollar: 1,
          loyaltyRedeemPoints: 500,
          loyaltyRedeemValue: 100,
          seeded: true,
          receiptHeader: 'COFFEE & ICE CREAM',
          receiptFooter: 'Thank you for visiting Brew & Frost! All prices in BDT.',
          receiptFontSize: 'standard',
          showLogo: true,
          showAddress: true,
          showCashier: true,
          showCustomer: true,
          showModifiers: true,
          showLoyalty: true,
          showFooter: true,
          autoPrintReceipt: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      showToast('Brew & Frost 63-item menu with photos, supplies, and suppliers loaded.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch_seed');
    }
  };

  const syncOfficialBrewAndFrostMenu = async () => {
    const uid = requireUid();
    requireAdmin('sync official menu');
    await ensureCountersDoc(uid);
    try {
      const batch = writeBatch(db);

      products.forEach((existingProd) => {
        batch.delete(doc(db, 'products', existingProd.id));
      });

      STARTER_PRODUCTS.forEach((p, idx) => {
        const ref = doc(db, 'products', makeSafeId(`bf_${idx}`));
        batch.set(ref, {
          ...p,
          ownerUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const settingsRef = doc(db, 'settings', `${uid}_cafe`);
      if (settings) {
        batch.update(settingsRef, {
          cafeName: settings.cafeName || 'Brew & Frost',
          tagline: 'Coffee & Ice Cream',
          currency: '৳',
          seeded: true,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      showToast('Official Brew & Frost 63-item BDT menu synced with photos.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  };

  const applyMenuPhotosToAllProducts = async () => {
    requireUid();
    try {
      const updates: Array<{ id: string; imageUrl: string }> = [];
      for (const p of products) {
        const resolved = resolveProductImage({ sku: p.sku, name: p.name, imageUrl: '' });
        if (resolved && resolved !== p.imageUrl) {
          updates.push({ id: p.id, imageUrl: resolved });
        }
      }
      if (updates.length === 0) {
        showToast('All menu items already have up-to-date photos.', 'info');
        return;
      }
      const batch = writeBatch(db);
      for (const u of updates) {
        const prod = products.find((x) => x.id === u.id);
        if (!prod) continue;
        batch.update(doc(db, 'products', u.id), {
          sku: prod.sku,
          name: prod.name,
          category: prod.category,
          sellingPrice: prod.sellingPrice,
          secondaryPrice: prod.secondaryPrice ?? prod.sellingPrice,
          variantType: prod.variantType || 'none',
          costPrice: prod.costPrice,
          stockQty: prod.stockQty,
          parLevel: prod.parLevel,
          unit: prod.unit,
          customizable: prod.customizable,
          available: prod.available,
          imageUrl: u.imageUrl,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast(`Updated real photos for ${updates.length} menu items.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'products');
    }
  };

  const resetStoreData: PosContextValue['resetStoreData'] = async ({
    scope,
    adminPassword,
  }) => {
    const uid = requireUid();
    if (activeStaff?.role !== 'admin') {
      return { ok: false, error: 'Only Admin users can reset store data.' };
    }
    const matchedAdmin = await verifyAdminPassword(adminPassword);
    if (!matchedAdmin) {
      return { ok: false, error: 'Invalid Admin password. Data was not reset.' };
    }

    const commitDeletesInChunks = async (refs: Array<{ col: string; id: string }>) => {
      const chunkSize = 400;
      for (let i = 0; i < refs.length; i += chunkSize) {
        const batch = writeBatch(db);
        for (const r of refs.slice(i, i + chunkSize)) {
          batch.delete(doc(db, r.col, r.id));
        }
        await batch.commit();
      }
    };

    try {
      const toDelete: Array<{ col: string; id: string }> = [
        ...invoices.map((d) => ({ col: 'invoices', id: d.id })),
        ...returns.map((d) => ({ col: 'product_returns', id: d.id })),
        ...shifts.map((d) => ({ col: 'shifts', id: d.id })),
        ...expenses.map((d) => ({ col: 'expenses', id: d.id })),
        ...purchases.map((d) => ({ col: 'purchases', id: d.id })),
        ...ledgerEntries.map((d) => ({ col: 'ledger_entries', id: d.id })),
        ...inventoryLogs.map((d) => ({ col: 'inventory_logs', id: d.id })),
        ...heldOrders.map((d) => ({ col: 'held_orders', id: d.id })),
        ...activeCarts.map((d) => ({ col: 'active_carts', id: d.id })),
      ];

      if (scope === 'full_reset') {
        toDelete.push(
          ...customers.map((d) => ({ col: 'loyalty_customers', id: d.id })),
          ...suppliers.map((d) => ({ col: 'suppliers', id: d.id })),
          ...coupons.map((d) => ({ col: 'coupons', id: d.id })),
          ...offers.map((d) => ({ col: 'discount_offers', id: d.id })),
          ...products.map((d) => ({ col: 'products', id: d.id })),
          ...inventoryItems.map((d) => ({ col: 'inventory_items', id: d.id })),
        );
      }

      await commitDeletesInChunks(toDelete);

      // Reset sequence counters
      await ensureCountersDoc(uid);
      const today = getTodayDateKey();
      const counterBatch = writeBatch(db);
      counterBatch.update(doc(db, 'counters', `${uid}_seq`), {
        invoiceSeq: 1000,
        loyaltySeq: scope === 'full_reset' ? 0 : customers.length,
        purchaseSeq: 0,
        returnSeq: 0,
        tokenDateKey: today,
        tokenSeq: 0,
        updatedAt: serverTimestamp(),
      });

      if (scope === 'transactions_only') {
        for (const c of customers) {
          counterBatch.update(doc(db, 'loyalty_customers', c.id), {
            points: c.points,
            lifetimeSpend: 0,
            visits: 0,
            balanceDue: 0,
            updatedAt: serverTimestamp(),
          });
        }
        for (const s of suppliers) {
          counterBatch.update(doc(db, 'suppliers', s.id), {
            balancePayable: 0,
            updatedAt: serverTimestamp(),
          });
        }
        for (const cp of coupons) {
          counterBatch.update(doc(db, 'coupons', cp.id), {
            usedCount: 0,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        // Reload clean official 63-item menu with photos, starter inventory, suppliers, offers & coupons
        STARTER_PRODUCTS.forEach((p, idx) => {
          counterBatch.set(doc(db, 'products', makeSafeId(`bf_${idx}`)), {
            ...p,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        STARTER_INVENTORY_ITEMS.forEach((invItem, idx) => {
          counterBatch.set(doc(db, 'inventory_items', makeSafeId(`invitem${idx}`)), {
            ...invItem,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        STARTER_SUPPLIERS.forEach((s, idx) => {
          counterBatch.set(doc(db, 'suppliers', makeSafeId(`sup${idx}`)), {
            ...s,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        STARTER_OFFERS.forEach((o, idx) => {
          counterBatch.set(doc(db, 'discount_offers', makeSafeId(`off${idx}`)), {
            ...o,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        STARTER_COUPONS.forEach((c, idx) => {
          counterBatch.set(doc(db, 'coupons', makeSafeId(`cpn${idx}`)), {
            ...c,
            ownerUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }

      await counterBatch.commit();

      try {
        window.localStorage.removeItem(`bf_active_cart_${uid}`);
      } catch {
        // ignore storage restrictions
      }

      showToast(
        scope === 'full_reset'
          ? 'Store data reset and official 63-item menu reloaded.'
          : 'All sales, shifts, expenses, purchases, and reports cleared.',
        'info',
      );
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'reset_store_data');
      return { ok: false, error: 'Failed to reset store data.' };
    }
  };

  const isCallableUnavailable = (err: unknown): boolean => {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    return (
      code === 'functions/internal' ||
      code === 'functions/not-found' ||
      code === 'functions/unavailable'
    );
  };

  const computeLegacySha256 = async (ownerUid: string, pin: string): Promise<string> => {
    const encoded = new TextEncoder().encode(`brew-and-frost:${ownerUid}:${pin.trim()}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const extractCallableMessage = (err: unknown, fallback: string): string => {
    if (isCallableUnavailable(err)) {
      return 'Cloud Functions are not deployed on this Firebase project yet. Run "firebase deploy --only functions" (Blaze plan) to enable server-side auth.';
    }
    if (err && typeof err === 'object' && 'message' in err) {
      const raw = String((err as { message?: unknown }).message || '').trim();
      if (raw && raw.toLowerCase() !== 'internal' && !raw.startsWith('FirebaseError')) return raw;
      const cleaned = raw.replace(/^Firebase:\s*/i, '').trim();
      if (cleaned && cleaned.toLowerCase() !== 'internal') return cleaned;
    }
    return fallback;
  };

  const setupInitialStaffAndCafe: PosContextValue['setupInitialStaffAndCafe'] = async ({
    adminName,
    adminPin,
    cashierName,
    cashierPin,
    loadStarterData,
  }) => {
    requireUid();
    const callSetup = httpsCallable<
      {
        adminName: string;
        adminPin: string;
        cashierName: string;
        cashierPin: string;
        loadStarterData: boolean;
      },
      { customToken: string; profile: StaffProfile }
    >(functions, 'setupCafe');

    try {
      const res = await callSetup({
        adminName: adminName.trim() || 'Cafe Admin',
        adminPin: adminPin.trim(),
        cashierName: cashierName.trim() || 'Front Cashier',
        cashierPin: cashierPin.trim(),
        loadStarterData,
      });

      const { customToken, profile } = res.data;
      setStationLocked(false);
      await signInWithCustomToken(auth, customToken);
      setActiveStaff(profile);

      if (loadStarterData) {
        await seedStarterCafeData();
      }
      showToast('Brew & Frost Admin & Cashier accounts configured.');
    } catch (err) {
      const msg = extractCallableMessage(
        err,
        'Unable to initialize cafe accounts. Ensure Cloud Functions are deployed.',
      );
      showToast(msg, 'error');
      throw new Error(msg);
    }
  };

  const verifyStaffPin: PosContextValue['verifyStaffPin'] = async (profileId, pin) => {
    const uid = requireUid();
    const callSignIn = httpsCallable<
      { profileId: string; pin: string },
      {
        customToken: string;
        profile: StaffProfile;
        migratedLegacyPin: boolean;
        unmigratedProfiles: Array<{ id: string; name: string; role: StaffRole }>;
      }
    >(functions, 'staffSignIn');

    try {
      const res = await callSignIn({ profileId, pin: pin.trim() });
      const { customToken, profile, migratedLegacyPin, unmigratedProfiles } = res.data;
      setStationLocked(false);
      await signInWithCustomToken(auth, customToken);
      setActiveStaff(profile);

      if (migratedLegacyPin) {
        showToast('Your password was upgraded to secure salted scrypt encryption.', 'info');
      } else if (profile.role === 'admin' && unmigratedProfiles.length > 0) {
        showToast(
          `${unmigratedProfiles.length} staff password(s) need migration in Settings → Users.`,
          'info',
        );
      } else {
        showToast(`Signed in as ${profile.name} (${profile.role})`);
      }
      return { ok: true };
    } catch (err) {
      // Pre-deploy fallback ONLY when Cloud Functions have not yet been deployed AND caller is
      // already signed in directly as the verified cafe owner with pre-migration legacy hashes.
      if (isCallableUnavailable(err) && isGoogleOwner) {
        const target = staffProfiles.find((p) => p.id === profileId && p.active) as
          | (StaffProfile & { pinHash?: string })
          | undefined;
        if (target && typeof target.pinHash === 'string' && target.pinHash.length > 0) {
          const candidate = await computeLegacySha256(uid, pin);
          if (candidate === target.pinHash) {
            setStationLocked(false);
            setActiveStaff(target);
            showToast(
              `Signed in as ${target.name} (deploy /functions on Blaze for server-enforced PINs).`,
              'info',
            );
            return { ok: true };
          }
          return { ok: false, error: 'Incorrect password for selected user.' };
        }
      }
      const msg = extractCallableMessage(err, 'Incorrect password or account locked.');
      return { ok: false, error: msg };
    }
  };

  const verifyAdminPassword = async (password: string): Promise<StaffProfile | null> => {
    const uid = requireUid();
    const clean = password.trim();
    if (clean.length < 4) return null;
    const callVerify = httpsCallable<
      { password: string; action: 'verify_only' },
      { ok: boolean; adminId: string; adminName: string }
    >(functions, 'verifyAdminAction');

    try {
      const res = await callVerify({ password: clean, action: 'verify_only' });
      if (!res.data.ok) return null;
      const existing = staffProfiles.find((p) => p.id === res.data.adminId);
      if (existing) return existing;
      return {
        id: res.data.adminId,
        ownerUid: cafeUid || '',
        name: res.data.adminName,
        role: 'admin',
        active: true,
        pinMigrated: true,
      };
    } catch (err) {
      if (isCallableUnavailable(err) && isGoogleOwner) {
        const candidate = await computeLegacySha256(uid, clean);
        const matched = staffProfiles.find((p) => {
          const legacy = p as StaffProfile & { pinHash?: string };
          return legacy.active && legacy.role === 'admin' && legacy.pinHash === candidate;
        });
        if (matched) return matched;
      }
      return null;
    }
  };

  const ownerRecoverAdminPin: PosContextValue['ownerRecoverAdminPin'] = async (
    profileId,
    newPin,
  ) => {
    if (!isGoogleOwner) {
      return {
        ok: false,
        error: 'Sign in directly with the cafe owner Google account to recover an Admin PIN.',
      };
    }
    const callReset = httpsCallable<
      { profileId: string; newPin: string },
      { ok: boolean }
    >(functions, 'ownerResetAdminPin');
    try {
      await callReset({ profileId, newPin: newPin.trim() });
      showToast('Admin password has been reset. You can sign in now.');
      return { ok: true };
    } catch (err) {
      const msg = extractCallableMessage(err, 'Failed to reset Admin password.');
      showToast(msg, 'error');
      return { ok: false, error: msg };
    }
  };

  const saveStaffProfile: PosContextValue['saveStaffProfile'] = async (data) => {
    requireUid();
    requireAdmin('manage staff accounts');
    try {
      if (data.id) {
        const callUpdate = httpsCallable<
          { profileId: string; name: string; role: StaffRole; pin?: string; active: boolean },
          { ok: boolean }
        >(functions, 'updateStaff');
        await callUpdate({
          profileId: data.id,
          name: data.name.trim(),
          role: data.role,
          pin: data.pin && data.pin.trim() ? data.pin.trim() : undefined,
          active: data.active,
        });
        showToast('Staff profile updated.');
        return true;
      } else {
        if (!data.pin || data.pin.trim().length < 4) {
          showToast('Password must be at least 4 characters.', 'error');
          return false;
        }
        const callCreate = httpsCallable<
          { name: string; role: StaffRole; pin: string; active: boolean },
          StaffProfile
        >(functions, 'createStaff');
        await callCreate({
          name: data.name.trim(),
          role: data.role,
          pin: data.pin.trim(),
          active: data.active,
        });
        showToast('Staff profile created.');
        return true;
      }
    } catch (err) {
      const msg = extractCallableMessage(err, 'Failed to save staff profile.');
      showToast(msg, 'error');
      return false;
    }
  };

  const deleteStaffProfile = async (id: string): Promise<boolean> => {
    requireUid();
    requireAdmin('delete staff accounts');
    try {
      const callDelete = httpsCallable<{ profileId: string }, { ok: boolean }>(
        functions,
        'deleteStaff',
      );
      await callDelete({ profileId: id });
      showToast('Staff profile removed.');
      return true;
    } catch (err) {
      const msg = extractCallableMessage(err, 'Failed to delete staff profile.');
      showToast(msg, 'error');
      return false;
    }
  };

  const updateCafeSettings = async (patch: Partial<CafeSettings>) => {
    const uid = requireUid();
    if (activeStaff) {
      requireAdmin('update cafe settings');
    }
    const ref = doc(db, 'settings', `${uid}_cafe`);
    const mergedPayload = {
      cafeName: patch.cafeName ?? settings?.cafeName ?? 'Brew & Frost',
      tagline: patch.tagline ?? settings?.tagline ?? 'Coffee & Ice Cream',
      address: patch.address ?? settings?.address ?? '',
      phone: patch.phone ?? settings?.phone ?? '',
      taxRate: Math.max(0, Math.min(50, patch.taxRate ?? settings?.taxRate ?? 0)),
      currency: patch.currency ?? settings?.currency ?? '৳',
      loyaltyPointsPerDollar: Math.max(
        0,
        Math.min(1000, patch.loyaltyPointsPerDollar ?? settings?.loyaltyPointsPerDollar ?? 1),
      ),
      loyaltyRedeemPoints: Math.max(
        1,
        Math.min(100000, patch.loyaltyRedeemPoints ?? settings?.loyaltyRedeemPoints ?? 500),
      ),
      loyaltyRedeemValue: Math.max(
        0,
        Math.min(100000, patch.loyaltyRedeemValue ?? settings?.loyaltyRedeemValue ?? 100),
      ),
      seeded: patch.seeded ?? settings?.seeded ?? false,
      logoUrl: patch.logoUrl !== undefined ? patch.logoUrl : settings?.logoUrl ?? '',
      receiptLogoSize: patch.receiptLogoSize ?? settings?.receiptLogoSize ?? 'md',
      receiptHeader: patch.receiptHeader ?? settings?.receiptHeader ?? 'COFFEE & ICE CREAM',
      receiptFooter:
        patch.receiptFooter ??
        settings?.receiptFooter ??
        'Thank you for visiting Brew & Frost!',
      receiptFontSize: patch.receiptFontSize ?? settings?.receiptFontSize ?? 'standard',
      receiptPaperWidth:
        patch.receiptPaperWidth ?? settings?.receiptPaperWidth ?? '80mm',
      showLogo: patch.showLogo ?? settings?.showLogo ?? true,
      showAddress: patch.showAddress ?? settings?.showAddress ?? true,
      showCashier: patch.showCashier ?? settings?.showCashier ?? true,
      showCustomer: patch.showCustomer ?? settings?.showCustomer ?? true,
      showModifiers: patch.showModifiers ?? settings?.showModifiers ?? true,
      showLoyalty: patch.showLoyalty ?? settings?.showLoyalty ?? true,
      showFooter: patch.showFooter ?? settings?.showFooter ?? true,
      autoPrintReceipt: patch.autoPrintReceipt ?? settings?.autoPrintReceipt ?? true,
      customCategories: patch.customCategories ?? settings?.customCategories ?? [],
      taxEnabled:
        patch.taxEnabled ??
        settings?.taxEnabled ??
        (patch.taxRate ?? settings?.taxRate ?? 0) > 0,
      taxLabel: (patch.taxLabel ?? settings?.taxLabel ?? 'VAT').trim() || 'VAT',
      taxInclusive: patch.taxInclusive ?? settings?.taxInclusive ?? false,
      serviceChargeRate: Math.max(
        0,
        Math.min(50, patch.serviceChargeRate ?? settings?.serviceChargeRate ?? 0),
      ),
      serviceChargeLabel:
        (patch.serviceChargeLabel ?? settings?.serviceChargeLabel ?? 'Service Charge').trim() ||
        'Service Charge',
      taxRegistrationNo: (patch.taxRegistrationNo ?? settings?.taxRegistrationNo ?? '').trim(),
      loyaltyEnabled: patch.loyaltyEnabled ?? settings?.loyaltyEnabled ?? true,
      loyaltyEarnUnit: Math.max(
        1,
        Math.min(100000, patch.loyaltyEarnUnit ?? settings?.loyaltyEarnUnit ?? 1),
      ),
      loyaltyAllowMultipleRedeem:
        patch.loyaltyAllowMultipleRedeem ?? settings?.loyaltyAllowMultipleRedeem ?? false,
      loyaltyMaxRedeemPercent: Math.max(
        1,
        Math.min(100, patch.loyaltyMaxRedeemPercent ?? settings?.loyaltyMaxRedeemPercent ?? 50),
      ),
      loyaltyWelcomeBonus: Math.max(
        0,
        Math.min(10000, Math.floor(patch.loyaltyWelcomeBonus ?? settings?.loyaltyWelcomeBonus ?? 0)),
      ),
      loyaltySilverThreshold: Math.max(
        1,
        Math.min(
          1000000,
          Math.floor(patch.loyaltySilverThreshold ?? settings?.loyaltySilverThreshold ?? 500),
        ),
      ),
      loyaltyGoldThreshold: Math.max(
        1,
        Math.min(
          1000000,
          Math.floor(patch.loyaltyGoldThreshold ?? settings?.loyaltyGoldThreshold ?? 1500),
        ),
      ),
      loyaltyRewardLabel:
        (patch.loyaltyRewardLabel ?? settings?.loyaltyRewardLabel ?? 'Brew & Frost Rewards').trim() ||
        'Brew & Frost Rewards',
      strictRawInventory: patch.strictRawInventory ?? settings?.strictRawInventory ?? false,
      modifierIngredientMap:
        patch.modifierIngredientMap !== undefined
          ? patch.modifierIngredientMap
          : settings?.modifierIngredientMap ?? {},
    };
    try {
      if (settings) {
        await updateDoc(ref, {
          ...mergedPayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerUid: uid,
          ...mergedPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast('Settings saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `settings/${uid}_cafe`);
    }
  };

  const allCategories = useMemo(() => {
    const custom = settings?.customCategories || [];
    const fromProducts = products.map((p) => p.category);
    const merged: string[] = [...PRODUCT_CATEGORIES];
    for (const c of [...custom, ...fromProducts]) {
      const clean = c?.trim();
      if (clean && !merged.includes(clean)) {
        merged.push(clean);
      }
    }
    return merged;
  }, [settings?.customCategories, products]);

  const addCategory = async (rawName: string) => {
    const uid = requireUid();
    const name = rawName.trim().slice(0, 50);
    if (!name) return;
    if (allCategories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      showToast(`Category "${name}" already exists.`, 'info');
      return;
    }
    const existingCustom = settings?.customCategories || [];
    if (existingCustom.length >= 40) {
      showToast('Maximum custom category limit reached (40).', 'error');
      return;
    }
    const nextCategories = [...existingCustom, name];
    if (settings) {
      try {
        await updateDoc(doc(db, 'settings', `${uid}_cafe`), {
          customCategories: nextCategories,
          updatedAt: serverTimestamp(),
        });
        showToast(`Category "${name}" added.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `settings/${uid}_cafe`);
      }
      return;
    }
    await updateCafeSettings({ customCategories: nextCategories });
    showToast(`Category "${name}" added.`);
  };

  const removeCategory = async (name: string) => {
    const uid = requireUid();
    const existingCustom = settings?.customCategories || [];
    if (!existingCustom.includes(name)) return;
    const nextCategories = existingCustom.filter((c) => c !== name);
    if (settings) {
      try {
        await updateDoc(doc(db, 'settings', `${uid}_cafe`), {
          customCategories: nextCategories,
          updatedAt: serverTimestamp(),
        });
        showToast(`Category "${name}" removed.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `settings/${uid}_cafe`);
      }
      return;
    }
    await updateCafeSettings({ customCategories: nextCategories });
    showToast(`Category "${name}" removed.`);
  };

  const nextSequence = async (
    field: 'invoiceSeq' | 'loyaltySeq' | 'purchaseSeq' | 'returnSeq',
  ): Promise<number> => {
    const uid = requireUid();
    const counterRef = doc(db, 'counters', `${uid}_seq`);
    try {
      return await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        if (!snap.exists()) {
          const base = {
            ownerUid: uid,
            invoiceSeq: 1000,
            loyaltySeq: 0,
            purchaseSeq: 0,
            returnSeq: 0,
          };
          const nextVal = base[field] + 1;
          tx.set(counterRef, {
            ...base,
            [field]: nextVal,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return nextVal;
        }
        const curr = Number(snap.data()[field] ?? 0);
        const nextVal = curr + 1;
        tx.update(counterRef, {
          [field]: nextVal,
          updatedAt: serverTimestamp(),
        });
        return nextVal;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `counters/${uid}_seq`);
    }
  };

  const completeInvoiceInternal = async (
    payload: CheckoutPayload,
    opts?: CompleteInvoiceOptions,
  ): Promise<Invoice> => {
    const uid = requireUid();
    if (payload.items.length === 0) {
      const msg = 'Cart is empty.';
      if (!opts?.silentToast) showToast(msg, 'error');
      throw new Error(msg);
    }
    if (payload.items.length > 50) {
      const msg = 'Maximum 50 distinct line items per invoice.';
      if (!opts?.silentToast) showToast(msg, 'error');
      throw new Error(msg);
    }

    const dateKey = opts?.dateKey || getTodayDateKey();
    const timeText = opts?.timeText || getCurrentTimeText();
    const cashierLabel = (
      opts?.cashierName ||
      activeStaff?.name ||
      firebaseUser?.displayName ||
      'Cashier'
    ).slice(0, 80);
    const targetShiftId = opts?.shiftId !== undefined ? opts.shiftId : activeShift?.id || '';

    // Offline checkout path: queue locally in IndexedDB with provisional invoice number
    if (!isOnline && opts?.allowOfflineQueue !== false) {
      const queued = await enqueueOfflineOrder({
        cafeUid: uid,
        dateKey,
        timeText,
        cashierName: cashierLabel,
        shiftId: targetShiftId,
        payload,
        settings,
      });
      const updated = await listQueuedOrders(uid);
      setQueuedOrders(updated);
      showToast(
        `Offline order saved as ${queued.provisionalNumber}. Will sync automatically on reconnect.`,
        'info',
      );
      return queued.provisionalInvoice;
    }

    if (!isOnline && opts?.allowOfflineQueue === false) {
      throw new Error('POS_VALIDATION:Still offline — reconnect before syncing.');
    }

    const cleanIdemKey = opts?.idempotencyKey
      ? opts.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      : '';
    const invoiceId = cleanIdemKey ? `inv_${cleanIdemKey}` : makeSafeId('inv');
    const loyaltyPointsEarned = payload.customer
      ? calculateLoyaltyPointsEarned(payload.grandTotal, settings)
      : 0;

    const hasDrinks = payload.items.some(
      (it) =>
        it.category !== 'Water' &&
        it.category !== 'Add-Ons' &&
        it.category !== 'Retail',
    );

    const qtyByProduct = new Map<string, { qty: number; name: string }>();
    for (const line of payload.items) {
      const prev = qtyByProduct.get(line.productId);
      qtyByProduct.set(line.productId, {
        qty: roundMoney((prev?.qty || 0) + line.qty),
        name: line.name,
      });
    }

    const rawUsageMap = computeOrderIngredientUsage(
      payload.items,
      products,
      settings?.modifierIngredientMap,
    );
    const rawUsageEntries = Array.from(rawUsageMap.entries());
    const estimatedWrites =
      2 +
      qtyByProduct.size +
      rawUsageEntries.length * 2 +
      (payload.coupon ? 1 : 0) +
      (payload.customer ? 2 : 0) +
      (targetShiftId ? 1 : 0);
    if (estimatedWrites > 480) {
      const msg = 'Order exceeds atomic transaction write limit. Split into two bills.';
      if (!opts?.silentToast) showToast(msg, 'error');
      throw new Error(msg);
    }

    const cashReceived = payload.payments
      .filter((p) => p.method === 'cash')
      .reduce((s, p) => s + p.amount, 0);
    const netCashToDrawer = Math.max(0, roundMoney(cashReceived - payload.changeDue));
    const counterRef = doc(db, 'counters', `${uid}_seq`);
    const ledgerId = cleanIdemKey ? `ldg_${cleanIdemKey}` : makeSafeId('ldg_inv');
    const strictRaw = Boolean(settings?.strictRawInventory);

    try {
      const { completedInvoice, rawWarnings, alreadySynced } = await runTransaction(
        db,
        async (tx) => {
          // 1. ALL READS FIRST (Firestore transaction requirement)
          const existingInvSnap = cleanIdemKey
            ? await tx.get(doc(db, 'invoices', invoiceId))
            : null;
          if (existingInvSnap && existingInvSnap.exists()) {
            return {
              completedInvoice: {
                id: existingInvSnap.id,
                ...(existingInvSnap.data() as Omit<Invoice, 'id'>),
              },
              rawWarnings: [] as string[],
              alreadySynced: true,
            };
          }

          const counterSnap = await tx.get(counterRef);

          const productEntries = Array.from(qtyByProduct.entries());
          const productSnaps = await Promise.all(
            productEntries.map(([productId]) => tx.get(doc(db, 'products', productId))),
          );

          const rawItemSnaps = await Promise.all(
            rawUsageEntries.map(([invId]) => tx.get(doc(db, 'inventory_items', invId))),
          );

          const couponSnap = payload.coupon
            ? await tx.get(doc(db, 'coupons', payload.coupon.id))
            : null;

          const customerSnap = payload.customer
            ? await tx.get(doc(db, 'loyalty_customers', payload.customer.id))
            : null;

          const shiftSnap = targetShiftId
            ? await tx.get(doc(db, 'shifts', targetShiftId))
            : null;

          // 2. VALIDATE LIVE SERVER STATE BEFORE WRITING
          if (targetShiftId) {
            if (!shiftSnap || !shiftSnap.exists() || shiftSnap.data().status !== 'open') {
              throw new Error(
                cleanIdemKey
                  ? 'POS_VALIDATION:Original shift was already closed before this offline order synced. Review in Offline Queue.'
                  : 'POS_VALIDATION:This shift was already closed. Open a new shift before taking orders.',
              );
            }
          }

          for (let i = 0; i < productEntries.length; i++) {
            const [, info] = productEntries[i];
            const snap = productSnaps[i];
            if (snap.exists()) {
              const liveData = snap.data();
              const liveStock = Number(liveData.stockQty ?? 0);
              if (liveStock < info.qty) {
                throw new Error(
                  `POS_VALIDATION:Insufficient stock for ${info.name} (only ${liveStock} left).`,
                );
              }
            }
          }

          const warnings: string[] = [];
          for (let i = 0; i < rawUsageEntries.length; i++) {
            const [, needed] = rawUsageEntries[i];
            const snap = rawItemSnaps[i];
            if (snap.exists()) {
              const d = snap.data();
              const liveQty = roundQty(Number(d.currentQty ?? 0));
              const itemName = String(d.name || 'Raw supply');
              const unit = String(d.unit || 'unit');
              if (liveQty + 1e-6 < needed) {
                if (strictRaw) {
                  throw new Error(
                    `POS_VALIDATION:Insufficient raw material: ${itemName} (need ${needed} ${unit}, only ${liveQty} ${unit} left).`,
                  );
                }
                warnings.push(
                  `${itemName} ran out (${liveQty} ${unit} available, needed ${needed})`,
                );
              } else if (roundQty(liveQty - needed) <= Number(d.minLevel ?? 0)) {
                warnings.push(
                  `${itemName} is now low (${roundQty(liveQty - needed)} ${unit} left)`,
                );
              }
            }
          }

          if (payload.coupon && couponSnap && couponSnap.exists()) {
            const cData = couponSnap.data();
            if (!cData.active) {
              throw new Error(
                `POS_VALIDATION:Coupon ${payload.coupon.code} is no longer active.`,
              );
            }
            if (Number(cData.usedCount ?? 0) >= Number(cData.maxUses ?? 1)) {
              throw new Error(
                `POS_VALIDATION:Coupon ${payload.coupon.code} has reached its usage limit.`,
              );
            }
            if (cData.expiryDate && String(cData.expiryDate) < dateKey) {
              throw new Error(
                `POS_VALIDATION:Coupon ${payload.coupon.code} has expired.`,
              );
            }
          }

          // 3. COMPUTE ATOMIC SEQUENCE + TOKEN NUMBERS
          let invoiceSeq = 1001;
          let tokenNumber = 1;
          if (!counterSnap.exists()) {
            tx.set(counterRef, {
              ownerUid: uid,
              invoiceSeq,
              loyaltySeq: 0,
              purchaseSeq: 0,
              returnSeq: 0,
              tokenDateKey: dateKey,
              tokenSeq: tokenNumber,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const cData = counterSnap.data();
            invoiceSeq = Number(cData.invoiceSeq ?? 1000) + 1;
            const prevDate = String(cData.tokenDateKey ?? '');
            tokenNumber = prevDate === dateKey ? Number(cData.tokenSeq ?? 0) + 1 : 1;
            tx.update(counterRef, {
              invoiceSeq,
              tokenDateKey: dateKey,
              tokenSeq: tokenNumber,
              updatedAt: serverTimestamp(),
            });
          }

          const invoiceNumber = formatInvoiceNumber(invoiceSeq);
          const invoiceData: Omit<Invoice, 'id'> = {
            ownerUid: uid,
            invoiceNumber,
            tokenNumber,
            shiftId: targetShiftId,
            dateKey,
            timeText,
            cashierName: cashierLabel,
            serviceType: payload.serviceType,
            tableId: payload.tableId || '',
            tableName: payload.tableName || '',
            customerId: payload.customer?.id || '',
            customerName: payload.customer?.name || 'Walk-in Guest',
            customerSerial: payload.customer?.serialNumber || '',
            items: payload.items.map((it) => ({ ...it, returnedQty: 0 })),
            offerId: payload.offer?.id || '',
            offerName: payload.offer?.name || '',
            couponCode: payload.coupon?.code || '',
            loyaltyPointsRedeemed: payload.loyaltyPointsRedeemed,
            loyaltyPointsEarned,
            subtotal: roundMoney(payload.subtotal),
            discountTotal: roundMoney(payload.discountTotal),
            taxTotal: roundMoney(payload.taxTotal),
            taxLabel: (payload.taxLabel || settings?.taxLabel || 'VAT').slice(0, 40),
            taxInclusive: Boolean(payload.taxInclusive),
            serviceChargeTotal: roundMoney(payload.serviceChargeTotal || 0),
            serviceChargeLabel: (
              payload.serviceChargeLabel ||
              settings?.serviceChargeLabel ||
              'Service Charge'
            ).slice(0, 40),
            tipTotal: roundMoney(payload.tipTotal),
            grandTotal: roundMoney(payload.grandTotal),
            paidAmount: roundMoney(payload.paidAmount),
            dueAmount: roundMoney(payload.dueAmount),
            changeDue: roundMoney(payload.changeDue),
            paymentMethod: payload.paymentMethod,
            payments: payload.payments,
            baristaStatus: hasDrinks ? 'queued' : 'served',
            status: 'completed',
            ...(cleanIdemKey ? { idempotencyKey: cleanIdemKey } : {}),
            ...(opts?.provisionalNumber
              ? { provisionalNumber: opts.provisionalNumber.slice(0, 40) }
              : {}),
          };

          // 4. ATOMIC WRITES
          tx.set(doc(db, 'invoices', invoiceId), {
            ...invoiceData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          for (let i = 0; i < productEntries.length; i++) {
            const [productId, info] = productEntries[i];
            const snap = productSnaps[i];
            if (snap.exists()) {
              const live = snap.data();
              const nextStock = Math.max(0, roundMoney(Number(live.stockQty ?? 0) - info.qty));
              tx.update(doc(db, 'products', productId), {
                stockQty: nextStock,
                available: nextStock > 0 ? Boolean(live.available) : false,
                updatedAt: serverTimestamp(),
              });
            }
          }

          // Deduct raw-material recipe ingredients & write audit logs
          for (let i = 0; i < rawUsageEntries.length; i++) {
            const [invId, needed] = rawUsageEntries[i];
            const snap = rawItemSnaps[i];
            if (!snap.exists()) continue;
            const live = snap.data();
            const prevQty = roundQty(Number(live.currentQty ?? 0));
            const nextQty = Math.max(0, roundQty(prevQty - needed));
            const actualDeducted = roundQty(Math.max(0, prevQty - nextQty));
            const shortBy = roundQty(Math.max(0, needed - prevQty));

            tx.update(doc(db, 'inventory_items', invId), {
              currentQty: nextQty,
              updatedAt: serverTimestamp(),
            });

            tx.set(doc(db, 'inventory_logs', makeSafeId(`invlog_sale_${i}`)), {
              ownerUid: uid,
              itemId: invId,
              itemName: String(live.name || 'Supply').slice(0, 100),
              category: String(live.category || 'Other').slice(0, 50),
              unit: String(live.unit || 'unit').slice(0, 24),
              action: 'sale',
              changeQty: actualDeducted,
              previousQty: prevQty,
              newQty: nextQty,
              dateKey,
              timeText,
              updatedBy: cashierLabel,
              referenceNo: invoiceNumber.slice(0, 40),
              notes: (shortBy > 0
                ? `Auto-deducted for ${invoiceNumber} (short by ${shortBy} ${String(live.unit || '')})`
                : `Auto-deducted for ${invoiceNumber}`
              ).slice(0, 200),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          if (payload.coupon && couponSnap && couponSnap.exists()) {
            const liveUsed = Number(couponSnap.data().usedCount ?? 0);
            tx.update(doc(db, 'coupons', payload.coupon.id), {
              usedCount: liveUsed + 1,
              updatedAt: serverTimestamp(),
            });
          }

          if (payload.customer && customerSnap && customerSnap.exists()) {
            const liveCust = customerSnap.data();
            const nextPoints = Math.max(
              0,
              Number(liveCust.points ?? 0) - payload.loyaltyPointsRedeemed + loyaltyPointsEarned,
            );
            const nextDue = roundMoney(Number(liveCust.balanceDue ?? 0) + payload.dueAmount);
            const nextSpend = roundMoney(Number(liveCust.lifetimeSpend ?? 0) + payload.grandTotal);
            const nextVisits = Number(liveCust.visits ?? 0) + 1;

            tx.update(doc(db, 'loyalty_customers', payload.customer.id), {
              points: nextPoints,
              lifetimeSpend: nextSpend,
              visits: nextVisits,
              balanceDue: nextDue,
              updatedAt: serverTimestamp(),
            });

            tx.set(doc(db, 'ledger_entries', ledgerId), {
              ownerUid: uid,
              partyType: 'customer',
              partyId: payload.customer.id,
              partyName: payload.customer.name,
              dateKey,
              entryType: 'invoice',
              referenceNo: invoiceNumber,
              debit: roundMoney(payload.grandTotal),
              credit: roundMoney(Math.min(payload.paidAmount, payload.grandTotal)),
              paymentMethod: payload.paymentMethod,
              notes: (payload.dueAmount > 0
                ? `Invoice billed (${formatMoneyText(payload.dueAmount)} due)`
                : 'Invoice paid in full'
              ).slice(0, 200),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          if (
            targetShiftId &&
            shiftSnap &&
            shiftSnap.exists() &&
            shiftSnap.data().status === 'open'
          ) {
            const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
            const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
            tx.update(doc(db, 'shifts', targetShiftId), {
              ...(netCashToDrawer > 0
                ? { expectedCash: roundMoney(liveExpected + netCashToDrawer) }
                : {}),
              txVersion: nextTxVersion,
              updatedAt: serverTimestamp(),
            });
          }

          return {
            completedInvoice: { id: invoiceId, ...invoiceData },
            rawWarnings: warnings,
            alreadySynced: false,
          };
        },
      );

      if (!opts?.silentToast) {
        if (alreadySynced) {
          showToast(`Invoice ${completedInvoice.invoiceNumber} already synced.`, 'info');
        } else if (rawWarnings.length > 0) {
          showToast(
            `Invoice ${completedInvoice.invoiceNumber} completed. Raw stock alert: ${rawWarnings[0]}`,
            'info',
          );
        } else {
          showToast(`Invoice ${completedInvoice.invoiceNumber} completed.`);
        }
      }
      return completedInvoice;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('POS_VALIDATION:')) {
        const cleanMsg = err.message.replace('POS_VALIDATION:', '');
        if (!opts?.silentToast) showToast(cleanMsg, 'error');
        throw new Error(cleanMsg);
      }
      if (opts?.silentToast) {
        throw err instanceof Error ? err : new Error(String(err));
      }
      handleFirestoreError(err, OperationType.WRITE, `invoices/${invoiceId}`);
    }
  };

  const completeInvoice = async (payload: CheckoutPayload): Promise<Invoice> =>
    completeInvoiceInternal(payload);

  const syncOfflineQueue = useCallback(async () => {
    if (!cafeUid || !isOnline || !activeStaff || syncLockRef.current) return;
    syncLockRef.current = true;
    setSyncingQueue(true);
    let syncedCount = 0;
    let failedCount = 0;

    try {
      const all = await listQueuedOrders(cafeUid);
      const pending = all.filter((q) => q.status === 'pending');
      for (const order of pending) {
        if (!navigator.onLine) break;
        const syncingRec: QueuedOfflineOrder = {
          ...order,
          status: 'syncing',
          attempts: order.attempts + 1,
        };
        await putQueuedOrder(syncingRec);
        setQueuedOrders(await listQueuedOrders(cafeUid));

        try {
          await completeInvoiceInternal(order.payload, {
            allowOfflineQueue: false,
            idempotencyKey: order.id,
            provisionalNumber: order.provisionalNumber,
            dateKey: order.dateKey,
            timeText: order.timeText,
            cashierName: order.cashierName,
            shiftId: order.shiftId,
            silentToast: true,
          });
          await removeQueuedOrder(order.id);
          syncedCount += 1;
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Sync failed';
          await putQueuedOrder({
            ...syncingRec,
            status: 'failed',
            lastError: errMsg.slice(0, 240),
          });
          failedCount += 1;
        }
        setQueuedOrders(await listQueuedOrders(cafeUid));
      }

      if (syncedCount > 0 && failedCount === 0) {
        showToast(`Synced ${syncedCount} offline order(s) to cloud.`);
      } else if (failedCount > 0) {
        showToast(
          `${syncedCount} synced, ${failedCount} offline order(s) need manager review.`,
          'error',
        );
      }
    } finally {
      syncLockRef.current = false;
      setSyncingQueue(false);
    }
  }, [cafeUid, isOnline, activeStaff, products, settings, activeShift]);

  const retryQueuedOrder: PosContextValue['retryQueuedOrder'] = async (
    orderId,
    useCurrentShift = false,
  ) => {
    const uid = requireUid();
    if (!isOnline) {
      showToast('Reconnect to the internet before retrying sync.', 'error');
      return;
    }
    const all = await listQueuedOrders(uid);
    const target = all.find((q) => q.id === orderId);
    if (!target) return;

    const updatedShiftId = useCurrentShift && activeShift ? activeShift.id : target.shiftId;
    const syncingRec: QueuedOfflineOrder = {
      ...target,
      shiftId: updatedShiftId,
      status: 'syncing',
      attempts: target.attempts + 1,
    };
    await putQueuedOrder(syncingRec);
    setQueuedOrders(await listQueuedOrders(uid));

    try {
      const inv = await completeInvoiceInternal(target.payload, {
        allowOfflineQueue: false,
        idempotencyKey: target.id,
        provisionalNumber: target.provisionalNumber,
        dateKey: target.dateKey,
        timeText: target.timeText,
        cashierName: target.cashierName,
        shiftId: updatedShiftId,
        silentToast: true,
      });
      await removeQueuedOrder(target.id);
      setQueuedOrders(await listQueuedOrders(uid));
      showToast(`Synced ${target.provisionalNumber} as ${inv.invoiceNumber}.`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Sync retry failed';
      await putQueuedOrder({
        ...syncingRec,
        status: 'failed',
        lastError: errMsg.slice(0, 240),
      });
      setQueuedOrders(await listQueuedOrders(uid));
      showToast(errMsg, 'error');
    }
  };

  const discardQueuedOrder: PosContextValue['discardQueuedOrder'] = async (orderId) => {
    const uid = requireUid();
    requireAdmin('discard queued offline orders');
    await removeQueuedOrder(orderId);
    setQueuedOrders(await listQueuedOrders(uid));
    showToast('Offline order discarded from local queue.', 'info');
  };

  // Automatically replay pending offline orders whenever connectivity returns
  useEffect(() => {
    if (!isOnline || !cafeUid || !activeStaff || !dataReady) return;
    if (queuedOrders.some((q) => q.status === 'pending')) {
      void syncOfflineQueue();
    }
  }, [isOnline, cafeUid, activeStaff, dataReady, queuedOrders, syncOfflineQueue]);

  const updateBaristaStatus = async (
    invoiceId: string,
    status: Invoice['baristaStatus'],
  ) => {
    try {
      await updateDoc(doc(db, 'invoices', invoiceId), {
        baristaStatus: status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoiceId}`);
    }
  };

  const toggleProductAvailable = async (productId: string, available: boolean) => {
    try {
      await updateDoc(doc(db, 'products', productId), {
        available,
        updatedAt: serverTimestamp(),
      });
      showToast(available ? 'Item marked available.' : 'Item marked sold out (86).', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
    }
  };

  const saveProduct: PosContextValue['saveProduct'] = async (data) => {
    const uid = requireUid();
    const variantType = data.variantType || 'none';
    const secondaryPrice = roundMoney(
      variantType === 'none'
        ? data.sellingPrice
        : data.secondaryPrice ?? data.sellingPrice,
    );
    const cleanRecipe = Array.isArray(data.recipe)
      ? data.recipe
          .filter((r) => r && r.inventoryItemId && Number(r.qtyPerUnit) > 0)
          .slice(0, 25)
          .map((r) => ({
            inventoryItemId: String(r.inventoryItemId).slice(0, 128),
            qtyPerUnit: roundQty(Number(r.qtyPerUnit)),
          }))
      : [];
    try {
      if (data.id) {
        await updateDoc(doc(db, 'products', data.id), {
          sku: data.sku.trim(),
          name: data.name.trim(),
          category: data.category as ProductCategory,
          sellingPrice: roundMoney(data.sellingPrice),
          secondaryPrice,
          variantType,
          costPrice: roundMoney(data.costPrice),
          stockQty: Math.max(0, roundMoney(data.stockQty)),
          parLevel: Math.max(0, roundMoney(data.parLevel)),
          unit: data.unit.trim() || 'pcs',
          customizable: data.customizable,
          available: data.available,
          imageUrl: data.imageUrl || '',
          recipe: cleanRecipe,
          updatedAt: serverTimestamp(),
        });
        showToast('Product updated.');
      } else {
        const id = makeSafeId('prod');
        await setDoc(doc(db, 'products', id), {
          ownerUid: uid,
          sku: data.sku.trim(),
          name: data.name.trim(),
          category: data.category as ProductCategory,
          sellingPrice: roundMoney(data.sellingPrice),
          secondaryPrice,
          variantType,
          costPrice: roundMoney(data.costPrice),
          stockQty: Math.max(0, roundMoney(data.stockQty)),
          parLevel: Math.max(0, roundMoney(data.parLevel)),
          unit: data.unit.trim() || 'pcs',
          customizable: data.customizable,
          available: data.available,
          imageUrl: data.imageUrl || '',
          recipe: cleanRecipe,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Product added to menu.');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  };

  const deleteProduct = async (productId: string) => {
    requireUid();
    try {
      await deleteDoc(doc(db, 'products', productId));
      showToast('Product deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
    }
  };

  const adjustProductStock = async (productId: string, newQty: number) => {
    requireAdmin('adjust menu stock');
    const safeQty = Math.max(0, roundMoney(newQty));
    try {
      await updateDoc(doc(db, 'products', productId), {
        stockQty: safeQty,
        available: safeQty > 0,
        updatedAt: serverTimestamp(),
      });
      showToast('Stock level updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
    }
  };

  const processProductReturn = async (
    payload: ReturnPayload,
  ): Promise<ProductReturn> => {
    const uid = requireUid();
    const returnId = makeSafeId('ret');
    const dateKey = getTodayDateKey();
    const totalRefund = roundMoney(
      payload.items.reduce((sum, it) => sum + it.refundAmount, 0),
    );
    const cleanReason = (payload.reason.trim() || 'Product return').slice(0, 200);
    const counterRef = doc(db, 'counters', `${uid}_seq`);
    const ledgerId = makeSafeId('ldg_ret');

    const restockByProd = new Map<string, number>();
    const restockRecipeLines: Array<{ productId: string; qty: number; modifiers?: CartItem['modifiers'] }> = [];
    for (const r of payload.items) {
      if (r.restocked && r.qtyReturned > 0) {
        restockByProd.set(
          r.productId,
          roundMoney((restockByProd.get(r.productId) || 0) + r.qtyReturned),
        );
        const origLine = (payload.invoice.items || []).find((it) => it.lineId === r.lineId);
        restockRecipeLines.push({
          productId: r.productId,
          qty: r.qtyReturned,
          modifiers: origLine?.modifiers,
        });
      }
    }
    const rawRestockEntries = Array.from(
      computeOrderIngredientUsage(
        restockRecipeLines,
        products,
        settings?.modifierIngredientMap,
      ).entries(),
    );
    const timeText = getCurrentTimeText();

    try {
      const processedReturn = await runTransaction(db, async (tx) => {
        // 1. ALL READS FIRST
        const counterSnap = await tx.get(counterRef);
        const invRef = doc(db, 'invoices', payload.invoice.id);
        const invSnap = await tx.get(invRef);
        const restockEntries = Array.from(restockByProd.entries());
        const prodSnaps = await Promise.all(
          restockEntries.map(([prodId]) => tx.get(doc(db, 'products', prodId))),
        );
        const rawItemSnaps = await Promise.all(
          rawRestockEntries.map(([invId]) => tx.get(doc(db, 'inventory_items', invId))),
        );
        const custSnap = payload.invoice.customerId
          ? await tx.get(doc(db, 'loyalty_customers', payload.invoice.customerId))
          : null;
        const shiftSnap = activeShift
          ? await tx.get(doc(db, 'shifts', activeShift.id))
          : null;

        // 2. VALIDATE LIVE SERVER INVOICE & SHIFT STATE (PREVENTS DUPLICATE REFUNDS & CLOSED-SHIFT WRITES)
        if (activeShift && (!shiftSnap || !shiftSnap.exists() || shiftSnap.data().status !== 'open')) {
          throw new Error(
            'POS_VALIDATION:This shift was already closed. Open a new shift before processing returns.',
          );
        }
        if (!invSnap.exists()) {
          throw new Error('POS_VALIDATION:Invoice record not found.');
        }
        const liveInv = invSnap.data() as Invoice;
        if (liveInv.status === 'voided' || liveInv.status === 'returned') {
          throw new Error(
            'POS_VALIDATION:This invoice has already been fully returned or voided.',
          );
        }

        const updatedItems = (liveInv.items || []).map((line) => {
          const retLine = payload.items.find((r) => r.lineId === line.lineId);
          if (!retLine) return line;
          const remaining = Math.max(0, line.qty - (line.returnedQty || 0));
          if (retLine.qtyReturned > remaining) {
            throw new Error(
              `POS_VALIDATION:Cannot return ${retLine.qtyReturned}x ${line.name} (only ${remaining} remaining).`,
            );
          }
          return {
            ...line,
            returnedQty: (line.returnedQty || 0) + retLine.qtyReturned,
          };
        });

        const allReturned = updatedItems.every((it) => (it.returnedQty || 0) >= it.qty);
        const nextInvoiceStatus: Invoice['status'] = allReturned
          ? 'returned'
          : 'partial_return';

        // 3. ATOMIC RETURN SEQUENCE
        let returnSeq = 1;
        if (!counterSnap.exists()) {
          tx.set(counterRef, {
            ownerUid: uid,
            invoiceSeq: 1000,
            loyaltySeq: 0,
            purchaseSeq: 0,
            returnSeq,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          returnSeq = Number(counterSnap.data().returnSeq ?? 0) + 1;
          tx.update(counterRef, {
            returnSeq,
            updatedAt: serverTimestamp(),
          });
        }
        const returnNumber = formatReturnNumber(returnSeq);
        const processedByName = (activeStaff?.name || 'Admin').slice(0, 80);

        const returnDoc: Omit<ProductReturn, 'id'> = {
          ownerUid: uid,
          returnNumber,
          invoiceId: payload.invoice.id,
          invoiceNumber: payload.invoice.invoiceNumber,
          shiftId: activeShift?.id || '',
          dateKey,
          processedBy: processedByName,
          customerId: payload.invoice.customerId,
          customerName: payload.invoice.customerName,
          reason: cleanReason,
          refundMethod: payload.refundMethod,
          totalRefund,
          items: payload.items,
        };

        // 4. ATOMIC WRITES
        tx.set(doc(db, 'product_returns', returnId), {
          ...returnDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.update(invRef, {
          items: updatedItems,
          status: nextInvoiceStatus,
          updatedAt: serverTimestamp(),
        });

        for (let i = 0; i < restockEntries.length; i++) {
          const [prodId, addQty] = restockEntries[i];
          const pSnap = prodSnaps[i];
          if (pSnap.exists()) {
            const liveStock = Number(pSnap.data().stockQty ?? 0);
            tx.update(doc(db, 'products', prodId), {
              stockQty: roundMoney(liveStock + addQty),
              available: true,
              updatedAt: serverTimestamp(),
            });
          }
        }

        // Reverse raw-material deductions for restocked returned items
        for (let i = 0; i < rawRestockEntries.length; i++) {
          const [invId, addQty] = rawRestockEntries[i];
          const snap = rawItemSnaps[i];
          if (!snap.exists() || addQty <= 0) continue;
          const live = snap.data();
          const prevQty = roundQty(Number(live.currentQty ?? 0));
          const nextQty = roundQty(prevQty + addQty);
          tx.update(doc(db, 'inventory_items', invId), {
            currentQty: nextQty,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'inventory_logs', makeSafeId(`invlog_ret_${i}`)), {
            ownerUid: uid,
            itemId: invId,
            itemName: String(live.name || 'Supply').slice(0, 100),
            category: String(live.category || 'Other').slice(0, 50),
            unit: String(live.unit || 'unit').slice(0, 24),
            action: 'return_restock',
            changeQty: addQty,
            previousQty: prevQty,
            newQty: nextQty,
            dateKey,
            timeText,
            updatedBy: processedByName,
            referenceNo: returnNumber.slice(0, 40),
            notes: `Restocked from return ${returnNumber} (${payload.invoice.invoiceNumber})`.slice(0, 200),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (payload.invoice.customerId) {
          if (custSnap && custSnap.exists()) {
            const liveCust = custSnap.data();
            const liveSpend = Number(liveCust.lifetimeSpend ?? 0);
            const liveDue = Number(liveCust.balanceDue ?? 0);
            tx.update(doc(db, 'loyalty_customers', payload.invoice.customerId), {
              lifetimeSpend: roundMoney(Math.max(0, liveSpend - totalRefund)),
              balanceDue:
                payload.refundMethod === 'ledger_credit'
                  ? roundMoney(liveDue - totalRefund)
                  : liveDue,
              updatedAt: serverTimestamp(),
            });
          }
          // Only apply credit balance reduction on ledger when refundMethod is ledger_credit,
          // so customer statement (Total Billed - Paid/Credits) always reconciles with balanceDue.
          tx.set(doc(db, 'ledger_entries', ledgerId), {
            ownerUid: uid,
            partyType: 'customer',
            partyId: payload.invoice.customerId,
            partyName: payload.invoice.customerName,
            dateKey,
            entryType: 'return_credit',
            referenceNo: returnNumber,
            debit: 0,
            credit: payload.refundMethod === 'ledger_credit' ? totalRefund : 0,
            paymentMethod: payload.refundMethod,
            notes: `Return on ${payload.invoice.invoiceNumber} (${formatMoneyText(totalRefund)} via ${payload.refundMethod}): ${cleanReason}`.slice(
              0,
              200,
            ),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (
          activeShift &&
          shiftSnap &&
          shiftSnap.exists() &&
          shiftSnap.data().status === 'open'
        ) {
          const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
          const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
          tx.update(doc(db, 'shifts', activeShift.id), {
            ...(payload.refundMethod === 'cash'
              ? { expectedCash: roundMoney(liveExpected - totalRefund) }
              : {}),
            txVersion: nextTxVersion,
            updatedAt: serverTimestamp(),
          });
        }

        return { id: returnId, ...returnDoc };
      });

      showToast(
        `Return ${processedReturn.returnNumber} processed (${formatMoneyText(totalRefund)}).`,
      );
      return processedReturn;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('POS_VALIDATION:')) {
        const cleanMsg = err.message.replace('POS_VALIDATION:', '');
        showToast(cleanMsg, 'error');
        throw new Error(cleanMsg);
      }
      handleFirestoreError(err, OperationType.WRITE, `product_returns/${returnId}`);
    }
  };

  const voidInvoice: PosContextValue['voidInvoice'] = async ({
    invoice,
    reason,
    restockItems,
    adminPassword,
  }) => {
    const uid = requireUid();
    if (invoice.status === 'voided') {
      return { ok: false, error: 'This order is already voided.' };
    }

    const cleanReason = (reason.trim() || 'Order voided').slice(0, 200);
    const voidedBy = activeStaff?.name || 'Staff';

    // Cashiers cannot void invoices directly in Firestore rules — execute atomically server-side
    // after verifying the Admin password via Cloud Function.
    if (activeStaff?.role !== 'admin') {
      if (!adminPassword || adminPassword.trim().length < 4) {
        return { ok: false, error: 'Admin password is required for cashiers to void an order.' };
      }
      const callVoid = httpsCallable<
        {
          password: string;
          action: 'void_invoice';
          invoiceId: string;
          reason: string;
          restockItems: boolean;
          voidedBy: string;
        },
        { ok: boolean; adminName: string }
      >(functions, 'verifyAdminAction');
      try {
        const res = await callVoid({
          password: adminPassword.trim(),
          action: 'void_invoice',
          invoiceId: invoice.id,
          reason: cleanReason,
          restockItems,
          voidedBy,
        });
        showToast(
          `Order ${invoice.invoiceNumber} voided (authorized by ${res.data.adminName}).`,
          'info',
        );
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: extractCallableMessage(err, 'Invalid Admin password. Order was not voided.'),
        };
      }
    }

    const authorizedBy = activeStaff?.name || 'Admin';
    const voidedAtText = `${getTodayDateKey()} ${getCurrentTimeText()}`;

    const prevReturns = returns.filter((r) => r.invoiceId === invoice.id);
    const prevTotalRefunded = roundMoney(
      prevReturns.reduce((s, r) => s + (r.totalRefund || 0), 0),
    );
    const prevCashRefunded = roundMoney(
      prevReturns
        .filter((r) => r.refundMethod === 'cash')
        .reduce((s, r) => s + (r.totalRefund || 0), 0),
    );

    const matchedCoupon = invoice.couponCode
      ? coupons.find((c) => c.code.toUpperCase() === invoice.couponCode.toUpperCase())
      : null;

    const productIdsToCheck = restockItems
      ? Array.from(new Set(invoice.items.map((it) => it.productId)))
      : [];

    const rawVoidLines = restockItems
      ? (invoice.items || [])
          .map((it) => ({
            productId: it.productId,
            qty: Math.max(0, it.qty - (it.returnedQty || 0)),
            modifiers: it.modifiers,
          }))
          .filter((l) => l.qty > 0)
      : [];
    const rawVoidEntries = restockItems
      ? Array.from(
          computeOrderIngredientUsage(
            rawVoidLines,
            products,
            settings?.modifierIngredientMap,
          ).entries(),
        )
      : [];

    const belongsToOpenShift = Boolean(
      activeShift &&
        (invoice.shiftId
          ? invoice.shiftId === activeShift.id
          : invoice.dateKey === activeShift.dateKey),
    );

    const ledgerId = makeSafeId('ldg_void');
    const voidDateKey = getTodayDateKey();
    const voidTimeText = getCurrentTimeText();

    try {
      await runTransaction(db, async (tx) => {
        // 1. ALL READS FIRST
        const invRef = doc(db, 'invoices', invoice.id);
        const invSnap = await tx.get(invRef);
        const prodSnaps = await Promise.all(
          productIdsToCheck.map((pid) => tx.get(doc(db, 'products', pid))),
        );
        const rawItemSnaps = await Promise.all(
          rawVoidEntries.map(([invId]) => tx.get(doc(db, 'inventory_items', invId))),
        );
        const couponSnap = matchedCoupon
          ? await tx.get(doc(db, 'coupons', matchedCoupon.id))
          : null;
        const custSnap = invoice.customerId
          ? await tx.get(doc(db, 'loyalty_customers', invoice.customerId))
          : null;
        const shiftSnap =
          belongsToOpenShift && activeShift
            ? await tx.get(doc(db, 'shifts', activeShift.id))
            : null;

        // 2. VALIDATE LIVE SERVER STATUS (PREVENTS DOUBLE-VOIDING)
        if (!invSnap.exists()) {
          throw new Error('POS_VALIDATION:Invoice record not found.');
        }
        const liveInv = invSnap.data() as Invoice;
        if (liveInv.status === 'voided') {
          throw new Error('POS_VALIDATION:This order is already voided.');
        }

        // 3. ATOMIC WRITES
        tx.update(invRef, {
          status: 'voided',
          paidAmount: 0,
          dueAmount: 0,
          voidReason: cleanReason,
          voidedBy,
          voidAuthorizedBy: authorizedBy,
          voidedAtText,
          updatedAt: serverTimestamp(),
        });

        if (restockItems) {
          const qtyByProd = new Map<string, number>();
          (liveInv.items || []).forEach((it) => {
            const remaining = Math.max(0, it.qty - (it.returnedQty || 0));
            if (remaining > 0) {
              qtyByProd.set(it.productId, roundMoney((qtyByProd.get(it.productId) || 0) + remaining));
            }
          });
          for (let i = 0; i < productIdsToCheck.length; i++) {
            const pid = productIdsToCheck[i];
            const addQty = qtyByProd.get(pid) || 0;
            const pSnap = prodSnaps[i];
            if (addQty > 0 && pSnap.exists()) {
              const liveStock = Number(pSnap.data().stockQty ?? 0);
              tx.update(doc(db, 'products', pid), {
                stockQty: roundMoney(liveStock + addQty),
                available: true,
                updatedAt: serverTimestamp(),
              });
            }
          }

          // Reverse raw-material deductions for restocked voided invoice
          for (let i = 0; i < rawVoidEntries.length; i++) {
            const [invId, addQty] = rawVoidEntries[i];
            const snap = rawItemSnaps[i];
            if (!snap.exists() || addQty <= 0) continue;
            const live = snap.data();
            const prevQty = roundQty(Number(live.currentQty ?? 0));
            const nextQty = roundQty(prevQty + addQty);
            tx.update(doc(db, 'inventory_items', invId), {
              currentQty: nextQty,
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, 'inventory_logs', makeSafeId(`invlog_void_${i}`)), {
              ownerUid: uid,
              itemId: invId,
              itemName: String(live.name || 'Supply').slice(0, 100),
              category: String(live.category || 'Other').slice(0, 50),
              unit: String(live.unit || 'unit').slice(0, 24),
              action: 'return_restock',
              changeQty: addQty,
              previousQty: prevQty,
              newQty: nextQty,
              dateKey: voidDateKey,
              timeText: voidTimeText,
              updatedBy: authorizedBy.slice(0, 80),
              referenceNo: `VOID-${liveInv.invoiceNumber}`.slice(0, 40),
              notes: `Restocked from voided order ${liveInv.invoiceNumber} (${cleanReason})`.slice(0, 200),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (matchedCoupon && couponSnap && couponSnap.exists()) {
          const liveUsed = Number(couponSnap.data().usedCount ?? 0);
          if (liveUsed > 0) {
            tx.update(doc(db, 'coupons', matchedCoupon.id), {
              usedCount: Math.max(0, liveUsed - 1),
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (liveInv.customerId) {
          const remainingSpend = roundMoney(
            Math.max(0, (liveInv.grandTotal || 0) - prevTotalRefunded),
          );
          const liveDueOnInv = roundMoney(liveInv.dueAmount || 0);
          if (custSnap && custSnap.exists()) {
            const liveCust = custSnap.data();
            const nextPoints = Math.max(
              0,
              Number(liveCust.points ?? 0) -
                (liveInv.loyaltyPointsEarned || 0) +
                (liveInv.loyaltyPointsRedeemed || 0),
            );
            const nextDue = roundMoney(Math.max(0, Number(liveCust.balanceDue ?? 0) - liveDueOnInv));
            const nextSpent = roundMoney(
              Math.max(0, Number(liveCust.lifetimeSpend ?? 0) - remainingSpend),
            );
            tx.update(doc(db, 'loyalty_customers', liveInv.customerId), {
              points: nextPoints,
              visits: Math.max(0, Number(liveCust.visits ?? 0) - 1),
              lifetimeSpend: nextSpent,
              balanceDue: nextDue,
              updatedAt: serverTimestamp(),
            });
          }
          // Only credit the unpaid due amount so already-paid cash voids don't create phantom credits
          tx.set(doc(db, 'ledger_entries', ledgerId), {
            ownerUid: uid,
            partyType: 'customer',
            partyId: liveInv.customerId,
            partyName: liveInv.customerName,
            dateKey: getTodayDateKey(),
            entryType: 'return_credit',
            referenceNo: `VOID-${liveInv.invoiceNumber}`,
            debit: 0,
            credit: liveDueOnInv > 0 ? liveDueOnInv : 0,
            paymentMethod: liveInv.paymentMethod,
            notes: `Voided order (${cleanReason}) · Auth: ${authorizedBy}`.slice(0, 200),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (
          belongsToOpenShift &&
          activeShift &&
          shiftSnap &&
          shiftSnap.exists() &&
          shiftSnap.data().status === 'open'
        ) {
          const cashPaid = (liveInv.payments || [])
            .filter((p) => p.method === 'cash')
            .reduce((s, p) => s + p.amount, 0);
          const netCash = roundMoney(
            Math.max(0, cashPaid - (liveInv.changeDue || 0) - prevCashRefunded),
          );
          const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
          const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
          tx.update(doc(db, 'shifts', activeShift.id), {
            ...(netCash > 0 ? { expectedCash: roundMoney(liveExpected - netCash) } : {}),
            txVersion: nextTxVersion,
            updatedAt: serverTimestamp(),
          });
        }
      });

      showToast(
        `Order ${invoice.invoiceNumber} voided (authorized by ${authorizedBy}).`,
        'info',
      );
      return { ok: true };
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('POS_VALIDATION:')) {
        return { ok: false, error: err.message.replace('POS_VALIDATION:', '') };
      }
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
    }
  };

  const saveSupplier: PosContextValue['saveSupplier'] = async (data) => {
    const uid = requireUid();
    requireAdmin('manage suppliers');
    try {
      if (data.id) {
        await updateDoc(doc(db, 'suppliers', data.id), {
          name: data.name.trim().slice(0, 100),
          contactPerson: data.contactPerson.trim().slice(0, 80),
          phone: data.phone.trim().slice(0, 40),
          email: data.email.trim().slice(0, 120),
          notes: data.notes.trim().slice(0, 250),
          balancePayable: roundMoney(data.balancePayable ?? 0),
          updatedAt: serverTimestamp(),
        });
        showToast('Supplier updated.');
      } else {
        const id = makeSafeId('sup');
        await setDoc(doc(db, 'suppliers', id), {
          ownerUid: uid,
          name: data.name.trim().slice(0, 100),
          contactPerson: data.contactPerson.trim().slice(0, 80),
          phone: data.phone.trim().slice(0, 40),
          email: data.email.trim().slice(0, 120),
          notes: data.notes.trim().slice(0, 250),
          balancePayable: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Supplier added.');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'suppliers');
    }
  };

  const deleteSupplier = async (supplierId: string) => {
    requireAdmin('delete suppliers');
    try {
      await deleteDoc(doc(db, 'suppliers', supplierId));
      showToast('Supplier removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `suppliers/${supplierId}`);
    }
  };

  const createPurchase = async (payload: PurchasePayload): Promise<Purchase> => {
    const uid = requireUid();
    requireAdmin('record purchases');
    const purchaseId = makeSafeId('po');
    const ledgerId = makeSafeId('ldg_po');
    const counterRef = doc(db, 'counters', `${uid}_seq`);

    const totalAmount = roundMoney(
      payload.items.reduce((s, it) => s + it.lineTotal, 0),
    );
    const paidAmount = Math.min(totalAmount, Math.max(0, roundMoney(payload.paidAmount)));
    const dueAmount = roundMoney(Math.max(0, totalAmount - paidAmount));
    const cleanNotes = payload.notes.trim().slice(0, 250);

    const purchaseByProd = new Map<string, { qty: number; unitCost: number }>();
    for (const line of payload.items) {
      const prev = purchaseByProd.get(line.productId);
      purchaseByProd.set(line.productId, {
        qty: roundMoney((prev?.qty || 0) + line.qty),
        unitCost: roundMoney(line.unitCost),
      });
    }

    const deductsCashToday = Boolean(
      payload.paymentMethod === 'cash' &&
        paidAmount > 0 &&
        activeShift &&
        payload.dateKey === activeShift.dateKey,
    );

    try {
      const createdPurchase = await runTransaction(db, async (tx) => {
        // 1. ALL READS FIRST
        const counterSnap = await tx.get(counterRef);
        const prodEntries = Array.from(purchaseByProd.entries());
        const prodSnaps = await Promise.all(
          prodEntries.map(([prodId]) => tx.get(doc(db, 'products', prodId))),
        );
        const supSnap = await tx.get(doc(db, 'suppliers', payload.supplier.id));
        const shiftSnap =
          deductsCashToday && activeShift
            ? await tx.get(doc(db, 'shifts', activeShift.id))
            : null;

        // 2. ATOMIC SEQUENCE
        let purchaseSeq = 1;
        if (!counterSnap.exists()) {
          tx.set(counterRef, {
            ownerUid: uid,
            invoiceSeq: 1000,
            loyaltySeq: 0,
            purchaseSeq,
            returnSeq: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          purchaseSeq = Number(counterSnap.data().purchaseSeq ?? 0) + 1;
          tx.update(counterRef, {
            purchaseSeq,
            updatedAt: serverTimestamp(),
          });
        }

        const purchaseNumber = formatPurchaseNumber(purchaseSeq);
        const purchaseDoc: Omit<Purchase, 'id'> = {
          ownerUid: uid,
          purchaseNumber,
          supplierId: payload.supplier.id,
          supplierName: payload.supplier.name,
          dateKey: payload.dateKey,
          totalAmount,
          paidAmount,
          dueAmount,
          paymentMethod: payload.paymentMethod,
          notes: cleanNotes,
          items: payload.items,
        };

        // 3. ATOMIC WRITES
        tx.set(doc(db, 'purchases', purchaseId), {
          ...purchaseDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (let i = 0; i < prodEntries.length; i++) {
          const [prodId, { qty, unitCost }] = prodEntries[i];
          const pSnap = prodSnaps[i];
          if (pSnap.exists()) {
            const live = pSnap.data();
            tx.update(doc(db, 'products', prodId), {
              costPrice: unitCost,
              stockQty: roundMoney(Number(live.stockQty ?? 0) + qty),
              available: true,
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (supSnap.exists()) {
          const livePayable = Number(supSnap.data().balancePayable ?? 0);
          tx.update(doc(db, 'suppliers', payload.supplier.id), {
            balancePayable: roundMoney(livePayable + dueAmount),
            updatedAt: serverTimestamp(),
          });
        }

        if (
          deductsCashToday &&
          activeShift &&
          shiftSnap &&
          shiftSnap.exists() &&
          shiftSnap.data().status === 'open'
        ) {
          const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
          const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
          tx.update(doc(db, 'shifts', activeShift.id), {
            expectedCash: roundMoney(liveExpected - paidAmount),
            txVersion: nextTxVersion,
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'ledger_entries', ledgerId), {
          ownerUid: uid,
          partyType: 'supplier',
          partyId: payload.supplier.id,
          partyName: payload.supplier.name,
          dateKey: payload.dateKey,
          entryType: 'purchase',
          referenceNo: purchaseNumber,
          debit: totalAmount,
          credit: paidAmount,
          paymentMethod: payload.paymentMethod,
          notes: (cleanNotes || `Stock purchase (${payload.items.length} items)`).slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        return { id: purchaseId, ...purchaseDoc };
      });

      showToast(`Purchase ${createdPurchase.purchaseNumber} recorded and stock replenished.`);
      return createdPurchase;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `purchases/${purchaseId}`);
    }
  };

  const createExpense: PosContextValue['createExpense'] = async (data) => {
    const uid = requireUid();
    const id = makeSafeId('exp');
    const amount = roundMoney(data.amount);
    const affectsOpenShift = Boolean(
      data.paymentMethod === 'cash_drawer' &&
        activeShift &&
        data.dateKey === activeShift.dateKey,
    );
    try {
      await runTransaction(db, async (tx) => {
        const shiftSnap =
          affectsOpenShift && activeShift
            ? await tx.get(doc(db, 'shifts', activeShift.id))
            : null;
        if (
          affectsOpenShift &&
          activeShift &&
          (!shiftSnap || !shiftSnap.exists() || shiftSnap.data().status !== 'open')
        ) {
          throw new Error(
            'POS_VALIDATION:This shift was already closed. Open a new shift before recording cash drawer expenses.',
          );
        }
        const shiftIsOpen = Boolean(
          affectsOpenShift && activeShift && shiftSnap && shiftSnap.exists() && shiftSnap.data().status === 'open',
        );

        tx.set(doc(db, 'expenses', id), {
          ownerUid: uid,
          shiftId: shiftIsOpen && activeShift ? activeShift.id : '',
          dateKey: data.dateKey,
          category: data.category,
          title: data.title.trim().slice(0, 120),
          amount,
          paymentMethod: data.paymentMethod,
          recordedBy: (activeStaff?.name || 'Admin').slice(0, 80),
          notes: data.notes.trim().slice(0, 250),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (shiftIsOpen && activeShift && shiftSnap && shiftSnap.exists()) {
          const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
          const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
          tx.update(doc(db, 'shifts', activeShift.id), {
            expectedCash: roundMoney(liveExpected - amount),
            txVersion: nextTxVersion,
            updatedAt: serverTimestamp(),
          });
        }
      });
      showToast('Expense logged.');
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('POS_VALIDATION:')) {
        const cleanMsg = err.message.replace('POS_VALIDATION:', '');
        showToast(cleanMsg, 'error');
        throw new Error(cleanMsg);
      }
      handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
    }
  };

  const deleteExpense = async (expenseId: string) => {
    requireAdmin('delete expenses');
    try {
      await runTransaction(db, async (tx) => {
        const expRef = doc(db, 'expenses', expenseId);
        const expSnap = await tx.get(expRef);
        if (!expSnap.exists()) return;
        const expData = expSnap.data() as Expense;

        const belongsToOpenShift = Boolean(
          expData.paymentMethod === 'cash_drawer' &&
            activeShift &&
            (expData.shiftId
              ? expData.shiftId === activeShift.id
              : expData.dateKey === activeShift.dateKey),
        );
        const shiftSnap =
          belongsToOpenShift && activeShift
            ? await tx.get(doc(db, 'shifts', activeShift.id))
            : null;

        tx.delete(expRef);

        if (
          belongsToOpenShift &&
          activeShift &&
          shiftSnap &&
          shiftSnap.exists() &&
          shiftSnap.data().status === 'open'
        ) {
          const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
          const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
          tx.update(doc(db, 'shifts', activeShift.id), {
            expectedCash: roundMoney(liveExpected + Number(expData.amount ?? 0)),
            txVersion: nextTxVersion,
            updatedAt: serverTimestamp(),
          });
        }
      });
      showToast('Expense deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `expenses/${expenseId}`);
    }
  };

  const enrollLoyaltyCustomer: PosContextValue['enrollLoyaltyCustomer'] = async (data) => {
    const uid = requireUid();
    requireAdmin('enroll loyalty members');
    const seq = await nextSequence('loyaltySeq');
    const serialNumber = formatLoyaltySerial(seq);
    const id = makeSafeId('cust');
    const joinedDate = getTodayDateKey();

    const defaultWelcome = settings?.loyaltyWelcomeBonus ?? 0;
    const customerData: Omit<LoyaltyCustomer, 'id'> = {
      ownerUid: uid,
      serialNumber,
      name: data.name.trim().slice(0, 100),
      phone: data.phone.trim().slice(0, 40),
      email: data.email.trim().slice(0, 120),
      points: Math.max(0, Math.floor(data.initialPoints ?? defaultWelcome)),
      lifetimeSpend: 0,
      visits: 0,
      balanceDue: 0,
      joinedDate,
    };

    try {
      await setDoc(doc(db, 'loyalty_customers', id), {
        ...customerData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`Enrolled ${customerData.name} with Serial ${serialNumber}.`);
      return { id, ...customerData };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `loyalty_customers/${id}`);
    }
  };

  const updateLoyaltyCustomer: PosContextValue['updateLoyaltyCustomer'] = async (
    customerId,
    patch,
  ) => {
    requireAdmin('update loyalty members');
    const existing = customers.find((c) => c.id === customerId);
    if (!existing) return;
    try {
      await updateDoc(doc(db, 'loyalty_customers', customerId), {
        name: patch.name !== undefined ? patch.name.trim().slice(0, 100) : existing.name,
        phone: patch.phone !== undefined ? patch.phone.trim().slice(0, 40) : existing.phone,
        email: patch.email !== undefined ? patch.email.trim().slice(0, 120) : existing.email,
        points: patch.points !== undefined ? Math.max(0, Math.floor(patch.points)) : existing.points,
        balanceDue:
          patch.balanceDue !== undefined ? roundMoney(patch.balanceDue) : existing.balanceDue,
        updatedAt: serverTimestamp(),
      });
      showToast('Loyalty member updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `loyalty_customers/${customerId}`);
    }
  };

  const deleteLoyaltyCustomer = async (customerId: string) => {
    requireAdmin('delete loyalty members');
    try {
      await deleteDoc(doc(db, 'loyalty_customers', customerId));
      showToast('Loyalty customer removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `loyalty_customers/${customerId}`);
    }
  };

  const saveCoupon: PosContextValue['saveCoupon'] = async (data) => {
    const uid = requireUid();
    requireAdmin('manage coupons');
    const cleanCode = data.code.trim().toUpperCase().replace(/\s+/g, '').slice(0, 32);
    try {
      if (data.id) {
        await updateDoc(doc(db, 'coupons', data.id), {
          code: cleanCode,
          discountType: data.discountType,
          value: roundMoney(data.value),
          minOrder: roundMoney(data.minOrder),
          expiryDate: data.expiryDate,
          maxUses: Math.max(1, Math.floor(data.maxUses)),
          usedCount: data.usedCount ?? 0,
          active: data.active,
          updatedAt: serverTimestamp(),
        });
        showToast('Coupon updated.');
      } else {
        const id = makeSafeId('cpn');
        await setDoc(doc(db, 'coupons', id), {
          ownerUid: uid,
          code: cleanCode,
          discountType: data.discountType,
          value: roundMoney(data.value),
          minOrder: roundMoney(data.minOrder),
          expiryDate: data.expiryDate,
          maxUses: Math.max(1, Math.floor(data.maxUses)),
          usedCount: 0,
          active: data.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Coupon ${cleanCode} created.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'coupons');
    }
  };

  const deleteCoupon = async (couponId: string) => {
    requireAdmin('delete coupons');
    try {
      await deleteDoc(doc(db, 'coupons', couponId));
      showToast('Coupon removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `coupons/${couponId}`);
    }
  };

  const saveOffer: PosContextValue['saveOffer'] = async (data) => {
    const uid = requireUid();
    requireAdmin('manage discount offers');
    try {
      if (data.id) {
        await updateDoc(doc(db, 'discount_offers', data.id), {
          name: data.name.trim().slice(0, 80),
          discountType: data.discountType,
          value: roundMoney(data.value),
          categoryScope: data.categoryScope,
          active: data.active,
          updatedAt: serverTimestamp(),
        });
        showToast('Discount offer updated.');
      } else {
        const id = makeSafeId('off');
        await setDoc(doc(db, 'discount_offers', id), {
          ownerUid: uid,
          name: data.name.trim().slice(0, 80),
          discountType: data.discountType,
          value: roundMoney(data.value),
          categoryScope: data.categoryScope,
          active: data.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Discount offer added.');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'discount_offers');
    }
  };

  const deleteOffer = async (offerId: string) => {
    requireAdmin('delete discount offers');
    try {
      await deleteDoc(doc(db, 'discount_offers', offerId));
      showToast('Discount offer removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `discount_offers/${offerId}`);
    }
  };

  const recordLedgerPayment: PosContextValue['recordLedgerPayment'] = async (payload) => {
    const uid = requireUid();
    requireAdmin('record ledger payments');
    const amount = roundMoney(payload.amount);
    const dateKey = getTodayDateKey();
    const refNo = `PAY-${Date.now().toString().slice(-5)}`;
    const ledgerId = makeSafeId('ldg_pay');
    const isCash = payload.paymentMethod.toLowerCase() === 'cash';

    try {
      await runTransaction(db, async (tx) => {
        const partyRef = doc(
          db,
          payload.partyType === 'customer' ? 'loyalty_customers' : 'suppliers',
          payload.partyId,
        );
        const partySnap = await tx.get(partyRef);
        const shiftSnap =
          isCash && activeShift ? await tx.get(doc(db, 'shifts', activeShift.id)) : null;

        tx.set(doc(db, 'ledger_entries', ledgerId), {
          ownerUid: uid,
          partyType: payload.partyType,
          partyId: payload.partyId,
          partyName: payload.partyName.slice(0, 100),
          dateKey,
          entryType: 'payment',
          referenceNo: refNo,
          debit: 0,
          credit: amount,
          paymentMethod: payload.paymentMethod.slice(0, 32),
          notes: (payload.notes.trim() || 'Payment recorded').slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (payload.partyType === 'customer') {
          if (partySnap.exists()) {
            const liveDue = Number(partySnap.data().balanceDue ?? 0);
            tx.update(partyRef, {
              balanceDue: roundMoney(liveDue - amount),
              updatedAt: serverTimestamp(),
            });
          }
          if (isCash && activeShift && shiftSnap && shiftSnap.exists() && shiftSnap.data().status === 'open') {
            const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
            const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
            tx.update(doc(db, 'shifts', activeShift.id), {
              expectedCash: roundMoney(liveExpected + amount),
              txVersion: nextTxVersion,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          if (partySnap.exists()) {
            const livePayable = Number(partySnap.data().balancePayable ?? 0);
            tx.update(partyRef, {
              balancePayable: roundMoney(livePayable - amount),
              updatedAt: serverTimestamp(),
            });
          }
          if (isCash && activeShift && shiftSnap && shiftSnap.exists() && shiftSnap.data().status === 'open') {
            const liveExpected = Number(shiftSnap.data().expectedCash ?? 0);
            const nextTxVersion = Number(shiftSnap.data().txVersion ?? 0) + 1;
            tx.update(doc(db, 'shifts', activeShift.id), {
              expectedCash: roundMoney(liveExpected - amount),
              txVersion: nextTxVersion,
              updatedAt: serverTimestamp(),
            });
          }
        }
      });

      showToast(`Recorded ${formatMoneyText(amount)} payment for ${payload.partyName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'ledger_entries');
    }
  };

  const openShift = async (openingFloat: number) => {
    const uid = requireUid();
    if (activeShift) {
      showToast('A shift is already open.', 'info');
      return;
    }
    const id = makeSafeId('shift');
    const floatVal = Math.max(0, roundMoney(openingFloat));
    try {
      await setDoc(doc(db, 'shifts', id), {
        ownerUid: uid,
        dateKey: getTodayDateKey(),
        staffId: activeStaff?.id || '',
        staffName: (activeStaff?.name || 'Admin').slice(0, 80),
        openingFloat: floatVal,
        cashEvents: [],
        expectedCash: floatVal,
        countedCash: 0,
        variance: 0,
        status: 'open',
        txVersion: 0,
        openedAtText: getCurrentTimeText(),
        closedAtText: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('New shift cash drawer opened.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `shifts/${id}`);
    }
  };

  const addShiftCashEvent = async (
    type: 'pay_in' | 'pay_out',
    amount: number,
    reason: string,
  ) => {
    if (!activeShift) return;
    const val = roundMoney(Math.max(0, amount));
    if (val <= 0) return;
    const event: ShiftCashEvent = {
      id: makeSafeId('ev'),
      type,
      amount: val,
      reason: (reason.trim() || (type === 'pay_in' ? 'Cash Pay-In' : 'Cash Pay-Out')).slice(0, 120),
      timeText: getCurrentTimeText(),
    };
    try {
      await runTransaction(db, async (tx) => {
        const shiftRef = doc(db, 'shifts', activeShift.id);
        const shiftSnap = await tx.get(shiftRef);
        if (!shiftSnap.exists() || shiftSnap.data().status !== 'open') {
          throw new Error(
            'POS_VALIDATION:This shift is already closed and cannot accept cash drawer events.',
          );
        }
        const live = shiftSnap.data();
        const liveEvents = Array.isArray(live.cashEvents) ? live.cashEvents : [];
        const liveExpected = Number(live.expectedCash ?? 0);
        const nextTxVersion = Number(live.txVersion ?? 0) + 1;
        tx.update(shiftRef, {
          cashEvents: [...liveEvents, event].slice(-50),
          expectedCash: roundMoney(liveExpected + (type === 'pay_in' ? val : -val)),
          txVersion: nextTxVersion,
          updatedAt: serverTimestamp(),
        });
      });
      showToast(type === 'pay_in' ? 'Cash Pay-In recorded.' : 'Cash Pay-Out recorded.');
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('POS_VALIDATION:')) {
        showToast(err.message.replace('POS_VALIDATION:', ''), 'error');
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, `shifts/${activeShift.id}`);
    }
  };

  const closeShift = async (
    countedCash: number,
    _ignoredUiExpectedCash?: number,
  ): Promise<ShiftSession | null> => {
    void _ignoredUiExpectedCash;
    if (!activeShift) return null;
    const uid = requireUid();
    const counted = roundMoney(Math.max(0, countedCash));
    const closedAtText = getCurrentTimeText();
    const closedBy = (activeStaff?.name || 'Staff').slice(0, 80);
    const shiftRef = doc(db, 'shifts', activeShift.id);

    const fetchFreshShiftRecords = async () => {
      const invQ = query(collection(db, 'invoices'), where('ownerUid', '==', uid));
      const retQ = query(collection(db, 'product_returns'), where('ownerUid', '==', uid));
      try {
        const [invSnap, retSnap] = await Promise.all([
          getDocsFromServer(invQ),
          getDocsFromServer(retQ),
        ]);
        return {
          freshInvoices: invSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Invoice),
          freshReturns: retSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProductReturn),
        };
      } catch {
        const [invSnap, retSnap] = await Promise.all([getDocs(invQ), getDocs(retQ)]);
        return {
          freshInvoices: invSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Invoice),
          freshReturns: retSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProductReturn),
        };
      }
    };

    try {
      let observedVersion: number | null = Number(activeShift.txVersion ?? 0);
      for (let attempt = 0; attempt < 3; attempt++) {
        const { freshInvoices, freshReturns } = await fetchFreshShiftRecords();
        try {
          const closedResult = await runTransaction(db, async (tx) => {
            const shiftSnap = await tx.get(shiftRef);
            if (!shiftSnap.exists()) {
              throw new Error('POS_VALIDATION:Shift record was not found.');
            }
            const liveData = shiftSnap.data() as Omit<ShiftSession, 'id'>;
            if (liveData.status !== 'open') {
              throw new Error('POS_VALIDATION:This shift has already been closed.');
            }

            const serverVersion = Number(liveData.txVersion ?? 0);
            if (attempt < 2 && observedVersion !== null && serverVersion !== observedVersion) {
              observedVersion = serverVersion;
              throw new Error('POS_SHIFT_STALE');
            }

            const liveShift: ShiftSession = { id: shiftSnap.id, ...liveData };
            const liveExpected = roundMoney(Number(liveData.expectedCash ?? 0));
            const variance = roundMoney(counted - liveExpected);
            const summary = computeShiftSummary(liveShift, freshInvoices, freshReturns);
            const nextTxVersion = serverVersion + 1;

            const closedPatch = {
              expectedCash: liveExpected,
              countedCash: counted,
              variance,
              status: 'closed' as const,
              closedAtText,
              closedBy,
              txVersion: nextTxVersion,
              ...summary,
            };

            tx.update(shiftRef, {
              ...closedPatch,
              updatedAt: serverTimestamp(),
            });

            return {
              ...liveShift,
              ...closedPatch,
            };
          });

          showToast('Shift closed and 80mm Z-Report saved.');
          return closedResult;
        } catch (innerErr) {
          if (innerErr instanceof Error && innerErr.message === 'POS_SHIFT_STALE') {
            continue;
          }
          throw innerErr;
        }
      }
      showToast('Another transaction finished while closing shift. Please try again.', 'error');
      return null;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('POS_VALIDATION:')) {
        showToast(err.message.replace('POS_VALIDATION:', ''), 'error');
        return null;
      }
      handleFirestoreError(err, OperationType.UPDATE, `shifts/${activeShift.id}`);
      return null;
    }
  };

  // --- Cafe Raw Supplies / Inventory Update (Accessible to Both Admin & Cashier) ---
  const saveInventoryItem: PosContextValue['saveInventoryItem'] = async (data) => {
    const uid = requireUid();
    requireAdmin('add or edit supply definitions');
    const cleanName = data.name.trim();
    const cleanUnit = data.unit.trim() || 'pcs';
    const cleanCategory = data.category.trim() || 'Other';
    const qty = Math.max(0, roundMoney(data.currentQty));
    const minLvl = Math.max(0, roundMoney(data.minLevel));
    const notes = (data.notes || '').trim();

    try {
      if (data.id) {
        await updateDoc(doc(db, 'inventory_items', data.id), {
          name: cleanName,
          category: cleanCategory,
          unit: cleanUnit,
          currentQty: qty,
          minLevel: minLvl,
          notes,
          updatedAt: serverTimestamp(),
        });
        showToast('Inventory item updated.');
      } else {
        const id = makeSafeId('invitem');
        const batch = writeBatch(db);
        batch.set(doc(db, 'inventory_items', id), {
          ownerUid: uid,
          name: cleanName,
          category: cleanCategory,
          unit: cleanUnit,
          currentQty: qty,
          minLevel: minLvl,
          notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (qty > 0) {
          batch.set(doc(db, 'inventory_logs', makeSafeId('invlog')), {
            ownerUid: uid,
            itemId: id,
            itemName: cleanName,
            category: cleanCategory,
            unit: cleanUnit,
            action: 'set',
            changeQty: qty,
            previousQty: 0,
            newQty: qty,
            dateKey: getTodayDateKey(),
            timeText: getCurrentTimeText(),
            updatedBy: activeStaff?.name || 'Staff',
            notes: notes || 'Opening stock added',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(`${cleanName} added to inventory.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventory_items');
    }
  };

  const deleteInventoryItem = async (itemId: string) => {
    requireAdmin('delete supply items');
    try {
      await deleteDoc(doc(db, 'inventory_items', itemId));
      showToast('Inventory item deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `inventory_items/${itemId}`);
    }
  };

  const recordInventoryUpdate: PosContextValue['recordInventoryUpdate'] = async ({
    item,
    action,
    qty,
    notes,
  }) => {
    const uid = requireUid();
    const safeQty = Math.max(0, roundMoney(qty));
    const logId = makeSafeId('invlog');
    const cleanNotes = (notes || '').trim().slice(0, 200);

    try {
      const finalNewQty = await runTransaction(db, async (tx) => {
        const itemRef = doc(db, 'inventory_items', item.id);
        const itemSnap = await tx.get(itemRef);
        const prevQty = itemSnap.exists()
          ? roundMoney(Number(itemSnap.data().currentQty ?? item.currentQty))
          : roundMoney(item.currentQty);

        let newQty = prevQty;
        let changeQty = safeQty;

        if (action === 'add') {
          newQty = roundMoney(prevQty + safeQty);
        } else if (action === 'use') {
          newQty = roundMoney(Math.max(0, prevQty - safeQty));
          changeQty = roundMoney(Math.max(0, prevQty - newQty));
        } else {
          newQty = safeQty;
          changeQty = roundMoney(Math.abs(newQty - prevQty));
        }

        if (itemSnap.exists()) {
          tx.update(itemRef, {
            currentQty: newQty,
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'inventory_logs', logId), {
          ownerUid: uid,
          itemId: item.id,
          itemName: item.name.slice(0, 100),
          category: item.category.slice(0, 50),
          unit: item.unit.slice(0, 24),
          action,
          changeQty,
          previousQty: prevQty,
          newQty,
          dateKey: getTodayDateKey(),
          timeText: getCurrentTimeText(),
          updatedBy: (activeStaff?.name || 'Staff').slice(0, 80),
          notes: cleanNotes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        return newQty;
      });

      showToast(`${item.name} updated: ${finalNewQty} ${item.unit}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventory_logs');
    }
  };

  const seedStarterInventoryItems = async () => {
    const uid = requireUid();
    requireAdmin('load starter supply items');
    try {
      const batch = writeBatch(db);
      const existingNames = new Set(inventoryItems.map((i) => i.name.toLowerCase()));
      let added = 0;
      STARTER_INVENTORY_ITEMS.forEach((item, idx) => {
        if (existingNames.has(item.name.toLowerCase())) return;
        added += 1;
        batch.set(doc(db, 'inventory_items', makeSafeId(`invitem${idx}`)), {
          ...item,
          ownerUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      if (added === 0) {
        showToast('Starter cafe supplies are already loaded.', 'info');
        return;
      }
      await batch.commit();
      showToast(`Loaded ${added} starter cafe supply items.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventory_items');
    }
  };

  // --- Cloud-synced Held Orders & In-Progress Active Cart ---
  const sanitizeCartItems = (items: CartItem[]): CartItem[] =>
    items.slice(0, 50).map((it) => {
      const clean: CartItem = {
        lineId: it.lineId,
        productId: it.productId,
        sku: it.sku,
        name: it.name,
        category: it.category,
        basePrice: roundMoney(it.basePrice),
        modifierDelta: roundMoney(it.modifierDelta),
        unitPrice: roundMoney(it.unitPrice),
        costPrice: roundMoney(it.costPrice),
        qty: Math.max(1, Math.floor(it.qty)),
        returnedQty: Math.max(0, Math.floor(it.returnedQty || 0)),
        modifiersSummary: it.modifiersSummary || '',
        imageUrl: it.imageUrl || '',
      };
      if (it.modifiers) {
        clean.modifiers = it.modifiers;
      }
      return clean;
    });

  const saveHeldOrder: PosContextValue['saveHeldOrder'] = async (held) => {
    const uid = requireUid();
    const cleanId = held.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || makeSafeId('hold');
    try {
      await setDoc(doc(db, 'held_orders', cleanId), {
        ownerUid: uid,
        label: (held.label || 'Held Order').trim().slice(0, 80),
        createdAtText: (held.createdAtText || getCurrentTimeText()).slice(0, 40),
        createdBy: (held.createdBy || activeStaff?.name || 'Staff').slice(0, 80),
        serviceType: held.serviceType === 'dine-in' ? 'dine-in' : 'take-away',
        customerId: (held.customerId || '').slice(0, 128),
        items: sanitizeCartItems(held.items),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `held_orders/${cleanId}`);
    }
  };

  const deleteHeldOrder: PosContextValue['deleteHeldOrder'] = async (heldOrderId) => {
    requireUid();
    if (!heldOrders.some((h) => h.id === heldOrderId)) return;
    try {
      await deleteDoc(doc(db, 'held_orders', heldOrderId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `held_orders/${heldOrderId}`);
    }
  };

  const syncActiveCart: PosContextValue['syncActiveCart'] = async (payload) => {
    if (!firebaseUser || !cafeUid || !activeStaff) return;
    const uid = cafeUid;
    const staffKey = activeStaff.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'counter';
    const cartId = `cart_${uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}_${staffKey}`;
    const isEmpty =
      payload.items.length === 0 &&
      !payload.selectedCustomerId &&
      !payload.selectedOfferId &&
      !payload.appliedCouponId;

    const existingDoc = activeCarts.find((c) => c.id === cartId);
    try {
      if (isEmpty) {
        if (existingDoc) {
          await deleteDoc(doc(db, 'active_carts', cartId));
        }
        return;
      }

      const fields = {
        serviceType: payload.serviceType === 'dine-in' ? 'dine-in' : 'take-away',
        selectedCustomerId: (payload.selectedCustomerId || '').slice(0, 128),
        selectedOfferId: (payload.selectedOfferId || '').slice(0, 128),
        appliedCouponId: (payload.appliedCouponId || '').slice(0, 128),
        items: sanitizeCartItems(payload.items),
        updatedAtMs: Math.max(0, Math.floor(payload.updatedAtMs || Date.now())),
      };

      if (existingDoc) {
        await updateDoc(doc(db, 'active_carts', cartId), {
          ...fields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'active_carts', cartId), {
          ownerUid: uid,
          staffId: activeStaff.id.slice(0, 128),
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal background sync (localStorage still preserves cart immediately)
    }
  };

  return (
    <PosContext.Provider
      value={{
        firebaseUser,
        cafeUid,
        isGoogleOwner,
        authLoading,
        dataReady,
        isOnline,
        activeStaff,
        staffProfiles,
        unmigratedStaff,
        settings,
        products,
        invoices,
        returns,
        suppliers,
        purchases,
        expenses,
        customers,
        coupons,
        offers,
        ledgerEntries,
        shifts,
        activeShift,
        inventoryItems,
        inventoryLogs,
        heldOrders,
        activeCartDoc,
        queuedOrders,
        syncingQueue,
        toast,
        showToast,
        signInWithGoogle,
        signOutGoogle,
        lockStation,
        setupInitialStaffAndCafe,
        verifyStaffPin,
        verifyAdminPassword,
        ownerRecoverAdminPin,
        saveStaffProfile,
        deleteStaffProfile,
        seedStarterCafeData,
        syncOfficialBrewAndFrostMenu,
        applyMenuPhotosToAllProducts,
        resetStoreData,
        updateCafeSettings,
        allCategories,
        addCategory,
        removeCategory,
        completeInvoice,
        updateBaristaStatus,
        toggleProductAvailable,
        saveProduct,
        deleteProduct,
        adjustProductStock,
        processProductReturn,
        voidInvoice,
        saveSupplier,
        deleteSupplier,
        createPurchase,
        createExpense,
        deleteExpense,
        enrollLoyaltyCustomer,
        updateLoyaltyCustomer,
        deleteLoyaltyCustomer,
        saveCoupon,
        deleteCoupon,
        saveOffer,
        deleteOffer,
        recordLedgerPayment,
        openShift,
        addShiftCashEvent,
        closeShift,
        saveInventoryItem,
        deleteInventoryItem,
        recordInventoryUpdate,
        seedStarterInventoryItems,
        saveHeldOrder,
        deleteHeldOrder,
        syncActiveCart,
        syncOfflineQueue,
        retryQueuedOrder,
        discardQueuedOrder,
        attachCustomerId,
        setAttachCustomerId,
      }}
    >
      {children}
    </PosContext.Provider>
  );
}

function extractSeqNum(code: string): number {
  const m = (code || '').match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : 0;
}

function formatMoneyText(val: number): string {
  return `৳${val.toFixed(0)}`;
}

export function usePos(): PosContextValue {
  const ctx = useContext(PosContext);
  if (!ctx) throw new Error('usePos must be used inside PosProvider');
  return ctx;
}
