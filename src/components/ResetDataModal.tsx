import React, { useEffect, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Lock, RotateCcw, X } from 'lucide-react';
import { usePos } from '../context/PosContext';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ResetDataModal({ open, onClose }: Props) {
  const { resetStoreData } = usePos();
  const [scope, setScope] = useState<'transactions_only' | 'full_reset'>('transactions_only');
  const [adminPassword, setAdminPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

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

  if (!open) return null;

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (lockoutSeconds > 0) {
      setError(`Too many failed password attempts. Try again in ${lockoutSeconds}s.`);
      return;
    }
    if (adminPassword.trim().length < 4) {
      setError('Please enter your Admin password to verify this reset.');
      return;
    }
    if (confirmWord.trim().toUpperCase() !== 'RESET') {
      setError('Type RESET in the confirmation box to proceed.');
      return;
    }
    setBusy(true);
    try {
      const res = await resetStoreData({
        scope,
        adminPassword: adminPassword.trim(),
      });
      if (!res.ok) {
        if (res.error?.toLowerCase().includes('password')) {
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          if (nextFails >= 5) {
            setLockoutUntil(Date.now() + 30_000);
            setError('Too many failed Admin password attempts. Locked for 30 seconds.');
          } else {
            setError(`${res.error} (${5 - nextFails} attempts left).`);
          }
        } else {
          setError(res.error || 'Could not reset store data.');
        }
        setAdminPassword('');
        return;
      }
      setFailedAttempts(0);
      setLockoutUntil(0);
      setAdminPassword('');
      setConfirmWord('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-[#14221B]/50 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-lg overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-red-200 bg-red-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#14221B]">Reset POS Store Data</h3>
              <p className="text-xs text-red-700">
                Admin password required · This action cannot be undone
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-red-200 bg-white hover:bg-red-50 flex items-center justify-center text-[#475A50] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleReset} className="p-6 space-y-5">
          {/* Scope Picker */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#5C7266]">
              Choose What to Reset
            </p>
            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                scope === 'transactions_only'
                  ? 'border-red-400 bg-red-50/40'
                  : 'border-[#DCEAE0] bg-[#F7FAF8] hover:bg-white'
              }`}
            >
              <input
                type="radio"
                name="resetScope"
                checked={scope === 'transactions_only'}
                onChange={() => setScope('transactions_only')}
                className="mt-1 accent-red-600"
              />
              <div>
                <p className="text-sm font-bold text-[#14221B]">
                  Clear Sales, Shifts & Reports Only (Recommended)
                </p>
                <p className="text-xs text-[#5C7266] mt-0.5 leading-relaxed">
                  Deletes all invoices, returns, shifts, expenses, purchases, and ledger entries,
                  and resets bill numbers & daily tokens. Keeps your menu items, photos, loyalty
                  members, staff logins, and settings.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                scope === 'full_reset'
                  ? 'border-red-400 bg-red-50/40'
                  : 'border-[#DCEAE0] bg-[#F7FAF8] hover:bg-white'
              }`}
            >
              <input
                type="radio"
                name="resetScope"
                checked={scope === 'full_reset'}
                onChange={() => setScope('full_reset')}
                className="mt-1 accent-red-600"
              />
              <div>
                <p className="text-sm font-bold text-[#14221B]">
                  Full Factory Reset (Wipe All & Reload Official 63-Item Menu)
                </p>
                <p className="text-xs text-[#5C7266] mt-0.5 leading-relaxed">
                  Deletes all sales, shifts, expenses, purchases, ledgers, loyalty members,
                  suppliers, coupons, offers, and products, then reloads the official Brew & Frost
                  menu with photos. Always keeps your Admin & Cashier accounts and cafe settings.
                </p>
              </div>
            </label>
          </div>

          {/* Admin Password */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#14221B]">
              Verify Admin Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#6B7E74] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPass ? 'text' : 'password'}
                required
                autoFocus
                placeholder="Enter Admin password"
                value={adminPassword}
                onChange={(e) => {
                  setAdminPassword(e.target.value);
                  setError('');
                }}
                className="w-full h-11 pl-10 pr-10 text-sm bg-[#F7FAF8] border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-red-500 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7E74] hover:text-[#14221B] cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Confirmation word */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#14221B]">
              Type <span className="font-mono text-red-700">RESET</span> to confirm
            </label>
            <input
              type="text"
              required
              placeholder="Type RESET"
              value={confirmWord}
              onChange={(e) => {
                setConfirmWord(e.target.value);
                setError('');
              }}
              className="w-full h-11 px-3.5 text-sm font-semibold uppercase tracking-wider bg-[#F7FAF8] border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-red-500 focus:bg-white"
            />
          </div>

          {error && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#EEF5F0]">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="h-10 px-4 text-xs font-semibold text-[#475A50] bg-white border border-[#DCEAE0] hover:bg-[#F7FAF8] rounded-xl cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || lockoutSeconds > 0}
              className="h-10 px-5 inline-flex items-center gap-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lockoutSeconds > 0
                ? `Locked (${lockoutSeconds}s)`
                : busy
                  ? 'Resetting Data…'
                  : 'Confirm & Reset Data'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
