export type StaffRole = 'admin' | 'cashier';

export type ProductCategory =
  | 'Softy Ice Cream'
  | 'Sundae Series'
  | 'Boba Sundae'
  | 'Boba Milk Series'
  | 'Coffee'
  | 'Hot Tea'
  | 'Fruit Iced Tea'
  | 'Fizzy Mocktails'
  | 'Double Fizz'
  | 'Bakery'
  | 'Add-Ons'
  | 'Water';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Softy Ice Cream',
  'Sundae Series',
  'Boba Sundae',
  'Boba Milk Series',
  'Coffee',
  'Hot Tea',
  'Fruit Iced Tea',
  'Fizzy Mocktails',
  'Double Fizz',
  'Bakery',
  'Add-Ons',
  'Water',
];

export type ProductVariantType = 'none' | 'hot_iced' | 'regular_large';

export type ExpenseCategory =
  | 'Supplies & Milk'
  | 'Utilities'
  | 'Rent'
  | 'Wages'
  | 'Maintenance'
  | 'Marketing'
  | 'Misc';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Supplies & Milk',
  'Utilities',
  'Rent',
  'Wages',
  'Maintenance',
  'Marketing',
  'Misc',
];

export type NavView =
  | 'billing'
  | 'returns'
  | 'inventory'
  | 'products'
  | 'stock'
  | 'purchases'
  | 'loyalty'
  | 'ledgers'
  | 'expenses'
  | 'reports'
  | 'settings';

export interface StaffProfile {
  id: string;
  ownerUid: string;
  name: string;
  role: StaffRole;
  active: boolean;
  /** True once PIN has been migrated to salted scrypt in server-only staff_secrets */
  pinMigrated?: boolean;
}

export type ReceiptFontSize = 'compact' | 'standard' | 'large';

export interface CafeSettings {
  id: string;
  ownerUid: string;
  cafeName: string;
  tagline: string;
  address: string;
  phone: string;
  taxRate: number;
  currency: string;
  loyaltyPointsPerDollar: number;
  loyaltyRedeemPoints: number;
  loyaltyRedeemValue: number;
  seeded: boolean;
  logoUrl?: string;
  receiptLogoSize?: 'sm' | 'md' | 'lg';
  receiptHeader?: string;
  receiptFooter?: string;
  receiptFontSize?: ReceiptFontSize;
  receiptPaperWidth?: '80mm' | '58mm';
  showLogo?: boolean;
  showAddress?: boolean;
  showCashier?: boolean;
  showCustomer?: boolean;
  showModifiers?: boolean;
  showLoyalty?: boolean;
  showFooter?: boolean;
  autoPrintReceipt?: boolean;
  customCategories?: string[];
  // VAT & Tax Customization
  taxEnabled?: boolean;
  taxLabel?: string;
  taxInclusive?: boolean;
  serviceChargeRate?: number;
  serviceChargeLabel?: string;
  taxRegistrationNo?: string;
  // Loyalty Rewards & Points Customization
  loyaltyEnabled?: boolean;
  loyaltyEarnUnit?: number;
  loyaltyAllowMultipleRedeem?: boolean;
  loyaltyMaxRedeemPercent?: number;
  loyaltyWelcomeBonus?: number;
  loyaltySilverThreshold?: number;
  loyaltyGoldThreshold?: number;
  loyaltyRewardLabel?: string;
  // Raw-Material Recipe & Modifier Inventory Tracking
  strictRawInventory?: boolean;
  modifierIngredientMap?: ModifierIngredientMap;
}

export interface ProductRecipeItem {
  inventoryItemId: string;
  qtyPerUnit: number;
}

export interface ModifierIngredientRule {
  inventoryItemId: string;
  qty: number;
}

export type ModifierIngredientMap = Record<string, ModifierIngredientRule>;

export interface SequenceCounter {
  id: string;
  ownerUid: string;
  invoiceSeq: number;
  loyaltySeq: number;
  purchaseSeq: number;
  returnSeq: number;
}

