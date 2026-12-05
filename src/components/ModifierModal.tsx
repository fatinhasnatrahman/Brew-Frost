import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  calculateModifierDelta,
  DEFAULT_MODIFIERS,
  formatMoney,
  roundMoney,
  summarizeModifiers,
} from '../lib/utils';
import { DrinkModifiers, Product } from '../types/pos';

interface Props {
  product: Product;
  currency: string;
  initialModifiers?: DrinkModifiers;
  onCancel: () => void;
  onConfirm: (modifiers: DrinkModifiers, delta: number, summary: string) => void;
}

const SIZES: DrinkModifiers['size'][] = ['Regular', 'Large'];
const MILKS: DrinkModifiers['milk'][] = ['Whole Milk', 'Oat Milk', 'Almond Milk', 'None'];
const SHOTS: DrinkModifiers['shots'][] = [
  'Standard',
  '+1 Espresso Shot',
  '+2 Espresso Shots',
  'Decaf',
];
const SYRUPS: DrinkModifiers['syrup'][] = [
  'None',
  'Vanilla',
  'Salted Caramel',
  'Hazelnut',
  'Brown Sugar Boba',
  'Blueberry Popping Boba',
];
const TEMPS: DrinkModifiers['temp'][] = ['Hot', 'Iced', 'Light Ice', 'Extra Ice'];

export function ModifierModal({
  product,
  currency,
  initialModifiers,
  onCancel,
  onConfirm,
}: Props) {
  const isColdDefault =
    product.category === 'Fruit Iced Tea' ||
    product.category === 'Fizzy Mocktails' ||
    product.category === 'Double Fizz' ||
    product.category === 'Boba Milk Series' ||
    product.name.toLowerCase().includes('iced');

  const [mods, setMods] = useState<DrinkModifiers>(
    initialModifiers || {
      ...DEFAULT_MODIFIERS,
      temp: isColdDefault ? 'Iced' : 'Hot',
    },
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const delta = calculateModifierDelta(mods, product);
  const finalPrice = roundMoney(Math.max(0, product.sellingPrice + delta));

  return (
    <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DCEAE0] bg-[#F6FAF7]">
          <div>
            <h3 className="text-sm font-bold text-[#14221B]">{product.name}</h3>
            <p className="text-[11px] text-[#5C7266]">
              {product.category} · Base {formatMoney(product.sellingPrice, currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white hover:bg-[#ECFDF5] flex items-center justify-center text-[#2E4237] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
          {/* Size */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#2E4237]">
              Cup Size{' '}
              {product.variantType === 'regular_large' && (
                <span className="text-[#5C7266] font-mono">
                  (R {formatMoney(product.sellingPrice, currency)} / L{' '}
                  {formatMoney(product.secondaryPrice ?? product.sellingPrice + 20, currency)})
                </span>
              )}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SIZES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setMods((m) => ({ ...m, size: s }))}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    mods.size === s
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:bg-[#F6FAF7]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Temp / Ice */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#2E4237]">
              Temperature &amp; Ice
              {product.variantType === 'hot_iced' && (
                <span className="text-[#5C7266] font-mono ml-1">
                  (Hot {formatMoney(product.sellingPrice, currency)} / Iced{' '}
                  {formatMoney(product.secondaryPrice ?? product.sellingPrice, currency)})
                </span>
              )}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {TEMPS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMods((m) => ({ ...m, temp: t }))}
                  className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    mods.temp === t
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:bg-[#F6FAF7]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Milk */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#2E4237]">
              Milk Choice (Oat / Almond +{formatMoney(40, currency)})
            </label>
            <div className="grid grid-cols-4 gap-2">
              {MILKS.map((mk) => (
                <button
                  key={mk}
                  type="button"
                  onClick={() => setMods((m) => ({ ...m, milk: mk }))}
                  className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    mods.milk === mk
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:bg-[#F6FAF7]'
                  }`}
                >
                  {mk}
                </button>
              ))}
            </div>
          </div>

          {/* Shots */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#2E4237]">
              Espresso Shots (+1 Shot {formatMoney(60, currency)} · +2 Shots{' '}
              {formatMoney(100, currency)})
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SHOTS.map((sh) => (
                <button
                  key={sh}
                  type="button"
                  onClick={() => setMods((m) => ({ ...m, shots: sh }))}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    mods.shots === sh
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:bg-[#F6FAF7]'
                  }`}
                >
                  {sh}
                </button>
              ))}
            </div>
          </div>

          {/* Syrup & Boba Add-Ons */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#2E4237]">
              Syrup / Boba Add-On (Syrup / Brown Sugar Boba +{formatMoney(30, currency)} · Popping
              Boba +{formatMoney(50, currency)})
            </label>
            <div className="grid grid-cols-3 gap-2">
              {SYRUPS.map((sy) => (
                <button
                  key={sy}
                  type="button"
                  onClick={() => setMods((m) => ({ ...m, syrup: sy }))}
                  className={`py-2 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                    mods.syrup === sy
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#2E4237] hover:bg-[#F6FAF7]'
                  }`}
                >
                  {sy}
                </button>
              ))}
            </div>
          </div>

          {/* Note */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#2E4237]">Order Note</label>
            <input
              type="text"
              maxLength={80}
              placeholder="e.g., Less sweet, extra hot, no whipped cream…"
              value={mods.note}
              onChange={(e) => setMods((m) => ({ ...m, note: e.target.value }))}
              className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#DCEAE0] bg-[#F6FAF7] flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] text-[#5C7266]">Item Total</p>
            <p className="text-base font-mono font-bold tabular-nums text-[#14221B]">
              {formatMoney(finalPrice, currency)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-medium text-[#2E4237] bg-white border border-[#DCEAE0] hover:bg-[#ECFDF5] rounded-lg cursor-pointer"
            >
              Cancel (Esc)
            </button>
            <button
              type="button"
              onClick={() => onConfirm(mods, delta, summarizeModifiers(mods))}
              className="px-5 py-2 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg transition-colors cursor-pointer"
            >
              Add to Bill
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
