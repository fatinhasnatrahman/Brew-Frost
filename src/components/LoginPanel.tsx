import React, { useEffect, useRef, useState } from 'react';
import {
  Coffee,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { usePos } from '../context/PosContext';
import { StaffRole } from '../types/pos';

const ROLE_META: Record<StaffRole, { label: string; desc: string; icon: React.ReactNode }> = {
  admin: {
    label: 'Admin',
    desc: 'Full POS, menu, logo, VAT/tax, inventory, expenses, reports & user passwords',
    icon: <ShieldCheck className="w-4 h-4" />,
  },
  cashier: {
    label: 'Cashier',
    desc: 'Billing, shift Z-report, today’s orders, expenses, inventory & menu/categories',
    icon: <UserCheck className="w-4 h-4" />,
  },
};

export function LoginPanel() {
  const {
    firebaseUser,
    isGoogleOwner,
    authLoading,
    dataReady,
    staffProfiles,
    settings,
    signInWithGoogle,
    signOutGoogle,
    setupInitialStaffAndCafe,
    verifyStaffPin,
    ownerRecoverAdminPin,
  } = usePos();

  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // First-run desktop password setup state (no weak prefilled passwords)
  const [adminName, setAdminName] = useState('Cafe Admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [cashierName, setCashierName] = useState('Front Cashier');
  const [cashierPassword, setCashierPassword] = useState('');
  const [showSetupPasswords, setShowSetupPasswords] = useState(false);
  const [loadStarterData, setLoadStarterData] = useState(true);
  const [savingSetup, setSavingSetup] = useState(false);

  // Returning desktop password sign-in state (Admin & Cashier only)
  const activeProfiles = staffProfiles.filter(
    (p) => p.active && (p.role === 'admin' || p.role === 'cashier'),
  );
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [showOwnerRecovery, setShowOwnerRecovery] = useState(false);
  const [recoveryPin, setRecoveryPin] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recovering, setRecovering] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveSelectedId =
    selectedProfileId && activeProfiles.some((p) => p.id === selectedProfileId)
      ? selectedProfileId
      : activeProfiles[0]?.id || '';

  const selectedProfile = activeProfiles.find((p) => p.id === effectiveSelectedId) || null;
  const cafeName = settings?.cafeName || 'Brew & Frost';
  const logoUrl = settings?.logoUrl || '';

  useEffect(() => {
    if (firebaseUser && dataReady && activeProfiles.length > 0) {
      passwordInputRef.current?.focus();
    }
  }, [firebaseUser, dataReady, effectiveSelectedId, activeProfiles.length]);

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPassword.trim().length < 4 || cashierPassword.trim().length < 4) {
      setAuthError('Both Admin and Cashier passwords must be at least 4 characters.');
      return;
    }
    setSavingSetup(true);
    setAuthError('');
    try {
      await setupInitialStaffAndCafe({
        adminName,
        adminPin: adminPassword.trim(),
        cashierName,
        cashierPin: cashierPassword.trim(),
        loadStarterData,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setSavingSetup(false);
    }
  };

  const handleVerifyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSelectedId || passwordInput.trim().length < 4) {
      setLoginError('Please enter your staff password.');
      return;
    }
    setVerifying(true);
    setLoginError('');
    const result = await verifyStaffPin(effectiveSelectedId, passwordInput.trim());
    setVerifying(false);
    if (!result.ok) {
      setLoginError(result.error || 'Incorrect password for selected user.');
      setPasswordInput('');
      passwordInputRef.current?.focus();
    }
  };

  const handleOwnerRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile) return;
    if (recoveryPin.trim().length < 4) {
      setRecoveryError('New password must be at least 4 characters.');
      return;
    }
    if (recoveryPin.trim() !== recoveryConfirm.trim()) {
      setRecoveryError('Passwords do not match.');
      return;
    }
    setRecovering(true);
    setRecoveryError('');
    const res = await ownerRecoverAdminPin(selectedProfile.id, recoveryPin.trim());
    setRecovering(false);
    if (!res.ok) {
      setRecoveryError(res.error || 'Unable to reset password.');
    } else {
      setShowOwnerRecovery(false);
      setRecoveryPin('');
      setRecoveryConfirm('');
      setLoginError('');
      passwordInputRef.current?.focus();
    }
  };

  if (authLoading || (firebaseUser && !dataReady)) {
    return (
      <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
        <div className="bg-white border border-[#DCEAE0] rounded-xl px-8 py-6 text-center space-y-2.5 max-w-sm w-full">
          <div className="w-10 h-10 rounded-lg bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
            <Coffee className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-[#14221B]">{cafeName} POS</p>
          <p className="text-xs text-[#5C7266]">Connecting to cloud database…</p>
        </div>
      </div>
    );
  }

  // Step 1: Cloud Google Authentication
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-[#DCEAE0] rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-lg bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
              <Coffee className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#14221B]">
              Brew &amp; Frost POS
            </h1>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#16A34A]">
              Coffee &amp; Ice Cream · Desktop Terminal
            </p>
            <p className="text-sm text-[#475A50] leading-relaxed pt-1">
              Sign in with your cafe Google account to sync orders, stock, 80mm thermal
              receipts, and daily sales reports across your computers.
            </p>
          </div>

          {authError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleLogin}
            className="w-full h-11 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-sm font-bold transition-colors disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            {signingIn ? 'Signing in…' : 'Sign in with Google'}
          </button>

          <div className="pt-4 border-t border-[#E5F0E8] flex items-center justify-between text-xs text-[#5C7266]">
            <span>Admin · Cashier</span>
            <span>BDT (৳) · 80mm Print</span>
          </div>
        </div>
      </div>
    );
  }

  // Step 2: First-run Staff Password Setup
  if (activeProfiles.length === 0) {
    return (
      <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
        <form
          onSubmit={handleSetupSubmit}
          className="w-full max-w-xl bg-white border border-[#DCEAE0] rounded-xl p-7 space-y-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#16A34A]">
                First-Time Terminal Setup
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-[#14221B]">
                Create Brew &amp; Frost User Passwords
              </h1>
              <p className="text-xs text-[#475A50]">
                Set desktop login passwords for Admin and Cashier. Passwords can be updated anytime
                in Settings.
              </p>
            </div>
            <button
              type="button"
              onClick={signOutGoogle}
              className="text-xs text-[#475A50] hover:text-[#14221B] flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCEAE0] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>

          {authError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {authError}
            </div>
          )}

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setShowSetupPasswords((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475A50] hover:text-[#14221B] cursor-pointer"
            >
              {showSetupPasswords ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              {showSetupPasswords ? 'Hide passwords' : 'Show passwords'}
            </button>
          </div>

          <div className="space-y-3">
            {[
              {
                role: 'Admin',
                name: adminName,
                setName: setAdminName,
                pass: adminPassword,
                setPass: setAdminPassword,
                placeholder: 'Create Admin password',
              },
              {
                role: 'Cashier',
                name: cashierName,
                setName: setCashierName,
                pass: cashierPassword,
                setPass: setCashierPassword,
                placeholder: 'Create Cashier password',
              },
            ].map((row) => (
              <div
                key={row.role}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0]"
              >
                <div>
                  <label className="block text-xs font-medium text-[#2E4237] mb-1">
                    {row.role} Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={row.name}
                    onChange={(e) => row.setName(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2E4237] mb-1">
                    {row.role} Password (min 4 chars)
                  </label>
                  <input
                    type={showSetupPasswords ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={32}
                    placeholder={row.placeholder}
                    value={row.pass}
                    onChange={(e) => row.setPass(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              </div>
            ))}
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#2E4237] cursor-pointer">
            <input
              type="checkbox"
              checked={loadStarterData}
              onChange={(e) => setLoadStarterData(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[#DCEAE0] accent-[#16A34A]"
            />
            <span>
              <span className="font-semibold text-[#14221B]">
                Load Brew &amp; Frost Official 63-Item BDT Menu
              </span>
              <span className="block text-[#5C7266] mt-0.5">
                Includes all 12 categories (Softy Ice Cream, Sundae, Boba, Coffee Hot/Iced,
                Fruit Iced Tea R/L, Mocktails, Bakery, Add-Ons, Water) &amp; suppliers.
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={savingSetup}
            className="w-full h-10 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {savingSetup ? 'Setting up Brew & Frost…' : 'Save Users & Open POS'}
          </button>
        </form>
      </div>
    );
  }

  // Step 3: Desktop Computer Staff Sign-In Panel (White & Light Green)
  return (
    <div className="min-h-screen bg-[#F6FAF7] flex items-center justify-center p-6">
      <div className="w-full max-w-3xl bg-white border border-[#DCEAE0] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Left: Staff Account List */}
        <div className="md:col-span-6 p-6 bg-[#F0FDF4] border-b md:border-b-0 md:border-r border-[#DCEAE0] flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <div className="w-11 h-11 rounded-lg bg-white border border-[#DCEAE0] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={logoUrl}
                    alt={cafeName}
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-lg bg-[#4ADE80] text-[#0B2215] flex items-center justify-center shrink-0">
                  <Coffee className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-lg font-bold tracking-tight text-[#14221B] leading-tight">
                  {cafeName} POS
                </h1>
                <p className="text-[11px] text-[#5C7266] truncate">{firebaseUser.email}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#15803D]">
                Select User Account
              </p>
              <div className="space-y-1.5 max-h-[290px] overflow-y-auto pr-1">
                {activeProfiles.map((profile) => {
                  const meta = ROLE_META[profile.role];
                  const selected = profile.id === effectiveSelectedId;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => {
                        setSelectedProfileId(profile.id);
                        setPasswordInput('');
                        setLoginError('');
                        passwordInputRef.current?.focus();
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14221B]'
                          : 'bg-white border-[#DCEAE0] hover:border-[#86EFAC] text-[#2E4237]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{profile.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            selected ? 'text-[#15803D]' : 'text-[#5C7266]'
                          }`}
                        >
                          {meta.icon}
                          {meta.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5C7266] mt-0.5 line-clamp-1">
                        {meta.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={signOutGoogle}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475A50] hover:text-[#14221B] transition-colors cursor-pointer self-start"
          >
            <LogOut className="w-3.5 h-3.5" />
            Switch Google account
          </button>
        </div>

        {/* Right: Keyboard Password Form */}
        <form
          onSubmit={handleVerifyPassword}
          className="md:col-span-6 p-7 flex flex-col justify-between gap-6 bg-white"
        >
          <div className="space-y-5">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#16A34A]">
                Desktop Terminal Sign-In
              </p>
              <h2 className="text-xl font-bold text-[#14221B]">
                {selectedProfile ? selectedProfile.name : 'User Login'}
              </h2>
              <p className="text-xs text-[#475A50]">
                {selectedProfile
                  ? `${ROLE_META[selectedProfile.role].label} access · Type password and press Enter`
                  : 'Select an account on the left'}
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="staff-password"
                className="block text-xs font-semibold text-[#2E4237]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B7E74] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={passwordInputRef}
                  id="staff-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter user password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    setLoginError('');
                  }}
                  className="w-full h-10 pl-9 pr-10 text-sm bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg text-[#14221B] focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5C7266] hover:text-[#14221B] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {loginError && <p className="text-xs text-red-600 font-medium">{loginError}</p>}
            </div>

            <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#BBF7D0] text-[11px] text-[#2E4237] leading-relaxed">
              Manage staff passwords or add new logins anytime under{' '}
              <span className="font-semibold text-[#14532D]">Settings → Users &amp; Passwords</span>{' '}
              from an Admin account.
            </div>

            {isGoogleOwner && selectedProfile?.role === 'admin' && (
              <div className="pt-1">
                {!showOwnerRecovery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOwnerRecovery(true);
                      setRecoveryError('');
                    }}
                    className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                  >
                    Forgot Admin password? Reset as verified cafe owner
                  </button>
                ) : (
                  <div className="p-3.5 rounded-lg bg-[#FFFBEB] border border-amber-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-amber-900">
                        Owner Recovery: Reset {selectedProfile.name}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowOwnerRecovery(false);
                          setRecoveryPin('');
                          setRecoveryConfirm('');
                          setRecoveryError('');
                        }}
                        className="text-[11px] text-amber-800 hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <input
                      type="password"
                      placeholder="New Admin password (min 4 chars)"
                      value={recoveryPin}
                      onChange={(e) => setRecoveryPin(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="password"
                      placeholder="Confirm new password"
                      value={recoveryConfirm}
                      onChange={(e) => setRecoveryConfirm(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-amber-500"
                    />
                    {recoveryError && (
                      <p className="text-[11px] text-red-700 font-medium">{recoveryError}</p>
                    )}
                    <button
                      type="button"
                      disabled={recovering}
                      onClick={handleOwnerRecovery}
                      className="w-full h-8 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {recovering ? 'Resetting…' : 'Set New Admin Password'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={verifying || passwordInput.trim().length < 4}
            className="w-full h-10 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-sm font-bold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {verifying ? 'Signing in…' : 'Sign In (Enter)'}
          </button>
        </form>
      </div>
    </div>
  );
}
