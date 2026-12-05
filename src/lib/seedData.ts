import {
  Coupon,
  DiscountOffer,
  Product,
  ProductCategory,
  ProductVariantType,
  Supplier,
} from '../types/pos';

type MenuSeedInput = {
  sku: string;
  name: string;
  category: ProductCategory;
  sellingPrice: number;
  secondaryPrice?: number;
  variantType?: ProductVariantType;
  unit?: string;
  customizable?: boolean;
  imageUrl?: string;
  stockQty?: number;
  parLevel?: number;
};

function makeProduct(item: MenuSeedInput): Omit<Product, 'id' | 'ownerUid'> {
  return {
    sku: item.sku,
    name: item.name,
    category: item.category,
    sellingPrice: item.sellingPrice,
    secondaryPrice: item.secondaryPrice ?? item.sellingPrice,
    variantType: item.variantType ?? 'none',
    costPrice: Math.round(item.sellingPrice * 0.42),
    stockQty: item.stockQty ?? 45,
    parLevel: item.parLevel ?? 10,
    unit: item.unit ?? 'cup',
    customizable: item.customizable ?? false,
    available: true,
    imageUrl: item.imageUrl ?? `/menu/${item.sku.toLowerCase()}.jpg`,
  };
}

/**
 * Official Brew & Frost — Coffee & Ice Cream Product Catalogue (All prices in BDT ৳)
 * Every item has a dedicated real product photo in /public/menu/<sku>.jpg
 */
