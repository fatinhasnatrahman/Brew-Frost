import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Award,
  Check,
  Eye,
  EyeOff,
  Image,
  ImagePlus,
  KeyRound,
  Percent,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ResetDataModal } from '../components/ResetDataModal';
import { usePos } from '../context/PosContext';
import {
  calculateLoyaltyPointsEarned,
  calculateTaxBreakdown,
  compressLogoImage,
  formatMoney,
} from '../lib/utils';
import { MODIFIER_INGREDIENT_OPTIONS } from '../lib/recipes';
import {
  ModifierIngredientMap,
  ReceiptFontSize,
  StaffProfile,
  StaffRole,
} from '../types/pos';

type SettingsTab = 'receipt' | 'tax' | 'loyalty' | 'users' | 'menu';

export function SettingsView() {
  const {
    activeStaff,
    staffProfiles,
    unmigratedStaff,
    settings,
    products,
    inventoryItems,
    updateCafeSettings,
    saveStaffProfile,
    deleteStaffProfile,
    syncOfficialBrewAndFrostMenu,
    applyMenuPhotosToAllProducts,
    showToast,
  } = usePos();

  const [tab, setTab] = useState<SettingsTab>('receipt');

  // Store, Logo & Receipt Settings State
  const [cafeName, setCafeName] = useState(settings?.cafeName || 'Brew & Frost');
  const [tagline, setTagline] = useState(settings?.tagline || 'Coffee & Ice Cream');
  const [address, setAddress] = useState(settings?.address || 'Dhaka, Bangladesh');
  const [phone, setPhone] = useState(settings?.phone || '+880 1700-000000');
  const [currency, setCurrency] = useState(settings?.currency || '৳');
  const [logoUrl, setLogoUrl] = useState(settings?.logoUrl || '');
  const [receiptLogoSize, setReceiptLogoSize] = useState<'sm' | 'md' | 'lg'>(
    settings?.receiptLogoSize || 'md',
  );
  const [receiptHeader, setReceiptHeader] = useState(
    settings?.receiptHeader ?? 'Store #01 · Coffee & Ice Cream',
  );
  const [receiptFooter, setReceiptFooter] = useState(
    settings?.receiptFooter ?? 'Thanks for stopping by!',
  );
  const [receiptFontSize, setReceiptFontSize] = useState<ReceiptFontSize>(
    settings?.receiptFontSize || 'standard',
  );
  const [receiptPaperWidth, setReceiptPaperWidth] = useState<'80mm' | '58mm'>(
    settings?.receiptPaperWidth === '58mm' ? '58mm' : '80mm',
  );
  const [showTestPrintPortal, setShowTestPrintPortal] = useState(false);
  const [showLogo, setShowLogo] = useState(settings?.showLogo !== false);
  const [showAddress, setShowAddress] = useState(settings?.showAddress !== false);
  const [showCashier, setShowCashier] = useState(settings?.showCashier !== false);
  const [showCustomer, setShowCustomer] = useState(settings?.showCustomer !== false);
  const [showModifiers, setShowModifiers] = useState(settings?.showModifiers !== false);
  const [showLoyalty, setShowLoyalty] = useState(settings?.showLoyalty !== false);
  const [showFooter, setShowFooter] = useState(settings?.showFooter !== false);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(
    settings?.autoPrintReceipt !== false,
  );

  // VAT & Tax Customization State
  const [taxEnabled, setTaxEnabled] = useState(
    settings?.taxEnabled ?? (settings?.taxRate ?? 0) > 0,
  );
  const [taxLabel, setTaxLabel] = useState(settings?.taxLabel || 'VAT');
  const [taxRate, setTaxRate] = useState(String(settings?.taxRate ?? 0));
  const [taxInclusive, setTaxInclusive] = useState(Boolean(settings?.taxInclusive));
  const [serviceChargeRate, setServiceChargeRate] = useState(
    String(settings?.serviceChargeRate ?? 0),
  );
  const [serviceChargeLabel, setServiceChargeLabel] = useState(
    settings?.serviceChargeLabel || 'Service Charge',
  );
  const [taxRegistrationNo, setTaxRegistrationNo] = useState(
    settings?.taxRegistrationNo || '',
  );

  // Loyalty Rewards & Points Customization State
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(settings?.loyaltyEnabled !== false);
  const [loyaltyRewardLabel, setLoyaltyRewardLabel] = useState(
    settings?.loyaltyRewardLabel || 'Brew & Frost Rewards',
  );
  const [loyaltyEarnUnit, setLoyaltyEarnUnit] = useState(
    String(settings?.loyaltyEarnUnit ?? 1),
  );
  const [ptsPerUnit, setPtsPerUnit] = useState(
    String(settings?.loyaltyPointsPerDollar ?? 1),
  );
  const [redeemPts, setRedeemPts] = useState(String(settings?.loyaltyRedeemPoints ?? 500));
  const [redeemVal, setRedeemVal] = useState(String(settings?.loyaltyRedeemValue ?? 100));
  const [allowMultipleRedeem, setAllowMultipleRedeem] = useState(
    Boolean(settings?.loyaltyAllowMultipleRedeem),
  );
  const [maxRedeemPercent, setMaxRedeemPercent] = useState(
    String(settings?.loyaltyMaxRedeemPercent ?? 50),
  );
  const [welcomeBonus, setWelcomeBonus] = useState(
    String(settings?.loyaltyWelcomeBonus ?? 0),
  );
  const [silverThreshold, setSilverThreshold] = useState(
    String(settings?.loyaltySilverThreshold ?? 500),
  );
  const [goldThreshold, setGoldThreshold] = useState(
    String(settings?.loyaltyGoldThreshold ?? 1500),
  );

  // Raw-Material Recipe & Modifier Inventory Tracking
  const [strictRawInventory, setStrictRawInventory] = useState(
    Boolean(settings?.strictRawInventory),
  );
  const [modifierIngredientMap, setModifierIngredientMap] = useState<ModifierIngredientMap>(
    settings?.modifierIngredientMap || {},
  );
  const [savingRawRules, setSavingRawRules] = useState(false);

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Hydrate when settings load
  useEffect(() => {
    if (!settings) return;
    setCafeName(settings.cafeName || 'Brew & Frost');
    setTagline(settings.tagline || 'Coffee & Ice Cream');
    setAddress(settings.address || '');
    setPhone(settings.phone || '');
    setCurrency(settings.currency || '৳');
    setLogoUrl(settings.logoUrl || '');
    setReceiptLogoSize(settings.receiptLogoSize || 'md');
    setReceiptHeader(settings.receiptHeader ?? 'Store #01 · Coffee & Ice Cream');
    setReceiptFooter(settings.receiptFooter ?? 'Thanks for stopping by!');
    setReceiptFontSize(settings.receiptFontSize || 'standard');
    setReceiptPaperWidth(settings.receiptPaperWidth === '58mm' ? '58mm' : '80mm');
    setShowLogo(settings.showLogo !== false);
    setShowAddress(settings.showAddress !== false);
    setShowCashier(settings.showCashier !== false);
    setShowCustomer(settings.showCustomer !== false);
    setShowModifiers(settings.showModifiers !== false);
    setShowLoyalty(settings.showLoyalty !== false);
    setShowFooter(settings.showFooter !== false);
    setAutoPrintReceipt(settings.autoPrintReceipt !== false);

    setTaxEnabled(settings.taxEnabled ?? (settings.taxRate ?? 0) > 0);
    setTaxLabel(settings.taxLabel || 'VAT');
    setTaxRate(String(settings.taxRate ?? 0));
    setTaxInclusive(Boolean(settings.taxInclusive));
    setServiceChargeRate(String(settings.serviceChargeRate ?? 0));
    setServiceChargeLabel(settings.serviceChargeLabel || 'Service Charge');
    setTaxRegistrationNo(settings.taxRegistrationNo || '');

    setLoyaltyEnabled(settings.loyaltyEnabled !== false);
    setLoyaltyRewardLabel(settings.loyaltyRewardLabel || 'Brew & Frost Rewards');
    setLoyaltyEarnUnit(String(settings.loyaltyEarnUnit ?? 1));
    setPtsPerUnit(String(settings.loyaltyPointsPerDollar ?? 1));
    setRedeemPts(String(settings.loyaltyRedeemPoints ?? 500));
    setRedeemVal(String(settings.loyaltyRedeemValue ?? 100));
    setAllowMultipleRedeem(Boolean(settings.loyaltyAllowMultipleRedeem));
    setMaxRedeemPercent(String(settings.loyaltyMaxRedeemPercent ?? 50));
    setWelcomeBonus(String(settings.loyaltyWelcomeBonus ?? 0));
    setSilverThreshold(String(settings.loyaltySilverThreshold ?? 500));
    setGoldThreshold(String(settings.loyaltyGoldThreshold ?? 1500));
    setStrictRawInventory(Boolean(settings.strictRawInventory));
    setModifierIngredientMap(settings.modifierIngredientMap || {});
  }, [settings?.id]);

  // User Password Management State
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<StaffRole>('cashier');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [editingUser, setEditingUser] = useState<StaffProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<StaffRole>('cashier');
  const [editActive, setEditActive] = useState(true);
  const [resetPassword, setResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

  const [syncingMenu, setSyncingMenu] = useState(false);
  const [confirmSync, setConfirmSync] = useState(false);
  const [applyingPhotos, setApplyingPhotos] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState<StaffProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const compressed = await compressLogoImage(file);
      setLogoUrl(compressed);
      showToast('Logo ready. Click Save Settings to apply to POS & receipts.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload logo.', 'error');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleSaveAllSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateCafeSettings({
        cafeName: cafeName.trim() || 'Brew & Frost',
        tagline: tagline.trim(),
        address: address.trim(),
        phone: phone.trim(),
        currency: currency.trim() || '৳',
        logoUrl,
        receiptLogoSize,
        receiptHeader: receiptHeader.trim(),
        receiptFooter: receiptFooter.trim(),
        receiptFontSize,
        receiptPaperWidth,
        showLogo,
        showAddress,
        showCashier,
        showCustomer,
        showModifiers,
        showLoyalty,
        showFooter,
        autoPrintReceipt,
        taxEnabled,
        taxLabel: taxLabel.trim() || 'VAT',
        taxRate: Math.max(0, Math.min(50, parseFloat(taxRate) || 0)),
        taxInclusive,
        serviceChargeRate: Math.max(0, Math.min(50, parseFloat(serviceChargeRate) || 0)),
        serviceChargeLabel: serviceChargeLabel.trim() || 'Service Charge',
        taxRegistrationNo: taxRegistrationNo.trim(),
        loyaltyEnabled,
        loyaltyRewardLabel: loyaltyRewardLabel.trim() || 'Brew & Frost Rewards',
        loyaltyEarnUnit: Math.max(1, Math.min(100000, parseFloat(loyaltyEarnUnit) || 1)),
        loyaltyPointsPerDollar: Math.max(0, Math.min(1000, parseFloat(ptsPerUnit) || 0)),
        loyaltyRedeemPoints: Math.max(1, Math.min(100000, parseFloat(redeemPts) || 100)),
        loyaltyRedeemValue: Math.max(0, Math.min(100000, parseFloat(redeemVal) || 0)),
        loyaltyAllowMultipleRedeem: allowMultipleRedeem,
        loyaltyMaxRedeemPercent: Math.max(
          1,
          Math.min(100, parseFloat(maxRedeemPercent) || 50),
        ),
        loyaltyWelcomeBonus: Math.max(0, Math.min(10000, parseInt(welcomeBonus, 10) || 0)),
        loyaltySilverThreshold: Math.max(1, parseInt(silverThreshold, 10) || 500),
        loyaltyGoldThreshold: Math.max(1, parseInt(goldThreshold, 10) || 1500),
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || newPassword.trim().length < 4) {
      showToast('Enter a user name and password (at least 4 characters).', 'error');
      return;
    }
    await saveStaffProfile({
      name: newName.trim(),
      role: newRole,
      pin: newPassword.trim(),
      active: true,
    });
    setNewName('');
    setNewPassword('');
  };

  const openUserEditor = (sp: StaffProfile) => {
    setEditingUser(sp);
    setEditName(sp.name);
    setEditRole(sp.role);
    setEditActive(sp.active);
    setResetPassword('');
    setConfirmResetPassword('');
    setShowResetPassword(false);
  };

  const handleSaveUserChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !editName.trim()) return;
    if (resetPassword.trim()) {
      if (resetPassword.trim().length < 4) {
        showToast('New password must be at least 4 characters.', 'error');
        return;
      }
      if (resetPassword.trim() !== confirmResetPassword.trim()) {
        showToast('Passwords do not match.', 'error');
        return;
      }
    }
    await saveStaffProfile({
      id: editingUser.id,
      name: editName.trim(),
      role: editRole,
      active: editActive,
      pin: resetPassword.trim() || undefined,
    });
    setEditingUser(null);
  };

  const previewFontClass =
    receiptFontSize === 'compact'
      ? 'text-[10px]'
      : receiptFontSize === 'large'
        ? 'text-[13px]'
        : 'text-[11px]';

  const previewLogoHeightClass =
    receiptLogoSize === 'sm' ? 'h-12' : receiptLogoSize === 'lg' ? 'h-24' : 'h-16';

  const sampleSubtotal = 530;
  const sampleTax = calculateTaxBreakdown(sampleSubtotal, {
    taxEnabled,
    taxRate: parseFloat(taxRate) || 0,
    taxLabel,
    taxInclusive,
    serviceChargeRate: parseFloat(serviceChargeRate) || 0,
    serviceChargeLabel,
  });

  const samplePointsEarned = calculateLoyaltyPointsEarned(sampleTax.grandTotal, {
    loyaltyEnabled,
    loyaltyPointsPerDollar: parseFloat(ptsPerUnit) || 0,
    loyaltyEarnUnit: parseFloat(loyaltyEarnUnit) || 1,
  });

  const pointValueEach =
    (parseFloat(redeemPts) || 1) > 0
      ? (parseFloat(redeemVal) || 0) / Math.max(1, parseFloat(redeemPts) || 1)
      : 0;

  return (
    <div className="p-5 max-w-6xl mx-auto space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-lg font-bold text-[#14221B]">
            POS Settings &amp; Administration
          </h2>
          <p className="text-xs text-[#5C7266]">
            Upload your cafe logo, customize 80mm thermal receipts, set VAT/tax rates, configure
            loyalty rewards, and manage user passwords.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-lg">
          {(
            [
              { id: 'receipt', label: '80mm Receipt & Logo' },
              { id: 'tax', label: 'VAT & Tax' },
              { id: 'loyalty', label: 'Loyalty Rewards' },
              { id: 'users', label: 'Users & Passwords' },
              { id: 'menu', label: 'Menu Photos & Reset' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#DCFCE7] text-[#14532D]'
                  : 'text-[#475A50] hover:text-[#14221B] hover:bg-[#F6FAF7]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: 80MM RECEIPT & LOGO CUSTOMIZATION */}
      {tab === 'receipt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSaveAllSettings}
            className="lg:col-span-7 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4 no-print"
          >
            <div className="flex items-center justify-between border-b border-[#E5F0E8] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#14221B]">
                  Cafe Logo &amp; 80mm Thermal Receipt Layout
                </h3>
                <p className="text-[11px] text-[#5C7266]">
                  Your uploaded logo appears in the POS sidebar, login screen, and top of every
                  printed 80mm receipt.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="h-9 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSettings ? 'Saving…' : 'Save Settings'}
              </button>
            </div>

            {/* Cafe Logo Uploader */}
            <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] flex flex-wrap items-center gap-4">
              <div className="w-20 h-20 rounded-xl bg-white border border-[#DCEAE0] flex items-center justify-center overflow-hidden shrink-0 p-1.5">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Cafe Logo"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center text-[#7A9084]">
                    <ImagePlus className="w-6 h-6 mx-auto" />
                    <span className="text-[9px] font-medium block mt-0.5">No Logo</span>
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-[200px] space-y-2">
                <div>
                  <p className="text-xs font-bold text-[#14221B]">Cafe Brand Logo</p>
                  <p className="text-[11px] text-[#5C7266]">
                    Upload PNG, JPG, or WebP from your computer. High-contrast black or transparent
                    logos look sharpest on 80mm thermal paper.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="h-8 px-3 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {uploadingLogo
                      ? 'Processing…'
                      : logoUrl
                        ? 'Change Logo'
                        : 'Upload Logo'}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl('')}
                      className="h-8 px-2.5 rounded-lg bg-white border border-[#DCEAE0] text-[#5C7266] hover:text-red-600 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                  <div className="flex items-center gap-1 ml-auto">
                    <span className="text-[11px] text-[#5C7266]">Receipt Size:</span>
                    {(
                      [
                        { id: 'sm', label: 'S' },
                        { id: 'md', label: 'M' },
                        { id: 'lg', label: 'L' },
                      ] as const
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => setReceiptLogoSize(sz.id)}
                        className={`w-7 h-7 rounded-md text-[11px] font-bold border cursor-pointer ${
                          receiptLogoSize === sz.id
                            ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#14532D]'
                            : 'bg-white border-[#DCEAE0] text-[#475A50]'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Cafe Name (Receipt Title)
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={cafeName}
                  onChange={(e) => setCafeName(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Store / Branch Line (Below Name)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="e.g., Store #01 · Dhanmondi Branch"
                  value={receiptHeader}
                  onChange={(e) => setReceiptHeader(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Cafe Address
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Contact Phone
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Tagline (Sidebar)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Thermal Paper Width
                </label>
                <select
                  value={receiptPaperWidth}
                  onChange={(e) =>
                    setReceiptPaperWidth(e.target.value === '58mm' ? '58mm' : '80mm')
                  }
                  className="w-full h-9 px-2.5 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                >
                  <option value="80mm">80mm Standard Roll</option>
                  <option value="58mm">58mm Mini Roll</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Thermal Font Size
                </label>
                <select
                  value={receiptFontSize}
                  onChange={(e) => setReceiptFontSize(e.target.value as ReceiptFontSize)}
                  className="w-full h-9 px-2.5 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                >
                  <option value="compact">Compact (10px)</option>
                  <option value="standard">Standard (11px)</option>
                  <option value="large">Large (13px)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Currency Symbol
                </label>
                <input
                  type="text"
                  maxLength={8}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                Receipt Footer Message
              </label>
              <input
                type="text"
                maxLength={250}
                placeholder="Thanks for stopping by!"
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
              />
            </div>

            {/* Auto-Open Print Dialog Toggle */}
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#14221B]">
                  Auto-Open 80mm Print Dialog After Checkout
                </p>
                <p className="text-[11px] text-[#475A50]">
                  Automatically opens the printer window right after completing a bill so your
                  cashier can print in 1 tap.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoPrintReceipt}
                onChange={(e) => setAutoPrintReceipt(e.target.checked)}
                className="w-4 h-4 accent-[#16A34A] shrink-0"
              />
            </label>

            {/* Printed Receipt Fields Toggles */}
            <div className="pt-2 border-t border-[#E5F0E8] space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C7266]">
                Visible Sections on 80mm Receipt
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {[
                  { label: 'Logo & Cafe Title', checked: showLogo, set: setShowLogo },
                  { label: 'Address & Phone', checked: showAddress, set: setShowAddress },
                  { label: 'Cashier Name', checked: showCashier, set: setShowCashier },
                  { label: 'Customer & Serial', checked: showCustomer, set: setShowCustomer },
                  { label: 'Item Variants / Notes', checked: showModifiers, set: setShowModifiers },
                  { label: 'Loyalty Points Line', checked: showLoyalty, set: setShowLoyalty },
                  { label: 'Footer Message', checked: showFooter, set: setShowFooter },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0] text-xs text-[#14221B] cursor-pointer hover:border-[#86EFAC]"
                  >
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="rounded border-[#DCEAE0] accent-[#16A34A]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </form>

          {/* Live Thermal Receipt Preview */}
          <div className="lg:col-span-5 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between no-print">
              <div>
                <h3 className="text-sm font-bold text-[#14221B]">
                  Live {receiptPaperWidth} Preview
                </h3>
                <p className="text-[11px] text-[#5C7266]">
                  {receiptPaperWidth === '58mm'
                    ? '52–58mm mini thermal paper roll'
                    : '76–80mm standard thermal paper roll'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  document.body.classList.add('printing-thermal');
                  setShowTestPrintPortal(true);
                  window.setTimeout(() => {
                    window.print();
                    window.setTimeout(() => {
                      document.body.classList.remove('printing-thermal');
                      setShowTestPrintPortal(false);
                    }, 300);
                  }, 120);
                }}
                className="h-8 px-3 rounded-lg bg-[#ECFDF5] hover:bg-[#DCFCE7] border border-[#86EFAC] text-[#14532D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#16A34A]" />
                Test Print
              </button>
            </div>

            <div className="bg-[#EEF5F0] p-4 rounded-lg print:p-0 print:bg-white">
              <div
                className={`${
                  receiptPaperWidth === '58mm'
                    ? 'print-thermal-58 w-[224px] px-3 py-4'
                    : 'print-thermal w-[290px] px-5 py-5'
                } font-receipt mx-auto bg-white border border-[#DCEAE0] rounded-md ${previewFontClass} text-black space-y-2.5 leading-snug`}
              >
                <div className="text-center space-y-1 pb-2.5 border-b border-dashed border-zinc-500">
                  {showLogo && logoUrl && (
                    <div className="flex justify-center pb-1">
                      <img
                        src={logoUrl}
                        alt={cafeName}
                        className={`${previewLogoHeightClass} max-w-[180px] object-contain grayscale contrast-125`}
                      />
                    </div>
                  )}
                  {showLogo && (
                    <p className="text-base font-extrabold tracking-[0.14em] font-display uppercase">
                      {cafeName}
                    </p>
                  )}
                  {receiptHeader && (
                    <p className="text-[10px] font-semibold text-zinc-800">{receiptHeader}</p>
                  )}
                  {showAddress && address && (
                    <p className="text-[10px] text-zinc-700">{address}</p>
                  )}
                  {showAddress && phone && <p className="text-[10px] text-zinc-700">{phone}</p>}
                  {taxRegistrationNo && (
                    <p className="text-[10px] text-zinc-700">VAT / BIN: {taxRegistrationNo}</p>
                  )}
                </div>

                <div className="py-1.5 px-2 text-center border-2 border-black">
                  <p className="text-[9px] font-bold uppercase tracking-[0.18em]">ORDER TOKEN</p>
                  <p className="text-2xl font-extrabold tabular-nums leading-tight mt-0.5">#01</p>
                </div>

                <div className="space-y-0.5 pb-2.5 border-b border-dashed border-zinc-500">
                  <div className="flex justify-between">
                    <span className="font-bold">BF-INV-1042</span>
                    <span>2026-12-04 10:18 AM</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-zinc-800">
                    <span>{showCashier ? `Cashier: ${activeStaff?.name || 'Cashier'}` : ''}</span>
                    <span>Take Away</span>
                  </div>
                  {showCustomer && (
                    <div className="flex justify-between text-[10px] text-zinc-800">
                      <span>Guest: Maya Lin</span>
                      <span className="font-bold">BF-LOY-0001</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 pb-2.5 border-b border-dashed border-zinc-500">
                  <div>
                    <div className="flex justify-between">
                      <span>Spanish Latte</span>
                      <span>{formatMoney(270, currency)}</span>
                    </div>
                    {showModifiers && (
                      <p className="text-[10px] text-zinc-600 pl-3">Iced · Regular</p>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span>Brown Sugar Boba Sundae</span>
                    <span>{formatMoney(260, currency)}</span>
                  </div>
                </div>

                <div className="space-y-0.5 pb-2 border-b border-dashed border-zinc-500">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>{formatMoney(sampleSubtotal, currency)}</span>
                  </div>
                  {sampleTax.serviceChargeAmount > 0 && (
                    <div className="flex justify-between">
                      <span>
                        {sampleTax.serviceChargeLabel} ({sampleTax.serviceChargeRate}%)
                      </span>
                      <span>{formatMoney(sampleTax.serviceChargeAmount, currency)}</span>
                    </div>
                  )}
                  {sampleTax.taxAmount > 0 && (
                    <div className="flex justify-between">
                      <span>
                        {sampleTax.taxLabel} {sampleTax.taxRate}%
                        {sampleTax.taxInclusive ? ' (Incl.)' : ''}
                      </span>
                      <span>{formatMoney(sampleTax.taxAmount, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-extrabold pt-1">
                    <span>Total</span>
                    <span>{formatMoney(sampleTax.grandTotal, currency)}</span>
                  </div>
                </div>

                {showLoyalty && loyaltyEnabled && samplePointsEarned > 0 && (
                  <p className="text-center text-[10px]">
                    Loyalty Earned: +{samplePointsEarned} pts
                  </p>
                )}
                {showFooter && (
                  <div className="text-center text-[10px] text-zinc-800 pt-1.5 space-y-0.5">
                    {receiptFooter && <p>{receiptFooter}</p>}
                    <p className="font-semibold">{cafeName}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VAT & TAX CUSTOMIZATION */}
      {tab === 'tax' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSaveAllSettings}
            className="lg:col-span-7 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E5F0E8] pb-3">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-[#16A34A]" />
                <div>
                  <h3 className="text-sm font-bold text-[#14221B]">
                    VAT, Tax &amp; Service Charge Configuration
                  </h3>
                  <p className="text-[11px] text-[#5C7266]">
                    Customize VAT/tax percentage, inclusive vs exclusive calculation, label, and
                    optional service charge.
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="h-9 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSettings ? 'Saving…' : 'Save Tax Rules'}
              </button>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#14221B]">Enable VAT / Tax on Bills</p>
                <p className="text-[11px] text-[#5C7266]">
                  Turn off to bill tax-free without losing your saved VAT percentage.
                </p>
              </div>
              <input
                type="checkbox"
                checked={taxEnabled}
                onChange={(e) => setTaxEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#16A34A]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  VAT / Tax Display Label
                </label>
                <input
                  type="text"
                  maxLength={40}
                  placeholder="e.g., VAT, Tax, VAT & SD, GST"
                  value={taxLabel}
                  onChange={(e) => setTaxLabel(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  VAT / Tax Rate (%)
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  max="50"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
                <div className="flex items-center gap-1 mt-1.5">
                  {[0, 5, 7.5, 10, 15].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setTaxRate(String(preset));
                        setTaxEnabled(preset > 0);
                      }}
                      className="px-2 py-0.5 rounded bg-[#ECFDF5] border border-[#BBF7D0] text-[10px] font-mono font-semibold text-[#15803D] hover:bg-[#DCFCE7] cursor-pointer"
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Tax Mode: Exclusive vs Inclusive */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#2E4237]">
                Tax Calculation Method
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTaxInclusive(false)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    !taxInclusive
                      ? 'bg-[#ECFDF5] border-[#22C55E]'
                      : 'bg-[#F6FAF7] border-[#DCEAE0] hover:border-[#86EFAC]'
                  }`}
                >
                  <p className="text-xs font-bold text-[#14221B]">Tax Exclusive (Added on top)</p>
                  <p className="text-[11px] text-[#5C7266] mt-0.5">
                    Menu prices are pre-tax. VAT is added on top of the subtotal at checkout.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setTaxInclusive(true)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    taxInclusive
                      ? 'bg-[#ECFDF5] border-[#22C55E]'
                      : 'bg-[#F6FAF7] border-[#DCEAE0] hover:border-[#86EFAC]'
                  }`}
                >
                  <p className="text-xs font-bold text-[#14221B]">Tax Inclusive (Included in price)</p>
                  <p className="text-[11px] text-[#5C7266] mt-0.5">
                    Menu prices already include VAT. Receipt extracts VAT amount for reporting.
                  </p>
                </button>
              </div>
            </div>

            {/* Optional Service Charge & VAT Registration No */}
            <div className="pt-3 border-t border-[#E5F0E8] grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Service Charge / SD (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  value={serviceChargeRate}
                  onChange={(e) => setServiceChargeRate(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Service Charge Label
                </label>
                <input
                  type="text"
                  maxLength={40}
                  placeholder="Service Charge or SD"
                  value={serviceChargeLabel}
                  onChange={(e) => setServiceChargeLabel(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  VAT / BIN Number (Optional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="e.g., 001234567-0101"
                  value={taxRegistrationNo}
                  onChange={(e) => setTaxRegistrationNo(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>
            </div>
          </form>

          {/* Live Bill Math Simulator */}
          <div className="lg:col-span-5 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#14221B]">Live Bill Calculation Preview</h3>
              <p className="text-[11px] text-[#5C7266]">
                Example order subtotal of {formatMoney(sampleSubtotal, currency)} using your
                configured tax settings:
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] space-y-2 text-xs font-mono tabular-nums">
              <div className="flex justify-between text-[#475A50]">
                <span>Order Subtotal</span>
                <span>{formatMoney(sampleSubtotal, currency)}</span>
              </div>
              {sampleTax.serviceChargeAmount > 0 && (
                <div className="flex justify-between text-[#475A50]">
                  <span>
                    {sampleTax.serviceChargeLabel} ({sampleTax.serviceChargeRate}%)
                  </span>
                  <span>{formatMoney(sampleTax.serviceChargeAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#15803D] font-semibold">
                <span>
                  {sampleTax.taxLabel} ({sampleTax.taxRate}%)
                  {sampleTax.taxInclusive ? ' [Included]' : ''}
                </span>
                <span>{formatMoney(sampleTax.taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-[#14221B] pt-2 border-t border-[#DCEAE0]">
                <span>Customer Pays</span>
                <span>{formatMoney(sampleTax.grandTotal, currency)}</span>
              </div>
            </div>

            <p className="text-[11px] text-[#5C7266] leading-relaxed">
              Changes apply immediately to Quick Billing calculations and all newly generated 80mm
              thermal receipts. Past historical invoices retain the tax recorded at the time of
              sale.
            </p>
          </div>
        </div>
      )}

      {/* TAB 3: LOYALTY REWARDS & POINTS CUSTOMIZATION */}
      {tab === 'loyalty' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSaveAllSettings}
            className="lg:col-span-7 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E5F0E8] pb-3">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#16A34A]" />
                <div>
                  <h3 className="text-sm font-bold text-[#14221B]">
                    Loyalty Member Rewards &amp; Points Rules
                  </h3>
                  <p className="text-[11px] text-[#5C7266]">
                    Customize how members earn points, redeem discounts, receive welcome bonuses,
                    and unlock tiers.
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="h-9 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingSettings ? 'Saving…' : 'Save Reward Rules'}
              </button>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#14221B]">Enable Loyalty Points Program</p>
                <p className="text-[11px] text-[#5C7266]">
                  Members earn points automatically on every bill and can redeem them at checkout.
                </p>
              </div>
              <input
                type="checkbox"
                checked={loyaltyEnabled}
                onChange={(e) => setLoyaltyEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#16A34A]"
              />
            </label>

            <div>
              <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                Program Name
              </label>
              <input
                type="text"
                maxLength={60}
                placeholder="e.g., Brew & Frost Rewards Club"
                value={loyaltyRewardLabel}
                onChange={(e) => setLoyaltyRewardLabel(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
              />
            </div>

            {/* Earning Rule */}
            <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                1. Points Earning Rate
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Points Earned
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="1000"
                    step="0.5"
                    value={ptsPerUnit}
                    onChange={(e) => setPtsPerUnit(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Per Every ({currency} Spent)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100000"
                    step="1"
                    value={loyaltyEarnUnit}
                    onChange={(e) => setLoyaltyEarnUnit(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#5C7266]">
                Example: Set <strong>10 points</strong> per every <strong>{currency}100</strong>{' '}
                spent, or <strong>1 point</strong> per <strong>{currency}1</strong>.
              </p>
            </div>

            {/* Redemption Rule */}
            <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                2. Points Redemption &amp; Reward Discount
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Min Points to Redeem
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100000"
                    value={redeemPts}
                    onChange={(e) => setRedeemPts(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Discount Value ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    step="1"
                    value={redeemVal}
                    onChange={(e) => setRedeemVal(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Max Bill Covered (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={maxRedeemPercent}
                    onChange={(e) => setMaxRedeemPercent(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#2E4237] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowMultipleRedeem}
                  onChange={(e) => setAllowMultipleRedeem(e.target.checked)}
                  className="accent-[#16A34A]"
                />
                Allow redeeming multiple reward blocks on a single bill (e.g., 2x or 3x threshold up
                to max % cap)
              </label>
            </div>

            {/* Welcome Bonus & Tiers */}
            <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                3. Welcome Bonus &amp; Member Tiers
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    New Member Bonus (pts)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    value={welcomeBonus}
                    onChange={(e) => setWelcomeBonus(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Silver Tier (pts)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={silverThreshold}
                    onChange={(e) => setSilverThreshold(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Gold Tier (pts)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={goldThreshold}
                    onChange={(e) => setGoldThreshold(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              </div>
            </div>
          </form>

          {/* Live Loyalty Rewards Summary Card */}
          <div className="lg:col-span-5 bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#14221B]">{loyaltyRewardLabel}</h3>
              <p className="text-[11px] text-[#5C7266]">
                Live preview of how your loyalty rewards behave at checkout:
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] space-y-2.5 text-xs text-[#14221B]">
              <div className="flex justify-between">
                <span className="text-[#475A50]">Status</span>
                <span className="font-bold text-[#15803D]">
                  {loyaltyEnabled ? 'Active' : 'Paused'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475A50]">Earning Rule</span>
                <span className="font-mono font-bold tabular-nums">
                  {ptsPerUnit || 0} pts / {formatMoney(Number(loyaltyEarnUnit) || 1, currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475A50]">On {formatMoney(500, currency)} Bill</span>
                <span className="font-mono font-bold text-[#15803D] tabular-nums">
                  +
                  {calculateLoyaltyPointsEarned(500, {
                    loyaltyEnabled,
                    loyaltyPointsPerDollar: parseFloat(ptsPerUnit) || 0,
                    loyaltyEarnUnit: parseFloat(loyaltyEarnUnit) || 1,
                  })}{' '}
                  pts
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#BBF7D0]">
                <span className="text-[#475A50]">Redemption Block</span>
                <span className="font-mono font-bold tabular-nums">
                  {redeemPts || 0} pts = {formatMoney(Number(redeemVal) || 0, currency)} off
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475A50]">Effective Value / Point</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(Number(pointValueEach.toFixed(2)), currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475A50]">New Member Welcome</span>
                <span className="font-mono font-bold tabular-nums">
                  +{welcomeBonus || 0} pts
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-lg bg-[#F6FAF7] border border-[#DCEAE0]">
                <p className="text-[10px] font-bold uppercase text-[#15803D]">Member</p>
                <p className="text-xs font-mono font-bold text-[#14221B] mt-0.5">0+ pts</p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[10px] font-bold uppercase text-slate-600">Silver</p>
                <p className="text-xs font-mono font-bold text-[#14221B] mt-0.5">
                  {silverThreshold}+ pts
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                <p className="text-[10px] font-bold uppercase text-amber-700">Gold</p>
                <p className="text-xs font-mono font-bold text-[#14221B] mt-0.5">
                  {goldThreshold}+ pts
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: USER ACCOUNTS & PASSWORD MANAGEMENT */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Existing Staff Users Table */}
          <div className="lg:col-span-7 bg-white border border-[#DCEAE0] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5F0E8] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#16A34A]" />
                <h3 className="text-sm font-bold text-[#14221B]">
                  Staff Accounts &amp; Passwords ({staffProfiles.length})
                </h3>
              </div>
              <span className="text-[11px] text-[#5C7266]">Click Manage to reset password</span>
            </div>

            {unmigratedStaff.length > 0 && (
              <div className="mx-5 mt-3.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-bold">
                  Security Upgrade Pending ({unmigratedStaff.length}{' '}
                  {unmigratedStaff.length === 1 ? 'account' : 'accounts'})
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  {unmigratedStaff.map((u) => u.name).join(', ')} still use legacy password hashes.
                  Their password will automatically upgrade to server-side salted scrypt on their
                  next sign-in, or you can reset it right now using &ldquo;Manage / Password&rdquo;.
                </p>
              </div>
            )}

            <div className="divide-y divide-[#EEF5F0]">
              {staffProfiles.map((sp) => {
                const isSelf = sp.id === activeStaff?.id;
                const isSelected = editingUser?.id === sp.id;
                return (
                  <div
                    key={sp.id}
                    className={`flex items-center justify-between gap-3 px-5 py-3 text-xs transition-colors ${
                      isSelected ? 'bg-[#ECFDF5]' : 'hover:bg-[#F6FAF7]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
                        {sp.role === 'admin' ? (
                          <ShieldCheck className="w-4 h-4" />
                        ) : (
                          <UserCheck className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#14221B] truncate">
                          {sp.name}{' '}
                          {isSelf && (
                            <span className="text-[10px] font-mono text-[#16A34A] ml-1">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#5C7266] capitalize">
                          {sp.role} · {sp.active ? 'Active' : 'Disabled'} · Password Protected
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openUserEditor(sp)}
                        className="px-3 py-1.5 rounded-lg border border-[#DCEAE0] bg-white hover:border-[#22C55E] text-[#14221B] text-[11px] font-semibold cursor-pointer"
                      >
                        Manage / Password
                      </button>
                      {staffProfiles.length > 1 && !isSelf && (
                        <button
                          type="button"
                          onClick={() => setDeleteUserTarget(sp)}
                          className="p-1.5 rounded-lg border border-[#DCEAE0] text-[#6B7E74] hover:text-red-700 hover:border-red-200 cursor-pointer"
                          title="Delete user"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Edit Selected User / Reset Password OR Create New User */}
          <div className="lg:col-span-5 space-y-5">
            {editingUser && (
              <form
                onSubmit={handleSaveUserChanges}
                className="bg-white border-2 border-[#4ADE80] rounded-xl p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#14221B]">
                    Update User &amp; Password
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="text-xs text-[#5C7266] hover:text-[#14221B] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                      Role
                    </label>
                    <select
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value as StaffRole)}
                      disabled={editingUser.id === activeStaff?.id}
                      className="w-full h-9 px-2.5 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg disabled:opacity-60"
                    >
                      <option value="admin">Admin</option>
                      <option value="cashier">Cashier</option>
                    </select>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E5F0E8] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold text-[#2E4237]">
                      Reset Password (leave blank to keep current)
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((v) => !v)}
                      className="text-[11px] text-[#5C7266] hover:text-[#14221B] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {showResetPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      {showResetPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    placeholder="New password (min 4 chars)"
                    minLength={4}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                  {resetPassword && (
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      placeholder="Confirm new password"
                      value={confirmResetPassword}
                      onChange={(e) => setConfirmResetPassword(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  )}
                </div>

                {editingUser.id !== activeStaff?.id && (
                  <label className="flex items-center gap-2 text-xs text-[#2E4237] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editActive}
                      onChange={(e) => setEditActive(e.target.checked)}
                      className="accent-[#16A34A]"
                    />
                    Account active (can sign in to POS)
                  </label>
                )}

                <button
                  type="submit"
                  className="w-full h-9 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save User Changes
                </button>
              </form>
            )}

            <form
              onSubmit={handleCreateUser}
              className="bg-white border border-[#DCEAE0] rounded-xl p-5 space-y-3.5"
            >
              <h3 className="text-sm font-bold text-[#14221B]">Add New Staff User</h3>
              <div>
                <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Rashedul Islam"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Role
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as StaffRole)}
                    className="w-full h-9 px-2.5 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  >
                    <option value="cashier">Cashier</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#2E4237] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      maxLength={32}
                      placeholder="Min 4 chars"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full h-9 pl-3 pr-8 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5C7266] cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="submit"
                className="w-full h-9 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create User Account
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 5: MENU PHOTOS, RECIPES, OFFICIAL CATALOGUE SYNC & ADMIN DATA RESET */}
      {tab === 'menu' && (
        <div className="space-y-5 max-w-2xl">
          {/* Card 0: Raw-Material Recipe & Modifier Tracking */}
          <div className="bg-white border border-[#DCEAE0] rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#14221B]">
                  Raw-Material Recipe &amp; Modifier Auto-Deduction
                </h3>
                <p className="text-xs text-[#475A50] mt-1 leading-relaxed">
                  Control how linked raw supplies (coffee beans, cups, milk, syrups) behave during
                  checkout, and optionally map drink add-on modifiers to raw materials.
                </p>
              </div>
              <button
                type="button"
                disabled={savingRawRules}
                onClick={async () => {
                  setSavingRawRules(true);
                  try {
                    const cleanedMap: ModifierIngredientMap = {};
                    for (const [k, rule] of Object.entries(modifierIngredientMap)) {
                      if (rule && rule.inventoryItemId && Number(rule.qty) > 0) {
                        cleanedMap[k] = {
                          inventoryItemId: rule.inventoryItemId,
                          qty: Math.round(Number(rule.qty) * 10000) / 10000,
                        };
                      }
                    }
                    await updateCafeSettings({
                      strictRawInventory,
                      modifierIngredientMap: cleanedMap,
                    });
                  } finally {
                    setSavingRawRules(false);
                  }
                }}
                className="h-9 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingRawRules ? 'Saving…' : 'Save Recipe Rules'}
              </button>
            </div>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#14221B]">
                  Strict Raw-Material Stock Check
                </p>
                <p className="text-[11px] text-[#5C7266]">
                  When OFF (recommended for busy cafes), sales warn the cashier and clamp at 0
                  instead of blocking the line. When ON, checkout blocks if a linked supply is
                  short.
                </p>
              </div>
              <input
                type="checkbox"
                checked={strictRawInventory}
                onChange={(e) => setStrictRawInventory(e.target.checked)}
                className="w-4 h-4 accent-[#16A34A] shrink-0"
              />
            </label>

            {inventoryItems.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C7266]">
                  Drink Modifier → Raw Supply Mapping (Optional)
                </p>
                <div className="divide-y divide-[#EEF5F0] border border-[#DCEAE0] rounded-xl overflow-hidden">
                  {MODIFIER_INGREDIENT_OPTIONS.map((opt) => {
                    const current = modifierIngredientMap[opt.key];
                    const matched = inventoryItems.find((i) => i.id === current?.inventoryItemId);
                    return (
                      <div
                        key={opt.key}
                        className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 bg-white text-xs"
                      >
                        <span className="w-44 shrink-0 font-semibold text-[#14221B]">
                          {opt.label}
                        </span>
                        <select
                          value={current?.inventoryItemId || ''}
                          onChange={(e) => {
                            const id = e.target.value;
                            setModifierIngredientMap((prev) => {
                              const next = { ...prev };
                              if (!id) {
                                delete next[opt.key];
                              } else {
                                next[opt.key] = {
                                  inventoryItemId: id,
                                  qty: prev[opt.key]?.qty || 0.05,
                                };
                              }
                              return next;
                            });
                          }}
                          className="flex-1 min-w-[140px] h-8 px-2 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                        >
                          <option value="">Not linked</option>
                          {inventoryItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name} ({it.unit})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          disabled={!current?.inventoryItemId}
                          value={current?.qty ?? ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setModifierIngredientMap((prev) => ({
                              ...prev,
                              [opt.key]: {
                                inventoryItemId: prev[opt.key]?.inventoryItemId || '',
                                qty: val,
                              },
                            }));
                          }}
                          placeholder="Qty"
                          className="w-20 h-8 px-2 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg disabled:opacity-40"
                        />
                        <span className="w-12 text-[11px] text-[#5C7266] truncate">
                          {matched?.unit || ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Card 1: Apply Real Photos to All 63 Menu Items */}
          <div className="bg-white border border-[#DCEAE0] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#14221B]">
                Menu Item Photos (All 63 Items)
              </h3>
              <p className="text-xs text-[#475A50] mt-1 leading-relaxed">
                Save the curated food &amp; drink photos directly to all 63 Brew &amp; Frost menu
                products in your database without changing your current prices or stock levels.
              </p>
            </div>
            <button
              type="button"
              disabled={applyingPhotos}
              onClick={async () => {
                setApplyingPhotos(true);
                try {
                  await applyMenuPhotosToAllProducts();
                } finally {
                  setApplyingPhotos(false);
                }
              }}
              className="h-10 px-4 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#86EFAC] text-[#14532D] text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Image className="w-4 h-4 text-[#16A34A]" />
              {applyingPhotos ? 'Saving Menu Photos…' : 'Apply All 63 Menu Item Photos'}
            </button>
          </div>

          {/* Card 2: Sync Official Catalogue */}
          <div className="bg-white border border-[#DCEAE0] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#14221B]">
                Brew &amp; Frost Official Product Catalogue (63 Items · BDT ৳)
              </h3>
              <p className="text-xs text-[#475A50] mt-1 leading-relaxed">
                Your database currently has{' '}
                <span className="font-mono font-bold text-[#14221B]">{products.length}</span>{' '}
                products. Use the sync action below to load all 12 official Brew &amp; Frost
                categories with exact BDT pricing and item photos.
              </p>
            </div>

            {!confirmSync ? (
              <button
                type="button"
                onClick={() => setConfirmSync(true)}
                className="h-10 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Sync Official 63-Item BDT Menu
              </button>
            ) : (
              <div className="p-4 rounded-lg bg-[#ECFDF5] border border-[#86EFAC] space-y-3">
                <p className="text-xs font-semibold text-[#14221B]">
                  This replaces your current product list with the 63 official Brew &amp; Frost
                  items and sets currency to ৳ (BDT). Past invoices, customers, and ledgers are kept
                  intact.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncingMenu}
                    onClick={async () => {
                      setSyncingMenu(true);
                      try {
                        await syncOfficialBrewAndFrostMenu();
                        setConfirmSync(false);
                      } finally {
                        setSyncingMenu(false);
                      }
                    }}
                    className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {syncingMenu ? 'Syncing 63 Items…' : 'Confirm & Load 63 Items'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSync(false)}
                    className="h-9 px-3.5 rounded-lg bg-white border border-[#DCEAE0] text-xs font-medium text-[#2E4237] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card 3: Admin Password-Verified Reset Store Data */}
          <div className="bg-white border border-red-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-red-800">
                  Reset Store Data (Admin Password Required)
                </h3>
                <p className="text-xs text-[#475A50] mt-1 leading-relaxed">
                  Clear test orders, shifts, expenses, returns, and purchases before going live — or
                  perform a full store reset while keeping your Admin &amp; Cashier accounts,
                  settings, and menu intact. Requires your Admin password to confirm.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              className="h-10 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Store Data…
            </button>
          </div>
        </div>
      )}

      <ResetDataModal
        open={showResetModal}
        onClose={() => setShowResetModal(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        title="Delete Staff Account?"
        message={
          deleteUserTarget
            ? `Permanently delete "${deleteUserTarget.name}" (${deleteUserTarget.role})? They will no longer be able to sign in.`
            : ''
        }
        confirmLabel="Delete User"
        busy={deletingUser}
        onCancel={() => setDeleteUserTarget(null)}
        onConfirm={async () => {
          if (!deleteUserTarget) return;
          setDeletingUser(true);
          try {
            await deleteStaffProfile(deleteUserTarget.id);
            if (editingUser?.id === deleteUserTarget.id) setEditingUser(null);
            setDeleteUserTarget(null);
          } finally {
            setDeletingUser(false);
          }
        }}
      />

      {showTestPrintPortal &&
        createPortal(
          <div className="thermal-print-portal fixed inset-0 z-50 bg-white flex items-start justify-center p-4">
            <div
              className={`${
                receiptPaperWidth === '58mm'
                  ? 'print-thermal-58 w-[224px] px-3 py-4'
                  : 'print-thermal w-[290px] px-5 py-5'
              } font-receipt mx-auto bg-white ${previewFontClass} text-black space-y-2.5 leading-snug`}
            >
              <div className="text-center space-y-1 pb-2.5 border-b border-dashed border-zinc-500">
                {showLogo && logoUrl && (
                  <div className="flex justify-center pb-1">
                    <img
                      src={logoUrl}
                      alt={cafeName}
                      className={`${previewLogoHeightClass} max-w-[180px] object-contain grayscale contrast-125`}
                    />
                  </div>
                )}
                {showLogo && (
                  <p className="text-base font-extrabold tracking-[0.14em] font-display uppercase">
                    {cafeName}
                  </p>
                )}
                {receiptHeader && (
                  <p className="text-[10px] font-semibold text-zinc-800">{receiptHeader}</p>
                )}
                {showAddress && address && <p className="text-[10px] text-zinc-700">{address}</p>}
                {showAddress && phone && <p className="text-[10px] text-zinc-700">{phone}</p>}
                {taxRegistrationNo && (
                  <p className="text-[10px] text-zinc-700">VAT / BIN: {taxRegistrationNo}</p>
                )}
              </div>
              <div className="py-1.5 px-2 text-center border-2 border-black">
                <p className="text-[9px] font-bold uppercase tracking-[0.18em]">TEST PRINT ({receiptPaperWidth})</p>
                <p className="text-2xl font-extrabold tabular-nums leading-tight mt-0.5">#01</p>
              </div>
              <div className="space-y-1.5 pb-2.5 border-b border-dashed border-zinc-500">
                <div className="flex justify-between gap-2">
                  <span className="min-w-0 break-words">Spanish Latte</span>
                  <span className="shrink-0">{formatMoney(270, currency)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0 break-words">Brown Sugar Boba Sundae</span>
                  <span className="shrink-0">{formatMoney(260, currency)}</span>
                </div>
              </div>
              <div className="space-y-0.5 pb-2 border-b border-dashed border-zinc-500">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatMoney(sampleSubtotal, currency)}</span>
                </div>
                {sampleTax.serviceChargeAmount > 0 && (
                  <div className="flex justify-between">
                    <span>
                      {sampleTax.serviceChargeLabel} ({sampleTax.serviceChargeRate}%)
                    </span>
                    <span>{formatMoney(sampleTax.serviceChargeAmount, currency)}</span>
                  </div>
                )}
                {sampleTax.taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span>
                      {sampleTax.taxLabel} {sampleTax.taxRate}%
                      {sampleTax.taxInclusive ? ' (Incl.)' : ''}
                    </span>
                    <span>{formatMoney(sampleTax.taxAmount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-extrabold pt-1">
                  <span>Total</span>
                  <span>{formatMoney(sampleTax.grandTotal, currency)}</span>
                </div>
              </div>
              {showFooter && (
                <div className="text-center text-[10px] text-zinc-800 pt-1.5 space-y-0.5">
                  {receiptFooter && <p>{receiptFooter}</p>}
                  <p className="font-semibold">{cafeName}</p>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
