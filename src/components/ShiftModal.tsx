import React, { useMemo, useState } from 'react';
import { CheckCircle2, DoorClosed, DoorOpen, Plus, Printer, Wallet, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatMoney, roundMoney } from '../lib/utils';
import { ShiftSession } from '../types/pos';
import { ShiftZReportModal } from './ShiftZReportModal';

interface Props {
  mode: 'open' | 'close';
  onClose: () => void;
}

export function ShiftModal({ mode, onClose }: Props) {
  const {
    activeStaff,
    activeShift,
    settings,
    invoices,
    returns,
    expenses,
    openShift,
    addShiftCashEvent,
    closeShift,
    showToast,
  } = usePos();

  const isAdmin = activeStaff?.role === 'admin';
  const currency = settings?.currency || '৳';
  const [openingFloat, setOpeningFloat] = useState('2000');
  const [countedCash, setCountedCash] = useState(
    isAdmin && activeShift ? String(activeShift.expectedCash) : '',
  );
  const [eventType, setEventType] = useState<'pay_in' | 'pay_out'>('pay_out');
  const [eventAmt, setEventAmt] = useState('');
  const [eventReason, setEventReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [closedShift, setClosedShift] = useState<ShiftSession | null>(null);
  const [showZReport, setShowZReport] = useState(false);

  const variance = useMemo(() => {
    if (!activeShift || countedCash === '') return 0;
    return roundMoney((parseFloat(countedCash) || 0) - activeShift.expectedCash);
  }, [activeShift, countedCash]);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await openShift(Math.max(0, parseFloat(openingFloat) || 0));
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift || busy) return;
    const counted = parseFloat(countedCash);
    if (Number.isNaN(counted) || counted < 0) {
      showToast('Please enter the cash counted in the drawer.', 'error');
      return;
    }
    setBusy(true);
    try {
      const closed = await closeShift(counted, activeShift.expectedCash);
      if (closed) {
        setClosedShift(closed);
        if (isAdmin) {
          setShowZReport(true);
        }
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  if (showZReport && closedShift) {
    return (
      <ShiftZReportModal
        shift={closedShift}
        settings={settings}
        invoices={invoices}
        returns={returns}
        expenses={expenses}
        onClose={() => {
          setShowZReport(false);
          onClose();
        }}
      />
    );
  }

  return (
    <div className="no-print fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5F0E8] bg-[#F7FAF8]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
              {closedShift ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : mode === 'open' ? (
                <DoorOpen className="w-5 h-5" />
              ) : (
                <DoorClosed className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-[#14221B]">
                {closedShift
                  ? 'Shift Closed'
                  : mode === 'open'
                    ? 'Open Shift'
                    : 'Close Shift'}
              </h3>
              <p className="text-xs text-[#5C7266]">
                {closedShift
                  ? 'Your shift summary and Z-Report have been saved.'
                  : mode === 'open'
                    ? 'Enter starting cash to begin taking orders.'
                    : activeShift
                      ? `Started ${activeShift.openedAtText} by ${activeShift.staffName}`
                      : 'No active shift'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-[#DCEAE0] bg-white hover:bg-[#F2F7F4] flex items-center justify-center text-[#475A50] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {closedShift ? (
          <div className="p-6 space-y-5">
            <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] space-y-1.5 text-center">
              <p className="text-sm font-bold text-[#14532D]">Shift Completed Successfully</p>
              <p className="text-xs text-[#15803D]">
                Counted Cash Recorded:{' '}
                <span className="font-bold tabular-nums">
                  {formatMoney(closedShift.countedCash, currency)}
                </span>
              </p>
              <p className="text-[11px] text-[#475A50]">
                Print the 80mm Z-Report slip below to hand over with your cash drawer.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 text-sm font-semibold text-[#475A50] bg-white border border-[#DCEAE0] rounded-xl hover:bg-[#F7FAF8] cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => setShowZReport(true)}
                className="h-11 px-5 inline-flex items-center gap-2 text-sm font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-xl transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print 80mm Z-Report
              </button>
            </div>
          </div>
        ) : mode === 'open' ? (
          <form onSubmit={handleOpenShift} className="p-6 space-y-5">
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-[#14221B]">
                Starting Cash in Drawer ({currency})
              </label>
              <div className="relative">
                <Wallet className="w-4 h-4 text-[#6B7E74] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  autoFocus
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  className="w-full h-12 pl-10 pr-4 text-base font-bold tabular-nums bg-[#F7FAF8] border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {['0', '1000', '2000', '3000', '5000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setOpeningFloat(amt)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                      openingFloat === amt
                        ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                        : 'bg-white border-[#DCEAE0] text-[#475A50] hover:bg-[#F7FAF8]'
                    }`}
                  >
                    {formatMoney(Number(amt), currency)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#EEF5F0]">
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 text-sm font-semibold text-[#475A50] bg-white border border-[#DCEAE0] rounded-xl hover:bg-[#F7FAF8] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-11 px-6 text-sm font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Opening…' : 'Start Shift'}
              </button>
            </div>
          </form>
        ) : activeShift ? (
          <form onSubmit={handleCloseShift} className="p-6 space-y-5">
            {isAdmin ? (
              <>
                <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[#F7FAF8] border border-[#DCEAE0] text-xs">
                  <div>
                    <p className="text-[#5C7266]">Starting Cash</p>
                    <p className="text-base font-bold tabular-nums text-[#14221B] mt-0.5">
                      {formatMoney(activeShift.openingFloat, currency)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[#5C7266]">Expected Cash in Drawer</p>
                    <p className="text-base font-bold tabular-nums text-[#15803D] mt-0.5">
                      {formatMoney(activeShift.expectedCash, currency)}
                    </p>
                  </div>
                </div>

                {/* Admin quick Pay-In / Pay-Out */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#2E4237]">
                    Cash Pay-In / Pay-Out (Optional)
                  </p>
                  <div className="grid grid-cols-12 gap-2">
                    <select
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value as 'pay_in' | 'pay_out')}
                      className="col-span-4 h-9 px-2 text-xs bg-[#F7FAF8] border border-[#DCEAE0] rounded-lg"
                    >
                      <option value="pay_out">Pay-Out (-)</option>
                      <option value="pay_in">Pay-In (+)</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="Amount"
                      value={eventAmt}
                      onChange={(e) => setEventAmt(e.target.value)}
                      className="col-span-3 h-9 px-2.5 text-xs tabular-nums bg-[#F7FAF8] border border-[#DCEAE0] rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Note"
                      value={eventReason}
                      onChange={(e) => setEventReason(e.target.value)}
                      className="col-span-3 h-9 px-2.5 text-xs bg-[#F7FAF8] border border-[#DCEAE0] rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const amt = parseFloat(eventAmt) || 0;
                        if (amt <= 0) return;
                        await addShiftCashEvent(eventType, amt, eventReason);
                        setEventAmt('');
                        setEventReason('');
                      }}
                      className="col-span-2 h-9 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#14532D] flex items-center justify-center cursor-pointer"
                      title="Record cash event"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] text-xs text-[#14532D] leading-relaxed">
                Count all physical cash notes inside the register drawer and type the total below
                to finish your shift.
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-[#14221B]">
                Total Cash Counted in Drawer ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                autoFocus
                placeholder="Enter counted cash amount"
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                className="w-full h-12 px-4 text-base font-bold tabular-nums bg-[#F7FAF8] border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E] focus:bg-white"
              />
              {isAdmin && countedCash !== '' && (
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[#5C7266]">Over / Short Difference</span>
                  <span
                    className={`font-bold tabular-nums ${
                      variance >= 0 ? 'text-[#15803D]' : 'text-red-600'
                    }`}
                  >
                    {variance > 0 ? '+' : ''}
                    {formatMoney(variance, currency)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#EEF5F0]">
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 text-sm font-semibold text-[#475A50] bg-white border border-[#DCEAE0] rounded-xl hover:bg-[#F7FAF8] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-11 px-6 text-sm font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Closing…' : 'Finish & Close Shift'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 text-sm text-[#5C7266]">No active shift to close.</div>
        )}
      </div>
    </div>
  );
}