export interface Product {
  id: string;
  ownerUid: string;
  sku: string;
  name: string;
  category: string;
  sellingPrice: number;
  secondaryPrice?: number;
  variantType?: ProductVariantType;
  costPrice: number;
  stockQty: number;
  parLevel: number;
  unit: string;
  customizable: boolean;
  available: boolean;
  imageUrl: string;
  recipe?: ProductRecipeItem[];
}

export interface DrinkModifiers {
  size: 'Regular' | 'Large';
  milk: 'Whole Milk' | 'Oat Milk' | 'Almond Milk' | 'None';
  shots: 'Standard' | '+1 Espresso Shot' | '+2 Espresso Shots' | 'Decaf';
  syrup: 'None' | 'Vanilla' | 'Salted Caramel' | 'Hazelnut' | 'Brown Sugar Boba' | 'Blueberry Popping Boba';
  temp: 'Hot' | 'Iced' | 'Light Ice' | 'Extra Ice';
  note: string;
}

export interface CartItem {
  lineId: string;
  productId: string;
  sku: string;
  name: string;
  category: string;
  basePrice: number;
  modifierDelta: number;
  unitPrice: number;
  costPrice: number;
  qty: number;
  returnedQty: number;
  modifiersSummary: string;
  modifiers?: DrinkModifiers;
  imageUrl: string;
}

export interface PaymentSplit {
  method: 'cash' | 'bkash' | 'nagad' | 'card' | 'qr' | 'credit';
  amount: number;
}

export interface HeldOrder {
  id: string;
  ownerUid?: string;
  label: string;
  createdAtText: string;
  createdBy?: string;
  serviceType: 'dine-in' | 'take-away';
  customerId: string;
  items: CartItem[];
}

export interface ActiveCartDoc {
  id: string;
  ownerUid: string;
  staffId: string;
  serviceType: 'dine-in' | 'take-away';
  selectedCustomerId: string;
  selectedOfferId: string;
  appliedCouponId: string;
  items: CartItem[];
  updatedAtMs: number;
}

export interface Invoice {
  id: string;
  ownerUid: string;
  invoiceNumber: string;
  tokenNumber?: number;
  shiftId?: string;
  dateKey: string;
  timeText: string;
  cashierName: string;
  serviceType: 'dine-in' | 'take-away';
  tableId: string;
  tableName: string;
  customerId: string;
  customerName: string;
  customerSerial: string;
  items: CartItem[];
  offerId: string;
  offerName: string;
  couponCode: string;
  loyaltyPointsRedeemed: number;
  loyaltyPointsEarned: number;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  taxLabel?: string;
  taxInclusive?: boolean;
  serviceChargeTotal?: number;
  serviceChargeLabel?: string;
  tipTotal: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  changeDue: number;
  paymentMethod: 'cash' | 'bkash' | 'nagad' | 'card' | 'qr' | 'split' | 'credit';
  payments: PaymentSplit[];
  baristaStatus: 'queued' | 'preparing' | 'ready' | 'served';
  status: 'completed' | 'partial_return' | 'returned' | 'voided';
  voidReason?: string;
  voidedBy?: string;
  voidAuthorizedBy?: string;
  voidedAtText?: string;
  idempotencyKey?: string;
  provisionalNumber?: string;
  isProvisional?: boolean;
}

export interface CheckoutPayload {
  serviceType: 'dine-in' | 'take-away';
  tableId: string;
  tableName: string;
  customer: LoyaltyCustomer | null;
  items: CartItem[];
  offer: DiscountOffer | null;
  coupon: Coupon | null;
  loyaltyPointsRedeemed: number;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  taxLabel?: string;
  taxInclusive?: boolean;
  serviceChargeTotal?: number;
  serviceChargeLabel?: string;
  tipTotal: number;
  grandTotal: number;
  paymentMethod: 'cash' | 'bkash' | 'nagad' | 'card' | 'qr' | 'split' | 'credit';
  payments: PaymentSplit[];
  paidAmount: number;
  dueAmount: number;
  changeDue: number;
}

export interface ReturnLineItem {
  lineId: string;
  productId: string;
  sku: string;
  name: string;
  category: string;
  qtyReturned: number;
  unitPrice: number;
  refundAmount: number;
  restocked: boolean;
}

