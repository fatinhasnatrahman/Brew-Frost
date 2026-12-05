import React, { useEffect, useRef, useState } from 'react';
import { Ban, Eye, EyeOff, Lock, ShieldCheck, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatMoney } from '../lib/utils';
import { Invoice } from '../types/pos';

interface Props {
  invoice: Invoice;
  onClose: () => void;
  onVoided?: () => void;
}

const VOID_REASONS = [
  'Wrong item entered',
  'Customer cancelled order',
  'Duplicate order',
  'Test / training order',
];

export function VoidOrderModal({ invoice, onClose, onVoided }: Props) {
  const { activeStaff, settings, voidInvoice } = usePos();
  const currency = settings?.currency || '৳';
  const isAdmin = activeStaff?.role === 'admin';

  const [reason, setReason] = useState('Wrong item entered');
  const [restockItems, setRestockItems] = useState(true);
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const pwdRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!lockoutUntil) {
      setLockoutSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (rem <= 0) {
        setLockoutUntil(0);
        setLockoutSeconds(0);
        setFailedAttempts(0);
      } else {
        setLockoutSeconds(rem);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockoutUntil]);

  useEffect(() => {
    if (!isAdmin) {
      pwdRef.current?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAdmin, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isAdmin && lockoutSeconds > 0) {
      setError(`Too many failed password attempts. Try again in ${lockoutSeconds}s.`);
      return;
    }
    if (!reason.trim()) {
      setError('Please enter a reason for voiding this order.');
      return;
    }
    if (!isAdmin && adminPassword.trim().length < 4) {
      setError('Admin password is required to void an order from a cashier station.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await voidInvoice({
        invoice,
        reason,
        restockItems,
        adminPassword: isAdmin ? undefined : adminPassword,
      });
      if (!res.ok) {
        if (!isAdmin && res.error?.toLowerCase().includes('password')) {
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          if (nextFails >= 5) {
            setLockoutUntil(Date.now() + 30_000);
            setError('Too many failed Admin password attempts. Locked for 30 seconds.');
          } else {
            setError(`${res.error} (${5 - nextFails} attempts left).`);
          }
        } else {
          setError(res.error || 'Could not void order.');
        }
        setAdminPassword('');
        pwdRef.current?.focus();
        return;
      }
      onVoided?.();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const itemCount = invoice.items.reduce((s, it) => s + it.qty, 0);

  return (
    <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-md overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DCEAE0] bg-red-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#14221B]">Void Order</h3>
              <p className="text-[11px] font-mono text-[#5C7266]">
                {invoice.invoiceNumber} · {invoice.dateKey} {invoice.timeText}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white hover:bg-[#F6FAF7] flex items-center justify-center text-[#475A50] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Order Summary Box */}
          <div className="p-3 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0] space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-[#5C7266]">Customer</span>
              <span className="font-semibold text-[#14221B]">{invoice.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5C7266]">Items / Payment</span>
              <span className="font-mono text-[#2E4237] uppercase">
                {itemCount} items · {invoice.paymentMethod}
              </span>
            </div>
            <div className="flex justify-between pt-1 border-t border-[#DCEAE0]">
              <span className="font-semibold text-[#14221B]">Order Total to Void</span>
              <span className="font-mono font-bold tabular-nums text-red-700">
                {formatMoney(invoice.grandTotal, currency)}
              </span>
            </div>
          </div>

          {/* Reason Quick Chips + Input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#2E4237]">Void Reason</label>
            <div className="flex flex-wrap gap-1.5">
              {VOID_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    reason === preset
                      ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-[#DCEAE0] text-[#475A50] hover:bg-[#F6FAF7]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              maxLength={180}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Enter reason for voiding this order…"
              className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
            />
          </div>

          {/* Restock Checkbox */}
          <label className="flex items-start gap-2.5 text-xs text-[#2E4237] cursor-pointer">
            <input
              type="checkbox"
              checked={restockItems}
              onChange={(e) => setRestockItems(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[#DCEAE0] accent-[#16A34A]"
            />
            <span>
              <span className="font-semibold text-[#14221B]">
                Restock voided items back to inventory
              </span>
              <span className="block text-[11px] text-[#5C7266]">
                Automatically reverses stock deductions, loyalty points, and cash drawer total.
              </span>
            </span>
          </label>

          {/* Authorization Block */}
          {isAdmin ? (
            <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#86EFAC] flex items-center gap-2.5 text-xs text-[#14532D]">
              <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span>
                Signed in as Admin (<strong>{activeStaff?.name}</strong>). Authorized to void
                directly.
              </span>
            </div>
          ) : (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <Lock className="w-3.5 h-3.5 text-amber-700" />
                Admin Password Required
              </div>
              <p className="text-[11px] text-amber-800">
                Cashier accounts must enter an Admin user password to authorize voiding an order.
              </p>
              <div className="relative">
                <input
                  ref={pwdRef}
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={adminPassword}
                  onChange={(e) => {
                    setAdminPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="Enter Admin password"
                  className="w-full h-9 pl-3 pr-9 text-xs font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-amber-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C7266] hover:text-[#14221B] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#DCEAE0] bg-[#F6FAF7] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#2E4237] bg-white border border-[#DCEAE0] hover:bg-[#ECFDF5] rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || (!isAdmin && lockoutSeconds > 0)}
            className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {!isAdmin && lockoutSeconds > 0
              ? `Locked (${lockoutSeconds}s)`
              : submitting
                ? 'Voiding…'
                : 'Confirm Void Order'}
          </button>
        </div>
      </form>
    </div>
  );
}
