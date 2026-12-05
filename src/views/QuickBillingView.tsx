import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  CakeSlice,
  ChevronDown,
  ChevronUp,
  Coffee,
  CreditCard,
  CupSoda,
  DoorOpen,
  Droplets,
  IceCreamCone,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Split,
  Tag,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { BillPrintModal } from '../components/BillPrintModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModifierModal } from '../components/ModifierModal';
import { usePos } from '../context/PosContext';
import { resolveProductImage } from '../lib/seedData';
import {
  calculateLoyaltyPointsEarned,
  calculateTaxBreakdown,
  formatMoney,
  getCurrentTimeText,
  getTodayDateKey,
  makeSafeId,
  roundMoney,
} from '../lib/utils';
import {
  CartItem,
  Coupon,
  DrinkModifiers,
  HeldOrder,
  Invoice,
  LoyaltyCustomer,
  PaymentSplit,
  Product,
} from '../types/pos';

interface Props {
  onOpenShift?: () => void;
}

const BDT_QUICK_NOTES = [100, 200, 500, 1000, 2000];

function CategoryPlaceholderIcon({ category }: { category: string }) {
  const lower = category.toLowerCase();
  if (lower.includes('ice cream') || lower.includes('sundae') || lower.includes('softy')) {
    return <IceCreamCone className="w-8 h-8 text-[#16A34A]/70" />;
  }
  if (lower.includes('bakery') || lower.includes('cake')) {
    return <CakeSlice className="w-8 h-8 text-[#16A34A]/70" />;
  }
  if (lower.includes('water')) {
    return <Droplets className="w-8 h-8 text-[#16A34A]/70" />;
  }
  if (lower.includes('boba') || lower.includes('fizz') || lower.includes('mocktail') || lower.includes('iced')) {
    return <CupSoda className="w-8 h-8 text-[#16A34A]/70" />;
  }
  if (lower.includes('add-on')) {
    return <Sparkles className="w-8 h-8 text-[#16A34A]/70" />;
  }
  return <Coffee className="w-8 h-8 text-[#16A34A]/70" />;
}

