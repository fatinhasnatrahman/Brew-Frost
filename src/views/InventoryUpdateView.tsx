import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  Edit3,
  Equal,
  History,
  Minus,
  Package,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { usePos } from '../context/PosContext';
import { downloadCsv, getCurrentTimeText, getTodayDateKey } from '../lib/utils';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  InventoryItem,
} from '../types/pos';

type DatePreset = 'today' | 'yesterday' | 'week' | 'month' | 'custom' | 'all';

function shiftDateKey(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonthStartKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

function formatQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

export function InventoryUpdateView() {
  const {
    inventoryItems,
    inventoryLogs,
    settings,
    activeStaff,
    saveInventoryItem,
    deleteInventoryItem,
    recordInventoryUpdate,
    seedStarterInventoryItems,
    showToast,
  } = usePos();

  const today = getTodayDateKey();
  const yesterday = shiftDateKey(-1);

  const [tab, setTab] = useState<'items' | 'history'>('items');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [seeding, setSeeding] = useState(false);

  // Add / Edit Supply Item Modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState<string>(INVENTORY_CATEGORIES[0]);
  const [itemUnit, setItemUnit] = useState<string>('kg');
  const [customUnit, setCustomUnit] = useState('');
  const [itemQty, setItemQty] = useState('0');
  const [itemMinLevel, setItemMinLevel] = useState('2');
  const [itemNotes, setItemNotes] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  // Stock Update Modal (+ Add / - Use / = Set)
  const [updateTarget, setUpdateTarget] = useState<{
    item: InventoryItem;
    action: 'add' | 'use' | 'set';
  } | null>(null);
  const [updateQty, setUpdateQty] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // History & Printable Report Filters
  const [datePreset, setDatePreset] = useState<DatePreset>('today');
  const [fromDate, setFromDate] = useState(shiftDateKey(-6));
  const [toDate, setToDate] = useState(today);
  const [logItemFilter, setLogItemFilter] = useState<string>('All');
  const [logActionFilter, setLogActionFilter] = useState<
    'all' | 'add' | 'use' | 'set' | 'sale' | 'return_restock'
  >('all');

  const activeBounds = useMemo(() => {
    if (datePreset === 'today') return { start: today, end: today };
    if (datePreset === 'yesterday') return { start: yesterday, end: yesterday };
    if (datePreset === 'week') return { start: shiftDateKey(-6), end: today };
    if (datePreset === 'month') return { start: getMonthStartKey(), end: today };
    if (datePreset === 'custom') {
      const start = fromDate <= toDate ? fromDate : toDate;
      const end = fromDate <= toDate ? toDate : fromDate;
      return { start, end };
    }
    return null;
  }, [datePreset, today, yesterday, fromDate, toDate]);

  const dateRangeLabel = useMemo(() => {
    if (datePreset === 'all') return 'All Dates';
    if (datePreset === 'today') return `Today (${today})`;
    if (datePreset === 'yesterday') return `Yesterday (${yesterday})`;
    if (datePreset === 'week') return `Last 7 Days (${shiftDateKey(-6)} to ${today})`;
    if (datePreset === 'month') return `This Month (${getMonthStartKey()} to ${today})`;
    const start = fromDate <= toDate ? fromDate : toDate;
    const end = fromDate <= toDate ? toDate : fromDate;
    return `${start} to ${end}`;
  }, [datePreset, today, yesterday, fromDate, toDate]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventoryItems.filter((item) => {
      if (catFilter !== 'All' && item.category !== catFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q)
      );
    });
  }, [inventoryItems, catFilter, search]);

  const lowStockItems = useMemo(
    () => inventoryItems.filter((it) => it.currentQty <= it.minLevel),
    [inventoryItems],
  );

  const todayLogsCount = useMemo(
    () => inventoryLogs.filter((l) => l.dateKey === today).length,
    [inventoryLogs, today],
  );

  const filteredLogs = useMemo(() => {
    return inventoryLogs.filter((log) => {
      if (activeBounds && (log.dateKey < activeBounds.start || log.dateKey > activeBounds.end)) {
        return false;
      }
      if (logItemFilter !== 'All' && log.itemId !== logItemFilter) return false;
      if (logActionFilter !== 'all' && log.action !== logActionFilter) return false;
      return true;
    });
  }, [inventoryLogs, activeBounds, logItemFilter, logActionFilter]);

  const openAddItemModal = () => {
    setEditingItem(null);
    setItemName('');
    setItemCategory(INVENTORY_CATEGORIES[0]);
    setItemUnit('kg');
    setCustomUnit('');
    setItemQty('0');
    setItemMinLevel('2');
    setItemNotes('');
    setShowItemModal(true);
  };

  const openEditItemModal = (item: InventoryItem) => {
    setEditingItem(item);
    setItemName(item.name);
    setItemCategory(item.category);
    if (INVENTORY_UNITS.includes(item.unit)) {
      setItemUnit(item.unit);
      setCustomUnit('');
    } else {
      setItemUnit('__custom__');
      setCustomUnit(item.unit);
    }
    setItemQty(String(item.currentQty));
    setItemMinLevel(String(item.minLevel));
    setItemNotes(item.notes || '');
    setShowItemModal(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedUnit = itemUnit === '__custom__' ? customUnit.trim() : itemUnit;
    if (!itemName.trim()) {
      showToast('Enter a supply item name.', 'error');
      return;
    }
    if (!resolvedUnit) {
      showToast('Select or enter a unit (e.g., kg, pcs, bottle, jar).', 'error');
      return;
    }
    setSavingItem(true);
    try {
      await saveInventoryItem({
        id: editingItem?.id,
        name: itemName.trim(),
        category: itemCategory,
        unit: resolvedUnit,
        currentQty: Math.max(0, parseFloat(itemQty) || 0),
        minLevel: Math.max(0, parseFloat(itemMinLevel) || 0),
        notes: itemNotes.trim(),
      });
      setShowItemModal(false);
    } finally {
      setSavingItem(false);
    }
  };

  const openStockUpdateModal = (item: InventoryItem, action: 'add' | 'use' | 'set') => {
    setUpdateTarget({ item, action });
    setUpdateQty(action === 'set' ? String(item.currentQty) : '');
    setUpdateNote('');
  };

  const previewNextQty = useMemo(() => {
    if (!updateTarget) return 0;
    const raw = parseFloat(updateQty);
    const num = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    if (updateTarget.action === 'add') return updateTarget.item.currentQty + num;
    if (updateTarget.action === 'use') return Math.max(0, updateTarget.item.currentQty - num);
    return num;
  }, [updateTarget, updateQty]);

  const handleConfirmStockUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateTarget) return;
    const raw = parseFloat(updateQty);
    if (Number.isNaN(raw) || raw < 0 || (updateTarget.action !== 'set' && raw <= 0)) {
      showToast('Enter a valid quantity.', 'error');
      return;
    }
    setSavingUpdate(true);
    try {
      await recordInventoryUpdate({
        item: updateTarget.item,
        action: updateTarget.action,
        qty: raw,
        notes: updateNote.trim(),
      });
      setUpdateTarget(null);
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleExportLogsCsv = () => {
    downloadCsv(
      `brew-and-frost-inventory-updates-${datePreset}-${today}.csv`,
      [
        'Date',
        'Time',
        'Supply Item',
        'Category',
        'Action',
        'Change Qty',
        'Unit',
        'Before',
        'After',
        'Updated By',
        'Reference',
        'Notes',
      ],
      filteredLogs.map((l) => [
        l.dateKey,
        l.timeText,
        l.itemName,
        l.category,
        l.action === 'add'
          ? 'Added (+)'
          : l.action === 'use'
            ? 'Used (-)'
            : l.action === 'sale'
              ? 'Auto Sale (-)'
              : l.action === 'return_restock'
                ? 'Return/Void (+)'
                : 'Exact Count (=)',
        `${l.action === 'add' || l.action === 'return_restock' ? '+' : l.action === 'use' || l.action === 'sale' ? '-' : ''}${formatQty(l.changeQty)}`,
        l.unit,
        formatQty(l.previousQty),
        formatQty(l.newQty),
        l.updatedBy,
        l.referenceNo || '',
        l.notes,
      ]),
    );
    showToast('Exported inventory update CSV.');
  };

  return (
    <div className="p-5 max-w-6xl mx-auto space-y-5">
      {/* Header & View Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl font-bold text-[#14221B]">Cafe Inventory Update</h2>
          <p className="text-xs text-[#5C7266] mt-0.5">
            Update coffee beans, cups, syrups, jams, milk, and supplies with per-item units and
            printable date-range reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-xl">
            <button
              type="button"
              onClick={() => setTab('items')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'items'
                  ? 'bg-[#DCFCE7] text-[#14532D] font-bold'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Update Stock ({inventoryItems.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'history'
                  ? 'bg-[#DCFCE7] text-[#14532D] font-bold'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Print Report &amp; Log ({inventoryLogs.length})
            </button>
          </div>

          {activeStaff?.role === 'admin' && (
            <button
              type="button"
              onClick={openAddItemModal}
              className="h-9 px-4 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" />
              Add Supply Item
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 no-print">
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Tracked Supply Items</p>
          <p className="text-2xl font-bold tabular-nums text-[#14221B] mt-1">
            {inventoryItems.length}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Low Stock Supplies</p>
          <p
            className={`text-2xl font-bold tabular-nums mt-1 ${
              lowStockItems.length > 0 ? 'text-amber-700' : 'text-[#15803D]'
            }`}
          >
            {lowStockItems.length}
          </p>
        </div>
        <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4">
          <p className="text-xs text-[#5C7266]">Updates Logged Today</p>
          <p className="text-2xl font-bold tabular-nums text-[#15803D] mt-1">{todayLogsCount}</p>
        </div>
      </div>

      {/* Low-Stock Raw Materials Alert Banner */}
      {lowStockItems.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-wrap items-start justify-between gap-3 no-print">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-900">
                Low Raw-Material Stock Alert ({lowStockItems.length}{' '}
                {lowStockItems.length === 1 ? 'item' : 'items'} at or below minimum)
              </p>
              <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                {lowStockItems
                  .slice(0, 6)
                  .map((it) => `${it.name}: ${formatQty(it.currentQty)} ${it.unit}`)
                  .join(' · ')}
                {lowStockItems.length > 6 ? ` · +${lowStockItems.length - 6} more` : ''}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: UPDATE CAFE SUPPLIES */}
      {tab === 'items' && (
        <div className="space-y-4 no-print">
          {inventoryItems.length === 0 ? (
            <div className="bg-white border border-[#DCEAE0] rounded-2xl p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center mx-auto">
                <Package className="w-7 h-7" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-bold text-[#14221B]">
                  No Cafe Supply Items Added Yet
                </h3>
                <p className="text-xs text-[#5C7266] leading-relaxed">
                  Load our starter list of 15 common cafe supplies (coffee beans in kg, hot &amp;
                  cold cups in pcs, syrups in bottle, fruit jams in jar, milk in litre, boba in
                  pack) or add your own custom supply item.
                </p>
              </div>
              {activeStaff?.role === 'admin' ? (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={async () => {
                      setSeeding(true);
                      try {
                        await seedStarterInventoryItems();
                      } finally {
                        setSeeding(false);
                      }
                    }}
                    className="h-10 px-5 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    {seeding ? 'Loading Supplies…' : 'Load 15 Starter Cafe Supplies'}
                  </button>
                  <button
                    type="button"
                    onClick={openAddItemModal}
                    className="h-10 px-4 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-[#14221B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add Custom Item
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[#5C7266]">
                  Ask an Admin to add supply items first, then you can log stock counts here.
                </p>
              )}
            </div>
          ) : (
            <>
              {/* Search & Category Filter */}
              <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6B7E74] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search coffee beans, cups, syrups, jams, milk…"
                    className="w-full h-10 pl-10 pr-4 text-sm bg-[#F7FAF8] border border-[#DCEAE0] rounded-xl text-[#14221B] placeholder:text-[#7A9084] focus:outline-none focus:border-[#22C55E] focus:bg-white"
                  />
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  {['All', ...INVENTORY_CATEGORIES].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatFilter(cat)}
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        catFilter === cat
                          ? 'bg-[#DCFCE7] border-[#22C55E] text-[#14532D] font-bold'
                          : 'bg-white border-[#DCEAE0] text-[#475A50] hover:bg-[#F2F7F4]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Supply Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredItems.map((item) => {
                  const isLow = item.currentQty <= item.minLevel;
                  return (
                    <div
                      key={item.id}
                      className={`bg-white border rounded-2xl p-4 flex flex-col justify-between gap-4 ${
                        isLow ? 'border-amber-300 bg-amber-50/20' : 'border-[#DCEAE0]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-[#15803D]">
                            {item.category}
                          </p>
                          <h3 className="text-sm font-bold text-[#14221B] leading-snug mt-0.5">
                            {item.name}
                          </h3>
                          {item.notes && (
                            <p className="text-[11px] text-[#6B7E74] mt-0.5 line-clamp-1">
                              {item.notes}
                            </p>
                          )}
                        </div>

                        {activeStaff?.role === 'admin' && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditItemModal(item)}
                              className="p-1.5 rounded-lg text-[#5C7266] hover:bg-[#F2F7F4] hover:text-[#14221B] cursor-pointer"
                              title="Edit supply details or unit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="p-1.5 rounded-lg text-[#6B7E74] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              title="Delete supply item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-baseline justify-between px-3.5 py-2.5 rounded-xl bg-[#F6FAF7] border border-[#E5F0E8]">
                        <div>
                          <span className="text-[11px] text-[#5C7266] block">In Stock</span>
                          <span
                            className={`text-2xl font-extrabold tabular-nums ${
                              isLow ? 'text-amber-700' : 'text-[#14221B]'
                            }`}
                          >
                            {formatQty(item.currentQty)}{' '}
                            <span className="text-sm font-semibold text-[#475A50]">
                              {item.unit}
                            </span>
                          </span>
                        </div>
                        <div className="text-right">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Low Stock
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#15803D]">
                              Healthy
                            </span>
                          )}
                          <span className="block text-[11px] text-[#6B7E74] tabular-nums">
                            Min: {formatQty(item.minLevel)} {item.unit}
                          </span>
                        </div>
                      </div>

                      {/* Fast + Add / - Use / = Set Buttons */}
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => openStockUpdateModal(item, 'add')}
                          className="h-9 rounded-xl bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#86EFAC] text-[#14532D] text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => openStockUpdateModal(item, 'use')}
                          className="h-9 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                          Use
                        </button>
                        <button
                          type="button"
                          onClick={() => openStockUpdateModal(item, 'set')}
                          className="h-9 rounded-xl bg-white hover:bg-[#F2F7F4] border border-[#DCEAE0] text-[#2E4237] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Equal className="w-3.5 h-3.5" />
                          Set
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: DATE-RANGE PRINTABLE INVENTORY UPDATE REPORT */}
      {tab === 'history' && (
        <div className="space-y-4">
          {/* Date Range & Print Controls */}
          <div className="bg-white border border-[#DCEAE0] rounded-2xl p-4 space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: 'yesterday', label: 'Yesterday' },
                    { id: 'week', label: 'Last 7 Days' },
                    { id: 'month', label: 'This Month' },
                    { id: 'custom', label: 'Date Range' },
                    { id: 'all', label: 'All Time' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setDatePreset(p.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                      datePreset === p.id
                        ? 'bg-[#DCFCE7] text-[#14532D] font-bold'
                        : 'text-[#5C7266] hover:text-[#14221B]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportLogsCsv}
                  className="h-9 px-3.5 rounded-xl bg-white border border-[#DCEAE0] hover:border-[#22C55E] text-xs font-semibold text-[#14532D] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#16A34A]" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-9 px-4 rounded-xl bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print Inventory Report
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-[#EEF5F0]">
              {datePreset === 'custom' && (
                <div className="flex flex-wrap items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#16A34A]" />
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                  />
                  <span className="text-xs text-[#6B7E74]">to</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                  />
                </div>
              )}

              <select
                value={logItemFilter}
                onChange={(e) => setLogItemFilter(e.target.value)}
                className="h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl text-[#14221B]"
              >
                <option value="All">All Supply Items ({inventoryItems.length})</option>
                {inventoryItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} ({it.unit})
                  </option>
                ))}
              </select>

              <select
                value={logActionFilter}
                onChange={(e) =>
                  setLogActionFilter(
                    e.target.value as 'all' | 'add' | 'use' | 'set' | 'sale' | 'return_restock',
                  )
                }
                className="h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl text-[#14221B]"
              >
                <option value="all">All Update Types</option>
                <option value="add">Stock Added (+)</option>
                <option value="use">Stock Used (-)</option>
                <option value="sale">Auto Sale Deduction (-)</option>
                <option value="return_restock">Return / Void Restock (+)</option>
                <option value="set">Exact Count (=)</option>
              </select>

              <span className="ml-auto text-xs text-[#5C7266] tabular-nums">
                {filteredLogs.length} updates · {dateRangeLabel}
              </span>
            </div>
          </div>

          {/* Printable A4 Report Card */}
          <div className="bg-white border border-[#DCEAE0] rounded-2xl overflow-hidden print-a4">
            <div className="px-6 py-4 border-b border-[#DCEAE0] flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#15803D]">
                  {settings?.cafeName || 'Brew & Frost'}
                </p>
                <h3 className="text-base font-bold text-[#14221B] mt-0.5">
                  Cafe Inventory Update Report
                </h3>
                <p className="text-xs text-[#5C7266] mt-0.5">Date Range: {dateRangeLabel}</p>
              </div>
              <div className="text-right text-xs text-[#5C7266]">
                <p>
                  Printed: {today} · {getCurrentTimeText()}
                </p>
                <p>Staff: {activeStaff?.name || 'Staff'}</p>
              </div>
            </div>

            {/* Section 1: Inventory Update Log */}
            <div className="p-5 space-y-5">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#475A50] mb-2.5">
                  1. Inventory Updates ({filteredLogs.length})
                </h4>
                <div className="overflow-x-auto border border-[#DCEAE0] rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                        <th className="py-2.5 px-3.5 font-semibold">Date &amp; Time</th>
                        <th className="py-2.5 px-3.5 font-semibold">Supply Item</th>
                        <th className="py-2.5 px-3.5 font-semibold">Action</th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">Change</th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">Before → After</th>
                        <th className="py-2.5 px-3.5 font-semibold">Updated By</th>
                        <th className="py-2.5 px-3.5 font-semibold">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF5F0]">
                      {filteredLogs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-[#6B7E74]">
                            No inventory updates recorded in this date range.
                          </td>
                        </tr>
                      ) : (
                        filteredLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-[#F6FAF7]">
                            <td className="py-2.5 px-3.5 tabular-nums text-[#5C7266] whitespace-nowrap">
                              {log.dateKey} · {log.timeText}
                            </td>
                            <td className="py-2.5 px-3.5">
                              <span className="font-semibold text-[#14221B]">{log.itemName}</span>
                              <span className="block text-[11px] text-[#6B7E74]">
                                {log.category}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5">
                              <span
                                className={`font-bold ${
                                  log.action === 'add' || log.action === 'return_restock'
                                    ? 'text-[#15803D]'
                                    : log.action === 'use' || log.action === 'sale'
                                      ? 'text-amber-700'
                                      : 'text-[#2E4237]'
                                }`}
                              >
                                {log.action === 'add'
                                  ? 'Added (+)'
                                  : log.action === 'use'
                                    ? 'Used (-)'
                                    : log.action === 'sale'
                                      ? 'Sale (-)'
                                      : log.action === 'return_restock'
                                        ? 'Restock (+)'
                                        : 'Set Count (=)'}
                              </span>
                            </td>
                            <td
                              className={`py-2.5 px-3.5 text-right font-bold tabular-nums whitespace-nowrap ${
                                log.action === 'add' || log.action === 'return_restock'
                                  ? 'text-[#15803D]'
                                  : log.action === 'use' || log.action === 'sale'
                                    ? 'text-amber-700'
                                    : 'text-[#14221B]'
                              }`}
                            >
                              {log.action === 'add' || log.action === 'return_restock'
                                ? '+'
                                : log.action === 'use' || log.action === 'sale'
                                  ? '-'
                                  : ''}
                              {formatQty(log.changeQty)} {log.unit}
                            </td>
                            <td className="py-2.5 px-3.5 text-right tabular-nums text-[#2E4237] whitespace-nowrap">
                              {formatQty(log.previousQty)} →{' '}
                              <span className="font-bold text-[#14221B]">
                                {formatQty(log.newQty)} {log.unit}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-[#475A50]">{log.updatedBy}</td>
                            <td className="py-2.5 px-3.5 text-[#5C7266]">
                              {log.referenceNo && (
                                <span className="font-mono text-[11px] font-semibold text-[#14221B] mr-1.5">
                                  [{log.referenceNo}]
                                </span>
                              )}
                              {log.notes || '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section 2: Current Stock Snapshot */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#475A50] mb-2.5">
                  2. Current Inventory Stock Snapshot ({inventoryItems.length} Items)
                </h4>
                <div className="overflow-x-auto border border-[#DCEAE0] rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                        <th className="py-2.5 px-3.5 font-semibold">Supply Item</th>
                        <th className="py-2.5 px-3.5 font-semibold">Category</th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">Current Stock</th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">Min Level</th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF5F0]">
                      {inventoryItems.map((item) => {
                        const isLow = item.currentQty <= item.minLevel;
                        return (
                          <tr key={item.id}>
                            <td className="py-2 px-3.5 font-semibold text-[#14221B]">
                              {item.name}
                            </td>
                            <td className="py-2 px-3.5 text-[#5C7266]">{item.category}</td>
                            <td className="py-2 px-3.5 text-right font-bold tabular-nums text-[#14221B]">
                              {formatQty(item.currentQty)} {item.unit}
                            </td>
                            <td className="py-2 px-3.5 text-right tabular-nums text-[#5C7266]">
                              {formatQty(item.minLevel)} {item.unit}
                            </td>
                            <td
                              className={`py-2 px-3.5 text-right font-semibold ${
                                isLow ? 'text-amber-700' : 'text-[#15803D]'
                              }`}
                            >
                              {isLow ? 'Low Stock' : 'OK'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT SUPPLY ITEM */}
      {showItemModal && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleSaveItem}
            className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0]">
              <h3 className="text-base font-bold text-[#14221B]">
                {editingItem ? 'Edit Supply Item' : 'Add New Supply Item'}
              </h3>
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Roasted Coffee Beans, Hot Cups, Mango Jam"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                    Category
                  </label>
                  <select
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">Unit</label>
                  <select
                    value={itemUnit}
                    onChange={(e) => setItemUnit(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                    <option value="__custom__">Custom unit…</option>
                  </select>
                </div>
              </div>

              {itemUnit === '__custom__' && (
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                    Custom Unit Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    placeholder="e.g., tray, sleeve, cup, scoop"
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                    {editingItem ? 'Current Quantity' : 'Opening Quantity'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={itemQty}
                    onChange={(e) => setItemQty(e.target.value)}
                    className="w-full h-10 px-3 text-sm tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                    Low Stock Alert At
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={itemMinLevel}
                    onChange={(e) => setItemMinLevel(e.target.value)}
                    className="w-full h-10 px-3 text-sm tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="e.g., 12oz / 16oz, supplier brand…"
                  value={itemNotes}
                  onChange={(e) => setItemNotes(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="h-9 px-4 text-xs font-semibold text-[#2E4237] bg-white border border-[#DCEAE0] rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingItem}
                className="h-9 px-5 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-xl cursor-pointer disabled:opacity-50"
              >
                {savingItem ? 'Saving…' : editingItem ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: FAST STOCK UPDATE (+ ADD / - USE / = SET) */}
      {updateTarget && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/45 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleConfirmStockUpdate}
            className="bg-white border border-[#DCEAE0] rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCEAE0]">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                  {updateTarget.action === 'add'
                    ? 'Add Received Stock (+)'
                    : updateTarget.action === 'use'
                      ? 'Deduct Used Stock (-)'
                      : 'Set Exact Stock Count (=)'}
                </p>
                <h3 className="text-base font-bold text-[#14221B]">{updateTarget.item.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setUpdateTarget(null)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] text-xs">
                <div>
                  <span className="text-[#5C7266] block">Current Stock</span>
                  <span className="text-lg font-bold tabular-nums text-[#14221B]">
                    {formatQty(updateTarget.item.currentQty)} {updateTarget.item.unit}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[#5C7266] block">After Update</span>
                  <span className="text-lg font-extrabold tabular-nums text-[#15803D]">
                    {formatQty(previewNextQty)} {updateTarget.item.unit}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  {updateTarget.action === 'add'
                    ? `Quantity Added (${updateTarget.item.unit})`
                    : updateTarget.action === 'use'
                      ? `Quantity Used (${updateTarget.item.unit})`
                      : `New Exact Quantity (${updateTarget.item.unit})`}
                </label>
                <input
                  type="number"
                  step="any"
                  min={updateTarget.action === 'set' ? '0' : '0.01'}
                  required
                  autoFocus
                  placeholder={`Enter amount in ${updateTarget.item.unit}`}
                  value={updateQty}
                  onChange={(e) => setUpdateQty(e.target.value)}
                  className="w-full h-11 px-3.5 text-base font-bold tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2E4237] mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="e.g., Morning delivery, opened new pack, end-of-day count"
                  value={updateNote}
                  onChange={(e) => setUpdateNote(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-xl"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#DCEAE0] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUpdateTarget(null)}
                className="h-9 px-4 text-xs font-semibold text-[#2E4237] bg-white border border-[#DCEAE0] rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUpdate}
                className="h-9 px-5 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-xl cursor-pointer disabled:opacity-50"
              >
                {savingUpdate ? 'Saving…' : 'Save Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Supply Item?"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.name}" from your supply list? Past update history logs will still remain in your printable reports.`
            : ''
        }
        confirmLabel="Delete Item"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await deleteInventoryItem(deleteTarget.id);
            setDeleteTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
