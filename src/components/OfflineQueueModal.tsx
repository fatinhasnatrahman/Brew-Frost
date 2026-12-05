import React, { useState } from 'react';
import {
  AlertTriangle,
  CloudOff,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatMoney } from '../lib/utils';

interface Props {
  onClose: () => void;
}

export function OfflineQueueModal({ onClose }: Props) {
  const {
    queuedOrders,
    syncingQueue,
    isOnline,
    activeStaff,
    activeShift,
    settings,
    syncOfflineQueue,
    retryQueuedOrder,
    discardQueuedOrder,
  } = usePos();

  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [confirmDiscardId, setConfirmDiscardId] = useState<string | null>(null);

  const currency = settings?.currency || '৳';
  const isAdmin = activeStaff?.role === 'admin';
  const pendingCount = queuedOrders.filter((q) => q.status === 'pending' || q.status === 'syncing').length;
  const failedCount = queuedOrders.filter((q) => q.status === 'failed').length;

  const handleRetry = async (orderId: string, useCurrentShift = false) => {
    setRetryingId(orderId);
    try {
      await retryQueuedOrder(orderId, useCurrentShift);
    } finally {
      setRetryingId(null);
    }
  };

  const handleDiscard = async (orderId: string) => {
    await discardQueuedOrder(orderId);
    setConfirmDiscardId(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-lg">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#DCEAE0] bg-[#F6FAF7] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                failedCount > 0
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {failedCount > 0 ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CloudOff className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#14221B] truncate">
                Offline Order Sync Queue
              </h2>
              <p className="text-xs text-[#5C7266]">
                {pendingCount} pending · {failedCount} failed ·{' '}
                {isOnline ? 'Online' : 'Offline — waiting for connection'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white hover:bg-[#ECFDF5] flex items-center justify-center text-[#475A50] cursor-pointer shrink-0"
            aria-label="Close offline queue"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#F7FAF8]">
          {queuedOrders.length === 0 ? (
            <div className="bg-white border border-[#DCEAE0] rounded-xl p-8 text-center">
              <p className="text-sm font-bold text-[#14221B]">All offline orders are synced.</p>
              <p className="text-xs text-[#5C7266] mt-1">
                Orders placed while disconnected appear here until confirmed in Firestore.
              </p>
            </div>
          ) : (
            queuedOrders.map((order) => {
              const isFailed = order.status === 'failed';
              const isBusy = syncingQueue || retryingId === order.id || order.status === 'syncing';
              const shiftClosedError =
                Boolean(order.lastError) &&
                order.lastError!.toLowerCase().includes('shift');

              return (
                <div
                  key={order.id}
                  className={`bg-white rounded-xl border p-4 space-y-2.5 ${
                    isFailed ? 'border-red-200' : 'border-[#DCEAE0]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#14221B] tabular-nums">
                          {order.provisionalNumber}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            isFailed
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : order.status === 'syncing'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {isFailed
                            ? 'Needs Review'
                            : order.status === 'syncing'
                              ? 'Syncing…'
                              : 'Pending Sync'}
                        </span>
                      </div>
                      <p className="text-xs text-[#5C7266] mt-0.5 tabular-nums">
                        {order.dateKey} {order.timeText} · Cashier: {order.cashierName} ·{' '}
                        {order.payload.items.reduce((s, it) => s + it.qty, 0)} items ·{' '}
                        {order.payload.paymentMethod.toUpperCase()}
                      </p>
                    </div>
                    <p className="text-base font-extrabold text-[#14221B] tabular-nums">
                      {formatMoney(order.payload.grandTotal, currency)}
                    </p>
                  </div>

                  {/* Items summary */}
                  <div className="text-xs text-[#475A50] bg-[#F6FAF7] border border-[#E5F0E8] rounded-lg px-3 py-2 space-y-0.5">
                    {order.payload.items.map((it) => (
                      <div key={it.lineId} className="flex justify-between gap-2">
                        <span className="truncate">
                          {it.qty}x {it.name}
                          {it.modifiersSummary ? ` (${it.modifiersSummary})` : ''}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatMoney(it.unitPrice * it.qty, currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {order.lastError && (
                    <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      <span className="font-bold">Sync Error: </span>
                      {order.lastError}
                    </div>
                  )}

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!isOnline || isBusy}
                        onClick={() => void handleRetry(order.id, false)}
                        className="h-8 px-3 rounded-lg text-xs font-semibold text-[#14532D] bg-[#ECFDF5] hover:bg-[#DCFCE7] border border-[#86EFAC] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        Retry Sync
                      </button>
                      {isFailed && shiftClosedError && activeShift && (
                        <button
                          type="button"
                          disabled={!isOnline || isBusy}
                          onClick={() => void handleRetry(order.id, true)}
                          className="h-8 px-3 rounded-lg text-xs font-semibold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] disabled:opacity-50 cursor-pointer"
                        >
                          Sync to Current Open Shift
                        </button>
                      )}
                    </div>

                    {isAdmin && (
                      <div>
                        {confirmDiscardId === order.id ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-red-700">
                              Discard permanently?
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDiscard(order.id)}
                              className="h-7 px-2.5 rounded-md text-xs font-bold bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDiscardId(null)}
                              className="h-7 px-2 rounded-md text-xs font-medium border border-[#DCEAE0] text-[#475A50] bg-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDiscardId(order.id)}
                            className="h-8 px-2.5 rounded-lg text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Discard
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#DCEAE0] bg-white flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#5C7266]">
            Failed orders stay saved locally until retried or discarded by an Admin.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {queuedOrders.length > 0 && (
              <button
                type="button"
                disabled={!isOnline || syncingQueue}
                onClick={() => void syncOfflineQueue()}
                className="h-9 px-3.5 rounded-xl text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                {syncingQueue ? 'Syncing…' : 'Sync Pending Now'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-xl text-xs font-semibold text-[#2E4237] bg-white hover:bg-[#F2F7F4] border border-[#DCEAE0] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
