import {
  DrinkModifiers,
  ModifierIngredientMap,
  Product,
} from '../types/pos';

export interface ModifierIngredientOption {
  key: string;
  label: string;
  group: 'Milk' | 'Espresso' | 'Syrup & Boba' | 'Size';
}

export const MODIFIER_INGREDIENT_OPTIONS: ModifierIngredientOption[] = [
  { key: 'milk:Oat Milk', label: 'Oat Milk', group: 'Milk' },
  { key: 'milk:Almond Milk', label: 'Almond Milk', group: 'Milk' },
  { key: 'shots:+1 Espresso Shot', label: '+1 Espresso Shot', group: 'Espresso' },
  { key: 'shots:+2 Espresso Shots', label: '+2 Espresso Shots', group: 'Espresso' },
  { key: 'syrup:Vanilla', label: 'Vanilla Syrup', group: 'Syrup & Boba' },
  { key: 'syrup:Salted Caramel', label: 'Salted Caramel Syrup', group: 'Syrup & Boba' },
  { key: 'syrup:Hazelnut', label: 'Hazelnut Syrup', group: 'Syrup & Boba' },
  { key: 'syrup:Brown Sugar Boba', label: 'Brown Sugar Boba', group: 'Syrup & Boba' },
  { key: 'syrup:Blueberry Popping Boba', label: 'Blueberry Popping Boba', group: 'Syrup & Boba' },
  { key: 'size:Large', label: 'Large Size Extra', group: 'Size' },
];

export function roundQty(val: number): number {
  return Math.round((val + Number.EPSILON) * 10000) / 10000;
}

export interface RecipeOrderLine {
  productId: string;
  qty: number;
  modifiers?: DrinkModifiers;
}

/**
 * Computes aggregated raw-material quantities required across all lines in an order or return.
 * Sums each product's optional `recipe` plus any configured `modifierIngredientMap` entries.
 */
export function computeOrderIngredientUsage(
  lines: RecipeOrderLine[],
  products: Pick<Product, 'id' | 'recipe'>[],
  modifierMap?: ModifierIngredientMap,
): Map<string, number> {
  const usage = new Map<string, number>();
  const productById = new Map(products.map((p) => [p.id, p]));

  const addUsage = (inventoryItemId: string, qty: number) => {
    if (!inventoryItemId || !Number.isFinite(qty) || qty <= 0) return;
    const next = roundQty((usage.get(inventoryItemId) || 0) + qty);
    if (next > 0) {
      usage.set(inventoryItemId, next);
    }
  };

  for (const line of lines) {
    const lineQty = Number(line.qty || 0);
    if (lineQty <= 0) continue;

    const prod = productById.get(line.productId);
    if (prod && Array.isArray(prod.recipe)) {
      for (const ing of prod.recipe) {
        if (ing && ing.inventoryItemId && Number(ing.qtyPerUnit) > 0) {
          addUsage(ing.inventoryItemId, Number(ing.qtyPerUnit) * lineQty);
        }
      }
    }

    if (modifierMap && line.modifiers) {
      const m = line.modifiers;
      const candidateKeys: string[] = [];
      if (m.milk && m.milk !== 'Whole Milk' && m.milk !== 'None') {
        candidateKeys.push(`milk:${m.milk}`);
      }
      if (m.shots && m.shots !== 'Standard' && m.shots !== 'Decaf') {
        candidateKeys.push(`shots:${m.shots}`);
      }
      if (m.syrup && m.syrup !== 'None') {
        candidateKeys.push(`syrup:${m.syrup}`);
      }
      if (m.size === 'Large') {
        candidateKeys.push('size:Large');
      }
      for (const k of candidateKeys) {
        const rule = modifierMap[k];
        if (rule && rule.inventoryItemId && Number(rule.qty) > 0) {
          addUsage(rule.inventoryItemId, Number(rule.qty) * lineQty);
        }
      }
    }
  }

  return usage;
}
