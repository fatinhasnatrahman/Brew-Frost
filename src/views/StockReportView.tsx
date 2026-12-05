import React, { useMemo, useState } from 'react';
import { Download, Printer, Search } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { downloadCsv, formatMoney, getTodayDateKey, roundMoney } from '../lib/utils';

export function StockReportView() {
  const { products, settings, adjustProductStock } = usePos();
  const currency = settings?.currency || '৳';

  const [statusFilter, setStatusFilter] = useState<'all' | 'low' | 'out'>('all');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');

  const summary = useMemo(() => {
    let lowCount = 0;
    let outCount = 0;
    let costValue = 0;
    let retailValue = 0;
    products.forEach((p) => {
      if (p.stockQty <= 0) outCount += 1;
      else if (p.stockQty <= p.parLevel) lowCount += 1;
      costValue += p.stockQty * p.costPrice;
      retailValue += p.stockQty * p.sellingPrice;
    });
    return {
      totalSkus: products.length,
      lowCount,
      outCount,
      costValue: roundMoney(costValue),
      retailValue: roundMoney(retailValue),
    };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === 'out' && p.stockQty > 0) return false;
      if (statusFilter === 'low' && (p.stockQty <= 0 || p.stockQty > p.parLevel))
        return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, statusFilter, search]);

  const handleExportCsv = () => {
    downloadCsv(
      `brew-and-frost-stock-report-${getTodayDateKey()}.csv`,
      [
        'SKU',
        'Product',
        'Category',
        'Stock Qty',
        'Unit',
        'Par Level',
        'Status',
        'Unit Cost',
        'Stock Cost Value',
        'Retail Value',
      ],
      filtered.map((p) => [
        p.sku,
        p.name,
        p.category,
        p.stockQty,
        p.unit,
        p.parLevel,
        p.stockQty <= 0 ? 'Out of Stock' : p.stockQty <= p.parLevel ? 'Low Stock' : 'In Stock',
        p.costPrice.toFixed(2),
        roundMoney(p.stockQty * p.costPrice).toFixed(2),
        roundMoney(p.stockQty * p.sellingPrice).toFixed(2),
      ]),
    );
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-[#14221B]">Product Stock Report</h2>
          <p className="text-xs text-[#5C7266] mt-0.5">
            Live inventory levels, par-level alerts, and stock valuation synced with every sale and purchase.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3.5 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-medium text-[#2E4237] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3.5 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] font-bold text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Tracked Products</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-[#14221B] mt-1">
            {summary.totalSkus}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Low / Out Alerts</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-amber-700 mt-1">
            {summary.lowCount} <span className="text-sm text-red-700">/ {summary.outCount} out</span>
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Inventory Cost Value</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-[#14221B] mt-1">
            {formatMoney(summary.costValue, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Projected Retail Value</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-[#15803D] mt-1">
            {formatMoney(summary.retailValue, currency)}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#6B7E74] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter stock by SKU, name, or category…"
            className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-xl">
          {(
            [
              { id: 'all', label: `All (${products.length})` },
              { id: 'low', label: `Low Stock (${summary.lowCount})` },
              { id: 'out', label: `Out of Stock (${summary.outCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#DCFCE7] text-[#14532D] font-semibold'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Report Table */}
      <div className="bg-white border border-[#DCEAE0] rounded-2xl overflow-hidden print-a4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                <th className="py-3 px-4 font-medium">SKU</th>
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium text-right">Current Stock</th>
                <th className="py-3 px-4 font-medium text-right">Par Level</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Cost Value</th>
                <th className="py-3 px-4 font-medium text-right">Retail Value</th>
                <th className="py-3 px-4 font-medium text-right no-print">Adjust</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF5F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#6B7E74]">
                    No stock records match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const statusLabel =
                    p.stockQty <= 0
                      ? 'Out of Stock'
                      : p.stockQty <= p.parLevel
                        ? 'Low Stock'
                        : 'In Stock';
                  const statusClass =
                    p.stockQty <= 0
                      ? 'text-red-700 font-semibold'
                      : p.stockQty <= p.parLevel
                        ? 'text-amber-700 font-semibold'
                        : 'text-emerald-700 font-medium';

                  return (
                    <tr key={p.id} className="hover:bg-[#F6FAF7]">
                      <td className="py-3 px-4 font-mono text-[#5C7266]">{p.sku}</td>
                      <td className="py-3 px-4 font-semibold text-[#14221B]">{p.name}</td>
                      <td className="py-3 px-4 text-[#475A50]">{p.category}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[#14221B]">
                        {p.stockQty} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5C7266]">
                        {p.parLevel} {p.unit}
                      </td>
                      <td className={`py-3 px-4 ${statusClass}`}>{statusLabel}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#2E4237]">
                        {formatMoney(p.stockQty * p.costPrice, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#14221B]">
                        {formatMoney(p.stockQty * p.sellingPrice, currency)}
                      </td>
                      <td className="py-3 px-4 text-right no-print">
                        {editingId === p.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              value={editQty}
                              onChange={(e) => setEditQty(e.target.value)}
                              className="w-16 h-7 px-2 text-xs font-mono bg-white border border-[#22C55E] rounded"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await adjustProductStock(p.id, parseFloat(editQty) || 0);
                                setEditingId(null);
                              }}
                              className="px-2 h-7 text-[11px] font-semibold bg-[#DCFCE7] text-[#14532D] font-semibold rounded cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(p.id);
                              setEditQty(String(p.stockQty));
                            }}
                            className="text-xs font-medium text-[#15803D] hover:underline cursor-pointer"
                          >
                            Adjust
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