export interface ProductReturn {
  id: string;
  ownerUid: string;
  returnNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  shiftId?: string;
  dateKey: string;
  processedBy: string;
  customerId: string;
  customerName: string;
  reason: string;
  refundMethod: 'cash' | 'bkash' | 'nagad' | 'card' | 'ledger_credit';
  totalRefund: number;
  items: ReturnLineItem[];
}

export interface Supplier {
  id: string;
  ownerUid: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  notes: string;
  balancePayable: number;
}

export interface PurchaseLineItem {
  productId: string;
  sku: string;
  name: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
}

export interface Purchase {
  id: string;
  ownerUid: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  dateKey: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: 'cash' | 'bank_card' | 'credit';
  notes: string;
  items: PurchaseLineItem[];
}

export interface Expense {
  id: string;
  ownerUid: string;
  shiftId?: string;
  dateKey: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  paymentMethod: 'cash_drawer' | 'bank_card';
  recordedBy: string;
  notes: string;
}

export interface LoyaltyCustomer {
  id: string;
  ownerUid: string;
  serialNumber: string;
  name: string;
  phone: string;
  email: string;
  points: number;
  lifetimeSpend: number;
  visits: number;
  balanceDue: number;
  joinedDate: string;
}

export interface Coupon {
  id: string;
  ownerUid: string;
  code: string;
  discountType: 'percent' | 'fixed';
  value: number;
  minOrder: number;
  expiryDate: string;
  maxUses: number;
  usedCount: number;
  active: boolean;
}

export interface DiscountOffer {
  id: string;
  ownerUid: string;
  name: string;
  discountType: 'percent' | 'fixed';
  value: number;
  categoryScope: string;
  active: boolean;
}

export interface LedgerEntry {
  id: string;
  ownerUid: string;
  partyType: 'customer' | 'supplier';
  partyId: string;
  partyName: string;
  dateKey: string;
  entryType: 'invoice' | 'purchase' | 'payment' | 'return_credit';
  referenceNo: string;
  debit: number;
  credit: number;
  paymentMethod: string;
  notes: string;
}

export interface ShiftCashEvent {
  id: string;
  type: 'pay_in' | 'pay_out';
  amount: number;
  reason: string;
  timeText: string;
}

export interface ShiftSession {
  id: string;
  ownerUid: string;
  dateKey: string;
  staffId?: string;
  staffName: string;
  openingFloat: number;
  cashEvents: ShiftCashEvent[];
  expectedCash: number;
  countedCash: number;
  variance: number;
  status: 'open' | 'closed';
  openedAtText: string;
  closedAtText: string;
  closedBy?: string;
  orderCount?: number;
  voidedCount?: number;
  grossSales?: number;
  discountTotal?: number;
  refundsTotal?: number;
  netSales?: number;
  cashSales?: number;
  bkashSales?: number;
  nagadSales?: number;
  cardSales?: number;
  creditSales?: number;
  txVersion?: number;
}

export type InventoryCategory =
  | 'Coffee & Tea'
  | 'Cups & Packaging'
  | 'Syrups & Jams'
  | 'Dairy & Mix'
  | 'Toppings & Boba'
  | 'Bakery Supplies'
  | 'Other';

export const INVENTORY_CATEGORIES: InventoryCategory[] = [
  'Coffee & Tea',
  'Cups & Packaging',
  'Syrups & Jams',
  'Dairy & Mix',
  'Toppings & Boba',
  'Bakery Supplies',
  'Other',
];

export const INVENTORY_UNITS: string[] = [
  'kg',
  'g',
  'litre',
  'ml',
  'pcs',
  'pack',
  'bottle',
  'jar',
  'box',
  'carton',
  'bag',
  'tin',
];

export interface InventoryItem {
  id: string;
  ownerUid: string;
  name: string;
  category: string;
  unit: string;
  currentQty: number;
  minLevel: number;
  notes?: string;
}

export interface InventoryLog {
  id: string;
  ownerUid: string;
  itemId: string;
  itemName: string;
  category: string;
  unit: string;
  action: 'add' | 'use' | 'set' | 'sale' | 'return_restock';
  changeQty: number;
  previousQty: number;
  newQty: number;
  dateKey: string;
  timeText: string;
  updatedBy: string;
  referenceNo?: string;
  notes: string;
}

