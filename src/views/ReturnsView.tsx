import React, { useMemo, useState } from 'react';
import { Ban, Lock, Printer, ReceiptText, RotateCcw, Search } from 'lucide-react';
import { BillPrintModal } from '../components/BillPrintModal';
import { VoidOrderModal } from '../components/VoidOrderModal';
import { usePos } from '../context/PosContext';
import { formatMoney, getTodayDateKey, roundMoney } from '../lib/utils';
import { Invoice, ReturnLineItem } from '../types/pos';

function formatPaymentLabel(method: string): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'bkash':
      return 'bKash';
    case 'nagad':
      return 'Nagad';
    case 'card':
      return 'Card';
    case 'qr':
      return 'bKash / QR';
    case 'credit':
      return 'Due';
    case 'ledger_credit':
      return 'Ledger Credit';
    case 'split':
      return 'Split';
    default:
      return method;
  }
}

function formatToken(tokenNumber?: number): string | null {
  if (typeof tokenNumber === 'number' && tokenNumber > 0) {
    return `#${String(tokenNumber).padStart(2, '0')}`;
  }
  return null;
}

export function ReturnsView() {
  const { invoices, returns, settings, activeStaff, processProductReturn, showToast } = usePos();
  const currency = settings?.currency || '৳';
  const isAdmin = activeStaff?.role === 'admin';
  const todayKey = getTodayDateKey();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'voided'>('all');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [restockFlags, setRestockFlags] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState('Customer requested return');
  const [refundMethod, setRefundMethod] = useState<
    'cash' | 'bkash' | 'nagad' | 'card' | 'ledger_credit'
  >('cash');
  const [submitting, setSubmitting] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);

  // Cashier simple mode: ONLY today's orders (no historical reports or sales totals)
  const todayCashierInvoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices
      .filter((inv) => inv.dateKey === todayKey)
      .filter((inv) => {
        if (!q) return true;
        const tok = formatToken(inv.tokenNumber)?.toLowerCase() || '';
        return (
          tok.includes(q) ||
          String(inv.tokenNumber || '').includes(q) ||
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.items.some((it) => it.name.toLowerCase().includes(q))
        );
      });
  }, [invoices, todayKey, query]);

  const voidedInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'voided'),
    [invoices],
  );

  const searchableInvoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter === 'active' && inv.status === 'voided') return false;
      if (statusFilter === 'voided' && inv.status !== 'voided') return false;
      if (!q) return true;
      const tok = formatToken(inv.tokenNumber)?.toLowerCase() || '';
      return (
        tok.includes(q) ||
        String(inv.tokenNumber || '').includes(q) ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerSerial.toLowerCase().includes(q)
      );
    });
  }, [invoices, query, statusFilter]);

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) || null,
    [invoices, selectedInvoiceId],
  );

  const selectInvoice = (inv: Invoice) => {
    setSelectedInvoiceId(inv.id);
    const initQty: Record<string, number> = {};
    const initRestock: Record<string, boolean> = {};
    inv.items.forEach((it) => {
      initQty[it.lineId] = 0;
      initRestock[it.lineId] = it.category === 'Bakery' || it.category === 'Water';
    });
    setReturnQtys(initQty);
    setRestockFlags(initRestock);
  };

  const pendingReturnItems: ReturnLineItem[] = useMemo(() => {
    if (!selectedInvoice || selectedInvoice.status === 'voided') return [];
    const netFactor =
      selectedInvoice.discountTotal > 0 && selectedInvoice.subtotal > 0
        ? Math.max(0, (selectedInvoice.subtotal - selectedInvoice.discountTotal) / selectedInvoice.subtotal)
        : 1;
    return selectedInvoice.items
      .filter((it) => (returnQtys[it.lineId] || 0) > 0)
      .map((it) => {
        const qtyReturned = returnQtys[it.lineId] || 0;
        return {
          lineId: it.lineId,
          productId: it.productId,
          sku: it.sku,
          name: it.name,
          category: it.category,
          qtyReturned,
          unitPrice: it.unitPrice,
          refundAmount: roundMoney(qtyReturned * it.unitPrice * netFactor),
          restocked: Boolean(restockFlags[it.lineId]),
        };
      });
  }, [selectedInvoice, returnQtys, restockFlags]);

  const totalRefundPreview = useMemo(
    () => roundMoney(pendingReturnItems.reduce((s, r) => s + r.refundAmount, 0)),
    [pendingReturnItems],
  );

  const handleProcessReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || selectedInvoice.status === 'voided' || pendingReturnItems.length === 0) {
      showToast('Select at least one item quantity to return.', 'error');
      return;
    }
    if (refundMethod === 'ledger_credit' && !selectedInvoice.customerId) {
      showToast('Walk-in invoices cannot use Customer Ledger Credit; choose Cash or Card.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await processProductReturn({
        invoice: selectedInvoice,
        items: pendingReturnItems,
        reason,
        refundMethod,
      });
      setSelectedInvoiceId('');
      setReturnQtys({});
    } catch {
      // Toast error is already shown by processProductReturn
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // CASHIER ULTRA-SIMPLE VIEW: Today's Orders (Print Bill & Void w/ Admin Pwd)
  // =========================================================================
  if (!isAdmin) {
    return (
      <div className="p-5 sm:p-6 max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#14221B]">Today&apos;s Orders</h2>
            <p className="text-sm text-[#5C7266] mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Print any receipt again, or void a wrong order (Admin password required).
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#6B7E74] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search token #01 or item…"
              className="w-full h-11 pl-10 pr-3.5 text-sm bg-white border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E]"
            />
          </div>
        </div>

        {todayCashierInvoices.length === 0 ? (
          <div className="bg-white border border-[#DCEAE0] rounded-2xl p-12 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] text-[#16A34A] flex items-center justify-center mx-auto">
              <ReceiptText className="w-6 h-6" />
            </div>
            <p className="text-base font-bold text-[#14221B]">No orders today yet</p>
            <p className="text-sm text-[#5C7266]">
              Completed bills from today will appear here so you can reprint or void them.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {todayCashierInvoices.map((inv) => {
              const isVoided = inv.status === 'voided';
              const tok = formatToken(inv.tokenNumber);
              return (
                <div
                  key={inv.id}
                  className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-3.5 ${
                    isVoided ? 'border-red-200 bg-red-50/35' : 'border-[#DCEAE0]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-12 h-12 rounded-xl flex items-center justify-center font-display font-extrabold text-lg tabular-nums shrink-0 ${
                          isVoided
                            ? 'bg-red-100 text-red-700'
                            : 'bg-[#DCFCE7] text-[#14532D]'
                        }`}
                      >
                        {tok || 'Bill'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#14221B] tabular-nums">
                            {inv.timeText}
                          </span>
                          <span className="text-xs text-[#5C7266]">
                            · {inv.serviceType === 'dine-in' ? 'Dine In' : 'Take Away'}
                          </span>
                        </div>
                        <p className="text-xs text-[#5C7266] tabular-nums mt-0.5 truncate">
                          {inv.invoiceNumber} · {formatPaymentLabel(inv.paymentMethod)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`text-lg font-extrabold tabular-nums ${
                          isVoided ? 'line-through text-red-600' : 'text-[#14221B]'
                        }`}
                      >
                        {formatMoney(inv.grandTotal, currency)}
                      </p>
                      {isVoided && (
                        <p className="text-[11px] font-bold uppercase text-red-700">Voided</p>
                      )}
                    </div>
                  </div>

                  {/* Items list */}
                  <div className="bg-[#F6FAF7] border border-[#E5F0E8] rounded-xl px-3.5 py-2.5 space-y-1">
                    {inv.items.map((item) => (
                      <div
                        key={item.lineId}
                        className="flex items-center justify-between gap-2 text-xs text-[#2E4237]"
                      >
                        <span className="truncate font-medium">
                          {item.qty}× {item.name}
                        </span>
                        <span className="tabular-nums text-[#5C7266] shrink-0">
                          {formatMoney(item.unitPrice * item.qty, currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {isVoided && (
                    <p className="text-xs text-red-700">
                      Voided: <strong>{inv.voidReason || 'Order cancelled'}</strong> · Approved by{' '}
                      <strong>{inv.voidAuthorizedBy || 'Admin'}</strong>
                    </p>
                  )}

                  {/* Big Clear Actions */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreviewInvoice(inv)}
                      className="h-11 rounded-xl bg-[#ECFDF5] hover:bg-[#DCFCE7] border border-[#86EFAC] text-[#14532D] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Printer className="w-4 h-4 text-[#16A34A]" />
                      Print Bill
                    </button>

                    {!isVoided ? (
                      <button
                        type="button"
                        onClick={() => setVoidTarget(inv)}
                        className="h-11 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Ban className="w-4 h-4" />
                        Void Order
                      </button>
                    ) : (
                      <div className="h-11 rounded-xl bg-white border border-red-200 text-red-600 text-xs font-semibold flex items-center justify-center">
                        Already Voided
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {previewInvoice && (
          <BillPrintModal
            invoice={previewInvoice}
            settings={settings}
            isReprint
            onClose={() => setPreviewInvoice(null)}
          />
        )}

        {voidTarget && (
          <VoidOrderModal
            invoice={voidTarget}
            onClose={() => setVoidTarget(null)}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // ADMIN FULL VIEW: Returns, Void Orders & Audit Logs
  // =========================================================================
  return (
    <div className="p-5 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#14221B]">Returns &amp; Void Orders</h2>
          <p className="text-xs text-[#5C7266] mt-0.5">
            Process partial/full product returns or void orders completely.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-lg">
          {(
            [
              { id: 'all', label: `All (${invoices.length})` },
              { id: 'active', label: `Active (${invoices.length - voidedInvoices.length})` },
              { id: 'voided', label: `Voided (${voidedInvoices.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#DCFCE7] text-[#14532D]'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Invoice Finder */}
        <div className="lg:col-span-5 bg-white border border-[#DCEAE0] rounded-xl p-4 space-y-3.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B7E74] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search token (#01), invoice #, or guest…"
              className="w-full h-9 pl-9 pr-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
            />
          </div>

          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {searchableInvoices.length === 0 ? (
              <p className="text-xs text-[#6B7E74] text-center py-8">
                No matching invoices found.
              </p>
            ) : (
              searchableInvoices.map((inv) => {
                const active = inv.id === selectedInvoiceId;
                const isVoided = inv.status === 'voided';
                const tok = formatToken(inv.tokenNumber);
                return (
                  <div
                    key={inv.id}
                    className={`p-3 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#ECFDF5] border-[#22C55E]'
                        : isVoided
                          ? 'bg-red-50/40 border-red-200'
                          : 'bg-white border-[#DCEAE0] hover:border-[#86EFAC]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => selectInvoice(inv)}
                        className="text-left flex-1 cursor-pointer min-w-0"
                      >
                        <p className="text-xs font-bold tabular-nums text-[#14221B] flex items-center gap-1.5 flex-wrap">
                          {tok && (
                            <span className="px-1.5 py-0.5 rounded bg-[#DCFCE7] text-[#14532D] font-extrabold text-[10px]">
                              {tok}
                            </span>
                          )}
                          <span className={isVoided ? 'line-through text-red-700' : ''}>
                            {inv.invoiceNumber}
                          </span>
                          {isVoided && (
                            <span className="text-[10px] font-bold uppercase text-red-700">
                              VOIDED
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-[#475A50] mt-0.5 truncate">
                          {inv.customerName} · {inv.dateKey} · {inv.timeText}
                        </p>
                        <p className="text-[11px] text-[#5C7266] mt-1">
                          {inv.items.reduce((s, i) => s + i.qty, 0)} items ·{' '}
                          {formatPaymentLabel(inv.paymentMethod)} ·{' '}
                          <span
                            className={
                              inv.status === 'voided'
                                ? 'text-red-700 font-semibold'
                                : inv.status === 'returned'
                                  ? 'text-red-700 font-medium'
                                  : inv.status === 'partial_return'
                                    ? 'text-amber-700 font-medium'
                                    : 'text-[#15803D] font-medium'
                            }
                          >
                            {inv.status === 'voided'
                              ? `Voided (${inv.voidAuthorizedBy || 'Admin'})`
                              : inv.status === 'returned'
                                ? 'Fully Returned'
                                : inv.status === 'partial_return'
                                  ? 'Partial Return'
                                  : 'Completed'}
                          </span>
                        </p>
                      </button>
                      <div className="text-right space-y-1.5 shrink-0">
                        <p
                          className={`text-xs font-bold tabular-nums ${
                            isVoided ? 'line-through text-red-600' : 'text-[#14221B]'
                          }`}
                        >
                          {formatMoney(inv.grandTotal, currency)}
                        </p>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803D] hover:underline cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            Bill
                          </button>
                          {!isVoided && (
                            <button
                              type="button"
                              onClick={() => setVoidTarget(inv)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              Void
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Return Line Picker & Order Void Action */}
        <div className="lg:col-span-7 bg-white border border-[#DCEAE0] rounded-xl p-5">
          {!selectedInvoice ? (
            <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center space-y-2 text-[#6B7E74]">
              <RotateCcw className="w-7 h-7 text-[#86C59C]" />
              <p className="text-sm font-semibold text-[#14221B]">
                Select an invoice to return items or void order
              </p>
              <p className="text-xs text-[#5C7266] max-w-sm">
                Choose any order on the left to issue a partial/full return or click Void Entire
                Order to cancel the invoice.
              </p>
            </div>
          ) : selectedInvoice.status === 'voided' ? (
            <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
                <Ban className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-red-700 tabular-nums">
                  {formatToken(selectedInvoice.tokenNumber)
                    ? `Token ${formatToken(selectedInvoice.tokenNumber)} · `
                    : ''}
                  {selectedInvoice.invoiceNumber} — VOIDED
                </h3>
                <p className="text-xs text-[#475A50]">
                  Reason: <strong>{selectedInvoice.voidReason || 'Order voided'}</strong>
                </p>
                <p className="text-xs text-[#5C7266]">
                  Voided by {selectedInvoice.voidedBy || 'Staff'} · Authorized by{' '}
                  <strong>{selectedInvoice.voidAuthorizedBy || 'Admin'}</strong>
                  {selectedInvoice.voidedAtText ? ` · ${selectedInvoice.voidedAtText}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(selectedInvoice)}
                className="h-9 px-4 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-semibold text-[#14221B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                View / Print Voided 80mm Receipt
              </button>
            </div>
          ) : (
            <form onSubmit={handleProcessReturn} className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#EEF5F0]">
                <div>
                  <p className="text-xs text-[#5C7266]">Selected Order</p>
                  <h3 className="text-base font-bold text-[#14221B] flex items-center gap-2 tabular-nums">
                    {formatToken(selectedInvoice.tokenNumber) && (
                      <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#14532D] text-xs font-extrabold">
                        Token {formatToken(selectedInvoice.tokenNumber)}
                      </span>
                    )}
                    {selectedInvoice.invoiceNumber}
                  </h3>
                  <p className="text-xs text-[#5C7266]">
                    {selectedInvoice.customerName} · {selectedInvoice.dateKey} ·{' '}
                    {selectedInvoice.timeText}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs tabular-nums text-[#5C7266]">
                    Total {formatMoney(selectedInvoice.grandTotal, currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setVoidTarget(selectedInvoice)}
                    className="h-8 px-3 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Void Entire Order
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {selectedInvoice.items.map((item) => {
                  const maxReturnable = Math.max(0, item.qty - (item.returnedQty || 0));
                  const val = returnQtys[item.lineId] || 0;
                  return (
                    <div
                      key={item.lineId}
                      className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#14221B]">{item.name}</p>
                        <p className="text-[11px] tabular-nums text-[#5C7266]">
                          {formatMoney(item.unitPrice, currency)} each · Sold {item.qty} · Already
                          returned {item.returnedQty || 0}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-[11px] text-[#475A50] cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={maxReturnable === 0}
                            checked={Boolean(restockFlags[item.lineId])}
                            onChange={(e) =>
                              setRestockFlags((prev) => ({
                                ...prev,
                                [item.lineId]: e.target.checked,
                              }))
                            }
                            className="rounded border-[#DCEAE0] accent-[#16A34A]"
                          />
                          Restock
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={maxReturnable}
                          disabled={maxReturnable === 0}
                          value={val}
                          onChange={(e) => {
                            const n = Math.min(
                              maxReturnable,
                              Math.max(0, parseInt(e.target.value, 10) || 0),
                            );
                            setReturnQtys((prev) => ({ ...prev, [item.lineId]: n }));
                          }}
                          className="w-16 h-8 px-2 text-xs tabular-nums text-center bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Return Reason
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Refund Method
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) =>
                      setRefundMethod(
                        e.target.value as 'cash' | 'bkash' | 'nagad' | 'card' | 'ledger_credit',
                      )
                    }
                    className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                  >
                    <option value="cash">Cash Refund (Drawer)</option>
                    <option value="bkash">bKash Refund</option>
                    <option value="nagad">Nagad Refund</option>
                    <option value="card">Card Refund</option>
                    <option value="ledger_credit" disabled={!selectedInvoice.customerId}>
                      Customer Ledger Credit
                    </option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#DCEAE0]">
                <div>
                  <p className="text-xs text-[#5C7266]">
                    Total Partial/Full Return Refund
                    {selectedInvoice.discountTotal > 0 ? ' (Discount-adjusted)' : ''}
                  </p>
                  <p className="text-lg font-bold tabular-nums text-red-700">
                    {formatMoney(totalRefundPreview, currency)}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={submitting || pendingReturnItems.length === 0}
                  className="h-10 px-5 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold transition-colors cursor-pointer disabled:opacity-45"
                >
                  {submitting ? 'Processing…' : 'Confirm Product Return'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Voided Orders Audit Log */}
      {voidedInvoices.length > 0 && (
        <div className="bg-white border border-[#DCEAE0] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCEAE0] flex items-center justify-between bg-red-50/50">
            <h3 className="text-sm font-bold text-[#14221B]">Voided Orders Log</h3>
            <span className="text-xs tabular-nums text-red-700 font-semibold">
              {voidedInvoices.length} voided
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                  <th className="py-2.5 px-4 font-semibold">Invoice / Token</th>
                  <th className="py-2.5 px-4 font-semibold">Voided At</th>
                  <th className="py-2.5 px-4 font-semibold">Voided By</th>
                  <th className="py-2.5 px-4 font-semibold">Authorized By (Admin)</th>
                  <th className="py-2.5 px-4 font-semibold">Reason</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Original Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5F0]">
                {voidedInvoices.map((v) => (
                  <tr key={v.id} className="hover:bg-[#F6FAF7]">
                    <td className="py-2.5 px-4 font-bold text-red-700 tabular-nums">
                      {formatToken(v.tokenNumber) ? `${formatToken(v.tokenNumber)} · ` : ''}
                      {v.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums text-[#5C7266]">
                      {v.voidedAtText || `${v.dateKey} ${v.timeText}`}
                    </td>
                    <td className="py-2.5 px-4 text-[#2E4237]">{v.voidedBy || v.cashierName}</td>
                    <td className="py-2.5 px-4 font-semibold text-[#15803D]">
                      {v.voidAuthorizedBy || 'Admin'}
                    </td>
                    <td className="py-2.5 px-4 text-[#475A50]">{v.voidReason || 'Order voided'}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums line-through text-red-600">
                      {formatMoney(v.grandTotal, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Return History Log */}
      <div className="bg-white border border-[#DCEAE0] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCEAE0] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#14221B]">Product Return History</h3>
          <span className="text-xs tabular-nums text-[#5C7266]">
            {returns.length} returns recorded
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                <th className="py-2.5 px-4 font-semibold">Return #</th>
                <th className="py-2.5 px-4 font-semibold">Invoice #</th>
                <th className="py-2.5 px-4 font-semibold">Date</th>
                <th className="py-2.5 px-4 font-semibold">Customer</th>
                <th className="py-2.5 px-4 font-semibold">Items &amp; Reason</th>
                <th className="py-2.5 px-4 font-semibold">Method</th>
                <th className="py-2.5 px-4 font-semibold text-right">Refund</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF5F0]">
              {returns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#6B7E74]">
                    No product returns recorded yet.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F6FAF7]">
                    <td className="py-2.5 px-4 font-semibold text-[#14221B] tabular-nums">
                      {r.returnNumber}
                    </td>
                    <td className="py-2.5 px-4 text-[#475A50] tabular-nums">{r.invoiceNumber}</td>
                    <td className="py-2.5 px-4 tabular-nums text-[#5C7266]">{r.dateKey}</td>
                    <td className="py-2.5 px-4 text-[#2E4237]">{r.customerName}</td>
                    <td className="py-2.5 px-4 text-[#475A50]">
                      {r.items.map((it) => `${it.qtyReturned}× ${it.name}`).join(', ')} —{' '}
                      <span className="text-[#6B7E74]">{r.reason}</span>
                    </td>
                    <td className="py-2.5 px-4 text-[#475A50]">
                      {formatPaymentLabel(r.refundMethod)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-red-700">
                      -{formatMoney(r.totalRefund, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {previewInvoice && (
        <BillPrintModal
          invoice={previewInvoice}
          settings={settings}
          isReprint
          onClose={() => setPreviewInvoice(null)}
        />
      )}

      {voidTarget && (
        <VoidOrderModal
          invoice={voidTarget}
          onClose={() => setVoidTarget(null)}
          onVoided={() => {
            if (selectedInvoiceId === voidTarget.id) {
              setReturnQtys({});
            }
          }}
        />
      )}
    </div>
  );
}
