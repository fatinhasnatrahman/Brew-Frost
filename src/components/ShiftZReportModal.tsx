import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Printer, X } from 'lucide-react';
import { formatMoney, roundMoney } from '../lib/utils';
import { CafeSettings, Expense, Invoice, ProductReturn, ShiftSession } from '../types/pos';

interface Props {
  shift: ShiftSession;
  settings: CafeSettings | null;
  invoices?: Invoice[];
  returns?: ProductReturn[];
  expenses?: Expense[];
  onClose: () => void;
}

export function computeShiftSummary(
  shift: ShiftSession,
  invoices: Invoice[],
  returns: ProductReturn[],
) {
  // Prefer shiftId-linked invoices; fall back to same-day legacy invoices that lack shiftId
  const linkedInvoices = invoices.filter((inv) =>
    inv.shiftId ? inv.shiftId === shift.id : inv.dateKey === shift.dateKey,
  );
  const completed = linkedInvoices.filter((inv) => inv.status !== 'voided');
  const voided = linkedInvoices.filter((inv) => inv.status === 'voided');

  const linkedReturns = returns.filter((r) =>
    r.shiftId ? r.shiftId === shift.id : r.dateKey === shift.dateKey,
  );

  let cashSales = 0;
  let bkashSales = 0;
  let nagadSales = 0;
  let cardSales = 0;
  let creditSales = 0;
  let grossSales = 0;
  let discountTotal = 0;
  let netSales = 0;

  for (const inv of completed) {
    grossSales += inv.subtotal || 0;
    discountTotal += inv.discountTotal || 0;
    netSales += inv.grandTotal || 0;
    creditSales += inv.dueAmount || 0;

    if (inv.payments && inv.payments.length > 0) {
      let remainingChange = inv.changeDue || 0;
      for (const p of inv.payments) {
        let amt = p.amount || 0;
        if (p.method === 'cash' && remainingChange > 0) {
          const deduct = Math.min(amt, remainingChange);
          amt -= deduct;
          remainingChange -= deduct;
        }
        if (p.method === 'cash') cashSales += amt;
        else if (p.method === 'bkash' || p.method === 'qr') bkashSales += amt;
        else if (p.method === 'nagad') nagadSales += amt;
        else if (p.method === 'card') cardSales += amt;
      }
    } else if (inv.paymentMethod === 'cash') {
      cashSales += Math.max(0, inv.paidAmount - (inv.changeDue || 0));
    } else if (inv.paymentMethod === 'bkash' || inv.paymentMethod === 'qr') {
      bkashSales += inv.paidAmount;
    } else if (inv.paymentMethod === 'nagad') {
      nagadSales += inv.paidAmount;
    } else if (inv.paymentMethod === 'card') {
      cardSales += inv.paidAmount;
    }
  }

  const refundsTotal = linkedReturns.reduce((s, r) => s + (r.totalRefund || 0), 0);

  return {
    orderCount: completed.length,
    voidedCount: voided.length,
    grossSales: roundMoney(grossSales),
    discountTotal: roundMoney(discountTotal),
    refundsTotal: roundMoney(refundsTotal),
    netSales: roundMoney(Math.max(0, netSales - refundsTotal)),
    cashSales: roundMoney(cashSales),
    bkashSales: roundMoney(bkashSales),
    nagadSales: roundMoney(nagadSales),
    cardSales: roundMoney(cardSales),
    creditSales: roundMoney(creditSales),
  };
}

