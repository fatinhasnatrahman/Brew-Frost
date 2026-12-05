import React, { useMemo, useState } from 'react';
import { Download, Plus, Printer, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { usePos } from '../context/PosContext';
import { downloadCsv, formatMoney, getTodayDateKey, roundMoney } from '../lib/utils';
import { EXPENSE_CATEGORIES, Expense, ExpenseCategory } from '../types/pos';

export function ExpensesView() {
  const { expenses, settings, activeStaff, createExpense, deleteExpense } = usePos();
  const currency = settings?.currency || '৳';
  const today = getTodayDateKey();
  const isAdmin = activeStaff?.role === 'admin';

  const [dateFilter, setDateFilter] = useState(isAdmin ? '' : today);
  const [catFilter, setCatFilter] = useState<'All' | ExpenseCategory>('All');
  const [showAdd, setShowAdd] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [dateKey, setDateKey] = useState(getTodayDateKey());
  const [category, setCategory] = useState<ExpenseCategory>('Supplies & Milk');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash_drawer' | 'bank_card'>(
    'cash_drawer',
  );
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      if (dateFilter && e.dateKey !== dateFilter) return false;
      if (catFilter !== 'All' && e.category !== catFilter) return false;
      return true;
    });
  }, [expenses, dateFilter, catFilter]);

  const totals = useMemo(() => {
    const total = filtered.reduce((s, e) => s + e.amount, 0);
    const cash = filtered
      .filter((e) => e.paymentMethod === 'cash_drawer')
      .reduce((s, e) => s + e.amount, 0);
    const bank = filtered
      .filter((e) => e.paymentMethod === 'bank_card')
      .reduce((s, e) => s + e.amount, 0);
    return {
      total: roundMoney(total),
      cash: roundMoney(cash),
      bank: roundMoney(bank),
    };
  }, [filtered]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount) || 0;
    if (!title.trim() || amt <= 0) return;
    setSaving(true);
    try {
      await createExpense({
        dateKey,
        category,
        title,
        amount: amt,
        paymentMethod,
        notes,
      });
      setTitle('');
      setAmount('');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `brew-and-frost-expense-report-${dateFilter || 'all'}.csv`,
      ['Date', 'Category', 'Title', 'Payment Source', 'Recorded By', 'Notes', 'Amount'],
      filtered.map((e) => [
        e.dateKey,
        e.category,
        e.title,
        e.paymentMethod === 'cash_drawer' ? 'Cash Drawer' : 'Bank / Card',
        e.recordedBy,
        e.notes,
        e.amount.toFixed(2),
      ]),
    );
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-[#14221B]">Expense List Report</h2>
          <p className="text-xs text-[#5C7266] mt-0.5">
            Track daily cafe overhead, cash drawer payouts, utilities, and operating costs.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            onClick={() => setShowAdd(true)}
            className="h-9 px-4 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] font-bold text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Total Expenses</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-[#14221B] mt-1">
            {formatMoney(totals.total, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Paid from Cash Drawer</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-amber-700 mt-1">
            {formatMoney(totals.cash, currency)}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Paid via Bank / Card</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-[#15803D] mt-1">
            {formatMoney(totals.bank, currency)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 no-print">
        <button
          type="button"
          onClick={() => setDateFilter(today)}
          className={`h-9 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
            dateFilter === today
              ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
              : 'bg-white border-[#DCEAE0] text-[#475A50]'
          }`}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => setDateFilter('')}
          className={`h-9 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
            dateFilter === ''
              ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
              : 'bg-white border-[#DCEAE0] text-[#475A50]'
          }`}
        >
          All Dates
        </button>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="h-9 px-3 text-xs font-mono bg-white border border-[#DCEAE0] rounded-xl"
        />
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as 'All' | ExpenseCategory)}
          className="h-9 px-3 text-xs bg-white border border-[#DCEAE0] rounded-xl"
        >
          <option value="All">All Categories</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {(dateFilter || catFilter !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setCatFilter('All');
            }}
            className="text-xs text-[#15803D] hover:underline cursor-pointer"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Expense Table */}
      <div className="bg-white border border-[#DCEAE0] rounded-2xl overflow-hidden print-a4">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Description</th>
                <th className="py-3 px-4 font-medium">Source</th>
                <th className="py-3 px-4 font-medium">Recorded By</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                {isAdmin && (
                  <th className="py-3 px-4 font-medium text-right no-print">Delete</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF5F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="py-10 text-center text-[#6B7E74]">
                    No expenses logged for this selection.
                  </td>
                </tr>
              ) : (
                filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#F6FAF7]">
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5C7266]">
                      {exp.dateKey}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#2E4237]">{exp.category}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#14221B]">{exp.title}</p>
                      {exp.notes && <p className="text-[11px] text-[#6B7E74]">{exp.notes}</p>}
                    </td>
                    <td className="py-3 px-4 text-[#475A50]">
                      {exp.paymentMethod === 'cash_drawer' ? 'Cash Drawer' : 'Bank / Card'}
                    </td>
                    <td className="py-3 px-4 text-[#5C7266]">{exp.recordedBy}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#14221B]">
                      {formatMoney(exp.amount, currency)}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right no-print">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
                          className="p-1 text-[#6B7E74] hover:text-red-600 cursor-pointer"
                          aria-label="Delete expense"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Expense Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0]">
              <h3 className="text-base font-semibold text-[#14221B]">Log Cafe Expense</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={dateKey}
                    onChange={(e) => setDateKey(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475A50] mb-1">
                  Expense Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Fresh oat milk delivery, espresso machine gasket…"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Amount ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475A50] mb-1">
                    Paid From
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as 'cash_drawer' | 'bank_card')
                    }
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  >
                    <option value="cash_drawer">Cash Drawer (Updates Shift)</option>
                    <option value="bank_card">Bank / Business Card</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#475A50] mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={220}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 text-xs text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Expense Entry?"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.title}" (${formatMoney(deleteTarget.amount, currency)})? If this was paid from the current open shift's cash drawer, the cash will be automatically restored to the register.`
            : ''
        }
        confirmLabel="Delete Expense"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await deleteExpense(deleteTarget.id);
            setDeleteTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