export function QuickBillingView({ onOpenShift }: Props) {
  const {
    firebaseUser,
    cafeUid,
    isOnline,
    activeStaff,
    activeShift,
    products,
    invoices,
    customers,
    offers,
    coupons,
    settings,
    allCategories,
    heldOrders: cloudHeldOrders,
    activeCartDoc,
    saveHeldOrder,
    deleteHeldOrder,
    syncActiveCart,
    completeInvoice,
    syncOfficialBrewAndFrostMenu,
    showToast,
    attachCustomerId,
    setAttachCustomerId,
  } = usePos();

  const isAdmin = activeStaff?.role === 'admin';
  const currency = settings?.currency || '৳';
  const loyaltyEnabled = settings?.loyaltyEnabled !== false;
  const redeemPts = Math.max(1, settings?.loyaltyRedeemPoints ?? 500);
  const redeemVal = Math.max(0, settings?.loyaltyRedeemValue ?? 100);
  const allowMultiRedeem = Boolean(settings?.loyaltyAllowMultipleRedeem);
  const maxRedeemPct = Math.max(1, Math.min(100, settings?.loyaltyMaxRedeemPercent ?? 50));
  const autoPrintEnabled = settings?.autoPrintReceipt !== false;

  const storageScope = cafeUid || firebaseUser?.uid || 'local';
  const heldStorageKey = `bf_held_orders_${storageScope}`;
  const cartStorageKey = `bf_active_cart_${storageScope}_${activeStaff?.id || 'counter'}`;

  const loadSavedCartSnapshot = () => {
    try {
      const raw =
        localStorage.getItem(cartStorageKey) ||
        localStorage.getItem(`bf_active_cart_${storageScope}`);
      if (!raw) return null;
      return JSON.parse(raw) as {
        cart?: CartItem[];
        serviceType?: 'dine-in' | 'take-away';
        selectedCustomerId?: string;
        selectedOfferId?: string;
        appliedCouponId?: string;
        updatedAtMs?: number;
      };
    } catch {
      return null;
    }
  };

  const initialCartSnap = useMemo(() => loadSavedCartSnapshot(), [cartStorageKey]);

  const [category, setCategory] = useState<'All' | string>('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>(() => initialCartSnap?.cart || []);
  const [serviceType, setServiceType] = useState<'dine-in' | 'take-away'>(
    () => initialCartSnap?.serviceType || 'take-away',
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    () => initialCartSnap?.selectedCustomerId || '',
  );
  const [customerQuery, setCustomerQuery] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  const [showExtras, setShowExtras] = useState(false);
  const [selectedOfferId, setSelectedOfferId] = useState(
    () => initialCartSnap?.selectedOfferId || '',
  );
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponId, setAppliedCouponId] = useState<string>(
    () => initialCartSnap?.appliedCouponId || '',
  );
  const [redeemBlocks, setRedeemBlocks] = useState(0);

  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'bkash' | 'nagad' | 'card' | 'split' | 'credit'
  >('cash');
  const [cashTendered, setCashTendered] = useState('');
  const [splitCardAmount, setSplitCardAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [syncingMenu, setSyncingMenu] = useState(false);

  // Confirm dialogs for destructive cart actions
  const [confirmClearCart, setConfirmClearCart] = useState(false);
  const [deleteHeldTarget, setDeleteHeldTarget] = useState<HeldOrder | null>(null);

  // Held Orders (Firestore-synced with localStorage instant cache)
  const [localHeldCache, setLocalHeldCache] = useState<HeldOrder[]>(() => {
    try {
      const raw = localStorage.getItem(heldStorageKey);
      return raw ? (JSON.parse(raw) as HeldOrder[]) : [];
    } catch {
      return [];
    }
  });
  const [showHeldDrawer, setShowHeldDrawer] = useState(false);

  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [printedInvoice, setPrintedInvoice] = useState<{
    invoice: Invoice;
    autoPrint: boolean;
    isReprint?: boolean;
  } | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const checkoutHandlerRef = useRef<() => Promise<void>>(async () => {});
  const localCartUpdatedMsRef = useRef<number>(initialCartSnap?.updatedAtMs || 0);
  const hydratingFromCloudRef = useRef(false);
  const migratedLocalHeldRef = useRef(false);

  // Merge cloud held orders with any not-yet-synced local cache entries
  const heldOrders = useMemo(() => {
    if (cloudHeldOrders.length > 0) return cloudHeldOrders;
    return isOnline ? cloudHeldOrders : localHeldCache;
  }, [cloudHeldOrders, localHeldCache, isOnline]);

  // One-time migration of legacy localStorage-only held orders to Firestore
  useEffect(() => {
    if (!isOnline || !cafeUid || migratedLocalHeldRef.current) return;
    migratedLocalHeldRef.current = true;
    try {
      const raw = localStorage.getItem(heldStorageKey);
      if (!raw) return;
      const cached = JSON.parse(raw) as HeldOrder[];
      const cloudIds = new Set(cloudHeldOrders.map((h) => h.id));
      const missing = cached.filter((h) => h && h.id && Array.isArray(h.items) && !cloudIds.has(h.id));
      if (missing.length > 0) {
        missing.forEach((h) => {
          void saveHeldOrder(h);
        });
      }
    } catch {
      // ignore malformed local cache
    }
  }, [isOnline, cafeUid, heldStorageKey, cloudHeldOrders, saveHeldOrder]);

  // Mirror Firestore held orders into localStorage cache
  useEffect(() => {
    setLocalHeldCache(cloudHeldOrders);
    try {
      localStorage.setItem(heldStorageKey, JSON.stringify(cloudHeldOrders));
    } catch {
      // Ignore storage quota errors
    }
  }, [cloudHeldOrders, heldStorageKey]);

  // Hydrate in-progress cart from Firestore if another terminal has a newer cart or local cache was cleared
  useEffect(() => {
    if (!activeCartDoc) return;
    const serverTs = activeCartDoc.updatedAtMs || 0;
    const localTs = localCartUpdatedMsRef.current;
    const localIsEmpty =
      cart.length === 0 && !selectedCustomerId && !selectedOfferId && !appliedCouponId;
    if ((localIsEmpty && activeCartDoc.items.length > 0) || serverTs > localTs + 1500) {
      hydratingFromCloudRef.current = true;
      localCartUpdatedMsRef.current = serverTs;
      setCart(activeCartDoc.items || []);
      setServiceType(activeCartDoc.serviceType || 'take-away');
      setSelectedCustomerId(activeCartDoc.selectedCustomerId || '');
      setSelectedOfferId(activeCartDoc.selectedOfferId || '');
      setAppliedCouponId(activeCartDoc.appliedCouponId || '');
      window.setTimeout(() => {
        hydratingFromCloudRef.current = false;
      }, 100);
    }
  }, [activeCartDoc]);

  // Resolve applied coupon live from Firestore so expired/deactivated/exhausted coupons never slip through
  const appliedCoupon: Coupon | null = useMemo(() => {
    if (!appliedCouponId) return null;
    const found = coupons.find((c) => c.id === appliedCouponId);
    if (!found || !found.active) return null;
    const today = getTodayDateKey();
    if (found.expiryDate && found.expiryDate < today) return null;
    if (found.usedCount >= found.maxUses) return null;
    return found;
  }, [appliedCouponId, coupons]);

  // Auto-save active cart to localStorage immediately & debounce-sync to Firestore
  useEffect(() => {
    const nowMs = Date.now();
    if (!hydratingFromCloudRef.current) {
      localCartUpdatedMsRef.current = nowMs;
    }
    try {
      if (cart.length === 0 && !selectedCustomerId && !selectedOfferId && !appliedCouponId) {
        localStorage.removeItem(cartStorageKey);
      } else {
        localStorage.setItem(
          cartStorageKey,
          JSON.stringify({
            cart,
            serviceType,
            selectedCustomerId,
            selectedOfferId,
            appliedCouponId,
            updatedAtMs: localCartUpdatedMsRef.current,
          }),
        );
      }
    } catch {
      // Ignore storage quota errors
    }

    if (hydratingFromCloudRef.current || !isOnline || !activeStaff) return;
    const timer = window.setTimeout(() => {
      void syncActiveCart({
        serviceType,
        selectedCustomerId,
        selectedOfferId,
        appliedCouponId,
        items: cart,
        updatedAtMs: localCartUpdatedMsRef.current,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    cart,
    serviceType,
    selectedCustomerId,
    selectedOfferId,
    appliedCouponId,
    cartStorageKey,
    isOnline,
    activeStaff,
    syncActiveCart,
  ]);

  // Drop deleted products from any restored cart
  useEffect(() => {
    if (products.length === 0 || cart.length === 0) return;
    const validIds = new Set(products.map((p) => p.id));
    if (cart.some((c) => !validIds.has(c.productId))) {
      setCart((prev) => prev.filter((c) => validIds.has(c.productId)));
    }
  }, [products]);

  // Attach customer when coming from LoyaltyView
  useEffect(() => {
    if (!attachCustomerId) return;
    const c = customers.find((x) => x.id === attachCustomerId);
    if (c) {
      setSelectedCustomerId(c.id);
      setRedeemBlocks(0);
      setShowExtras(true);
      showToast(`Attached ${c.name} (${c.serialNumber}) to current bill.`, 'info');
    }
    setAttachCustomerId(null);
  }, [attachCustomerId, customers, setAttachCustomerId, showToast]);

  const lastCompletedInvoice = useMemo(() => {
    const today = getTodayDateKey();
    return invoices.find((inv) => inv.dateKey === today && inv.status !== 'voided') || null;
  }, [invoices]);

  const selectedCustomer: LoyaltyCustomer | null = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId],
  );

  const activeOffers = useMemo(() => offers.filter((o) => o.active), [offers]);
  const selectedOffer = useMemo(
    () => activeOffers.find((o) => o.id === selectedOfferId) || null,
    [activeOffers, selectedOfferId],
  );

  const availableCategories = useMemo(
    () => ['All', ...allCategories],
    [allCategories],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, category, search]);

  const matchedCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers.slice(0, 6);
    return customers
      .filter(
        (c) =>
          c.serialNumber.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [customers, customerQuery]);

  // Totals math
  const subtotal = useMemo(
    () => roundMoney(cart.reduce((sum, it) => sum + it.unitPrice * it.qty, 0)),
    [cart],
  );

  const offerDiscount = useMemo(() => {
    if (!selectedOffer || cart.length === 0) return 0;
    const eligibleSubtotal =
      selectedOffer.categoryScope === 'All'
        ? subtotal
        : roundMoney(
            cart
              .filter((c) => c.category === selectedOffer.categoryScope)
              .reduce((s, c) => s + c.unitPrice * c.qty, 0),
          );
    if (eligibleSubtotal <= 0) return 0;
    return selectedOffer.discountType === 'percent'
      ? roundMoney((eligibleSubtotal * selectedOffer.value) / 100)
      : roundMoney(Math.min(eligibleSubtotal, selectedOffer.value));
  }, [selectedOffer, cart, subtotal]);

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon || subtotal < appliedCoupon.minOrder) return 0;
    return appliedCoupon.discountType === 'percent'
      ? roundMoney((subtotal * appliedCoupon.value) / 100)
      : roundMoney(Math.min(subtotal, appliedCoupon.value));
  }, [appliedCoupon, subtotal]);

  const maxRedeemableBlocks = useMemo(() => {
    if (!loyaltyEnabled || !selectedCustomer || subtotal <= 0 || redeemVal <= 0) return 0;
    const byPoints = Math.floor(selectedCustomer.points / redeemPts);
    if (byPoints <= 0) return 0;
    if (!allowMultiRedeem) return 1;
    const afterPromo = Math.max(0, subtotal - offerDiscount - couponDiscount);
    const maxCapAmount = roundMoney((afterPromo * maxRedeemPct) / 100);
    const byCap = Math.max(1, Math.floor(maxCapAmount / redeemVal));
    return Math.min(byPoints, byCap);
  }, [
    loyaltyEnabled,
    selectedCustomer,
    subtotal,
    redeemPts,
    redeemVal,
    allowMultiRedeem,
    offerDiscount,
    couponDiscount,
    maxRedeemPct,
  ]);

  const effectiveRedeemBlocks = Math.min(redeemBlocks, maxRedeemableBlocks);

  const loyaltyDiscount = useMemo(() => {
    if (effectiveRedeemBlocks <= 0) return 0;
    const afterPromo = Math.max(0, subtotal - offerDiscount - couponDiscount);
    const capAmount = roundMoney((afterPromo * maxRedeemPct) / 100);
    return roundMoney(Math.min(effectiveRedeemBlocks * redeemVal, capAmount, afterPromo));
  }, [effectiveRedeemBlocks, redeemVal, subtotal, offerDiscount, couponDiscount, maxRedeemPct]);

  const loyaltyPointsToRedeem = effectiveRedeemBlocks * redeemPts;

  const discountTotal = roundMoney(
    Math.min(subtotal, offerDiscount + couponDiscount + loyaltyDiscount),
  );
  const taxableAmount = roundMoney(Math.max(0, subtotal - discountTotal));
  const taxCalc = useMemo(
    () => calculateTaxBreakdown(taxableAmount, settings || {}),
    [taxableAmount, settings],
  );
  const serviceChargeTotal = taxCalc.serviceChargeAmount;
  const taxTotal = taxCalc.taxAmount;
  const grandTotal = taxCalc.grandTotal;
  const estimatedPointsEarned = useMemo(
    () => (selectedCustomer ? calculateLoyaltyPointsEarned(grandTotal, settings || {}) : 0),
    [selectedCustomer, grandTotal, settings],
  );

  const cashTenderNum = parseFloat(cashTendered) || 0;
  const changeDue =
    paymentMethod === 'cash' && cashTenderNum > grandTotal
      ? roundMoney(cashTenderNum - grandTotal)
      : 0;
  const cashShortBy =
    paymentMethod === 'cash' && cashTendered !== '' && cashTenderNum < grandTotal
      ? roundMoney(grandTotal - cashTenderNum)
      : 0;

  const splitCardNum = Math.min(grandTotal, Math.max(0, parseFloat(splitCardAmount) || 0));
  const splitCashNeeded = roundMoney(Math.max(0, grandTotal - splitCardNum));

  // Keyboard shortcuts for fast desktop counter operation (ignored while modals are open)
  const hasBlockingModal = Boolean(
    customizingProduct || printedInvoice || confirmClearCart || deleteHeldTarget,
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hasBlockingModal) return;
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F9') {
        if (cart.length > 0 && !submitting && activeShift) {
          e.preventDefault();
          void checkoutHandlerRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasBlockingModal, cart.length, submitting, activeShift]);

  const getProductQtyInCart = (productId: string) =>
    cart.filter((c) => c.productId === productId).reduce((s, c) => s + c.qty, 0);

  const quickAddProduct = (
    product: Product,
    variantLabel?: string,
    overridePrice?: number,
  ) => {
    if (!product.available || product.stockQty <= 0) {
      showToast(`${product.name} is sold out.`, 'error');
      return;
    }

    const finalPrice = roundMoney(overridePrice ?? product.sellingPrice);
    const delta = roundMoney(finalPrice - product.sellingPrice);
    const summary = variantLabel || '';
    const resolvedImg = resolveProductImage(product);

    setCart((prev) => {
      const totalForProduct = prev
        .filter((c) => c.productId === product.id)
        .reduce((sum, c) => sum + c.qty, 0);
      if (totalForProduct + 1 > product.stockQty) {
        showToast(`Only ${product.stockQty} left in stock for ${product.name}.`, 'error');
        return prev;
      }

      const existing = prev.find(
        (c) => c.productId === product.id && c.modifiersSummary === summary,
      );
      if (existing) {
        return prev.map((c) =>
          c.lineId === existing.lineId ? { ...c, qty: c.qty + 1 } : c,
        );
      }
      if (prev.length >= 50) {
        showToast('Maximum 50 distinct line items per bill. Complete this order first.', 'error');
        return prev;
      }
      return [
        ...prev,
        {
          lineId: makeSafeId('ln'),
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: product.category,
          basePrice: product.sellingPrice,
          modifierDelta: delta,
          unitPrice: finalPrice,
          costPrice: product.costPrice,
          qty: 1,
          returnedQty: 0,
          modifiersSummary: summary,
          imageUrl: resolvedImg,
        },
      ];
    });
  };

  const handleConfirmModifiers = (
    mods: DrinkModifiers,
    delta: number,
    summary: string,
  ) => {
    if (!customizingProduct) return;
    const unitPrice = roundMoney(Math.max(0, customizingProduct.sellingPrice + delta));
    const resolvedImg = resolveProductImage(customizingProduct);

    if (editingLineId) {
      setCart((prev) =>
        prev.map((line) =>
          line.lineId === editingLineId
            ? {
                ...line,
                modifierDelta: delta,
                unitPrice,
                modifiersSummary: summary,
                modifiers: mods,
              }
            : line,
        ),
      );
    } else {
      const totalForProduct = getProductQtyInCart(customizingProduct.id);
      if (totalForProduct + 1 > customizingProduct.stockQty) {
        showToast(
          `Only ${customizingProduct.stockQty} left in stock for ${customizingProduct.name}.`,
          'error',
        );
        return;
      }
      if (cart.length >= 50) {
        showToast('Maximum 50 distinct line items per bill. Complete this order first.', 'error');
        return;
      }
      setCart((prev) => [
        ...prev,
        {
          lineId: makeSafeId('ln'),
          productId: customizingProduct.id,
          sku: customizingProduct.sku,
          name: customizingProduct.name,
          category: customizingProduct.category,
          basePrice: customizingProduct.sellingPrice,
          modifierDelta: delta,
          unitPrice,
          costPrice: customizingProduct.costPrice,
          qty: 1,
          returnedQty: 0,
          modifiersSummary: summary,
          modifiers: mods,
          imageUrl: resolvedImg,
        },
      ]);
    }
    setCustomizingProduct(null);
    setEditingLineId(null);
  };

  const updateCartQty = (lineId: string, delta: number) => {
    setCart((prev) => {
      const target = prev.find((l) => l.lineId === lineId);
      if (!target) return prev;
      const next = target.qty + delta;
      if (next <= 0) {
        return prev.filter((l) => l.lineId !== lineId);
      }
      if (delta > 0) {
        const prod = products.find((p) => p.id === target.productId);
        const totalOthers = prev
          .filter((c) => c.productId === target.productId && c.lineId !== lineId)
          .reduce((sum, c) => sum + c.qty, 0);
        if (prod && totalOthers + next > prod.stockQty) {
          showToast(`Only ${prod.stockQty} left in stock for ${prod.name}.`, 'error');
          return prev;
        }
      }
      return prev.map((line) => (line.lineId === lineId ? { ...line, qty: next } : line));
    });
  };

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const found = coupons.find((c) => c.code.toUpperCase() === code && c.active);
    if (!found) {
      showToast('Coupon code not found or inactive.', 'error');
      return;
    }
    const today = getTodayDateKey();
    if (found.expiryDate && found.expiryDate < today) {
      showToast('This coupon has expired.', 'error');
      return;
    }
    if (found.usedCount >= found.maxUses) {
      showToast('Coupon usage limit reached.', 'error');
      return;
    }
    if (subtotal < found.minOrder) {
      showToast(
        `Minimum order of ${formatMoney(found.minOrder, currency)} required for ${found.code}.`,
        'error',
      );
      return;
    }
    setAppliedCouponId(found.id);
    setCouponInput('');
    showToast(`Coupon ${found.code} applied.`);
  };

  const resetCartState = () => {
    setCart([]);
    setSelectedOfferId('');
    setAppliedCouponId('');
    setRedeemBlocks(0);
    setCashTendered('');
    setSplitCardAmount('');
    setSelectedCustomerId('');
    setCustomerQuery('');
    setPaymentMethod('cash');
  };

  const handleHoldOrder = () => {
    if (cart.length === 0) return;
    const nextNum = heldOrders.length + 1;
    const held: HeldOrder = {
      id: makeSafeId('hold'),
      label: selectedCustomer ? selectedCustomer.name : `Hold #${nextNum}`,
      createdAtText: getCurrentTimeText(),
      createdBy: activeStaff?.name || 'Staff',
      serviceType,
      customerId: selectedCustomerId,
      items: cart,
    };
    setLocalHeldCache((prev) => [held, ...prev]);
    void saveHeldOrder(held);
    resetCartState();
    showToast(`Order paused (${held.label}).`, 'info');
  };

  const handleResumeHeldOrder = (held: HeldOrder) => {
    // Re-validate held items against live product availability & stock
    const usedByProduct = new Map<string, number>();
    const validatedItems: CartItem[] = [];
    let adjustedCount = 0;

    for (const item of held.items) {
      const liveProd = products.find((p) => p.id === item.productId);
      if (!liveProd || !liveProd.available || liveProd.stockQty <= 0) {
        adjustedCount += 1;
        continue;
      }
      const alreadyAllocated = usedByProduct.get(liveProd.id) || 0;
      const remainingStock = Math.max(0, liveProd.stockQty - alreadyAllocated);
      if (remainingStock <= 0) {
        adjustedCount += 1;
        continue;
      }
      const safeQty = Math.min(item.qty, remainingStock);
      if (safeQty < item.qty) {
        adjustedCount += 1;
      }
      usedByProduct.set(liveProd.id, alreadyAllocated + safeQty);
      validatedItems.push({ ...item, qty: safeQty });
    }

    if (cart.length > 0) {
      // Auto-hold the current cart first so nothing is accidentally lost
      const swap: HeldOrder = {
        id: makeSafeId('hold'),
        label: selectedCustomer ? selectedCustomer.name : `Hold #${heldOrders.length + 1}`,
        createdAtText: getCurrentTimeText(),
        createdBy: activeStaff?.name || 'Staff',
        serviceType,
        customerId: selectedCustomerId,
        items: cart,
      };
      setLocalHeldCache((prev) => [swap, ...prev.filter((h) => h.id !== held.id)]);
      void saveHeldOrder(swap);
      void deleteHeldOrder(held.id);
    } else {
      setLocalHeldCache((prev) => prev.filter((h) => h.id !== held.id));
      void deleteHeldOrder(held.id);
    }
    setCart(validatedItems);
    setServiceType(held.serviceType);
    setSelectedCustomerId(held.customerId);
    setShowHeldDrawer(false);
    if (adjustedCount > 0) {
      showToast(
        `Resumed ${held.label}. Some items were adjusted because stock changed while on hold.`,
        'info',
      );
    } else {
      showToast(`Resumed ${held.label}.`, 'info');
    }
  };

  const handleCheckout = async () => {
    if (!activeShift) {
      showToast('Please open your shift first before taking orders.', 'error');
      onOpenShift?.();
      return;
    }
    if (cart.length === 0) {
      showToast('Add at least one item to the order.', 'error');
      return;
    }
    if (cart.length > 50) {
      showToast('Maximum 50 line items per invoice.', 'error');
      return;
    }
    if (paymentMethod === 'credit' && !selectedCustomer) {
      showToast('Attach a loyalty member to record a Due order.', 'error');
      return;
    }
    if (paymentMethod === 'cash' && cashTendered !== '' && cashTenderNum < grandTotal) {
      showToast(`Cash received is short by ${formatMoney(cashShortBy, currency)}.`, 'error');
      return;
    }

    let payments: PaymentSplit[] = [];
    let paidAmount = grandTotal;
    let dueAmount = 0;
    let finalChange = 0;

    if (paymentMethod === 'cash') {
      const tendered = cashTenderNum >= grandTotal ? cashTenderNum : grandTotal;
      paidAmount = grandTotal;
      finalChange = roundMoney(Math.max(0, tendered - grandTotal));
      payments = [{ method: 'cash', amount: tendered }];
    } else if (paymentMethod === 'bkash') {
      payments = [{ method: 'bkash', amount: grandTotal }];
    } else if (paymentMethod === 'nagad') {
      payments = [{ method: 'nagad', amount: grandTotal }];
    } else if (paymentMethod === 'card') {
      payments = [{ method: 'card', amount: grandTotal }];
    } else if (paymentMethod === 'split') {
      payments = [
        ...(splitCardNum > 0 ? [{ method: 'card' as const, amount: splitCardNum }] : []),
        ...(splitCashNeeded > 0 ? [{ method: 'cash' as const, amount: splitCashNeeded }] : []),
      ];
    } else if (paymentMethod === 'credit') {
      paidAmount = 0;
      dueAmount = grandTotal;
      payments = [{ method: 'credit', amount: grandTotal }];
    }

    setSubmitting(true);
    try {
      const invoice = await completeInvoice({
        serviceType,
        tableId: '',
        tableName: '',
        customer: selectedCustomer,
        items: cart,
        offer: selectedOffer,
        coupon: appliedCoupon,
        loyaltyPointsRedeemed: loyaltyPointsToRedeem,
        subtotal,
        discountTotal,
        taxTotal,
        taxLabel: taxCalc.taxLabel,
        taxInclusive: taxCalc.taxInclusive,
        serviceChargeTotal,
        serviceChargeLabel: taxCalc.serviceChargeLabel,
        tipTotal: 0,
        grandTotal,
        paymentMethod,
        payments,
        paidAmount,
        dueAmount,
        changeDue: finalChange,
      });
      setPrintedInvoice({ invoice, autoPrint: autoPrintEnabled, isReprint: false });
      resetCartState();
    } catch {
      // Toast error is already displayed by completeInvoice
    } finally {
      setSubmitting(false);
    }
  };
  checkoutHandlerRef.current = handleCheckout;

  // =========================================================================
  // SHIFT GUARDRAIL: Friendly Full-Canvas Lock Until Shift Is Opened
  // =========================================================================
  if (!activeShift) {
    return (
      <div className="min-h-[calc(100vh-3.75rem)] flex items-center justify-center p-6 bg-[#F7FAF8]">
        <div className="max-w-md w-full bg-white border border-[#DCEAE0] rounded-2xl p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
            <DoorOpen className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold text-[#14221B]">Open Shift to Start Billing</h2>
            <p className="text-sm text-[#5C7266] leading-relaxed">
              Enter your starting cash in the register drawer before taking the first order. This
              keeps your daily cash count accurate.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenShift?.()}
            className="w-full h-12 px-6 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-base font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <DoorOpen className="w-5 h-5" />
            Open Shift Now
          </button>
        </div>
      </div>
    );
  }

  const totalItemCount = cart.reduce((s, it) => s + it.qty, 0);
  const hasExtrasApplied = Boolean(
    selectedCustomer || selectedOffer || appliedCoupon || effectiveRedeemBlocks > 0,
  );

  const paymentOptions = isAdmin
    ? ([
        { id: 'cash', label: 'Cash', icon: Banknote },
        { id: 'bkash', label: 'bKash', icon: Smartphone },
        { id: 'nagad', label: 'Nagad', icon: Smartphone },
        { id: 'card', label: 'Card', icon: CreditCard },
        { id: 'split', label: 'Split', icon: Split },
        { id: 'credit', label: 'Due', icon: Wallet },
      ] as const)
    : ([
        { id: 'cash', label: 'Cash', icon: Banknote },
        { id: 'bkash', label: 'bKash', icon: Smartphone },
        { id: 'nagad', label: 'Nagad', icon: Smartphone },
        { id: 'card', label: 'Card', icon: CreditCard },
      ] as const);

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-3.5rem)] overflow-hidden bg-[#F7FAF8]">
      {/* LEFT: Spacious Visual Menu Canvas */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Clean Search + Quick Utilities + Category Strip */}
        <div className="px-5 pt-4 pb-3.5 bg-white border-b border-[#DCEAE0] space-y-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#6B7E74] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search coffee, ice cream, boba, bakery…"
                className="w-full h-11 pl-10 pr-9 text-sm bg-[#F7FAF8] border border-[#DCEAE0] rounded-xl text-[#14221B] placeholder:text-[#7A9084] focus:outline-none focus:border-[#22C55E] focus:bg-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7E74] hover:text-[#14221B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Held Orders Button */}
            <button
              type="button"
              onClick={() => setShowHeldDrawer((v) => !v)}
              className={`h-11 px-4 rounded-xl border text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                heldOrders.length > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-[#DCEAE0] text-[#475A50] hover:bg-[#F7FAF8]'
              }`}
            >
              <PauseCircle className="w-4 h-4" />
              Held Orders ({heldOrders.length})
            </button>

            {/* 1-Click Reprint Last Bill */}
            {lastCompletedInvoice && (
              <button
                type="button"
                onClick={() =>
                  setPrintedInvoice({
                    invoice: lastCompletedInvoice,
                    autoPrint: false,
                    isReprint: true,
                  })
                }
                className="h-11 px-4 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#DCEAE0] hover:border-[#86EFAC] text-[#14532D] text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#16A34A]" />
                Reprint Last
                {lastCompletedInvoice.tokenNumber
                  ? ` (#${String(lastCompletedInvoice.tokenNumber).padStart(2, '0')})`
                  : ''}
              </button>
            )}

            {isAdmin && products.length < 20 && (
              <button
                type="button"
                disabled={syncingMenu}
                onClick={async () => {
                  setSyncingMenu(true);
                  try {
                    await syncOfficialBrewAndFrostMenu();
                  } finally {
                    setSyncingMenu(false);
                  }
                }}
                className="h-11 px-3.5 rounded-xl bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#86EFAC] text-[#14532D] text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingMenu ? 'animate-spin' : ''}`} />
                Sync Menu
              </button>
            )}
          </div>

          {/* Held Orders Expandable Strip */}
          {showHeldDrawer && (
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900">Paused / Held Orders</span>
                <button
                  type="button"
                  onClick={() => setShowHeldDrawer(false)}
                  className="text-xs text-amber-800 hover:underline cursor-pointer"
                >
                  Close
                </button>
              </div>
              {heldOrders.length === 0 ? (
                <p className="text-xs text-amber-800/80">
                  No held orders right now. Click <strong>Hold</strong> on the right bill panel to
                  pause an order while helping another customer.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {heldOrders.map((h) => {
                    const sum = roundMoney(h.items.reduce((s, it) => s + it.unitPrice * it.qty, 0));
                    const qty = h.items.reduce((s, it) => s + it.qty, 0);
                    return (
                      <div
                        key={h.id}
                        className="flex items-center gap-2.5 bg-white border border-amber-200 rounded-xl px-3 py-2"
                      >
                        <div className="text-xs">
                          <p className="font-bold text-[#14221B]">{h.label}</p>
                          <p className="text-[11px] text-[#5C7266] tabular-nums">
                            {qty} items · {formatMoney(sum, currency)} · {h.createdAtText}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleResumeHeldOrder(h)}
                          className="h-8 px-3 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          Resume
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteHeldTarget(h)}
                          className="p-1.5 text-[#6B7E74] hover:text-red-600 cursor-pointer"
                          title="Remove held order"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Large, Easy-to-Read Category Filter Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {availableCategories.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`h-9 px-3.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D] font-bold'
                      : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:border-[#86EFAC] hover:bg-[#F2F9F4]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Big, Clean Modern Visual Product Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredProducts.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center bg-white border border-[#DCEAE0] rounded-2xl p-8 space-y-2">
              <Coffee className="w-9 h-9 text-[#86C59C]" />
              <p className="text-base font-bold text-[#14221B]">No items found</p>
              <p className="text-xs text-[#5C7266]">
                Try clearing the search box or pick another category above.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredProducts.map((prod) => {
                const qtyInCart = getProductQtyInCart(prod.id);
                const soldOut = !prod.available || prod.stockQty <= 0;
                const lowStock = !soldOut && prod.stockQty <= prod.parLevel;
                const resolvedImage = resolveProductImage(prod);
                const hasImage = Boolean(resolvedImage) && !failedImages[prod.id];
                const isHotIced = prod.variantType === 'hot_iced';
                const isRegLarge = prod.variantType === 'regular_large';
                const secondPrice = prod.secondaryPrice ?? prod.sellingPrice;

                return (
                  <div
                    key={prod.id}
                    className={`bg-white border rounded-2xl overflow-hidden flex flex-col justify-between transition-all ${
                      qtyInCart > 0
                        ? 'border-[#22C55E] ring-1 ring-[#22C55E]/25 bg-[#FBFFFC]'
                        : 'border-[#DCEAE0] hover:border-[#86EFAC]'
                    } ${soldOut ? 'opacity-55' : ''}`}
                  >
                    {/* Large Visual Photo / Clean Icon Tile */}
                    <div className="relative aspect-[4/3] w-full bg-[#F2F9F4] overflow-hidden flex items-center justify-center">
                      {hasImage ? (
                        <img
                          src={resolvedImage}
                          alt={prod.name}
                          loading="lazy"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [prod.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <CategoryPlaceholderIcon category={prod.category} />
                      )}

                      {qtyInCart > 0 && (
                        <span className="absolute top-2.5 right-2.5 h-7 min-w-7 px-2 rounded-lg bg-[#16A34A] text-white text-xs font-extrabold tabular-nums flex items-center justify-center shadow-xs">
                          {qtyInCart}
                        </span>
                      )}

                      {soldOut && (
                        <div className="absolute inset-0 bg-white/75 flex items-center justify-center">
                          <span className="text-xs font-extrabold text-red-700">Sold Out</span>
                        </div>
                      )}
                    </div>

                    {/* Item Title & Instant Price Buttons */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-[#14221B] leading-snug line-clamp-2">
                          {prod.name}
                        </p>
                        {lowStock && (
                          <p className="text-[11px] font-semibold text-amber-700 mt-0.5 tabular-nums">
                            Only {prod.stockQty} left
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isHotIced ? (
                          <>
                            <button
                              type="button"
                              disabled={soldOut}
                              onClick={() => quickAddProduct(prod, 'Hot', prod.sellingPrice)}
                              className="flex-1 h-10 px-2 rounded-xl bg-[#F4F9F5] hover:bg-[#4ADE80] border border-[#DCEAE0] hover:border-[#4ADE80] text-[#14221B] text-xs font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                            >
                              Hot {formatMoney(prod.sellingPrice, currency)}
                            </button>
                            <button
                              type="button"
                              disabled={soldOut}
                              onClick={() => quickAddProduct(prod, 'Iced', secondPrice)}
                              className="flex-1 h-10 px-2 rounded-xl bg-[#F4F9F5] hover:bg-[#4ADE80] border border-[#DCEAE0] hover:border-[#4ADE80] text-[#14221B] text-xs font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                            >
                              Iced {formatMoney(secondPrice, currency)}
                            </button>
                          </>
                        ) : isRegLarge ? (
                          <>
                            <button
                              type="button"
                              disabled={soldOut}
                              onClick={() => quickAddProduct(prod, 'Regular', prod.sellingPrice)}
                              className="flex-1 h-10 px-2 rounded-xl bg-[#F4F9F5] hover:bg-[#4ADE80] border border-[#DCEAE0] hover:border-[#4ADE80] text-[#14221B] text-xs font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                            >
                              Reg {formatMoney(prod.sellingPrice, currency)}
                            </button>
                            <button
                              type="button"
                              disabled={soldOut}
                              onClick={() => quickAddProduct(prod, 'Large', secondPrice)}
                              className="flex-1 h-10 px-2 rounded-xl bg-[#F4F9F5] hover:bg-[#4ADE80] border border-[#DCEAE0] hover:border-[#4ADE80] text-[#14221B] text-xs font-bold tabular-nums transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                            >
                              Lrg {formatMoney(secondPrice, currency)}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={soldOut}
                            onClick={() => quickAddProduct(prod)}
                            className="flex-1 h-10 px-3.5 rounded-xl bg-[#F4F9F5] hover:bg-[#4ADE80] border border-[#DCEAE0] hover:border-[#4ADE80] text-[#14221B] text-sm font-bold tabular-nums flex items-center justify-between transition-colors cursor-pointer disabled:opacity-40"
                          >
                            <span>{formatMoney(prod.sellingPrice, currency)}</span>
                            <Plus className="w-4 h-4" />
                          </button>
                        )}

                        {prod.customizable && (
                          <button
                            type="button"
                            disabled={soldOut}
                            onClick={() => {
                              setEditingLineId(null);
                              setCustomizingProduct(prod);
                            }}
                            title="Add milk, shots, boba or special note"
                            className="w-10 h-10 rounded-xl border border-[#DCEAE0] bg-white hover:border-[#22C55E] hover:bg-[#ECFDF5] text-[#475A50] hover:text-[#14532D] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: Calm, Unmistakable Order & Checkout Rail */}
      <aside className="w-full lg:w-[400px] xl:w-[430px] bg-white border-t lg:border-t-0 lg:border-l border-[#DCEAE0] flex flex-col shrink-0 overflow-hidden">
        {/* Top Row: Take Away / Dine In + Hold + Clear */}
        <div className="p-4 border-b border-[#E5F0E8] flex items-center gap-2 shrink-0">
          <div className="grid grid-cols-2 p-1 bg-[#F2F7F4] border border-[#DCEAE0] rounded-xl flex-1">
            <button
              type="button"
              onClick={() => setServiceType('take-away')}
              className={`h-9 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                serviceType === 'take-away'
                  ? 'bg-white text-[#14532D] shadow-xs'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              Take Away
            </button>
            <button
              type="button"
              onClick={() => setServiceType('dine-in')}
              className={`h-9 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                serviceType === 'dine-in'
                  ? 'bg-white text-[#14532D] shadow-xs'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              Dine In
            </button>
          </div>

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={handleHoldOrder}
            className="h-11 px-3 rounded-xl border border-[#DCEAE0] bg-white hover:bg-amber-50 hover:border-amber-300 text-[#2E4237] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-35 transition-colors cursor-pointer"
            title="Pause this order and serve next customer"
          >
            <PauseCircle className="w-4 h-4 text-amber-600" />
            Hold
          </button>

          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearCart(true)}
              className="h-11 w-11 rounded-xl border border-[#DCEAE0] text-[#6B7E74] hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
              title="Clear current order"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Clean Cart Items List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 divide-y divide-[#EEF5F0]">
          {cart.length === 0 ? (
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center text-[#6B7E74] space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#F2F9F4] text-[#16A34A] flex items-center justify-center">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[#14221B]">No items in order</p>
              <p className="text-xs text-[#5C7266] max-w-[240px]">
                Click any item price button on the left to add it to this bill.
              </p>
            </div>
          ) : (
            cart.map((line) => (
              <div key={line.lineId} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#14221B] leading-snug">{line.name}</p>
                  {line.modifiersSummary && (
                    <p className="text-xs text-[#5C7266] mt-0.5">{line.modifiersSummary}</p>
                  )}
                  <p className="text-xs text-[#6B7E74] tabular-nums mt-0.5">
                    {formatMoney(line.unitPrice, currency)} each
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 bg-[#F4F9F5] border border-[#DCEAE0] rounded-xl p-0.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.lineId, -1)}
                      className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center text-[#2E4237] cursor-pointer"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-bold tabular-nums text-[#14221B]">
                      {line.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.lineId, 1)}
                      className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center text-[#2E4237] cursor-pointer"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="w-16 text-right text-sm font-bold tabular-nums text-[#14221B]">
                    {formatMoney(line.unitPrice * line.qty, currency)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Bottom Checkout Area */}
        <div className="p-4 border-t border-[#DCEAE0] bg-[#F7FAF8] space-y-3 shrink-0">
          {/* Collapsible Optional Member / Discount Drawer (keeps cashier view calm) */}
          <div>
            <button
              type="button"
              onClick={() => setShowExtras((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#86EFAC] text-xs font-semibold text-[#2E4237] cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                <Tag className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                {hasExtrasApplied ? (
                  <span className="text-[#14532D] font-bold truncate">
                    {selectedCustomer ? selectedCustomer.name : 'Discount Applied'}
                    {discountTotal > 0 ? ` (-${formatMoney(discountTotal, currency)})` : ''}
                  </span>
                ) : (
                  <span>Add Member / Discount (Optional)</span>
                )}
              </span>
              {showExtras ? (
                <ChevronUp className="w-4 h-4 text-[#5C7266] shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#5C7266] shrink-0" />
              )}
            </button>

            {showExtras && (
              <div className="mt-2 p-3 rounded-xl bg-white border border-[#DCEAE0] space-y-2.5">
                {/* Customer Loyalty Lookup */}
                <div className="relative">
                  {selectedCustomer ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#ECFDF5] border border-[#86EFAC]">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#14221B] truncate">
                          {selectedCustomer.name}
                        </p>
                        <p className="text-[11px] text-[#15803D] tabular-nums">
                          {selectedCustomer.serialNumber} · {selectedCustomer.points} pts
                          {loyaltyEnabled && estimatedPointsEarned > 0
                            ? ` (+${estimatedPointsEarned} pts)`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCustomerId('');
                          setRedeemBlocks(0);
                        }}
                        className="p-1 text-[#475A50] hover:text-[#14221B] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="relative">
                        <UserCheck className="w-3.5 h-3.5 text-[#6B7E74] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={customerQuery}
                          onFocus={() => setShowCustomerDropdown(true)}
                          onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 180)}
                          onChange={(e) => {
                            setCustomerQuery(e.target.value);
                            setShowCustomerDropdown(true);
                          }}
                          placeholder="Find loyalty member by name or phone…"
                          className="w-full h-9 pl-8 pr-3 text-xs bg-[#F7FAF8] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                        />
                      </div>
                      {showCustomerDropdown && matchedCustomers.length > 0 && (
                        <div className="absolute left-0 right-0 mt-1 bg-white border border-[#DCEAE0] rounded-lg shadow-md z-30 max-h-40 overflow-y-auto divide-y divide-[#EEF5F0]">
                          {matchedCustomers.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onMouseDown={() => {
                                setSelectedCustomerId(c.id);
                                setCustomerQuery('');
                                setRedeemBlocks(0);
                                setShowCustomerDropdown(false);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-[#ECFDF5] flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-semibold text-[#14221B] truncate">
                                {c.name}
                              </span>
                              <span className="text-[11px] text-[#15803D] tabular-nums shrink-0">
                                {c.points} pts
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Offer + Coupon Row */}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={selectedOfferId}
                    onChange={(e) => setSelectedOfferId(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-[#F7FAF8] border border-[#DCEAE0] rounded-lg text-[#2E4237]"
                  >
                    <option value="">No Offer</option>
                    {activeOffers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>

                  {appliedCoupon ? (
                    <div className="h-9 px-2.5 rounded-lg bg-[#DCFCE7] border border-[#86EFAC] flex items-center justify-between text-xs font-bold text-[#14532D]">
                      <span className="truncate">{appliedCoupon.code}</span>
                      <button
                        type="button"
                        onClick={() => setAppliedCouponId('')}
                        className="cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        placeholder="Coupon"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        className="flex-1 min-w-0 h-9 px-2.5 text-xs bg-[#F7FAF8] border border-[#DCEAE0] rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        className="px-2.5 h-9 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#14532D] text-xs font-bold cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  )}
                </div>

                {/* Loyalty Points Redemption */}
                {maxRedeemableBlocks > 0 && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#ECFDF5] border border-[#86EFAC] text-xs text-[#14532D]">
                    <span className="font-semibold">
                      {effectiveRedeemBlocks > 0
                        ? `Using ${loyaltyPointsToRedeem} pts (-${formatMoney(loyaltyDiscount, currency)})`
                        : `Redeem ${redeemPts} pts (-${formatMoney(redeemVal, currency)})`}
                    </span>
                    {allowMultiRedeem && maxRedeemableBlocks > 1 ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setRedeemBlocks((b) => Math.max(0, b - 1))}
                          className="w-6 h-6 rounded bg-white border border-[#86EFAC] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-bold tabular-nums">
                          {effectiveRedeemBlocks}x
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRedeemBlocks((b) => Math.min(maxRedeemableBlocks, b + 1))
                          }
                          className="w-6 h-6 rounded bg-white border border-[#86EFAC] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <input
                        type="checkbox"
                        checked={effectiveRedeemBlocks > 0}
                        onChange={(e) => setRedeemBlocks(e.target.checked ? 1 : 0)}
                        className="w-4 h-4 accent-[#16A34A] cursor-pointer"
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Clear Bill Summary */}
          <div className="space-y-1 text-xs">
            {(discountTotal > 0 || serviceChargeTotal > 0 || taxCalc.taxEnabled) && (
              <div className="flex justify-between text-[#5C7266]">
                <span>Subtotal ({totalItemCount} items)</span>
                <span className="tabular-nums font-medium">{formatMoney(subtotal, currency)}</span>
              </div>
            )}
            {discountTotal > 0 && (
              <div className="flex justify-between text-[#15803D] font-semibold">
                <span>Discount</span>
                <span className="tabular-nums">-{formatMoney(discountTotal, currency)}</span>
              </div>
            )}
            {serviceChargeTotal > 0 && (
              <div className="flex justify-between text-[#5C7266]">
                <span>
                  {taxCalc.serviceChargeLabel} ({taxCalc.serviceChargeRate}%)
                </span>
                <span className="tabular-nums">{formatMoney(serviceChargeTotal, currency)}</span>
              </div>
            )}
            {taxCalc.taxEnabled && (
              <div className="flex justify-between text-[#5C7266]">
                <span>
                  {taxCalc.taxLabel} ({taxCalc.taxRate}%)
                  {taxCalc.taxInclusive ? ' Incl.' : ''}
                </span>
                <span className="tabular-nums">{formatMoney(taxTotal, currency)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-1.5 border-t border-[#DCEAE0]">
              <span className="text-sm font-bold text-[#14221B]">Total to Pay</span>
              <span className="text-2xl font-extrabold tabular-nums text-[#14221B]">
                {formatMoney(grandTotal, currency)}
              </span>
            </div>
          </div>

          {/* Unmistakable Payment Method Buttons */}
          <div
            className={`grid gap-1.5 ${
              paymentOptions.length === 4 ? 'grid-cols-4' : 'grid-cols-3 sm:grid-cols-6'
            }`}
          >
            {paymentOptions.map((pm) => {
              const Icon = pm.icon;
              const active = paymentMethod === pm.id;
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setPaymentMethod(pm.id)}
                  className={`h-12 px-1 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#475A50] hover:bg-[#F2F9F4]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{pm.label}</span>
                </button>
              );
            })}
          </div>

          {/* Quick BDT Cash Note Buttons + Live Change to Return */}
          {paymentMethod === 'cash' && grandTotal > 0 && (
            <div className="space-y-2">
              <div className="grid grid-cols-6 gap-1.5">
                <button
                  type="button"
                  onClick={() => setCashTendered(String(grandTotal))}
                  className={`h-9 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                    cashTendered === String(grandTotal)
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:bg-[#ECFDF5]'
                  }`}
                >
                  Exact
                </button>
                {BDT_QUICK_NOTES.map((note) => (
                  <button
                    key={note}
                    type="button"
                    onClick={() => setCashTendered(String(note))}
                    className={`h-9 rounded-lg border text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                      cashTendered === String(note)
                        ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                        : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:bg-[#ECFDF5]'
                    }`}
                  >
                    ৳{note}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder={`Cash received (${formatMoney(grandTotal, currency)})`}
                  value={cashTendered}
                  onChange={(e) => setCashTendered(e.target.value)}
                  className="flex-1 h-10 px-3 text-sm font-semibold tabular-nums bg-white border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E]"
                />
                {changeDue > 0 && (
                  <div className="h-10 px-3 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-semibold text-[#14532D]">Change</span>
                    <span className="text-sm font-extrabold tabular-nums text-[#15803D]">
                      {formatMoney(changeDue, currency)}
                    </span>
                  </div>
                )}
                {cashShortBy > 0 && (
                  <div className="h-10 px-3 rounded-xl bg-amber-50 border border-amber-300 flex items-center shrink-0">
                    <span className="text-xs font-bold tabular-nums text-amber-800">
                      Need {formatMoney(cashShortBy, currency)} more
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {paymentMethod === 'split' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Card / Mobile portion"
                value={splitCardAmount}
                onChange={(e) => setSplitCardAmount(e.target.value)}
                className="flex-1 h-10 px-3 text-sm tabular-nums bg-white border border-[#DCEAE0] rounded-xl"
              />
              <span className="font-bold tabular-nums text-[#14221B] whitespace-nowrap">
                Cash: {formatMoney(splitCashNeeded, currency)}
              </span>
            </div>
          )}

          {/* One Dominant Primary Pay & Print Button */}
          <button
            type="button"
            disabled={submitting || cart.length === 0 || cashShortBy > 0}
            onClick={handleCheckout}
            className="w-full h-12 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-sm font-extrabold transition-colors disabled:opacity-45 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-5 h-5" />
            {submitting
              ? 'Printing Bill…'
              : `Pay & Print Bill · ${formatMoney(grandTotal, currency)}`}
          </button>
        </div>
      </aside>

      {/* Modals */}
      {customizingProduct && (
        <ModifierModal
          product={customizingProduct}
          currency={currency}
          initialModifiers={
            editingLineId
              ? cart.find((c) => c.lineId === editingLineId)?.modifiers
              : undefined
          }
          onCancel={() => {
            setCustomizingProduct(null);
            setEditingLineId(null);
          }}
          onConfirm={handleConfirmModifiers}
        />
      )}

      {printedInvoice && (
        <BillPrintModal
          invoice={printedInvoice.invoice}
          settings={settings}
          autoPrint={printedInvoice.autoPrint}
          isReprint={printedInvoice.isReprint}
          onClose={() => setPrintedInvoice(null)}
        />
      )}

      <ConfirmDialog
        open={confirmClearCart}
        title="Clear Current Order?"
        message="Remove all items from the current bill? You can also click Hold if you want to save it for later."
        confirmLabel="Clear Order"
        tone="warning"
        onCancel={() => setConfirmClearCart(false)}
        onConfirm={() => {
          resetCartState();
          setConfirmClearCart(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteHeldTarget)}
        title="Discard Held Order?"
        message={
          deleteHeldTarget
            ? `Permanently discard paused order "${deleteHeldTarget.label}"?`
            : ''
        }
        confirmLabel="Discard Order"
        onCancel={() => setDeleteHeldTarget(null)}
        onConfirm={() => {
          if (deleteHeldTarget) {
            setLocalHeldCache((prev) => prev.filter((x) => x.id !== deleteHeldTarget.id));
            void deleteHeldOrder(deleteHeldTarget.id);
            setDeleteHeldTarget(null);
          }
        }}
      />
    </div>
  );
}