export function ShiftZReportModal({
  shift,
  settings,
  invoices = [],
  returns = [],
  expenses = [],
  onClose,
}: Props) {
  const currency = settings?.currency || '৳';
  const cafeName = settings?.cafeName || 'Brew & Frost';
  const address = settings?.address || 'Dhaka, Bangladesh';
  const phone = settings?.phone || '';
  const paperWidth = settings?.receiptPaperWidth === '58mm' ? '58mm' : '80mm';
  const is58mm = paperWidth === '58mm';
  const isClosed = shift.status === 'closed';

  useEffect(() => {
    document.body.classList.add('printing-thermal');
    return () => {
      document.body.classList.remove('printing-thermal');
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const fallback = computeShiftSummary(shift, invoices, returns);
  const hasSnapshot = typeof shift.orderCount === 'number';

  const orderCount = hasSnapshot ? shift.orderCount! : fallback.orderCount;
  const voidedCount = hasSnapshot ? shift.voidedCount ?? 0 : fallback.voidedCount;
  const grossSales = hasSnapshot ? shift.grossSales ?? 0 : fallback.grossSales;
  const discountTotal = hasSnapshot ? shift.discountTotal ?? 0 : fallback.discountTotal;
  const refundsTotal = hasSnapshot ? shift.refundsTotal ?? 0 : fallback.refundsTotal;
  const netSales = hasSnapshot ? shift.netSales ?? 0 : fallback.netSales;
  const cashSales = hasSnapshot ? shift.cashSales ?? 0 : fallback.cashSales;
  const bkashSales = hasSnapshot ? shift.bkashSales ?? 0 : fallback.bkashSales;
  const nagadSales = hasSnapshot ? shift.nagadSales ?? 0 : fallback.nagadSales;
  const cardSales = hasSnapshot ? shift.cardSales ?? 0 : fallback.cardSales;
  const creditSales = hasSnapshot ? shift.creditSales ?? 0 : fallback.creditSales;

  const payInTotal = (shift.cashEvents || [])
    .filter((e) => e.type === 'pay_in')
    .reduce((s, e) => s + e.amount, 0);
  const payOutTotal = (shift.cashEvents || [])
    .filter((e) => e.type === 'pay_out')
    .reduce((s, e) => s + e.amount, 0);

  const cashDrawerExpenses = roundMoney(
    expenses
      .filter(
        (ex) =>
          ex.paymentMethod === 'cash_drawer' &&
          (ex.shiftId ? ex.shiftId === shift.id : ex.dateKey === shift.dateKey),
      )
      .reduce((s, ex) => s + (ex.amount || 0), 0),
  );

  const cashRefunds = roundMoney(
    returns
      .filter(
        (r) =>
          r.refundMethod === 'cash' &&
          (r.shiftId ? r.shiftId === shift.id : r.dateKey === shift.dateKey),
      )
      .reduce((s, r) => s + (r.totalRefund || 0), 0),
  );

  const varianceLabel =
    shift.variance === 0
      ? 'BALANCED'
      : shift.variance > 0
        ? `OVER (+${formatMoney(shift.variance, currency)})`
        : `SHORT (${formatMoney(shift.variance, currency)})`;

  return createPortal(
    <div className="thermal-print-portal fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4 overflow-y-auto">
      <div className="thermal-modal-card bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden my-auto shadow-lg">
        {/* Top bar (no-print) */}
        <div className="no-print flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#DCEAE0] bg-[#F6FAF7]">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#14221B] truncate">
                {isClosed ? `Shift Z-Report — ${paperWidth} Slip` : `Live Shift X-Report — ${paperWidth} Slip`}
              </h2>
              <p className="text-[11px] text-[#5C7266] tabular-nums">
                {shift.dateKey} · {shift.openedAtText} – {shift.closedAtText || 'Open'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white hover:bg-[#ECFDF5] flex items-center justify-center text-[#475A50] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thermal Z-Report Content */}
        <div className="thermal-scroll-body p-5 bg-[#EEF5F0] max-h-[65vh] overflow-y-auto print:p-0 print:bg-white print:max-h-none print:overflow-visible">
          <div
            className={`${is58mm ? 'print-thermal-58 w-[224px] px-3 py-4 text-[10px]' : 'print-thermal w-[302px] px-5 py-5 text-[11px]'} font-receipt mx-auto bg-white border border-[#DCEAE0] rounded-lg text-black space-y-2.5 leading-snug`}
          >
            {/* Header */}
            <div className="text-center space-y-0.5 pb-2.5 border-b border-dashed border-zinc-500">
              <p className="text-base font-extrabold tracking-[0.12em] font-display uppercase text-black">
                {cafeName}
              </p>
              {address && <p className="text-[10px] text-zinc-700">{address}</p>}
              {phone && <p className="text-[10px] text-zinc-700">{phone}</p>}
              <div className="pt-1.5">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] border-y border-black py-1">
                  {isClosed ? 'END-OF-SHIFT Z-REPORT' : 'MID-SHIFT X-REPORT'}
                </p>
              </div>
            </div>

            {/* Shift Meta */}
            <div className="space-y-0.5 pb-2.5 border-b border-dashed border-zinc-500 text-[10px]">
              <div className="flex justify-between">
                <span>Date:</span>
                <span className="font-bold tabular-nums">{shift.dateKey}</span>
              </div>
              <div className="flex justify-between">
                <span>Opened:</span>
                <span className="tabular-nums">
                  {shift.openedAtText} ({shift.staffName})
                </span>
              </div>
              <div className="flex justify-between">
                <span>Closed:</span>
                <span className="tabular-nums">
                  {shift.closedAtText || 'Active'}
                  {shift.closedBy ? ` (${shift.closedBy})` : ''}
                </span>
              </div>
            </div>

            {/* Sales Summary */}
            <div className="space-y-1 pb-2.5 border-b border-dashed border-zinc-500">
              <p className="text-[10px] font-bold uppercase tracking-wider">Sales Summary</p>
              <div className="flex justify-between">
                <span>Completed Orders</span>
                <span className="font-bold tabular-nums">{orderCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Voided Orders</span>
                <span className="tabular-nums">{voidedCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Gross Sales</span>
                <span className="tabular-nums">{formatMoney(grossSales, currency)}</span>
              </div>
              {discountTotal > 0 && (
                <div className="flex justify-between">
                  <span>Discounts</span>
                  <span className="tabular-nums">-{formatMoney(discountTotal, currency)}</span>
                </div>
              )}
              {refundsTotal > 0 && (
                <div className="flex justify-between">
                  <span>Returns / Refunds</span>
                  <span className="tabular-nums">-{formatMoney(refundsTotal, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs font-extrabold pt-1 border-t border-dotted border-zinc-400">
                <span>NET SALES</span>
                <span className="tabular-nums">{formatMoney(netSales, currency)}</span>
              </div>
            </div>

            {/* Payment Breakdown (Cash, bKash, Nagad, Card, Due) */}
            <div className="space-y-1 pb-2.5 border-b border-dashed border-zinc-500">
              <p className="text-[10px] font-bold uppercase tracking-wider">
                Collection by Payment Method
              </p>
              <div className="flex justify-between">
                <span>Cash</span>
                <span className="font-bold tabular-nums">{formatMoney(cashSales, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>bKash</span>
                <span className="font-bold tabular-nums">{formatMoney(bkashSales, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Nagad</span>
                <span className="font-bold tabular-nums">{formatMoney(nagadSales, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Card</span>
                <span className="tabular-nums">{formatMoney(cardSales, currency)}</span>
              </div>
              {creditSales > 0 && (
                <div className="flex justify-between">
                  <span>Customer Due / Credit</span>
                  <span className="tabular-nums">{formatMoney(creditSales, currency)}</span>
                </div>
              )}
            </div>

            {/* Cash Drawer Reconciliation */}
            <div className="space-y-1 pb-2.5 border-b border-dashed border-zinc-500">
              <p className="text-[10px] font-bold uppercase tracking-wider">
                Cash Drawer Reconciliation
              </p>
              <div className="flex justify-between">
                <span>Opening Float</span>
                <span className="tabular-nums">{formatMoney(shift.openingFloat, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Cash Sales (+)</span>
                <span className="tabular-nums">+{formatMoney(cashSales, currency)}</span>
              </div>
              {cashRefunds > 0 && (
                <div className="flex justify-between">
                  <span>Cash Refunds (-)</span>
                  <span className="tabular-nums">-{formatMoney(cashRefunds, currency)}</span>
                </div>
              )}
              {cashDrawerExpenses > 0 && (
                <div className="flex justify-between">
                  <span>Cash Drawer Expenses (-)</span>
                  <span className="tabular-nums">-{formatMoney(cashDrawerExpenses, currency)}</span>
                </div>
              )}
              {payInTotal > 0 && (
                <div className="flex justify-between">
                  <span>Drawer Pay-Ins (+)</span>
                  <span className="tabular-nums">+{formatMoney(payInTotal, currency)}</span>
                </div>
              )}
              {payOutTotal > 0 && (
                <div className="flex justify-between">
                  <span>Drawer Pay-Outs (-)</span>
                  <span className="tabular-nums">-{formatMoney(payOutTotal, currency)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold">
                <span>Expected Cash</span>
                <span className="tabular-nums">{formatMoney(shift.expectedCash, currency)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Counted Cash</span>
                <span className="tabular-nums">{formatMoney(shift.countedCash, currency)}</span>
              </div>
              <div className="flex justify-between text-xs font-extrabold pt-1 border-t border-dotted border-zinc-400">
                <span>VARIANCE</span>
                <span className="tabular-nums">{varianceLabel}</span>
              </div>
            </div>

            {/* Cash Events Log if any */}
            {shift.cashEvents && shift.cashEvents.length > 0 && (
              <div className="space-y-1 pb-2.5 border-b border-dashed border-zinc-500 text-[10px]">
                <p className="font-bold uppercase tracking-wider">Cash Drawer Events</p>
                {shift.cashEvents.map((ev) => (
                  <div key={ev.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      {ev.timeText} {ev.reason}
                    </span>
                    <span className="tabular-nums shrink-0">
                      {ev.type === 'pay_in' ? '+' : '-'}
                      {formatMoney(ev.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Signature Lines */}
            <div className="pt-3 space-y-3 text-[10px] text-center">
              <div className="grid grid-cols-2 gap-4 pt-3">
                <div className="border-t border-black pt-1">Cashier Sign</div>
                <div className="border-t border-black pt-1">Manager Sign</div>
              </div>
              <p className="text-zinc-600">{cafeName} · Shift Z-Report</p>
            </div>
          </div>
        </div>

        {/* Footer Buttons (no-print) */}
        <div className="no-print flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#DCEAE0] bg-white">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 text-xs font-semibold text-[#475A50] bg-white border border-[#DCEAE0] hover:bg-[#F6FAF7] rounded-xl transition-colors cursor-pointer"
          >
            Done
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-10 px-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-xl transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print {paperWidth} {isClosed ? 'Z-Report' : 'X-Report'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
