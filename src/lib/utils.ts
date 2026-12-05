import { DrinkModifiers, Product } from '../types/pos';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeText(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMoney(amount: number, currency = '৳'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const formatted = Number.isInteger(abs) ? abs.toLocaleString('en-US') : abs.toFixed(2);
  return `${sign}${currency}${formatted}`;
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatLoyaltySerial(seq: number): string {
  return `BF-LOY-${String(seq).padStart(4, '0')}`;
}

export function formatInvoiceNumber(seq: number): string {
  return `BF-INV-${String(seq).padStart(4, '0')}`;
}

export function formatPurchaseNumber(seq: number): string {
  return `BF-PO-${String(seq).padStart(4, '0')}`;
}

export function formatReturnNumber(seq: number): string {
  return `BF-RET-${String(seq).padStart(4, '0')}`;
}

// Staff PIN hashing is handled exclusively server-side with per-user random salt + scrypt in /functions.

export const DEFAULT_MODIFIERS: DrinkModifiers = {
  size: 'Regular',
  milk: 'Whole Milk',
  shots: 'Standard',
  syrup: 'None',
  temp: 'Hot',
  note: '',
};

export function calculateModifierDelta(m: DrinkModifiers, product?: Product): number {
  let delta = 0;

  // Use exact secondaryPrice from the Brew & Frost catalogue when applicable
  if (product?.variantType === 'regular_large' && m.size === 'Large') {
    const largePrice = product.secondaryPrice ?? product.sellingPrice + 20;
    delta += Math.max(0, largePrice - product.sellingPrice);
  } else if (m.size === 'Large') {
    delta += 20;
  }

  if (
    product?.variantType === 'hot_iced' &&
    (m.temp === 'Iced' || m.temp === 'Light Ice' || m.temp === 'Extra Ice')
  ) {
    const icedPrice = product.secondaryPrice ?? product.sellingPrice;
    delta += Math.max(0, icedPrice - product.sellingPrice);
  }

  if (m.milk === 'Oat Milk' || m.milk === 'Almond Milk') delta += 40;
  if (m.shots === '+1 Espresso Shot') delta += 60;
  if (m.shots === '+2 Espresso Shots') delta += 100;
  if (m.syrup === 'Brown Sugar Boba') delta += 30;
  else if (m.syrup === 'Blueberry Popping Boba') delta += 50;
  else if (m.syrup !== 'None') delta += 30;

  return roundMoney(delta);
}

export function summarizeModifiers(m: DrinkModifiers): string {
  const parts: string[] = [m.size, m.temp];
  if (m.milk !== 'None' && m.milk !== 'Whole Milk') parts.push(m.milk);
  if (m.shots !== 'Standard') parts.push(m.shots);
  if (m.syrup !== 'None') {
    parts.push(
      m.syrup.includes('Boba') ? `+ ${m.syrup}` : `${m.syrup} Syrup`,
    );
  }
  if (m.note.trim()) parts.push(`Note: ${m.note.trim()}`);
  return parts.join(' · ');
}

/**
 * Compresses an uploaded product photo in-browser to a lightweight JPEG data URL (~18-35KB)
 * so it stores cleanly inside Cloud Firestore on the $0 Spark tier without external storage fees.
 */
export function compressProductPhoto(file: File, maxDim = 360, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unable to decode image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 340000) {
          resolve(canvas.toDataURL('image/jpeg', 0.58));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses an uploaded cafe logo in-browser to a crisp transparent PNG data URL
 * suitable for both the POS sidebar/login and 80mm thermal receipt printing.
 */
export function compressLogoImage(file: File, maxDim = 280): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP, or SVG).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read logo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unable to decode logo image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable.'));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= 320000) {
          resolve(pngUrl);
        } else {
          // Fallback to white-backed JPEG if PNG exceeds Firestore doc budget
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface TaxCalculationResult {
  taxEnabled: boolean;
  taxLabel: string;
  taxRate: number;
  taxInclusive: boolean;
  taxAmount: number;
  serviceChargeLabel: string;
  serviceChargeRate: number;
  serviceChargeAmount: number;
  grandTotal: number;
}

export function calculateTaxBreakdown(
  netSubtotal: number,
  opts: {
    taxEnabled?: boolean;
    taxRate?: number;
    taxLabel?: string;
    taxInclusive?: boolean;
    serviceChargeRate?: number;
    serviceChargeLabel?: string;
  },
): TaxCalculationResult {
  const safeBase = Math.max(0, roundMoney(netSubtotal));
  const rawRate = Math.max(0, Math.min(50, Number(opts.taxRate) || 0));
  const taxEnabled = opts.taxEnabled !== undefined ? opts.taxEnabled : rawRate > 0;
  const effectiveTaxRate = taxEnabled ? rawRate : 0;
  const taxInclusive = Boolean(opts.taxInclusive);
  const taxLabel = (opts.taxLabel || 'VAT').trim() || 'VAT';

  const serviceChargeRate = Math.max(0, Math.min(50, Number(opts.serviceChargeRate) || 0));
  const serviceChargeLabel = (opts.serviceChargeLabel || 'Service Charge').trim() || 'Service Charge';

  const serviceChargeAmount =
    serviceChargeRate > 0 ? roundMoney((safeBase * serviceChargeRate) / 100) : 0;

  let taxAmount = 0;
  let grandTotal = safeBase;

  if (effectiveTaxRate > 0) {
    if (taxInclusive) {
      // Price already includes VAT: extract tax portion for receipt reporting
      taxAmount = roundMoney(safeBase - safeBase / (1 + effectiveTaxRate / 100));
      grandTotal = roundMoney(safeBase + serviceChargeAmount);
    } else {
      taxAmount = roundMoney(((safeBase + serviceChargeAmount) * effectiveTaxRate) / 100);
      grandTotal = roundMoney(safeBase + serviceChargeAmount + taxAmount);
    }
  } else {
    grandTotal = roundMoney(safeBase + serviceChargeAmount);
  }

  return {
    taxEnabled: effectiveTaxRate > 0,
    taxLabel,
    taxRate: effectiveTaxRate,
    taxInclusive,
    taxAmount,
    serviceChargeLabel,
    serviceChargeRate,
    serviceChargeAmount,
    grandTotal,
  };
}

export function calculateLoyaltyPointsEarned(
  grandTotal: number,
  opts?: {
    loyaltyEnabled?: boolean;
    loyaltyPointsPerDollar?: number;
    loyaltyEarnUnit?: number;
  } | null,
): number {
  if (!opts || opts.loyaltyEnabled === false) return 0;
  const ptsPerUnit = Math.max(0, Number(opts.loyaltyPointsPerDollar) || 0);
  const earnUnit = Math.max(1, Number(opts.loyaltyEarnUnit) || 1);
  if (ptsPerUnit <= 0 || grandTotal <= 0) return 0;
  return Math.max(0, Math.floor((grandTotal / earnUnit) * ptsPerUnit));
}

export function getLoyaltyTier(
  points: number,
  silverThreshold = 500,
  goldThreshold = 1500,
): { name: 'Gold' | 'Silver' | 'Member'; colorClass: string } {
  if (points >= goldThreshold) {
    return { name: 'Gold', colorClass: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (points >= silverThreshold) {
    return { name: 'Silver', colorClass: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
  return { name: 'Member', colorClass: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' };
}

export function escapeCsvCell(val: string | number): string {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '0';
  }
  let s = String(val ?? '');
  // Neutralize spreadsheet formula triggers on free-text fields (e.g., product names, notes)
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s.trim())) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');

  // Prepend UTF-8 BOM so Microsoft Excel renders ৳ and Bengali text cleanly
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
