import { CheckoutPayload, Invoice } from '../types/pos';
import { calculateLoyaltyPointsEarned, roundMoney } from './utils';

const DB_NAME = 'bf_pos_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'queued_orders';
const DEVICE_ID_KEY = 'bf_pos_device_id';
const SEQ_KEY = 'bf_pos_off_seq';
const FALLBACK_KEY = 'bf_pos_offline_queue_fallback';

export type OfflineOrderStatus = 'pending' | 'syncing' | 'failed';

export interface QueuedOfflineOrder {
  id: string; // idempotencyKey
  cafeUid: string;
  provisionalNumber: string;
  createdAtIso: string;
  dateKey: string;
  timeText: string;
  cashierName: string;
  shiftId: string;
  payload: CheckoutPayload;
  provisionalInvoice: Invoice;
  status: OfflineOrderStatus;
  attempts: number;
  lastError?: string;
}

export function getDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[A-Z0-9]{4}$/.test(existing)) {
      return existing;
    }
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let id = '';
    const rand = new Uint8Array(4);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(rand);
      for (let i = 0; i < 4; i++) {
        id += chars[rand[i] % chars.length];
      }
    } else {
      for (let i = 0; i < 4; i++) {
        id += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    window.localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return 'POS1';
  }
}

export function nextProvisionalInvoiceNumber(): string {
  const deviceId = getDeviceId();
  let nextSeq = 1;
  try {
    const raw = window.localStorage.getItem(SEQ_KEY);
    const prev = raw ? parseInt(raw, 10) : 0;
    nextSeq = Number.isFinite(prev) && prev >= 0 ? prev + 1 : 1;
    window.localStorage.setItem(SEQ_KEY, String(nextSeq));
  } catch {
    nextSeq = Math.floor((Date.now() % 9000) + 1000);
  }
  return `OFF-${deviceId}-${String(nextSeq).padStart(4, '0')}`;
}

export function makeIdempotencyKey(): string {
  const deviceId = getDeviceId();
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${deviceId}_${crypto.randomUUID().replace(/-/g, '')}`.slice(0, 60);
  }
  return `${deviceId}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`.slice(0, 60);
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('cafeUid', 'cafeUid', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallbackAll(): QueuedOfflineOrder[] {
  try {
    const raw = window.localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedOfflineOrder[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackAll(records: QueuedOfflineOrder[]): void {
  try {
    window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export async function listQueuedOrders(cafeUid: string): Promise<QueuedOfflineOrder[]> {
  const db = await openOfflineDb();
  if (!db) {
    return readFallbackAll()
      .filter((r) => r.cafeUid === cafeUid)
      .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = (req.result as QueuedOfflineOrder[]) || [];
        resolve(
          all
            .filter((r) => r.cafeUid === cafeUid)
            .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso)),
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function putQueuedOrder(record: QueuedOfflineOrder): Promise<void> {
  const db = await openOfflineDb();
  if (!db) {
    const all = readFallbackAll().filter((r) => r.id !== record.id);
    all.push(record);
    writeFallbackAll(all);
    return;
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save offline order'));
    } catch (err) {
      reject(err);
    }
  });
}

export async function removeQueuedOrder(id: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) {
    const all = readFallbackAll().filter((r) => r.id !== id);
    writeFallbackAll(all);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function enqueueOfflineOrder(params: {
  cafeUid: string;
  dateKey: string;
  timeText: string;
  cashierName: string;
  shiftId: string;
  payload: CheckoutPayload;
  settings: {
    taxLabel?: string;
    serviceChargeLabel?: string;
    loyaltyEnabled?: boolean;
    loyaltyEarnUnit?: number;
    loyaltyPointsPerDollar?: number;
  } | null;
}): Promise<QueuedOfflineOrder> {
  const idempotencyKey = makeIdempotencyKey();
  const provisionalNumber = nextProvisionalInvoiceNumber();
  const loyaltyPointsEarned = params.payload.customer
    ? calculateLoyaltyPointsEarned(params.payload.grandTotal, params.settings)
    : 0;
  const hasDrinks = params.payload.items.some(
    (it) =>
      it.category !== 'Water' &&
      it.category !== 'Add-Ons' &&
      it.category !== 'Retail',
  );

  const provisionalInvoice: Invoice = {
    id: `inv_${idempotencyKey}`,
    ownerUid: params.cafeUid,
    invoiceNumber: provisionalNumber,
    provisionalNumber,
    idempotencyKey,
    isProvisional: true,
    shiftId: params.shiftId,
    dateKey: params.dateKey,
    timeText: params.timeText,
    cashierName: params.cashierName,
    serviceType: params.payload.serviceType,
    tableId: params.payload.tableId || '',
    tableName: params.payload.tableName || '',
    customerId: params.payload.customer?.id || '',
    customerName: params.payload.customer?.name || 'Walk-in Guest',
    customerSerial: params.payload.customer?.serialNumber || '',
    items: params.payload.items.map((it) => ({ ...it, returnedQty: 0 })),
    offerId: params.payload.offer?.id || '',
    offerName: params.payload.offer?.name || '',
    couponCode: params.payload.coupon?.code || '',
    loyaltyPointsRedeemed: params.payload.loyaltyPointsRedeemed,
    loyaltyPointsEarned,
    subtotal: roundMoney(params.payload.subtotal),
    discountTotal: roundMoney(params.payload.discountTotal),
    taxTotal: roundMoney(params.payload.taxTotal),
    taxLabel: (params.payload.taxLabel || params.settings?.taxLabel || 'VAT').slice(0, 40),
    taxInclusive: Boolean(params.payload.taxInclusive),
    serviceChargeTotal: roundMoney(params.payload.serviceChargeTotal || 0),
    serviceChargeLabel: (
      params.payload.serviceChargeLabel ||
      params.settings?.serviceChargeLabel ||
      'Service Charge'
    ).slice(0, 40),
    tipTotal: roundMoney(params.payload.tipTotal),
    grandTotal: roundMoney(params.payload.grandTotal),
    paidAmount: roundMoney(params.payload.paidAmount),
    dueAmount: roundMoney(params.payload.dueAmount),
    changeDue: roundMoney(params.payload.changeDue),
    paymentMethod: params.payload.paymentMethod,
    payments: params.payload.payments,
    baristaStatus: hasDrinks ? 'queued' : 'served',
    status: 'completed',
  };

  const record: QueuedOfflineOrder = {
    id: idempotencyKey,
    cafeUid: params.cafeUid,
    provisionalNumber,
    createdAtIso: new Date().toISOString(),
    dateKey: params.dateKey,
    timeText: params.timeText,
    cashierName: params.cashierName,
    shiftId: params.shiftId,
    payload: params.payload,
    provisionalInvoice,
    status: 'pending',
    attempts: 0,
  };

  await putQueuedOrder(record);
  return record;
}
