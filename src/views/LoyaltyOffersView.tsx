import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Check,
  Copy,
  Pencil,
  Percent,
  Plus,
  Printer,
  Search,
  Settings,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { usePos } from '../context/PosContext';
import { formatMoney, getLoyaltyTier } from '../lib/utils';
import {
  Coupon,
  DiscountOffer,
  LoyaltyCustomer,
  NavView,
} from '../types/pos';

interface Props {
  onNavigate: (view: NavView) => void;
}

export function LoyaltyOffersView({ onNavigate }: Props) {
  const {
    customers,
    coupons,
    offers,
    settings,
    allCategories,
    activeStaff,
    enrollLoyaltyCustomer,
    updateLoyaltyCustomer,
    deleteLoyaltyCustomer,
    saveCoupon,
    deleteCoupon,
    saveOffer,
    deleteOffer,
    setAttachCustomerId,
  } = usePos();

  const currency = settings?.currency || '৳';
  const loyaltyEnabled = settings?.loyaltyEnabled !== false;
  const earnUnit = settings?.loyaltyEarnUnit ?? 1;
  const ptsPerUnit = settings?.loyaltyPointsPerDollar ?? 1;
  const redeemPts = settings?.loyaltyRedeemPoints ?? 500;
  const redeemVal = settings?.loyaltyRedeemValue ?? 100;
  const welcomeBonus = settings?.loyaltyWelcomeBonus ?? 0;
  const silverThreshold = settings?.loyaltySilverThreshold ?? 500;
  const goldThreshold = settings?.loyaltyGoldThreshold ?? 1500;
  const rewardProgramName = settings?.loyaltyRewardLabel || 'Brew & Frost Rewards';

  const [tab, setTab] = useState<'loyalty' | 'coupons' | 'offers'>('loyalty');
  const [search, setSearch] = useState('');

  // Enroll loyalty member modal
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPts, setNewPts] = useState(String(welcomeBonus));
  const [savingMember, setSavingMember] = useState(false);

  // Edit loyalty member modal
  const [editingMember, setEditingMember] = useState<LoyaltyCustomer | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberPhone, setEditMemberPhone] = useState('');
  const [editMemberEmail, setEditMemberEmail] = useState('');

  // Custom points adjustment modal
  const [adjustingMember, setAdjustingMember] = useState<LoyaltyCustomer | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('50');

  // Printable Individual Serial Card modal
  const [cardCustomer, setCardCustomer] = useState<LoyaltyCustomer | null>(null);
  const [copiedSerial, setCopiedSerial] = useState(false);

  useEffect(() => {
    if (!cardCustomer) return;
    document.body.classList.add('printing-thermal');
    return () => {
      document.body.classList.remove('printing-thermal');
    };
  }, [cardCustomer]);

  // Coupon modal
  const [editingCoupon, setEditingCoupon] = useState<Partial<Coupon> | null>(null);

  // Offer modal
  const [editingOffer, setEditingOffer] = useState<Partial<DiscountOffer> | null>(null);

  // Confirm delete target
  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'customer'; item: LoyaltyCustomer }
    | { type: 'coupon'; item: Coupon }
    | { type: 'offer'; item: DiscountOffer }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.serialNumber.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q),
    );
  }, [customers, search]);

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSavingMember(true);
    try {
      const created = await enrollLoyaltyCustomer({
        name: newName,
        phone: newPhone,
        email: newEmail,
        initialPoints: parseInt(newPts, 10) || 0,
      });
      setShowEnrollModal(false);
      setNewName('');
      setNewPhone('');
      setNewEmail('');
      setNewPts(String(welcomeBonus));
      setCardCustomer(created);
    } finally {
      setSavingMember(false);
    }
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCoupon?.code?.trim()) return;
    await saveCoupon({
      id: editingCoupon.id,
      code: editingCoupon.code,
      discountType: editingCoupon.discountType || 'percent',
      value: Number(editingCoupon.value) || 5,
      minOrder: Number(editingCoupon.minOrder) || 0,
      expiryDate: editingCoupon.expiryDate || '2027-12-31',
      maxUses: Number(editingCoupon.maxUses) || 100,
      usedCount: editingCoupon.usedCount ?? 0,
      active: editingCoupon.active !== false,
    });
    setEditingCoupon(null);
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOffer?.name?.trim()) return;
    await saveOffer({
      id: editingOffer.id,
      name: editingOffer.name,
      discountType: editingOffer.discountType || 'percent',
      value: Number(editingOffer.value) || 10,
      categoryScope: editingOffer.categoryScope || 'All',
      active: editingOffer.active !== false,
    });
    setEditingOffer(null);
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#14221B]">
            Loyalty Serials, Coupons &amp; Offers
          </h2>
          <p className="text-xs text-[#5C7266] mt-0.5">
            Issue unique individual loyalty serial numbers, promo coupons, and cafe-wide discounts.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-xl">
          {(
            [
              { id: 'loyalty', label: `Loyalty Members (${customers.length})` },
              { id: 'coupons', label: `Coupons (${coupons.length})` },
              { id: 'offers', label: `Discounts & Offers (${offers.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-[#DCFCE7] text-[#14532D]'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: LOYALTY MEMBERS WITH INDIVIDUAL SERIAL NUMBERS */}
      {tab === 'loyalty' && (
        <div className="space-y-4">
          {/* Active Loyalty Rewards Rules Strip */}
          <div className="bg-[#ECFDF5] border border-[#BBF7D0] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <span className="font-bold text-[#14532D] inline-flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#16A34A]" />
                {rewardProgramName} ({loyaltyEnabled ? 'Active' : 'Paused'})
              </span>
              <span className="text-[#2E4237] font-mono tabular-nums">
                Earn: <strong>{ptsPerUnit} pts</strong> / {formatMoney(earnUnit, currency)}
              </span>
              <span className="text-[#2E4237] font-mono tabular-nums">
                Redeem: <strong>{redeemPts} pts</strong> = {formatMoney(redeemVal, currency)} off
              </span>
              <span className="text-[#2E4237] font-mono tabular-nums">
                Welcome: <strong>+{welcomeBonus} pts</strong>
              </span>
            </div>
            {activeStaff?.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#86EFAC] hover:bg-[#DCFCE7] text-xs font-semibold text-[#14532D] cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[#16A34A]" />
                Customize Rewards Rules
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-[#6B7E74] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by serial # (BF-LOY-0001), name, or phone…"
                className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setNewPts(String(welcomeBonus));
                setShowEnrollModal(true);
              }}
              className="h-10 px-4 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Enroll Member &amp; Generate Serial
            </button>
          </div>

          <div className="bg-white border border-[#DCEAE0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                    <th className="py-3 px-4 font-semibold">Serial Number</th>
                    <th className="py-3 px-4 font-semibold">Customer &amp; Tier</th>
                    <th className="py-3 px-4 font-semibold">Contact</th>
                    <th className="py-3 px-4 font-semibold text-right">Points</th>
                    <th className="py-3 px-4 font-semibold text-right">Visits</th>
                    <th className="py-3 px-4 font-semibold text-right">Lifetime Spend</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF5F0]">
                  {filteredCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#6B7E74]">
                        No loyalty customers found. Enroll a member to generate their individual
                        serial number.
                      </td>
                    </tr>
                  ) : (
                    filteredCustomers.map((c) => {
                      const tier = getLoyaltyTier(c.points, silverThreshold, goldThreshold);
                      return (
                        <tr key={c.id} className="hover:bg-[#F6FAF7]">
                          <td className="py-3 px-4 font-mono font-bold text-[#15803D]">
                            {c.serialNumber}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-[#14221B]">{c.name}</p>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${tier.colorClass}`}
                              >
                                {tier.name}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#6B7E74]">Joined {c.joinedDate}</p>
                          </td>
                          <td className="py-3 px-4 text-[#475A50]">
                            <p>{c.phone || '—'}</p>
                            <p className="text-[11px] text-[#6B7E74]">{c.email || ''}</p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[#14221B]">
                            {c.points}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475A50]">
                            {c.visits}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#14221B]">
                            {formatMoney(c.lifetimeSpend, currency)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setCardCustomer(c)}
                                className="px-2.5 py-1 text-[11px] font-medium text-[#2E4237] bg-white border border-[#DCEAE0] hover:border-[#22C55E] rounded-lg cursor-pointer"
                              >
                                Serial Card
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAttachCustomerId(c.id);
                                  onNavigate('billing');
                                }}
                                className="px-2.5 py-1 text-[11px] font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer"
                              >
                                Use in Bill
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustingMember(c);
                                  setAdjustDelta('50');
                                }}
                                className="px-2 py-1 text-[11px] font-mono text-[#15803D] bg-[#ECFDF5] border border-[#BBF7D0] hover:bg-[#DCFCE7] rounded-lg cursor-pointer"
                                title="Adjust points balance"
                              >
                                +/- Pts
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMember(c);
                                  setEditMemberName(c.name);
                                  setEditMemberPhone(c.phone || '');
                                  setEditMemberEmail(c.email || '');
                                }}
                                className="p-1 text-[#5C7266] hover:text-[#15803D] cursor-pointer"
                                title="Edit member details"
                                aria-label="Edit member"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'customer', item: c })}
                                className="p-1 text-[#6B7E74] hover:text-red-600 cursor-pointer"
                                aria-label="Remove member"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* TAB 2: COUPONS */}
      {tab === 'coupons' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditingCoupon({
                  code: '',
                  discountType: 'percent',
                  value: 15,
                  minOrder: 200,
                  expiryDate: '2027-12-31',
                  maxUses: 100,
                  active: true,
                })
              }
              className="h-10 px-4 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Coupon
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {coupons.map((cpn) => (
              <div
                key={cpn.id}
                className="bg-white border border-[#DCEAE0] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <Tag className="w-4 h-4 text-[#16A34A]" />
                      <span className="text-base font-mono font-bold text-[#14221B]">
                        {cpn.code}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => saveCoupon({ ...cpn, active: !cpn.active })}
                      className={`text-xs font-semibold cursor-pointer ${
                        cpn.active ? 'text-[#15803D]' : 'text-[#6B7E74]'
                      }`}
                    >
                      {cpn.active ? 'Active' : 'Paused'}
                    </button>
                  </div>
                  <p className="text-sm font-semibold text-[#15803D] font-mono tabular-nums">
                    {cpn.discountType === 'percent'
                      ? `${cpn.value}% OFF`
                      : `${formatMoney(cpn.value, currency)} OFF`}
                  </p>
                  <p className="text-xs text-[#5C7266] font-mono tabular-nums">
                    Min order {formatMoney(cpn.minOrder, currency)} · Used {cpn.usedCount}/
                    {cpn.maxUses}
                  </p>
                  <p className="text-[11px] text-[#6B7E74]">Expires {cpn.expiryDate}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#EEF5F0]">
                  <button
                    type="button"
                    onClick={() => setEditingCoupon(cpn)}
                    className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                  >
                    Edit Coupon
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ type: 'coupon', item: cpn })}
                    className="text-xs text-[#6B7E74] hover:text-red-600 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DISCOUNTS & OFFERS */}
      {tab === 'offers' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setEditingOffer({
                  name: '',
                  discountType: 'percent',
                  value: 10,
                  categoryScope: 'All',
                  active: true,
                })
              }
              className="h-10 px-4 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Discount Offer
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {offers.map((off) => (
              <div
                key={off.id}
                className="bg-white border border-[#DCEAE0] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Percent className="w-4 h-4 text-[#16A34A]" />
                      <h3 className="text-sm font-bold text-[#14221B]">{off.name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => saveOffer({ ...off, active: !off.active })}
                      className={`text-xs font-semibold cursor-pointer shrink-0 ${
                        off.active ? 'text-[#15803D]' : 'text-[#6B7E74]'
                      }`}
                    >
                      {off.active ? 'Active' : 'Inactive'}
                    </button>
                  </div>
                  <p className="text-sm font-mono font-bold tabular-nums text-[#15803D]">
                    {off.discountType === 'percent'
                      ? `${off.value}% Discount`
                      : `${formatMoney(off.value, currency)} Flat Off`}
                  </p>
                  <p className="text-xs text-[#5C7266]">
                    Applies to:{' '}
                    <span className="font-semibold text-[#14221B]">{off.categoryScope}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#EEF5F0]">
                  <button
                    type="button"
                    onClick={() => setEditingOffer(off)}
                    className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                  >
                    Edit Offer
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ type: 'offer', item: off })}
                    className="text-xs text-[#6B7E74] hover:text-red-600 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Custom Points Adjustment Modal */}
      {adjustingMember && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-sm overflow-hidden shadow-lg">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DCEAE0] bg-[#F6FAF7]">
              <div>
                <h3 className="text-sm font-bold text-[#14221B]">Adjust Member Points</h3>
                <p className="text-[11px] text-[#5C7266]">
                  {adjustingMember.name} · Current: {adjustingMember.points} pts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustingMember(null)}
                className="w-7 h-7 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Points Amount
                </label>
                <input
                  type="number"
                  min="1"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const delta = Math.max(0, parseInt(adjustDelta, 10) || 0);
                    if (delta > 0) {
                      await updateLoyaltyCustomer(adjustingMember.id, {
                        points: adjustingMember.points + delta,
                      });
                    }
                    setAdjustingMember(null);
                  }}
                  className="h-9 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold cursor-pointer"
                >
                  + Add Points
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const delta = Math.max(0, parseInt(adjustDelta, 10) || 0);
                    if (delta > 0) {
                      await updateLoyaltyCustomer(adjustingMember.id, {
                        points: Math.max(0, adjustingMember.points - delta),
                      });
                    }
                    setAdjustingMember(null);
                  }}
                  className="h-9 rounded-lg bg-white border border-[#DCEAE0] hover:border-red-300 text-red-700 text-xs font-semibold cursor-pointer"
                >
                  - Deduct Points
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Enroll Member Modal */}
      {showEnrollModal && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleEnroll}
            className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0] bg-[#F6FAF7]">
              <div>
                <h3 className="text-base font-bold text-[#14221B]">
                  Enroll Loyalty Member
                </h3>
                <p className="text-xs text-[#5C7266]">
                  Auto-generates a unique individual serial number (BF-LOY-XXXX).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">Phone</label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">Email</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Welcome Bonus Points
                </label>
                <input
                  type="number"
                  min="0"
                  value={newPts}
                  onChange={(e) => setNewPts(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEnrollModal(false)}
                className="px-4 py-2 text-xs text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMember}
                className="px-5 py-2 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingMember ? 'Generating Serial…' : 'Enroll & Issue Serial'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editMemberName.trim()) return;
              setSavingMember(true);
              try {
                await updateLoyaltyCustomer(editingMember.id, {
                  name: editMemberName.trim(),
                  phone: editMemberPhone.trim(),
                  email: editMemberEmail.trim(),
                });
                setEditingMember(null);
              } finally {
                setSavingMember(false);
              }
            }}
            className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0] bg-[#F6FAF7]">
              <div>
                <h3 className="text-base font-bold text-[#14221B]">Edit Loyalty Member</h3>
                <p className="text-xs font-mono text-[#15803D]">{editingMember.serialNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editMemberName}
                  onChange={(e) => setEditMemberName(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">Phone</label>
                <input
                  type="text"
                  value={editMemberPhone}
                  onChange={(e) => setEditMemberPhone(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">Email</label>
                <input
                  type="email"
                  value={editMemberEmail}
                  onChange={(e) => setEditMemberEmail(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 text-xs text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMember}
                className="px-5 py-2 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingMember ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Loyalty Individual Serial Card Modal (Portal-Isolated for Clean Printing) */}
      {cardCustomer &&
        createPortal(
          <div className="thermal-print-portal fixed inset-0 z-50 bg-[#14221B]/50 flex items-center justify-center p-4">
            <div className="thermal-modal-card bg-white border border-[#DCEAE0] rounded-xl w-full max-w-md overflow-hidden">
              <div className="no-print flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0] bg-[#F6FAF7]">
                <h3 className="text-sm font-bold text-[#14221B]">
                  Individual Loyalty Serial Card
                </h3>
                <button
                  type="button"
                  onClick={() => setCardCustomer(null)}
                  className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="thermal-scroll-body p-6">
                <div
                  className={`${
                    settings?.receiptPaperWidth === '58mm' ? 'print-thermal-58' : 'print-thermal'
                  } rounded-2xl border-2 border-[#22C55E] bg-gradient-to-br from-white via-[#F6FAF7] to-[#ECFDF5] p-6 space-y-5`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-base font-bold text-[#14221B]">
                        {settings?.cafeName || 'Brew & Frost'}
                      </p>
                      <p className="text-[11px] text-[#15803D] font-semibold">
                        {rewardProgramName}
                      </p>
                    </div>
                    <Award className="w-6 h-6 text-[#16A34A]" />
                  </div>

                  <div>
                    <p className="text-[11px] text-[#5C7266]">Member Name</p>
                    <p className="text-lg font-bold text-[#14221B]">{cardCustomer.name}</p>
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-[#DCEAE0] text-center space-y-1">
                    <p className="text-[10px] text-[#5C7266]">Individual Serial Number</p>
                    <p className="text-xl font-mono font-bold tracking-wider text-[#15803D]">
                      {cardCustomer.serialNumber}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[#DCEAE0]">
                    <span className="text-[#5C7266]">Points Balance</span>
                    <span className="font-mono font-bold text-[#14221B]">
                      {cardCustomer.points} pts
                    </span>
                  </div>
                </div>
              </div>

              <div className="no-print px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(cardCustomer.serialNumber);
                    setCopiedSerial(true);
                    window.setTimeout(() => setCopiedSerial(false), 1800);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedSerial ? (
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedSerial ? 'Copied' : 'Copy Serial'}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Card
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Coupon Modal */}
      {editingCoupon && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCoupon}
            className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0] bg-[#F6FAF7]">
              <h3 className="text-base font-bold text-[#14221B]">
                {editingCoupon.id ? 'Edit Coupon' : 'Create Promo Coupon'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCoupon(null)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Coupon Code
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., FROST20"
                  value={editingCoupon.code || ''}
                  onChange={(e) =>
                    setEditingCoupon({ ...editingCoupon, code: e.target.value.toUpperCase() })
                  }
                  className="w-full h-10 px-3 text-xs font-mono uppercase bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">Type</label>
                  <select
                    value={editingCoupon.discountType || 'percent'}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        discountType: e.target.value as 'percent' | 'fixed',
                      })
                    }
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed">Fixed Amount ({currency})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">Value</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={editingCoupon.value ?? 10}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        value: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                    Min Order ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingCoupon.minOrder ?? 0}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        minOrder: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                    Max Uses
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editingCoupon.maxUses ?? 100}
                    onChange={(e) =>
                      setEditingCoupon({
                        ...editingCoupon,
                        maxUses: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Expiry Date
                </label>
                <input
                  type="date"
                  value={editingCoupon.expiryDate || '2027-12-31'}
                  onChange={(e) =>
                    setEditingCoupon({ ...editingCoupon, expiryDate: e.target.value })
                  }
                  className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCoupon(null)}
                className="px-4 py-2 text-xs text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer"
              >
                Save Coupon
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Offer Modal */}
      {editingOffer && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveOffer}
            className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0] bg-[#F6FAF7]">
              <h3 className="text-base font-bold text-[#14221B]">
                {editingOffer.id ? 'Edit Offer' : 'Create Discount Offer'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingOffer(null)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Offer Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Happy Frost Hour 15%"
                  value={editingOffer.name || ''}
                  onChange={(e) => setEditingOffer({ ...editingOffer, name: e.target.value })}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">Type</label>
                  <select
                    value={editingOffer.discountType || 'percent'}
                    onChange={(e) =>
                      setEditingOffer({
                        ...editingOffer,
                        discountType: e.target.value as 'percent' | 'fixed',
                      })
                    }
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed">Fixed Amount ({currency})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">Value</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={editingOffer.value ?? 10}
                    onChange={(e) =>
                      setEditingOffer({
                        ...editingOffer,
                        value: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Applies To Category
                </label>
                <select
                  value={editingOffer.categoryScope || 'All'}
                  onChange={(e) =>
                    setEditingOffer({
                      ...editingOffer,
                      categoryScope: e.target.value,
                    })
                  }
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg"
                >
                  <option value="All">All Categories</option>
                  {allCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingOffer(null)}
                className="px-4 py-2 text-xs text-[#2E4237] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer"
              >
                Save Offer
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'customer'
            ? 'Remove Loyalty Member?'
            : deleteTarget?.type === 'coupon'
              ? 'Delete Promo Coupon?'
              : 'Delete Discount Offer?'
        }
        message={
          deleteTarget?.type === 'customer'
            ? `Remove "${deleteTarget.item.name}" (${deleteTarget.item.serialNumber}) from loyalty members?`
            : deleteTarget?.type === 'coupon'
              ? `Delete coupon "${deleteTarget.item.code}"? Cashiers will no longer be able to apply it.`
              : deleteTarget?.type === 'offer'
                ? `Delete discount offer "${deleteTarget.item.name}"?`
                : ''
        }
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            if (deleteTarget.type === 'customer') {
              await deleteLoyaltyCustomer(deleteTarget.item.id);
            } else if (deleteTarget.type === 'coupon') {
              await deleteCoupon(deleteTarget.item.id);
            } else {
              await deleteOffer(deleteTarget.item.id);
            }
            setDeleteTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
