import React, { useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  DoorClosed,
  DoorOpen,
  Download,
  Filter,
  Printer,
  Wallet,
} from 'lucide-react';
import { BillPrintModal } from '../components/BillPrintModal';
import { ShiftZReportModal } from '../components/ShiftZReportModal';
import { VoidOrderModal } from '../components/VoidOrderModal';
import { usePos } from '../context/PosContext';
import { downloadCsv, formatMoney, getTodayDateKey, roundMoney } from '../lib/utils';
import { Invoice, ShiftSession } from '../types/pos';

function shiftDateKey(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentMonthKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getMonthBounds(monthKey: string): { start: string; end: string } {
  const [yStr, mStr] = monthKey.split('-');
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = parseInt(mStr, 10) || new Date().getMonth() + 1;
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${dd}` };
}

type ReportPeriod = 'daily' | 'yesterday' | 'weekly' | 'monthly' | 'range' | 'all';

export function ReportsShiftView() {
  const {
    invoices,
    returns,
    expenses,
    shifts,
    activeShift,
    settings,
    allCategories,
    openShift,
    addShiftCashEvent,
    closeShift,
    showToast,
  } = usePos();

  const currency = settings?.currency || '৳';
  const today = getTodayDateKey();
  const yesterday = shiftDateKey(-1);

  const [subTab, setSubTab] = useState<'daily' | 'shift'>('daily');
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('daily');
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [fromDate, setFromDate] = useState(shiftDateKey(-6));
  const [toDate, setToDate] = useState(today);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [reprintInvoice, setReprintInvoice] = useState<Invoice | null>(null);
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [zReportShift, setZReportShift] = useState<ShiftSession | null>(null);

  // Shift drawer state
  const [openingFloat, setOpeningFloat] = useState('2000');
  const [cashEventType, setCashEventType] = useState<'pay_in' | 'pay_out'>('pay_out');
  const [cashEventAmt, setCashEventAmt] = useState('');
  const [cashEventReason, setCashEventReason] = useState('');
  const [countedCash, setCountedCash] = useState('');

  const activeBounds = useMemo(() => {
    if (reportPeriod === 'daily') {
      return { start: selectedDate, end: selectedDate };
    }
    if (reportPeriod === 'yesterday') {
      return { start: yesterday, end: yesterday };
    }
    if (reportPeriod === 'weekly') {
      return { start: shiftDateKey(-6), end: today };
    }
    if (reportPeriod === 'monthly') {
      return getMonthBounds(selectedMonth);
    }
    if (reportPeriod === 'range') {
      const start = fromDate <= toDate ? fromDate : toDate;
      const end = fromDate <= toDate ? toDate : fromDate;
      return { start, end };
    }
    return null;
  }, [reportPeriod, selectedDate, yesterday, today, selectedMonth, fromDate, toDate]);

  const matchesDateFilter = (dateKey: string) => {
    if (!activeBounds) return true;
    return dateKey >= activeBounds.start && dateKey <= activeBounds.end;
  };

  const dateRangeLabel = useMemo(() => {
    if (reportPeriod === 'all') return 'All Recorded Dates';
    if (reportPeriod === 'daily') return `Daily (${selectedDate})`;
    if (reportPeriod === 'yesterday') return `Yesterday (${yesterday})`;
    if (reportPeriod === 'weekly') return `Weekly (${shiftDateKey(-6)} to ${today})`;
    if (reportPeriod === 'monthly') return `Monthly (${selectedMonth})`;
    const start = fromDate <= toDate ? fromDate : toDate;
    const end = fromDate <= toDate ? toDate : fromDate;
    return `${start} to ${end}`;
  }, [reportPeriod, selectedDate, yesterday, today, selectedMonth, fromDate, toDate]);

  const dateFileSlug = useMemo(() => {
    if (reportPeriod === 'all') return 'all-dates';
    if (reportPeriod === 'daily') return `daily-${selectedDate}`;
    if (reportPeriod === 'yesterday') return `yesterday-${yesterday}`;
    if (reportPeriod === 'weekly') return `weekly-${shiftDateKey(-6)}_to_${today}`;
    if (reportPeriod === 'monthly') return `monthly-${selectedMonth}`;
    const start = fromDate <= toDate ? fromDate : toDate;
    const end = fromDate <= toDate ? toDate : fromDate;
    return `${start}_to_${end}`;
  }, [reportPeriod, selectedDate, yesterday, today, selectedMonth, fromDate, toDate]);

  const scopedInvoices = useMemo(
    () => invoices.filter((i) => matchesDateFilter(i.dateKey)),
    [invoices, activeBounds],
  );

  const activeScopedInvoices = useMemo(
    () => scopedInvoices.filter((i) => i.status !== 'voided'),
    [scopedInvoices],
  );

  const voidedScopedCount = scopedInvoices.length - activeScopedInvoices.length;

  const scopedReturns = useMemo(
    () => returns.filter((r) => matchesDateFilter(r.dateKey)),
    [returns, activeBounds],
  );

  const scopedExpenses = useMemo(
    () => expenses.filter((e) => matchesDateFilter(e.dateKey)),
    [expenses, activeBounds],
  );

  // All products sold across the selected date / range
  const allProductSalesRows = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        sku: string;
        name: string;
        category: string;
        qtySold: number;
        qtyReturned: number;
        grossRevenue: number;
        discountShare: number;
        refundAmount: number;
        cogs: number;
      }
    >();

    activeScopedInvoices.forEach((inv) => {
      const netFactor =
        inv.discountTotal > 0 && inv.subtotal > 0
          ? Math.max(0, (inv.subtotal - inv.discountTotal) / inv.subtotal)
          : 1;
      inv.items.forEach((it) => {
        const prev = map.get(it.productId) || {
          productId: it.productId,
          sku: it.sku,
          name: it.name,
          category: it.category,
          qtySold: 0,
          qtyReturned: 0,
          grossRevenue: 0,
          discountShare: 0,
          refundAmount: 0,
          cogs: 0,
        };
        const lineGross = roundMoney(it.unitPrice * it.qty);
        const lineDiscounted = roundMoney(lineGross * netFactor);
        const lineDiscount = roundMoney(Math.max(0, lineGross - lineDiscounted));
        const lineRefund = roundMoney(it.unitPrice * (it.returnedQty || 0) * netFactor);

        prev.qtySold += it.qty;
        prev.qtyReturned += it.returnedQty || 0;
        prev.grossRevenue = roundMoney(prev.grossRevenue + lineGross);
        prev.discountShare = roundMoney(prev.discountShare + lineDiscount);
        prev.refundAmount = roundMoney(prev.refundAmount + lineRefund);
        prev.cogs = roundMoney(
          prev.cogs + it.costPrice * Math.max(0, it.qty - (it.returnedQty || 0)),
        );
        map.set(it.productId, prev);
      });
    });

    return Array.from(map.values())
      .map((row) => {
        const netQty = Math.max(0, row.qtySold - row.qtyReturned);
        const netRevenue = roundMoney(
          Math.max(0, row.grossRevenue - row.discountShare - row.refundAmount),
        );
        const grossProfit = roundMoney(netRevenue - row.cogs);
        return { ...row, netQty, netRevenue, grossProfit };
      })
      .sort((a, b) => b.netRevenue - a.netRevenue);
  }, [activeScopedInvoices]);

  // Filtered product sales rows when a specific category is selected
  const filteredProductSalesRows = useMemo(
    () =>
      selectedCategory === 'All'
        ? allProductSalesRows
        : allProductSalesRows.filter((r) => r.category === selectedCategory),
    [allProductSalesRows, selectedCategory],
  );

  // Category-level summary across the selected date/range
  const categoryBreakdown = useMemo(() => {
    const byCat = new Map<
      string,
      {
        category: string;
        productsCount: number;
        qtySold: number;
        qtyReturned: number;
        netQty: number;
        grossSales: number;
        refunds: number;
        netRevenue: number;
        cogs: number;
        grossProfit: number;
      }
    >();

    allProductSalesRows.forEach((r) => {
      const prev = byCat.get(r.category) || {
        category: r.category,
        productsCount: 0,
        qtySold: 0,
        qtyReturned: 0,
        netQty: 0,
        grossSales: 0,
        refunds: 0,
        netRevenue: 0,
        cogs: 0,
        grossProfit: 0,
      };
      prev.productsCount += 1;
      prev.qtySold += r.qtySold;
      prev.qtyReturned += r.qtyReturned;
      prev.netQty += r.netQty;
      prev.grossSales = roundMoney(prev.grossSales + r.grossRevenue);
      prev.refunds = roundMoney(prev.refunds + r.refundAmount);
      prev.netRevenue = roundMoney(prev.netRevenue + r.netRevenue);
      prev.cogs = roundMoney(prev.cogs + r.cogs);
      prev.grossProfit = roundMoney(prev.grossProfit + r.grossProfit);
      byCat.set(r.category, prev);
    });

    const total = Array.from(byCat.values()).reduce((s, v) => s + v.netRevenue, 0) || 1;
    return Array.from(byCat.values())
      .map((entry) => ({
        ...entry,
        pct: Math.round((entry.netRevenue / total) * 100),
      }))
      .sort((a, b) => b.netRevenue - a.netRevenue);
  }, [allProductSalesRows]);

  const selectedCategorySummary = useMemo(() => {
    if (selectedCategory === 'All') return null;
    const found = categoryBreakdown.find((c) => c.category === selectedCategory);
    return (
      found || {
        category: selectedCategory,
        productsCount: 0,
        qtySold: 0,
        qtyReturned: 0,
        netQty: 0,
        grossSales: 0,
        refunds: 0,
        netRevenue: 0,
        cogs: 0,
        grossProfit: 0,
        pct: 0,
      }
    );
  }, [selectedCategory, categoryBreakdown]);

  // Overall KPIs for the date/range (excludes voided orders)
  const kpis = useMemo(() => {
    const grossSales = roundMoney(activeScopedInvoices.reduce((s, i) => s + i.subtotal, 0));
    const discounts = roundMoney(activeScopedInvoices.reduce((s, i) => s + i.discountTotal, 0));
    const taxCollected = roundMoney(activeScopedInvoices.reduce((s, i) => s + i.taxTotal, 0));
    const totalBilled = roundMoney(activeScopedInvoices.reduce((s, i) => s + i.grandTotal, 0));
    const returnsTotal = roundMoney(scopedReturns.reduce((s, r) => s + r.totalRefund, 0));
    const netSales = roundMoney(totalBilled - returnsTotal);
    const totalExpenses = roundMoney(scopedExpenses.reduce((s, e) => s + e.amount, 0));
    const totalCogs = roundMoney(allProductSalesRows.reduce((s, r) => s + r.cogs, 0));
    const estNetProfit = roundMoney(netSales - taxCollected - totalCogs - totalExpenses);
    const avgTicket =
      activeScopedInvoices.length > 0 ? roundMoney(totalBilled / activeScopedInvoices.length) : 0;

    return {
      orders: activeScopedInvoices.length,
      grossSales,
      discounts,
      taxCollected,
      totalBilled,
      returnsTotal,
      netSales,
      totalExpenses,
      estNetProfit,
      avgTicket,
    };
  }, [activeScopedInvoices, scopedReturns, scopedExpenses, allProductSalesRows]);

  // Payment method mix (excludes voided orders; subtracts changeDue only once across cash legs)
  const paymentMix = useMemo(() => {
    const totals: Record<string, number> = {
      cash: 0,
      bkash: 0,
      nagad: 0,
      card: 0,
      qr: 0,
      credit: 0,
    };
    activeScopedInvoices.forEach((inv) => {
      if (inv.payments && inv.payments.length > 0) {
        let remainingChange = inv.changeDue || 0;
        inv.payments.forEach((p) => {
          let net = p.amount;
          if (p.method === 'cash' && remainingChange > 0) {
            const deduct = Math.min(net, remainingChange);
            net = roundMoney(net - deduct);
            remainingChange = roundMoney(remainingChange - deduct);
          }
          totals[p.method] = roundMoney((totals[p.method] || 0) + net);
        });
      } else if (inv.paymentMethod && inv.paymentMethod !== 'split') {
        totals[inv.paymentMethod] = roundMoney(
          (totals[inv.paymentMethod] || 0) + inv.grandTotal,
        );
      }
    });
    return totals;
  }, [activeScopedInvoices]);

  // Cashier performance summary across the selected date/range
  const cashierPerformance = useMemo(() => {
    const byStaff = new Map<
      string,
      {
        name: string;
        orders: number;
        voided: number;
        grossBilled: number;
      }
    >();
    scopedInvoices.forEach((inv) => {
      const staffName = inv.cashierName || 'Counter Staff';
      const entry = byStaff.get(staffName) || {
        name: staffName,
        orders: 0,
        voided: 0,
        grossBilled: 0,
      };
      if (inv.status === 'voided') {
        entry.voided += 1;
      } else {
        entry.orders += 1;
        entry.grossBilled = roundMoney(entry.grossBilled + inv.grandTotal);
      }
      byStaff.set(staffName, entry);
    });
    return Array.from(byStaff.values())
      .map((entry) => ({
        ...entry,
        avgTicket: entry.orders > 0 ? roundMoney(entry.grossBilled / entry.orders) : 0,
      }))
      .sort((a, b) => b.grossBilled - a.grossBilled);
  }, [scopedInvoices]);

  const handleExportProductSalesCsv = () => {
    const catSlug =
      selectedCategory === 'All'
        ? 'all-categories'
        : selectedCategory.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const totalQtySold = filteredProductSalesRows.reduce((s, r) => s + r.qtySold, 0);
    const totalQtyRet = filteredProductSalesRows.reduce((s, r) => s + r.qtyReturned, 0);
    const totalNetQty = filteredProductSalesRows.reduce((s, r) => s + r.netQty, 0);
    const totalGross = roundMoney(
      filteredProductSalesRows.reduce((s, r) => s + r.grossRevenue, 0),
    );
    const totalRefunds = roundMoney(
      filteredProductSalesRows.reduce((s, r) => s + r.refundAmount, 0),
    );
    const totalNetRev = roundMoney(
      filteredProductSalesRows.reduce((s, r) => s + r.netRevenue, 0),
    );
    const totalCogs = roundMoney(filteredProductSalesRows.reduce((s, r) => s + r.cogs, 0));
    const totalGrossProfit = roundMoney(
      filteredProductSalesRows.reduce((s, r) => s + r.grossProfit, 0),
    );
    const totalExpenses = roundMoney(scopedExpenses.reduce((s, e) => s + e.amount, 0));

    const rows: (string | number)[][] = [
      ...filteredProductSalesRows.map((r) => [
        dateRangeLabel,
        r.sku,
        r.name,
        r.category,
        r.qtySold,
        r.qtyReturned,
        r.netQty,
        r.grossRevenue.toFixed(2),
        r.refundAmount.toFixed(2),
        r.netRevenue.toFixed(2),
        r.cogs.toFixed(2),
        r.grossProfit.toFixed(2),
      ]),
      [
        dateRangeLabel,
        '',
        'PRODUCT SALES TOTAL',
        selectedCategory === 'All' ? 'All Categories' : selectedCategory,
        totalQtySold,
        totalQtyRet,
        totalNetQty,
        totalGross.toFixed(2),
        totalRefunds.toFixed(2),
        totalNetRev.toFixed(2),
        totalCogs.toFixed(2),
        totalGrossProfit.toFixed(2),
      ],
      [],
      ['DETAILED EXPENSES FOR SELECTED DATES', dateRangeLabel],
      ['Date', 'Category', 'Expense Description', 'Payment Source', 'Recorded By', 'Notes', 'Amount'],
      ...(scopedExpenses.length === 0
        ? [['', '', 'No expenses recorded for these dates', '', '', '', '0.00']]
        : scopedExpenses.map((e) => [
            e.dateKey,
            e.category,
            e.title,
            e.paymentMethod === 'cash_drawer' ? 'Cash Drawer' : 'Bank / Card',
            e.recordedBy,
            e.notes,
            e.amount.toFixed(2),
          ])),
      ['', '', 'TOTAL OPERATING EXPENSES', '', '', '', totalExpenses.toFixed(2)],
      [],
      ['PERIOD SUMMARY (SALES & EXPENSES)', dateRangeLabel],
      ['Total Net Sales (All Categories)', kpis.netSales.toFixed(2)],
      ['Total Operating Expenses', totalExpenses.toFixed(2)],
      ['Net Cash / Sales After Expenses', roundMoney(kpis.netSales - totalExpenses).toFixed(2)],
      ['Est. Net Profit (After COGS, Tax & Expenses)', kpis.estNetProfit.toFixed(2)],
    ];

    downloadCsv(
      `brew-and-frost-sales-and-expenses-${catSlug}-${dateFileSlug}.csv`,
      [
        'Period',
        'SKU',
        'Product Name',
        'Category',
        'Qty Sold',
        'Qty Returned',
        'Net Qty',
        'Gross Sales',
        'Returns',
        'Net Revenue',
        'COGS',
        'Est. Gross Profit',
      ],
      rows,
    );
    showToast(
      `Exported ${selectedCategory === 'All' ? 'product sales' : selectedCategory} & detailed expenses CSV.`,
    );
  };

  const handleExportCategorySummaryCsv = () => {
    const rows =
      selectedCategory === 'All'
        ? categoryBreakdown
        : categoryBreakdown.filter((c) => c.category === selectedCategory);
    downloadCsv(
      `brew-and-frost-category-summary-${dateFileSlug}.csv`,
      [
        'Period',
        'Category',
        'Distinct Products Sold',
        'Qty Sold',
        'Qty Returned',
        'Net Qty',
        'Gross Sales',
        'Returns',
        'Net Revenue',
        'COGS',
        'Gross Profit',
        'Share (%)',
      ],
      rows.map((c) => [
        dateRangeLabel,
        c.category,
        c.productsCount,
        c.qtySold,
        c.qtyReturned,
        c.netQty,
        c.grossSales.toFixed(2),
        c.refunds.toFixed(2),
        c.netRevenue.toFixed(2),
        c.cogs.toFixed(2),
        c.grossProfit.toFixed(2),
        `${c.pct}%`,
      ]),
    );
    showToast('Exported category sales summary CSV.');
  };

  return (
    <div className="p-5 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-lg font-bold text-[#14221B]">
            Sales Analytics, Category Tracking &amp; Shift Drawer
          </h2>
          <p className="text-xs text-[#6B7E74]">
            Track sales by date, custom date range, or specific menu category, export CSV reports,
            and open/close shift drawers.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              subTab === 'daily'
                ? 'bg-[#DCFCE7] text-[#14532D]'
                : 'text-[#5C7266] hover:text-[#14221B]'
            }`}
          >
            Sales &amp; Category Report
          </button>
          <button
            type="button"
            onClick={() => setSubTab('shift')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              subTab === 'shift'
                ? 'bg-[#DCFCE7] text-[#14532D]'
                : 'text-[#5C7266] hover:text-[#14221B]'
            }`}
          >
            Shift Open / Close
          </button>
        </div>
      </div>

      {/* TAB 1: DAILY & RANGE SALES REPORT + SPECIFIC CATEGORY TRACKER */}
      {subTab === 'daily' && (
        <div className="space-y-5">
          {/* Date, Range & Specific Category Filter Bar */}
          <div className="bg-white border border-[#DCEAE0] rounded-xl p-4 space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Period Selector: Daily, Yesterday, Weekly, Monthly, Date Range, All Time */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg">
                  {(
                    [
                      { id: 'daily', label: 'Daily' },
                      { id: 'yesterday', label: 'Yesterday' },
                      { id: 'weekly', label: 'Weekly' },
                      { id: 'monthly', label: 'Monthly' },
                      { id: 'range', label: 'Date Range' },
                      { id: 'all', label: 'All Time' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setReportPeriod(opt.id);
                        if (opt.id === 'daily') setSelectedDate(today);
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                        reportPeriod === opt.id
                          ? 'bg-[#DCFCE7] text-[#14532D]'
                          : 'text-[#5C7266] hover:text-[#14221B]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {reportPeriod === 'daily' && (
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#16A34A]" />
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="h-8 px-2.5 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  </div>
                )}

                {reportPeriod === 'monthly' && (
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#16A34A]" />
                    <input
                      type="month"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="h-8 px-2.5 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  </div>
                )}

                {reportPeriod === 'range' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="h-8 px-2.5 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                    <span className="text-xs text-[#6B7E74]">to</span>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="h-8 px-2.5 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  </div>
                )}
              </div>

              {/* CSV Exports & Print */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCategorySummaryCsv}
                  className="h-8 px-3 rounded-lg bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-semibold text-[#14532D] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#16A34A]" />
                  Category Summary CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportProductSalesCsv}
                  className="h-8 px-3 rounded-lg bg-[#ECFDF5] border border-[#BBF7D0] hover:bg-[#DCFCE7] text-xs font-bold text-[#14532D] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#16A34A]" />
                  {selectedCategory === 'All'
                    ? 'Export Sales & Expenses CSV'
                    : `Export ${selectedCategory} & Expenses CSV`}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-8 px-3.5 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Report
                </button>
              </div>
            </div>

            {/* Specific Category Filter Row */}
            <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-[#EEF5F0]">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475A50]">
                <Filter className="w-3.5 h-3.5 text-[#16A34A]" />
                Track Category:
              </span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="h-8 px-3 text-xs font-semibold bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg text-[#14221B] focus:outline-none focus:border-[#22C55E]"
              >
                <option value="All">All Categories ({allCategories.length})</option>
                {allCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {selectedCategory !== 'All' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('All')}
                  className="text-xs font-medium text-[#15803D] hover:underline cursor-pointer"
                >
                  Reset to All Categories
                </button>
              )}
              <span className="ml-auto text-[11px] font-mono text-[#6B7E74]">
                Showing: {dateRangeLabel}
              </span>
            </div>
          </div>

          {/* Dedicated Specific Category Tracking Banner when a category is selected */}
          {selectedCategorySummary && (
            <div className="bg-[#ECFDF5] border border-[#86EFAC] rounded-xl p-4 grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <p className="text-[11px] font-semibold text-[#15803D]">Tracked Category</p>
                <p className="text-base font-bold text-[#14221B] mt-0.5">
                  {selectedCategorySummary.category}
                </p>
                <p className="text-[11px] font-mono text-[#475A50]">
                  {selectedCategorySummary.pct}% of period revenue
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#475A50]">Units Sold (Net)</p>
                <p className="text-lg font-mono font-bold tabular-nums text-[#14221B] mt-0.5">
                  {selectedCategorySummary.netQty}
                </p>
                <p className="text-[11px] font-mono text-[#6B7E74]">
                  {selectedCategorySummary.qtySold} sold · {selectedCategorySummary.qtyReturned}{' '}
                  returned
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#475A50]">Category Net Sales</p>
                <p className="text-lg font-mono font-bold tabular-nums text-[#14532D] mt-0.5">
                  {formatMoney(selectedCategorySummary.netRevenue, currency)}
                </p>
                <p className="text-[11px] font-mono text-[#6B7E74]">
                  Gross {formatMoney(selectedCategorySummary.grossSales, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#475A50]">Est. Gross Profit</p>
                <p className="text-lg font-mono font-bold tabular-nums text-[#15803D] mt-0.5">
                  {formatMoney(selectedCategorySummary.grossProfit, currency)}
                </p>
                <p className="text-[11px] font-mono text-[#6B7E74]">
                  COGS {formatMoney(selectedCategorySummary.cogs, currency)}
                </p>
              </div>
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={handleExportProductSalesCsv}
                  className="h-9 px-3.5 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download CSV
                </button>
              </div>
            </div>
          )}

          {/* Top Overall KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DCEAE0] rounded-xl p-4">
              <p className="text-xs text-[#6B7E74]">Total Net Sales</p>
              <p className="text-xl font-mono font-bold tabular-nums text-[#14221B] mt-1">
                {formatMoney(kpis.netSales, currency)}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6B7E74] mt-1">
                {kpis.orders} invoices · Avg {formatMoney(kpis.avgTicket, currency)}
              </p>
            </div>
            <div className="bg-white border border-[#DCEAE0] rounded-xl p-4">
              <p className="text-xs text-[#6B7E74]">Discounts &amp; Returns</p>
              <p className="text-xl font-mono font-bold tabular-nums text-amber-700 mt-1">
                {formatMoney(roundMoney(kpis.discounts + kpis.returnsTotal), currency)}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6B7E74] mt-1">
                Disc {formatMoney(kpis.discounts, currency)} · Ret{' '}
                {formatMoney(kpis.returnsTotal, currency)}
              </p>
            </div>
            <div className="bg-white border border-[#DCEAE0] rounded-xl p-4">
              <p className="text-xs text-[#6B7E74]">Operating Expenses</p>
              <p className="text-xl font-mono font-bold tabular-nums text-red-700 mt-1">
                {formatMoney(kpis.totalExpenses, currency)}
              </p>
              <p className="text-[11px] text-[#6B7E74] mt-1">
                {scopedExpenses.length} expense entries
              </p>
            </div>
            <div className="bg-white border border-[#DCEAE0] rounded-xl p-4">
              <p className="text-xs text-[#6B7E74]">Est. Net Profit</p>
              <p
                className={`text-xl font-mono font-bold tabular-nums mt-1 ${
                  kpis.estNetProfit >= 0 ? 'text-[#15803D]' : 'text-red-700'
                }`}
              >
                {formatMoney(kpis.estNetProfit, currency)}
              </p>
              <p className="text-[11px] text-[#6B7E74] mt-1">After COGS, tax &amp; expenses</p>
            </div>
          </div>

          {/* Analytics Row: Interactive Category Revenue Bars + Payment Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#14221B]">
                    Sales by Menu Category (Click any category to filter)
                  </h3>
                </div>
                <span className="text-xs font-mono text-[#6B7E74]">{dateRangeLabel}</span>
              </div>
              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-[#6B7E74] py-8 text-center">
                  Complete sales in Quick Billing to view category sales tracking.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {categoryBreakdown.map((c) => {
                    const active = selectedCategory === c.category;
                    return (
                      <button
                        key={c.category}
                        type="button"
                        onClick={() =>
                          setSelectedCategory(active ? 'All' : c.category)
                        }
                        className={`w-full text-left p-2 rounded-lg transition-colors cursor-pointer ${
                          active ? 'bg-[#ECFDF5] border border-[#86EFAC]' : 'hover:bg-[#F6FAF7]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-semibold text-[#14221B]">
                            {c.category}{' '}
                            <span className="text-[11px] font-mono text-[#6B7E74]">
                              ({c.netQty} sold)
                            </span>
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-[#14532D]">
                            {formatMoney(c.netRevenue, currency)} ({c.pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#EBF4EE] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              active ? 'bg-[#16A34A]' : 'bg-[#4ADE80]'
                            }`}
                            style={{ width: `${Math.max(4, c.pct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-3.5">
              <h3 className="text-sm font-bold text-[#14221B]">Payment Tender Breakdown</h3>
              <div className="space-y-2 text-xs">
                {[
                  { label: 'Cash Sales', val: paymentMix.cash, color: 'text-[#15803D]' },
                  { label: 'bKash Sales', val: paymentMix.bkash, color: 'text-[#E11D48]' },
                  { label: 'Nagad Sales', val: paymentMix.nagad, color: 'text-[#EA580C]' },
                  { label: 'Card Sales', val: paymentMix.card, color: 'text-[#14221B]' },
                  ...(paymentMix.qr > 0
                    ? [{ label: 'QR / Mobile (Legacy)', val: paymentMix.qr, color: 'text-[#16A34A]' }]
                    : []),
                  { label: 'Credit / Ledger Due', val: paymentMix.credit, color: 'text-amber-700' },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between py-2 border-b border-[#EEF5F0] last:border-b-0"
                  >
                    <span className="text-[#5C7266]">{row.label}</span>
                    <span className={`font-mono font-bold tabular-nums ${row.color}`}>
                      {formatMoney(row.val, currency)}
                    </span>
                  </div>
                ))}
              </div>

              {cashierPerformance.length > 0 && (
                <div className="pt-3.5 border-t border-[#E5F0E8] space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#5C7266]">
                    Cashier Performance
                  </h4>
                  <div className="space-y-1.5 text-xs">
                    {cashierPerformance.map((cp) => (
                      <div
                        key={cp.name}
                        className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-[#F6FAF7] border border-[#E5F0E8]"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#14221B] truncate">{cp.name}</p>
                          <p className="text-[11px] text-[#5C7266] tabular-nums">
                            {cp.orders} orders · Avg {formatMoney(cp.avgTicket, currency)}
                            {cp.voided > 0 ? ` · ${cp.voided} voided` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-[#15803D] shrink-0">
                          {formatMoney(cp.grossBilled, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Each Product Sale Details Table (Filtered by Date/Range & Selected Category) */}
          <div className="bg-white border border-[#DCEAE0] rounded-xl overflow-hidden print-a4">
            <div className="px-5 py-3.5 border-b border-[#DCEAE0] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#14221B]">
                  Product Sale Details —{' '}
                  {selectedCategory === 'All' ? 'All Categories' : selectedCategory}
                </h3>
                <p className="text-xs text-[#6B7E74]">
                  Period: {dateRangeLabel} · Itemized qty sold, returns, net revenue &amp; gross
                  profit.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#5C7266]">
                {filteredProductSalesRows.length} products
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                    <th className="py-2.5 px-4 font-semibold">SKU</th>
                    <th className="py-2.5 px-4 font-semibold">Product</th>
                    <th className="py-2.5 px-4 font-semibold">Category</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Qty Sold</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Returned</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Net Qty</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Gross Sales</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Net Revenue</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF5F0]">
                  {filteredProductSalesRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-[#6B7E74]">
                        No product sales recorded for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredProductSalesRows.map((row) => (
                      <tr key={row.productId} className="hover:bg-[#F6FAF7]">
                        <td className="py-2.5 px-4 font-mono text-[#6B7E74]">{row.sku}</td>
                        <td className="py-2.5 px-4 font-semibold text-[#14221B]">{row.name}</td>
                        <td className="py-2.5 px-4 text-[#475A50]">{row.category}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#14221B]">
                          {row.qtySold}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">
                          {row.qtyReturned}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-[#14221B]">
                          {row.netQty}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#5C7266]">
                          {formatMoney(row.grossRevenue, currency)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#14221B]">
                          {formatMoney(row.netRevenue, currency)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-[#15803D]">
                          {formatMoney(row.grossProfit, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {/* Detailed Expenses for the Same Selected Dates */}
            <div className="border-t border-[#DCEAE0]">
              <div className="px-5 py-3.5 bg-[#F6FAF7] border-b border-[#DCEAE0] flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#14221B]">
                    Detailed Expenses — {dateRangeLabel}
                  </h3>
                  <p className="text-xs text-[#6B7E74]">
                    Included automatically when you download the Sales &amp; Expenses CSV.
                  </p>
                </div>
                <span className="text-xs font-mono font-bold tabular-nums text-red-700">
                  Total: {formatMoney(kpis.totalExpenses, currency)} ({scopedExpenses.length})
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-white border-b border-[#DCEAE0] text-[#5C7266]">
                      <th className="py-2.5 px-4 font-semibold">Date</th>
                      <th className="py-2.5 px-4 font-semibold">Category</th>
                      <th className="py-2.5 px-4 font-semibold">Description</th>
                      <th className="py-2.5 px-4 font-semibold">Source</th>
                      <th className="py-2.5 px-4 font-semibold">Recorded By</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF5F0]">
                    {scopedExpenses.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-[#6B7E74]">
                          No expenses recorded for this date range.
                        </td>
                      </tr>
                    ) : (
                      scopedExpenses.map((exp) => (
                        <tr key={exp.id} className="hover:bg-[#F6FAF7]">
                          <td className="py-2.5 px-4 font-mono tabular-nums text-[#5C7266]">
                            {exp.dateKey}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-[#2E4237]">{exp.category}</td>
                          <td className="py-2.5 px-4">
                            <span className="font-semibold text-[#14221B]">{exp.title}</span>
                            {exp.notes && (
                              <span className="block text-[11px] text-[#6B7E74]">{exp.notes}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-[#475A50]">
                            {exp.paymentMethod === 'cash_drawer' ? 'Cash Drawer' : 'Bank / Card'}
                          </td>
                          <td className="py-2.5 px-4 text-[#5C7266]">{exp.recordedBy}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-red-700">
                            {formatMoney(exp.amount, currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Invoice History Log with 80mm Reprint & Void Order */}
          <div className="bg-white border border-[#DCEAE0] rounded-xl overflow-hidden no-print">
            <div className="px-5 py-3.5 border-b border-[#DCEAE0] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#14221B]">
                Invoices ({scopedInvoices.length})
              </h3>
              {voidedScopedCount > 0 && (
                <span className="text-xs font-mono font-semibold text-red-700">
                  {voidedScopedCount} voided (excluded from revenue)
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                    <th className="py-2.5 px-4 font-semibold">Invoice #</th>
                    <th className="py-2.5 px-4 font-semibold">Date &amp; Time</th>
                    <th className="py-2.5 px-4 font-semibold">Guest / Serial</th>
                    <th className="py-2.5 px-4 font-semibold">Service</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold">Payment</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Total</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF5F0]">
                  {scopedInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[#6B7E74]">
                        No invoices recorded for this date/range.
                      </td>
                    </tr>
                  ) : (
                    scopedInvoices.map((inv) => {
                      const isVoided = inv.status === 'voided';
                      return (
                        <tr
                          key={inv.id}
                          className={isVoided ? 'bg-red-50/35' : 'hover:bg-[#F6FAF7]'}
                        >
                          <td
                            className={`py-2.5 px-4 font-mono font-semibold ${
                              isVoided ? 'line-through text-red-700' : 'text-[#14221B]'
                            }`}
                          >
                            {typeof inv.tokenNumber === 'number' && inv.tokenNumber > 0 && (
                              <span className="mr-1.5 inline-block px-1.5 py-0.5 rounded bg-[#DCFCE7] text-[#14532D] text-[10px] font-bold no-underline">
                                #{String(inv.tokenNumber).padStart(2, '0')}
                              </span>
                            )}
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-[#6B7E74]">
                            {inv.dateKey} · {inv.timeText}
                          </td>
                          <td className="py-2.5 px-4 text-[#2E4237]">
                            {inv.customerName}
                            {inv.customerSerial && (
                              <span className="ml-1.5 font-mono text-[11px] text-[#15803D]">
                                {inv.customerSerial}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-[#5C7266]">
                            {inv.serviceType === 'dine-in' ? 'Dine In' : 'Take Away'}
                          </td>
                          <td className="py-2.5 px-4">
                            {isVoided ? (
                              <span
                                className="text-[11px] font-bold text-red-700"
                                title={
                                  inv.voidReason
                                    ? `${inv.voidReason} (Auth: ${inv.voidAuthorizedBy || 'Admin'})`
                                    : undefined
                                }
                              >
                                Voided
                              </span>
                            ) : inv.status === 'returned' ? (
                              <span className="text-[11px] font-semibold text-red-700">
                                Returned
                              </span>
                            ) : inv.status === 'partial_return' ? (
                              <span className="text-[11px] font-semibold text-amber-700">
                                Partial Return
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-[#15803D]">
                                Completed
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-[11px] text-[#5C7266]">
                            {inv.paymentMethod === 'bkash'
                              ? 'bKash'
                              : inv.paymentMethod === 'nagad'
                                ? 'Nagad'
                                : inv.paymentMethod === 'cash'
                                  ? 'Cash'
                                  : inv.paymentMethod === 'card'
                                    ? 'Card'
                                    : inv.paymentMethod === 'credit'
                                      ? 'Due'
                                      : inv.paymentMethod === 'split'
                                        ? 'Split'
                                        : 'QR'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-bold tabular-nums ${
                              isVoided ? 'line-through text-red-600' : 'text-[#14221B]'
                            }`}
                          >
                            {formatMoney(inv.grandTotal, currency)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setReprintInvoice(inv)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                80mm
                              </button>
                              {!isVoided && (
                                <button
                                  type="button"
                                  onClick={() => setVoidTarget(inv)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Void
                                </button>
                              )}
                            </div>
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
      )}

      {/* TAB 2: SHIFT OPENING & CLOSING DRAWER Z-REPORT */}
      {subTab === 'shift' && (
        <div className="space-y-5">
          {!activeShift ? (
            <div className="bg-white border border-[#DCEAE0] rounded-xl p-6 max-w-md space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
                  <DoorOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#14221B]">Open New Shift</h3>
                  <p className="text-xs text-[#6B7E74]">
                    Enter starting cash drawer float to open your register shift.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  className="flex-1 h-10 px-3 text-sm font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
                <button
                  type="button"
                  onClick={() => openShift(parseFloat(openingFloat) || 0)}
                  className="h-10 px-5 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold cursor-pointer"
                >
                  Open Shift
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#15803D]">Active Open Shift</p>
                    <h3 className="text-base font-bold text-[#14221B] mt-0.5">
                      Opened {activeShift.dateKey} · {activeShift.openedAtText}
                    </h3>
                    <p className="text-xs text-[#6B7E74]">Staff: {activeShift.staffName}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#6B7E74]">Expected Drawer Cash</p>
                    <p className="text-2xl font-mono font-bold tabular-nums text-[#15803D]">
                      {formatMoney(activeShift.expectedCash, currency)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0] text-xs">
                  <div>
                    <p className="text-[#6B7E74]">Opening Float</p>
                    <p className="font-mono font-bold tabular-nums text-[#14221B] mt-0.5">
                      {formatMoney(activeShift.openingFloat, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B7E74]">Cash Pay-In / Pay-Out</p>
                    <p className="font-mono font-bold tabular-nums text-[#14221B] mt-0.5">
                      {activeShift.cashEvents.length} logged
                    </p>
                  </div>
                </div>

                {/* Cash Pay-In / Pay-Out Form */}
                <div className="space-y-2 pt-2 border-t border-[#EEF5F0]">
                  <p className="text-xs font-semibold text-[#14221B]">
                    Record Cash Pay-In / Pay-Out
                  </p>
                  <div className="grid grid-cols-12 gap-2">
                    <select
                      value={cashEventType}
                      onChange={(e) =>
                        setCashEventType(e.target.value as 'pay_in' | 'pay_out')
                      }
                      className="col-span-3 h-9 px-2 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                    >
                      <option value="pay_out">Pay-Out (-)</option>
                      <option value="pay_in">Pay-In (+)</option>
                    </select>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      placeholder="Amount"
                      value={cashEventAmt}
                      onChange={(e) => setCashEventAmt(e.target.value)}
                      className="col-span-3 h-9 px-2.5 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Reason (e.g., milk purchase, change)"
                      value={cashEventReason}
                      onChange={(e) => setCashEventReason(e.target.value)}
                      className="col-span-4 h-9 px-2.5 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const val = parseFloat(cashEventAmt) || 0;
                        if (val <= 0) return;
                        await addShiftCashEvent(cashEventType, val, cashEventReason);
                        setCashEventAmt('');
                        setCashEventReason('');
                      }}
                      className="col-span-2 h-9 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#14532D] text-xs font-bold cursor-pointer"
                    >
                      Log
                    </button>
                  </div>
                </div>

                {activeShift.cashEvents.length > 0 && (
                  <div className="divide-y divide-[#EEF5F0] border border-[#DCEAE0] rounded-lg">
                    {activeShift.cashEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between px-3.5 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-[#14221B]">{ev.reason}</span>
                          <span className="text-[#6B7E74] ml-2 font-mono text-[11px]">
                            {ev.timeText}
                          </span>
                        </div>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            ev.type === 'pay_in' ? 'text-[#15803D]' : 'text-red-600'
                          }`}
                        >
                          {ev.type === 'pay_in' ? '+' : '-'}
                          {formatMoney(ev.amount, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Close Shift Z-Report */}
              <div className="lg:col-span-5 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#ECFDF5] text-[#15803D] flex items-center justify-center">
                    <DoorClosed className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#14221B]">
                      Close Shift &amp; Save Z-Report
                    </h3>
                    <p className="text-[11px] text-[#6B7E74]">
                      Count cash drawer to reconcile over/short variance.
                    </p>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475A50] mb-1">
                    Counted Drawer Cash ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={activeShift.expectedCash.toFixed(0)}
                    value={countedCash}
                    onChange={(e) => setCountedCash(e.target.value)}
                    className="w-full h-10 px-3 text-base font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                {countedCash !== '' && (
                  <div className="p-3 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0] flex items-center justify-between text-xs">
                    <span className="text-[#5C7266]">Cash Variance</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        (parseFloat(countedCash) || 0) - activeShift.expectedCash === 0
                          ? 'text-[#15803D]'
                          : 'text-amber-700'
                      }`}
                    >
                      {formatMoney(
                        roundMoney(
                          (parseFloat(countedCash) || 0) - activeShift.expectedCash,
                        ),
                        currency,
                      )}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    const c = parseFloat(countedCash);
                    if (Number.isNaN(c)) {
                      showToast('Enter the counted cash amount first.', 'error');
                      return;
                    }
                    const closed = await closeShift(c, activeShift.expectedCash);
                    setCountedCash('');
                    if (closed) {
                      setZReportShift(closed);
                    }
                  }}
                  className="w-full h-10 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold cursor-pointer"
                >
                  Close Shift &amp; Print 80mm Z-Report
                </button>
              </div>
            </div>
          )}

          {/* Archived Shifts */}
          <div className="bg-white border border-[#DCEAE0] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCEAE0] flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#16A34A]" />
              <h3 className="text-sm font-bold text-[#14221B]">Shift History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                    <th className="py-2.5 px-4 font-semibold">Date &amp; Opened</th>
                    <th className="py-2.5 px-4 font-semibold">Staff</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Opening Float</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Expected</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Counted</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Variance</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Z-Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF5F0]">
                  {shifts.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F6FAF7]">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[#5C7266]">
                        {s.dateKey} · {s.openedAtText}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[#14221B]">{s.staffName}</td>
                      <td
                        className={`py-2.5 px-4 font-semibold ${
                          s.status === 'open' ? 'text-[#15803D]' : 'text-[#6B7E74]'
                        }`}
                      >
                        {s.status === 'open' ? 'Open' : `Closed ${s.closedAtText}`}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatMoney(s.openingFloat, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatMoney(s.expectedCash, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {s.status === 'closed' ? formatMoney(s.countedCash, currency) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                          s.variance === 0 ? 'text-[#15803D]' : 'text-amber-700'
                        }`}
                      >
                        {s.status === 'closed' ? formatMoney(s.variance, currency) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setZReportShift(s)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {s.status === 'closed' ? '80mm Z-Report' : '80mm X-Report'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {reprintInvoice && (
        <BillPrintModal
          invoice={reprintInvoice}
          settings={settings}
          isReprint
          onClose={() => setReprintInvoice(null)}
        />
      )}

      {voidTarget && (
        <VoidOrderModal
          invoice={voidTarget}
          onClose={() => setVoidTarget(null)}
        />
      )}

      {zReportShift && (
        <ShiftZReportModal
          shift={zReportShift}
          invoices={invoices}
          returns={returns}
          expenses={expenses}
          settings={settings}
          onClose={() => setZReportShift(null)}
        />
      )}
    </div>
  );
}
