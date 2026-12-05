import React, { useMemo, useState } from 'react';
import { Download, Printer, Wallet, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { downloadCsv, formatMoney, getTodayDateKey, roundMoney } from '../lib/utils';

export function LedgersView() {
  const { customers, suppliers, ledgerEntries, settings, recordLedgerPayment } = usePos();
  const currency = settings?.currency || '৳';

  const [partyTab, setPartyTab] = useState<'customer' | 'supplier'>('customer');
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [payModal, setPayModal] = useState<{
    partyType: 'customer' | 'supplier';
    partyId: string;
    partyName: string;
    currentDue: number;
  } | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payNotes, setPayNotes] = useState('');

  const partyList = useMemo(() => {
    if (partyTab === 'customer') {
      return customers.map((c) => {
        const entries = ledgerEntries.filter(
          (e) => e.partyType === 'customer' && e.partyId === c.id,
        );
        const totalDebit = roundMoney(entries.reduce((s, e) => s + e.debit, 0));
        const totalCredit = roundMoney(entries.reduce((s, e) => s + e.credit, 0));
        return {
          id: c.id,
          name: c.name,
          subtitle: `${c.serialNumber} · ${c.phone || 'No phone'}`,
          totalDebit,
          totalCredit,
          balance: roundMoney(c.balanceDue),
        };
      });
    }
    return suppliers.map((s) => {
      const entries = ledgerEntries.filter(
        (e) => e.partyType === 'supplier' && e.partyId === s.id,
      );
      const totalDebit = roundMoney(entries.reduce((s, e) => s + e.debit, 0));
      const totalCredit = roundMoney(entries.reduce((s, e) => s + e.credit, 0));
      return {
        id: s.id,
        name: s.name,
        subtitle: `${s.contactPerson || 'Vendor'} · ${s.phone || 'No phone'}`,
        totalDebit,
        totalCredit,
        balance: roundMoney(s.balancePayable),
      };
    });
  }, [partyTab, customers, suppliers, ledgerEntries]);

  const filteredEntries = useMemo(() => {
    return ledgerEntries.filter((e) => {
      if (e.partyType !== partyTab) return false;
      if (selectedPartyId && e.partyId !== selectedPartyId) return false;
      return true;
    });
  }, [ledgerEntries, partyTab, selectedPartyId]);

  const totalOutstanding = useMemo(
    () => roundMoney(partyList.reduce((s, p) => s + Math.max(0, p.balance), 0)),
    [partyList],
  );

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    const amt = parseFloat(payAmount) || 0;
    if (amt <= 0) return;
    await recordLedgerPayment({
      partyType: payModal.partyType,
      partyId: payModal.partyId,
      partyName: payModal.partyName,
      amount: amt,
      paymentMethod: payMethod,
      notes: payNotes,
    });
    setPayModal(null);
    setPayAmount('');
    setPayNotes('');
  };

  const handleExportCsv = () => {
    downloadCsv(
      `brew-and-frost-${partyTab}-ledger-${getTodayDateKey()}.csv`,
      ['Date', 'Account', 'Type', 'Reference', 'Debit', 'Credit', 'Method', 'Notes'],
      filteredEntries.map((e) => [
        e.dateKey,
        e.partyName,
        e.entryType,
        e.referenceNo,
        e.debit.toFixed(2),
        e.credit.toFixed(2),
        e.paymentMethod,
        e.notes,
      ]),
    );
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-[#14221B]">
            Customer &amp; Supplier Ledgers
          </h2>
          <p className="text-xs text-[#5C7266] mt-0.5">
            Track receivables, payables, credit invoices, return credits, and payment settlements.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setPartyTab('customer');
                setSelectedPartyId('');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                partyTab === 'customer'
                  ? 'bg-[#DCFCE7] text-[#14532D] font-semibold'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              Customer Ledger ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setPartyTab('supplier');
                setSelectedPartyId('');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                partyTab === 'supplier'
                  ? 'bg-[#DCFCE7] text-[#14532D] font-semibold'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              Supplier Ledger ({suppliers.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-medium text-[#2E4237] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3 rounded-xl bg-[#DCFCE7] text-[#14532D] font-semibold text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Account Summary Balances */}
      <div className="bg-white border border-[#DCEAE0] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCEAE0] flex items-center justify-between bg-[#F6FAF7]">
          <h3 className="text-sm font-semibold text-[#14221B]">
            {partyTab === 'customer' ? 'Customer Accounts' : 'Supplier Accounts'}
          </h3>
          <span className="text-xs font-mono tabular-nums text-[#475A50]">
            Total {partyTab === 'customer' ? 'Receivable' : 'Payable'}:{' '}
            <strong className="text-[#14221B]">{formatMoney(totalOutstanding, currency)}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCEAE0] text-[#5C7266]">
                <th className="py-3 px-4 font-medium">Account</th>
                <th className="py-3 px-4 font-medium text-right">
                  {partyTab === 'customer' ? 'Total Billed' : 'Total Purchased'}
                </th>
                <th className="py-3 px-4 font-medium text-right">Paid / Credits</th>
                <th className="py-3 px-4 font-medium text-right">Balance Due</th>
                <th className="py-3 px-4 font-medium text-right no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF5F0]">
              {partyList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#6B7E74]">
                    No {partyTab} accounts yet.
                  </td>
                </tr>
              ) : (
                partyList.map((p) => {
                  const active = selectedPartyId === p.id;
                  return (
                    <tr
                      key={p.id}
                      className={active ? 'bg-[#ECFDF5]' : 'hover:bg-[#F6FAF7]'}
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedPartyId(active ? '' : p.id)
                          }
                          className="text-left cursor-pointer"
                        >
                          <p className="font-semibold text-[#14221B]">{p.name}</p>
                          <p className="text-[11px] font-mono text-[#5C7266]">{p.subtitle}</p>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#2E4237]">
                        {formatMoney(p.totalDebit, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {formatMoney(p.totalCredit, currency)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                          p.balance > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatMoney(p.balance, currency)}
                      </td>
                      <td className="py-3 px-4 text-right no-print">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPartyId(active ? '' : p.id)}
                            className="text-xs text-[#475A50] hover:text-[#14221B] cursor-pointer"
                          >
                            {active ? 'Show All' : 'Statement'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPayModal({
                                partyType: partyTab,
                                partyId: p.id,
                                partyName: p.name,
                                currentDue: p.balance,
                              });
                              setPayAmount(p.balance > 0 ? p.balance.toFixed(2) : '');
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Wallet className="w-3 h-3" />
                            Record Payment
                          </button>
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

      {/* Chronological Ledger Statement */}
      <div className="bg-white border border-[#DCEAE0] rounded-2xl overflow-hidden print-a4">
        <div className="px-5 py-3.5 border-b border-[#DCEAE0] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#14221B]">
            Transaction Statement{' '}
            {selectedPartyId
              ? `— ${partyList.find((x) => x.id === selectedPartyId)?.name || ''}`
              : '(All Accounts)'}
          </h3>
          <span className="text-xs font-mono tabular-nums text-[#5C7266]">
            {filteredEntries.length} entries
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Account</th>
                <th className="py-3 px-4 font-medium">Reference</th>
                <th className="py-3 px-4 font-medium">Entry Type</th>
                <th className="py-3 px-4 font-medium">Notes</th>
                <th className="py-3 px-4 font-medium text-right">Debit</th>
                <th className="py-3 px-4 font-medium text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF5F0]">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#6B7E74]">
                    No ledger transactions recorded for this selection yet.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((e) => (
                  <tr key={e.id} className="hover:bg-[#F6FAF7]">
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5C7266]">
                      {e.dateKey}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#14221B]">{e.partyName}</td>
                    <td className="py-3 px-4 font-mono text-[#15803D]">{e.referenceNo}</td>
                    <td className="py-3 px-4 capitalize text-[#475A50]">
                      {e.entryType.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-[#5C7266]">{e.notes}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#14221B]">
                      {e.debit > 0 ? formatMoney(e.debit, currency) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {e.credit > 0 ? formatMoney(e.credit, currency) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordPayment}
            className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0]">
              <div>
                <h3 className="text-base font-semibold text-[#14221B]">
                  Record {payModal.partyType === 'customer' ? 'Customer' : 'Supplier'} Payment
                </h3>
                <p className="text-xs text-[#5C7266]">
                  {payModal.partyName} · Current Balance{' '}
                  {formatMoney(payModal.currentDue, currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModal(null)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#475A50] mb-1">
                  Payment Amount ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475A50] mb-1">
                  Payment Method
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                >
                  <option value="cash">Cash (Updates Open Shift Drawer)</option>
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="bank_card">Bank / Card Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475A50] mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={180}
                  placeholder="Receipt or transfer reference…"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayModal(null)}
                className="px-4 py-2 text-xs text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer"
              >
                Post Payment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