export const STARTER_PRODUCTS: Omit<Product, 'id' | 'ownerUid'>[] = [
  // 1. SOFTY ICE CREAM
  makeProduct({ sku: 'BF-SFT-01', name: 'Vanilla Softy', category: 'Softy Ice Cream', sellingPrice: 80, unit: 'cone' }),
  makeProduct({ sku: 'BF-SFT-02', name: 'Chocolate Softy', category: 'Softy Ice Cream', sellingPrice: 80, unit: 'cone' }),
  makeProduct({ sku: 'BF-SFT-03', name: 'Mixed Softy', category: 'Softy Ice Cream', sellingPrice: 80, unit: 'cone' }),

  // 2. SUNDAE SERIES
  makeProduct({ sku: 'BF-SUN-01', name: 'Mango Sundae', category: 'Sundae Series', sellingPrice: 240, unit: 'cup' }),
  makeProduct({ sku: 'BF-SUN-02', name: 'Strawberry Sundae', category: 'Sundae Series', sellingPrice: 240, unit: 'cup' }),
  makeProduct({ sku: 'BF-SUN-03', name: 'Blueberry Sundae', category: 'Sundae Series', sellingPrice: 240, unit: 'cup' }),
  makeProduct({ sku: 'BF-SUN-04', name: 'Chocolate Oreo Sundae', category: 'Sundae Series', sellingPrice: 250, unit: 'cup' }),
  makeProduct({ sku: 'BF-SUN-05', name: 'Brown Sugar Sundae', category: 'Sundae Series', sellingPrice: 250, unit: 'cup' }),
  makeProduct({ sku: 'BF-SUN-06', name: 'Honey Flakes Sundae', category: 'Sundae Series', sellingPrice: 250, unit: 'cup' }),
  makeProduct({ sku: 'BF-SUN-07', name: 'Affogato Sundae', category: 'Sundae Series', sellingPrice: 240, unit: 'cup' }),
  makeProduct({ sku: 'BF-SUN-08', name: 'Macchiato Sundae', category: 'Sundae Series', sellingPrice: 240, unit: 'cup' }),

  // 3. BOBA SUNDAE
  makeProduct({ sku: 'BF-BSU-01', name: 'Mango Pearl Sundae', category: 'Boba Sundae', sellingPrice: 260, unit: 'cup' }),
  makeProduct({ sku: 'BF-BSU-02', name: 'Strawberry Pearl Sundae', category: 'Boba Sundae', sellingPrice: 260, unit: 'cup' }),
  makeProduct({ sku: 'BF-BSU-03', name: 'Blueberry Pearl Sundae', category: 'Boba Sundae', sellingPrice: 260, unit: 'cup' }),
  makeProduct({ sku: 'BF-BSU-04', name: 'Brown Sugar Boba Sundae', category: 'Boba Sundae', sellingPrice: 260, unit: 'cup' }),

  // 4. BOBA MILK SERIES
  makeProduct({ sku: 'BF-BMK-01', name: 'Classic Boba Milk Tea', category: 'Boba Milk Series', sellingPrice: 210, customizable: true }),
  makeProduct({ sku: 'BF-BMK-02', name: 'Chocolate Boba Milk', category: 'Boba Milk Series', sellingPrice: 210, customizable: true }),
  makeProduct({ sku: 'BF-BMK-03', name: 'Strawberry Boba Milk', category: 'Boba Milk Series', sellingPrice: 220, customizable: true }),
  makeProduct({ sku: 'BF-BMK-04', name: 'Brown Sugar Boba Milk Tea', category: 'Boba Milk Series', sellingPrice: 220, customizable: true }),
  makeProduct({ sku: 'BF-BMK-05', name: 'Taro Boba Milk', category: 'Boba Milk Series', sellingPrice: 220, customizable: true }),

  // 5. COFFEE (Hot / Iced)
  makeProduct({ sku: 'BF-COF-01', name: 'Espresso', category: 'Coffee', sellingPrice: 120, variantType: 'none', customizable: true }),
  makeProduct({ sku: 'BF-COF-02', name: 'Doppio', category: 'Coffee', sellingPrice: 150, variantType: 'none', customizable: true }),
  makeProduct({ sku: 'BF-COF-03', name: 'Americano', category: 'Coffee', sellingPrice: 180, secondaryPrice: 180, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-04', name: 'Honey Lemon Americano', category: 'Coffee', sellingPrice: 210, secondaryPrice: 210, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-05', name: 'Cappuccino', category: 'Coffee', sellingPrice: 230, secondaryPrice: 230, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-06', name: 'Café Latte', category: 'Coffee', sellingPrice: 250, secondaryPrice: 250, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-07', name: 'Spanish Latte', category: 'Coffee', sellingPrice: 260, secondaryPrice: 270, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-08', name: 'Caramel Latte', category: 'Coffee', sellingPrice: 280, secondaryPrice: 280, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-09', name: 'Vanilla Latte', category: 'Coffee', sellingPrice: 260, secondaryPrice: 280, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-10', name: 'Sea Salt Cream Latte', category: 'Coffee', sellingPrice: 280, secondaryPrice: 280, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-11', name: 'Mocha', category: 'Coffee', sellingPrice: 250, secondaryPrice: 250, variantType: 'hot_iced', customizable: true }),
  makeProduct({ sku: 'BF-COF-12', name: 'Hot Chocolate', category: 'Coffee', sellingPrice: 280, variantType: 'none', customizable: true }),

  // 6. HOT TEA
  makeProduct({ sku: 'BF-TEA-01', name: 'Earl Grey Tea', category: 'Hot Tea', sellingPrice: 70, customizable: true }),
  makeProduct({ sku: 'BF-TEA-02', name: 'Sencha Sakura Tea', category: 'Hot Tea', sellingPrice: 70, customizable: true }),
  makeProduct({ sku: 'BF-TEA-03', name: 'Hibiscus Tea', category: 'Hot Tea', sellingPrice: 70, customizable: true }),

  // 7. FRUIT ICED TEA (R / L)
  makeProduct({ sku: 'BF-FIT-01', name: 'Lemon Iced Tea', category: 'Fruit Iced Tea', sellingPrice: 100, secondaryPrice: 120, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIT-02', name: 'Orange Iced Tea', category: 'Fruit Iced Tea', sellingPrice: 120, secondaryPrice: 140, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIT-03', name: 'Mango Iced Tea', category: 'Fruit Iced Tea', sellingPrice: 140, secondaryPrice: 160, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIT-04', name: 'Strawberry Iced Tea', category: 'Fruit Iced Tea', sellingPrice: 140, secondaryPrice: 160, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIT-05', name: 'Blueberry Iced Tea', category: 'Fruit Iced Tea', sellingPrice: 150, secondaryPrice: 170, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIT-06', name: 'Peach Iced Tea', category: 'Fruit Iced Tea', sellingPrice: 150, secondaryPrice: 170, variantType: 'regular_large', customizable: true }),

  // 8. FIZZY MOCKTAILS (R / L)
  makeProduct({ sku: 'BF-FIZ-01', name: 'Lemon Rush', category: 'Fizzy Mocktails', sellingPrice: 130, secondaryPrice: 150, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIZ-02', name: 'Blue Lagoon', category: 'Fizzy Mocktails', sellingPrice: 140, secondaryPrice: 160, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIZ-03', name: 'Orange Spritzer', category: 'Fizzy Mocktails', sellingPrice: 150, secondaryPrice: 170, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIZ-04', name: 'Tropical Mango', category: 'Fizzy Mocktails', sellingPrice: 150, secondaryPrice: 170, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIZ-05', name: 'Strawberry Splash', category: 'Fizzy Mocktails', sellingPrice: 160, secondaryPrice: 180, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIZ-06', name: 'Blueberry Bliss', category: 'Fizzy Mocktails', sellingPrice: 160, secondaryPrice: 180, variantType: 'regular_large', customizable: true }),
  makeProduct({ sku: 'BF-FIZ-07', name: 'Peach Fizz', category: 'Fizzy Mocktails', sellingPrice: 160, secondaryPrice: 180, variantType: 'regular_large', customizable: true }),

  // 9. DOUBLE FIZZ (Large only)
  makeProduct({ sku: 'BF-DFZ-01', name: 'Blue Citrus (Large)', category: 'Double Fizz', sellingPrice: 210, customizable: true }),
  makeProduct({ sku: 'BF-DFZ-02', name: 'Sunrise Delight (Large)', category: 'Double Fizz', sellingPrice: 210, customizable: true }),
  makeProduct({ sku: 'BF-DFZ-03', name: 'Berry Pop (Large)', category: 'Double Fizz', sellingPrice: 240, customizable: true }),

  // 10. BAKERY
  makeProduct({ sku: 'BF-BAK-01', name: 'Chicken Sandwich', category: 'Bakery', sellingPrice: 120, unit: 'pcs', stockQty: 24, parLevel: 8 }),
  makeProduct({ sku: 'BF-BAK-02', name: 'Brownie', category: 'Bakery', sellingPrice: 100, unit: 'pcs', stockQty: 20, parLevel: 6 }),
  makeProduct({ sku: 'BF-BAK-03', name: 'Brownie with Ice Cream', category: 'Bakery', sellingPrice: 140, unit: 'plate', stockQty: 20, parLevel: 6 }),
  makeProduct({ sku: 'BF-BAK-04', name: 'Chocolate Kiss Cake – Slice', category: 'Bakery', sellingPrice: 180, unit: 'slice', stockQty: 16, parLevel: 5 }),
  makeProduct({ sku: 'BF-BAK-05', name: 'Chocolate Kiss Cake – Full', category: 'Bakery', sellingPrice: 1400, unit: 'cake', stockQty: 4, parLevel: 2 }),
  makeProduct({ sku: 'BF-BAK-06', name: 'White Crush Cake – Slice', category: 'Bakery', sellingPrice: 180, unit: 'slice', stockQty: 16, parLevel: 5 }),
  makeProduct({ sku: 'BF-BAK-07', name: 'White Crush Cake – Full', category: 'Bakery', sellingPrice: 1400, unit: 'cake', stockQty: 4, parLevel: 2 }),
  makeProduct({ sku: 'BF-BAK-08', name: 'Salted Caramel London Cake – Slice', category: 'Bakery', sellingPrice: 250, unit: 'slice', stockQty: 14, parLevel: 4 }),
  makeProduct({ sku: 'BF-BAK-09', name: 'Salted Caramel London Cake – Full', category: 'Bakery', sellingPrice: 1800, unit: 'cake', stockQty: 3, parLevel: 1 }),

  // 11. ADD-ONS
  makeProduct({ sku: 'BF-ADD-01', name: 'Brown Sugar Boba Pearl', category: 'Add-Ons', sellingPrice: 30, unit: 'scoop', stockQty: 120, parLevel: 25 }),
  makeProduct({ sku: 'BF-ADD-02', name: 'Blueberry Popping Boba', category: 'Add-Ons', sellingPrice: 50, unit: 'scoop', stockQty: 100, parLevel: 20 }),

  // 12. WATER
  makeProduct({ sku: 'BF-WTR-01', name: 'Mineral Water (500 ml)', category: 'Water', sellingPrice: 20, unit: 'bottle', stockQty: 96, parLevel: 24 }),
];

const STARTER_IMAGE_BY_SKU = new Map<string, string>(
  STARTER_PRODUCTS.map((p) => [p.sku.toUpperCase(), p.imageUrl]),
);
const STARTER_IMAGE_BY_NAME = new Map<string, string>(
  STARTER_PRODUCTS.map((p) => [p.name.trim().toLowerCase(), p.imageUrl]),
);

/**
 * Resolves the best display image for a product:
 * Uses custom uploaded/linked URL if set (and not a legacy broken /src/assets/ path),
 * otherwise automatically falls back to the bundled Brew & Frost menu photo by SKU or name.
 */
export function resolveProductImage(product: Pick<Product, 'sku' | 'name' | 'imageUrl'>): string {
  const existing = (product.imageUrl || '').trim();
  if (existing && !existing.startsWith('/src/assets/')) {
    return existing;
  }
  const bySku = STARTER_IMAGE_BY_SKU.get((product.sku || '').trim().toUpperCase());
  if (bySku) return bySku;
  const byName = STARTER_IMAGE_BY_NAME.get((product.name || '').trim().toLowerCase());
  if (byName) return byName;
  return existing;
}

export const STARTER_SUPPLIERS: Omit<Supplier, 'id' | 'ownerUid'>[] = [
  {
    name: 'Dhaka Roast Coffee Co.',
    contactPerson: 'Tanvir Ahmed',
    phone: '+880 1711-002410',
    email: 'orders@dhakaroast.example',
    notes: 'Weekly specialty roasted coffee beans & espresso supply.',
    balancePayable: 0,
  },
  {
    name: 'Fresh Cream & Boba Imports',
    contactPerson: 'Nadia Rahman',
    phone: '+880 1819-448821',
    email: 'billing@freshboba.example',
    notes: 'Softy ice cream mix, tapioca boba pearls, popping boba & syrups.',
    balancePayable: 0,
  },
  {
    name: 'Golden Oven Patisserie',
    contactPerson: 'Farhan Kabir',
    phone: '+880 1912-640192',
    email: 'wholesale@goldenoven.example',
    notes: 'Daily morning cake, brownie & sandwich drop-off.',
    balancePayable: 0,
  },
];

export const STARTER_OFFERS: Omit<DiscountOffer, 'id' | 'ownerUid'>[] = [
  {
    name: 'Morning Coffee 10% Off',
    discountType: 'percent',
    value: 10,
    categoryScope: 'Coffee',
    active: true,
  },
  {
    name: 'Sundae Hour ৳30 Off',
    discountType: 'fixed',
    value: 30,
    categoryScope: 'Sundae Series',
    active: true,
  },
  {
    name: 'Bakery Combo 15% Off',
    discountType: 'percent',
    value: 15,
    categoryScope: 'Bakery',
    active: true,
  },
];

export const STARTER_COUPONS: Omit<Coupon, 'id' | 'ownerUid'>[] = [
  {
    code: 'FROST15',
    discountType: 'percent',
    value: 15,
    minOrder: 300,
    expiryDate: '2027-12-31',
    maxUses: 200,
    usedCount: 0,
    active: true,
  },
  {
    code: 'WELCOME50',
    discountType: 'fixed',
    value: 50,
    minOrder: 250,
    expiryDate: '2027-12-31',
    maxUses: 100,
    usedCount: 0,
    active: true,
  },
];

export const STARTER_INVENTORY_ITEMS: Array<{
  name: string;
  category: string;
  unit: string;
  currentQty: number;
  minLevel: number;
  notes: string;
}> = [
  { name: 'Roasted Coffee Beans', category: 'Coffee & Tea', unit: 'kg', currentQty: 5, minLevel: 2, notes: 'Espresso & latte house blend' },
  { name: 'Tea Bags (Earl Grey / Green / Hibiscus)', category: 'Coffee & Tea', unit: 'box', currentQty: 6, minLevel: 2, notes: 'Assorted hot tea boxes' },
  { name: 'Hot Coffee Cups (8oz / 12oz)', category: 'Cups & Packaging', unit: 'pcs', currentQty: 250, minLevel: 80, notes: 'Paper cups with sleeves' },
  { name: 'Cold Drink & Boba Cups (16oz)', category: 'Cups & Packaging', unit: 'pcs', currentQty: 300, minLevel: 100, notes: 'Clear plastic cups with dome lids' },
  { name: 'Boba Straws & Regular Straws', category: 'Cups & Packaging', unit: 'pack', currentQty: 12, minLevel: 4, notes: 'Wide & standard packs' },
  { name: 'Vanilla Syrup', category: 'Syrups & Jams', unit: 'bottle', currentQty: 4, minLevel: 2, notes: '750ml flavoured syrup bottles' },
  { name: 'Caramel Syrup', category: 'Syrups & Jams', unit: 'bottle', currentQty: 4, minLevel: 2, notes: '750ml salted & classic caramel' },
  { name: 'Brown Sugar Syrup', category: 'Syrups & Jams', unit: 'bottle', currentQty: 5, minLevel: 2, notes: 'For boba milk & sundae' },
  { name: 'Mango Fruit Jam / Puree', category: 'Syrups & Jams', unit: 'jar', currentQty: 4, minLevel: 2, notes: 'Sundae & iced tea base' },
  { name: 'Strawberry Fruit Jam / Puree', category: 'Syrups & Jams', unit: 'jar', currentQty: 4, minLevel: 2, notes: 'Sundae, boba & mocktail base' },
  { name: 'Blueberry Fruit Jam / Puree', category: 'Syrups & Jams', unit: 'jar', currentQty: 3, minLevel: 2, notes: 'Sundae & fizzy drink base' },
  { name: 'Fresh / UHT Milk', category: 'Dairy & Mix', unit: 'litre', currentQty: 24, minLevel: 8, notes: 'Daily milk stock' },
  { name: 'Softy Ice Cream Mix', category: 'Dairy & Mix', unit: 'pack', currentQty: 10, minLevel: 4, notes: 'Vanilla & chocolate softy packs' },
  { name: 'Tapioca Boba Pearls', category: 'Toppings & Boba', unit: 'pack', currentQty: 8, minLevel: 3, notes: '1kg black pearl packs' },
  { name: 'Popping Boba (Blueberry)', category: 'Toppings & Boba', unit: 'jar', currentQty: 4, minLevel: 2, notes: 'Topping tubs' },
];

