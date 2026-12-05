import React, { useMemo, useState } from 'react';
import { Download, Plus, Printer, Trash2, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { downloadCsv, formatMoney, getTodayDateKey, roundMoney } from '../lib/utils';
import { PurchaseLineItem } from '../types/pos';

export function PurchasesView() {
  const {
    purchases,
    suppliers,
    products,
    settings,
    createPurchase,
    saveSupplier,
    showToast,
  } = usePos();
  const currency = settings?.currency || '৳';

  const [dateFilter, setDateFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [showSupplierModal, setShowSupplierModal] = useState(false);

  // New purchase form state
  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayDateKey());
  const [lines, setLines] = useState<PurchaseLineItem[]>([]);
  const [selectedProdId, setSelectedProdId] = useState('');
  const [addQty, setAddQty] = useState('20');
  const [addCost, setAddCost] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_card' | 'credit'>(
    'bank_card',
  );
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // New supplier state
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supNotes, setSupNotes] = useState('');

  const filteredPurchases = useMemo(() => {
    return purchases.filter((p) => {
      if (dateFilter && p.dateKey !== dateFilter) return false;
      if (supplierFilter !== 'all' && p.supplierId !== supplierFilter) return false;
      return true;
    });
  }, [purchases, dateFilter, supplierFilter]);

  const totals = useMemo(() => {
    const total = filteredPurchases.reduce((s, p) => s + p.totalAmount, 0);
    const paid = filteredPurchases.reduce((s, p) => s + p.paidAmount, 0);
    const due = filteredPurchases.reduce((s, p) => s + p.dueAmount, 0);
    return {
      total: roundMoney(total),
      paid: roundMoney(paid),
      due: roundMoney(due),
    };
  }, [filteredPurchases]);

  const draftTotal = useMemo(
    () => roundMoney(lines.reduce((s, l) => s + l.lineTotal, 0)),
    [lines],
  );

  const handleAddLine = () => {
    const prod = products.find((p) => p.id === selectedProdId);
    if (!prod) return;
    const qty = Math.max(1, parseFloat(addQty) || 1);
    const unitCost = Math.max(0, parseFloat(addCost) || prod.costPrice);
    setLines((prev) => [
      ...prev,
      {
        productId: prod.id,
        sku: prod.sku,
        name: prod.name,
        qty,
        unitCost: roundMoney(unitCost),
        lineTotal: roundMoney(qty * unitCost),
      },
    ]);
    setSelectedProdId('');
    setAddQty('20');
    setAddCost('');
  };

  const handleSubmitPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup) {
      showToast('Select a supplier first.', 'error');
      return;
    }
    if (lines.length === 0) {
      showToast('Add at least one product line to record a purchase.', 'error');
      return;
    }
    const effectivePaid =
      paymentMethod === 'credit'
        ? Math.min(draftTotal, Math.max(0, parseFloat(paidAmount) || 0))
        : draftTotal;

    setSubmitting(true);
    try {
      await createPurchase({
        supplier: sup,
        dateKey: purchaseDate,
        items: lines,
        paidAmount: effectivePaid,
        paymentMethod,
        notes,
      });
      setShowPurchaseModal(false);
      setLines([]);
      setNotes('');
      setPaidAmount('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    await saveSupplier({
      name: supName,
      contactPerson: supContact,
      phone: supPhone,
      email: supEmail,
      notes: supNotes,
    });
    setSupName('');
    setSupContact('');
    setSupPhone('');
    setSupEmail('');
    setSupNotes('');
    setShowSupplierModal(false);
  };

  const handleExportCsv = () => {
    downloadCsv(
      `brew-and-frost-purchase-report-${dateFilter || 'all'}.csv`,
      ['Purchase #', 'Date', 'Supplier', 'Items', 'Payment', 'Total', 'Paid', 'Due'],
      filteredPurchases.map((p) => [
        p.purchaseNumber,
        p.dateKey,
        p.supplierName,
        p.items.map((i) => `${i.qty}x ${i.name}`).join('; '),
        p.paymentMethod,
        p.totalAmount.toFixed(2),
        p.paidAmount.toFixed(2),
        p.dueAmount.toFixed(2),
      ]),
    );
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-[#14221B]">Product Purchase Report</h2>
          <p className="text-xs text-[#5C7266] mt-0.5">
            Record supplier deliveries to replenish product stock and update Supplier Ledgers automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSupplierModal(true)}
            className="h-9 px-3.5 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-medium text-[#2E4237] cursor-pointer"
          >
            + Add Supplier
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3.5 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-medium text-[#2E4237] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3.5 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-medium text-[#2E4237] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => {
              setSupplierId(suppliers[0]?.id || '');
              setShowPurchaseModal(true);
            }}
            className="h-9 px-4 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] font-bold text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Record Purchase
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Total Purchases</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-[#14221B] mt-1">
            {formatMoney(totals.total, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Paid to Suppliers</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-emerald-700 mt-1">
            {formatMoney(totals.paid, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Outstanding Payable</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-amber-700 mt-1">
            {formatMoney(totals.due, currency)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 no-print">
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="h-9 px-3 text-xs font-mono bg-white border border-[#DCEAE0] rounded-xl"
        />
        <select
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
          className="h-9 px-3 text-xs bg-white border border-[#DCEAE0] rounded-xl"
        >
          <option value="all">All Suppliers</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {(dateFilter || supplierFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setSupplierFilter('all');
            }}
            className="text-xs text-[#15803D] hover:underline cursor-pointer"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Purchase Report Table */}
      <div className="bg-white border border-[#DCEAE0] rounded-2xl overflow-hidden print-a4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                <th className="py-3 px-4 font-medium">Purchase #</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Supplier</th>
                <th className="py-3 px-4 font-medium">Products Received</th>
                <th className="py-3 px-4 font-medium">Method</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Paid</th>
                <th className="py-3 px-4 font-medium text-right">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF5F0]">
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#6B7E74]">
                    No purchase bills recorded yet. Click Record Purchase to restock inventory.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((po) => (
                  <tr key={po.id} className="hover:bg-[#F6FAF7]">
                    <td className="py-3 px-4 font-mono font-semibold text-[#14221B]">
                      {po.purchaseNumber}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5C7266]">
                      {po.dateKey}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#14221B]">
                      {po.supplierName}
                    </td>
                    <td className="py-3 px-4 text-[#475A50]">
                      {po.items
                        .map((i) => `${i.qty}× ${i.name} (${formatMoney(i.unitCost, currency)})`)
                        .join(', ')}
                    </td>
                    <td className="py-3 px-4 capitalize text-[#475A50]">
                      {po.paymentMethod.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#14221B]">
                      {formatMoney(po.totalAmount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatMoney(po.paidAmount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                      {formatMoney(po.dueAmount, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Purchase Modal */}
      {showPurchaseModal && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitPurchase}
            className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0]">
              <h3 className="text-base font-semibold text-[#14221B]">
                Record Supplier Stock Purchase
              </h3>
              <button
                type="button"
                onClick={() => setShowPurchaseModal(false)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Supplier
                  </label>
                  <select
                    required
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  >
                    <option value="">Select Supplier…</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Purchase Date
                  </label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  />
                </div>
              </div>

              {/* Add Product Line */}
              <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] space-y-2.5">
                <p className="text-xs font-semibold text-[#2E4237]">Add Received Items</p>
                <div className="grid grid-cols-12 gap-2">
                  <select
                    value={selectedProdId}
                    onChange={(e) => {
                      setSelectedProdId(e.target.value);
                      const prod = products.find((p) => p.id === e.target.value);
                      if (prod) setAddCost(String(prod.costPrice));
                    }}
                    className="col-span-6 h-9 px-2.5 text-xs bg-white border border-[#DCEAE0] rounded-lg"
                  >
                    <option value="">Select product…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={addQty}
                    onChange={(e) => setAddQty(e.target.value)}
                    className="col-span-2 h-9 px-2 text-xs font-mono bg-white border border-[#DCEAE0] rounded-lg"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Unit Cost"
                    value={addCost}
                    onChange={(e) => setAddCost(e.target.value)}
                    className="col-span-2 h-9 px-2 text-xs font-mono bg-white border border-[#DCEAE0] rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="col-span-2 h-9 rounded-lg bg-[#DCFCE7] text-[#14532D] font-semibold text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              {lines.length > 0 && (
                <div className="border border-[#DCEAE0] rounded-xl divide-y divide-[#EEF5F0]">
                  {lines.map((l, idx) => (
                    <div
                      key={`${l.productId}_${idx}`}
                      className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#14221B]">{l.name}</p>
                        <p className="text-[11px] font-mono text-[#5C7266]">
                          {l.qty} × {formatMoney(l.unitCost, currency)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMoney(l.lineTotal, currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#6B7E74] hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Payment Type
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as 'cash' | 'bank_card' | 'credit')
                    }
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  >
                    <option value="bank_card">Paid in Full (Bank / Card)</option>
                    <option value="cash">Paid in Full (Cash)</option>
                    <option value="credit">Credit / Partial Payment (Supplier Ledger)</option>
                  </select>
                </div>
                {paymentMethod === 'credit' && (
                  <div>
                    <label className="block text-xs font-medium text-[#475A50] mb-1">
                      Amount Paid Now ({currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={draftTotal}
                      placeholder="0.00"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475A50] mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="Delivery invoice reference or notes…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex items-center justify-between">
              <div>
                <p className="text-xs text-[#5C7266]">Purchase Total</p>
                <p className="text-lg font-mono font-bold tabular-nums text-[#14221B]">
                  {formatMoney(draftTotal, currency)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPurchaseModal(false)}
                  className="px-4 py-2 text-xs font-medium text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || lines.length === 0}
                  className="px-5 py-2 text-xs font-semibold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] font-bold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Saving…' : 'Save Purchase & Update Stock'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add Supplier Modal */}
      {showSupplierModal && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSupplier}
            className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0]">
              <h3 className="text-base font-semibold text-[#14221B]">Add Supplier</h3>
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <input
                type="text"
                required
                placeholder="Supplier company name"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
              />
              <input
                type="text"
                placeholder="Contact person"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Phone"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
              <input
                type="text"
                placeholder="Notes (beans, dairy, pastries…)"
                value={supNotes}
                onChange={(e) => setSupNotes(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
              />
            </div>
            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="px-4 py-2 text-xs text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer"
              >
                Save Supplier
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
