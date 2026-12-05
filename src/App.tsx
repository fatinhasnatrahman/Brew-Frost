import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Boxes,
  Clock,
  CloudOff,
  Coffee,
  DoorClosed,
  DoorOpen,
  Lock,
  LogOut,
  Menu,
  Package,
  Receipt,
  RotateCcw,
  Settings,
  ShoppingBag,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPanel } from './components/LoginPanel';
import { OfflineQueueModal } from './components/OfflineQueueModal';
import { ShiftModal } from './components/ShiftModal';
import { PosProvider, usePos } from './context/PosContext';
import { formatMoney } from './lib/utils';
import { NavView, StaffRole } from './types/pos';
import { ExpensesView } from './views/ExpensesView';
import { InventoryUpdateView } from './views/InventoryUpdateView';
import { LedgersView } from './views/LedgersView';
import { LoyaltyOffersView } from './views/LoyaltyOffersView';
import { ProductsView } from './views/ProductsView';
import { PurchasesView } from './views/PurchasesView';
import { QuickBillingView } from './views/QuickBillingView';
import { ReportsShiftView } from './views/ReportsShiftView';
import { ReturnsView } from './views/ReturnsView';
import { SettingsView } from './views/SettingsView';
import { StockReportView } from './views/StockReportView';

interface NavItemDef {
  id: NavView;
  label: string;
  group: 'Operations' | 'Menu & Stock' | 'Finance & Admin';
  roles: StaffRole[];
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItemDef[] = [
  {
    id: 'billing',
    label: 'New Order',
    group: 'Operations',
    roles: ['admin', 'cashier'],
    icon: Receipt,
  },
  {
    id: 'returns',
    label: 'Returns & Void Orders',
    group: 'Operations',
    roles: ['admin', 'cashier'],
    icon: RotateCcw,
  },
  {
    id: 'inventory',
    label: 'Cafe Inventory',
    group: 'Menu & Stock',
    roles: ['admin', 'cashier'],
    icon: Package,
  },
  {
    id: 'products',
    label: 'Menu & Categories',
    group: 'Menu & Stock',
    roles: ['admin', 'cashier'],
    icon: Coffee,
  },
  {
    id: 'stock',
    label: 'Stock Report',
    group: 'Menu & Stock',
    roles: ['admin'],
    icon: Boxes,
  },
  {
    id: 'purchases',
    label: 'Purchase Report',
    group: 'Menu & Stock',
    roles: ['admin'],
    icon: ShoppingBag,
  },
  {
    id: 'loyalty',
    label: 'Loyalty & Offers',
    group: 'Finance & Admin',
    roles: ['admin'],
    icon: Award,
  },
  {
    id: 'ledgers',
    label: 'Customer & Supplier',
    group: 'Finance & Admin',
    roles: ['admin'],
    icon: BookOpen,
  },
  {
    id: 'expenses',
    label: 'Expense Report',
    group: 'Finance & Admin',
    roles: ['admin', 'cashier'],
    icon: Wallet,
  },
  {
    id: 'reports',
    label: 'Sales & Shift Report',
    group: 'Finance & Admin',
    roles: ['admin'],
    icon: BarChart3,
  },
  {
    id: 'settings',
    label: 'Settings & Users',
    group: 'Finance & Admin',
    roles: ['admin'],
    icon: Settings,
  },
];

const NAV_GROUPS: NavItemDef['group'][] = [
  'Operations',
  'Menu & Stock',
  'Finance & Admin',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function PosShell() {
  const {
    firebaseUser,
    authLoading,
    dataReady,
    isOnline,
    activeStaff,
    settings,
    products,
    inventoryItems,
    activeShift,
    queuedOrders,
    syncingQueue,
    toast,
    showToast,
    lockStation,
    signOutGoogle,
  } = usePos();

  const [activeView, setActiveView] = useState<NavView>('billing');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shiftModalMode, setShiftModalMode] = useState<'open' | 'close' | null>(null);
  const [showOfflineQueue, setShowOfflineQueue] = useState(false);

  const isAdmin = activeStaff?.role === 'admin';
  const failedOfflineCount = useMemo(
    () => queuedOrders.filter((q) => q.status === 'failed').length,
    [queuedOrders],
  );

  const allowedNavItems = useMemo(() => {
    if (!activeStaff) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(activeStaff.role));
  }, [activeStaff]);

  useEffect(() => {
    if (!activeStaff) return;
    const isAllowed = allowedNavItems.some((item) => item.id === activeView);
    if (!isAllowed) {
      setActiveView('billing');
    }
  }, [activeStaff, allowedNavItems, activeView]);

  useEffect(() => {
    if (!activeStaff) return;
    setActiveView('billing');
    setMobileMenuOpen(false);
  }, [activeStaff?.id]);

  // Automatic 30-minute inactivity lock so an unattended counter terminal never stays open
  useEffect(() => {
    if (!activeStaff) return;
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
    let lastActivity = Date.now();
    const markActive = () => {
      lastActivity = Date.now();
    };
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'touchstart',
      'wheel',
    ];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity >= IDLE_TIMEOUT_MS) {
        lockStation();
        showToast('Terminal locked after 30 minutes of inactivity.', 'info');
      }
    }, 30_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      window.clearInterval(timer);
    };
  }, [activeStaff?.id, lockStation, showToast]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stockQty <= p.parLevel || !p.available).length,
    [products],
  );

  const lowSupplyCount = useMemo(
    () => inventoryItems.filter((it) => it.currentQty <= it.minLevel).length,
    [inventoryItems],
  );

  if (authLoading || (firebaseUser && !dataReady)) {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex items-center justify-center p-6">
        <div className="bg-white border border-[#DCEAE0] rounded-2xl px-8 py-6 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center">
            <Coffee className="w-5 h-5" />
          </div>
          <div>
            <p className="text-base font-bold text-[#14221B]">Brew &amp; Frost POS</p>
            <p className="text-xs text-[#5C7266] mt-0.5">Opening counter workspace…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !activeStaff) {
    return <LoginPanel />;
  }

  const currency = settings?.currency || '৳';
  const cafeName = settings?.cafeName || 'Brew & Frost';
  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0];

  const navigateTo = (view: NavView) => {
    if (allowedNavItems.some((item) => item.id === view)) {
      setActiveView(view);
      setMobileMenuOpen(false);
    }
  };

  // =========================================================================
  // CASHIER SIMPLE MODE (Full-width, distraction-free top bar)
  // =========================================================================
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F7FAF8] text-[#14221B] flex flex-col">
        {!isOnline && (
          <div className="bg-amber-500 text-[#14221B] px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 no-print">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Offline mode — new orders are queued locally with provisional receipts and will sync
              automatically when internet returns.
            </span>
          </div>
        )}

        <header className="min-h-15 py-2 bg-white border-b border-[#DCEAE0] px-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30 shrink-0 no-print">
          {/* Left: Clean Brand */}
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            {settings?.logoUrl ? (
              <div className="w-9 h-9 rounded-xl bg-white border border-[#DCEAE0] p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src={settings.logoUrl}
                  alt={cafeName}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[#22C55E] text-white flex items-center justify-center shrink-0">
                <Coffee className="w-5 h-5" />
              </div>
            )}
            <span className="text-base font-bold tracking-tight text-[#14221B] whitespace-nowrap">
              {cafeName}
            </span>
          </div>

          {/* Center: Clean Cashier Screens (New Order, Today's Orders, Expenses, Inventory) */}
          <nav className="flex items-center gap-1 p-1 bg-[#F2F7F4] rounded-xl border border-[#E2EDE5] overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => navigateTo('billing')}
              className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeView === 'billing'
                  ? 'bg-white text-[#14532D] shadow-xs border border-[#DCEAE0]'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              <Receipt className="w-4 h-4 text-[#16A34A]" />
              New Order
            </button>
            <button
              type="button"
              onClick={() => navigateTo('returns')}
              className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeView === 'returns'
                  ? 'bg-white text-[#14532D] shadow-xs border border-[#DCEAE0]'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              <Clock className="w-4 h-4 text-[#16A34A]" />
              Today&apos;s Orders
            </button>
            <button
              type="button"
              onClick={() => navigateTo('expenses')}
              className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeView === 'expenses'
                  ? 'bg-white text-[#14532D] shadow-xs border border-[#DCEAE0]'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              <Wallet className="w-4 h-4 text-[#16A34A]" />
              Expenses
            </button>
            <button
              type="button"
              onClick={() => navigateTo('inventory')}
              className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeView === 'inventory'
                  ? 'bg-white text-[#14532D] shadow-xs border border-[#DCEAE0]'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              <Package className="w-4 h-4 text-[#16A34A]" />
              Inventory
            </button>
            <button
              type="button"
              onClick={() => navigateTo('products')}
              className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                activeView === 'products'
                  ? 'bg-white text-[#14532D] shadow-xs border border-[#DCEAE0]'
                  : 'text-[#475A50] hover:text-[#14221B]'
              }`}
            >
              <Coffee className="w-4 h-4 text-[#16A34A]" />
              Menu &amp; Categories
            </button>
          </nav>

          {/* Right: Offline Queue + Shift Control + Staff Switch */}
          <div className="flex items-center gap-2 shrink-0">
            {queuedOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOfflineQueue(true)}
                className={`h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                  failedOfflineCount > 0
                    ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {syncingQueue
                    ? 'Syncing…'
                    : failedOfflineCount > 0
                      ? `${failedOfflineCount} Sync Failed`
                      : `${queuedOrders.length} Pending Sync`}
                </span>
              </button>
            )}
            {!activeShift ? (
              <button
                type="button"
                onClick={() => setShiftModalMode('open')}
                className="h-10 px-4 rounded-xl text-sm font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <DoorOpen className="w-4 h-4" />
                Open Shift
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShiftModalMode('close')}
                className="h-10 px-4 rounded-xl text-sm font-semibold text-[#14532D] bg-[#ECFDF5] hover:bg-[#DCFCE7] border border-[#BBF7D0] inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <DoorClosed className="w-4 h-4 text-[#16A34A]" />
                Close Shift
              </button>
            )}

            <button
              type="button"
              onClick={lockStation}
              className="h-10 px-3.5 rounded-xl text-xs font-semibold text-[#2E4237] bg-white hover:bg-[#F2F7F4] border border-[#DCEAE0] inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              title="Switch to Admin or another staff member"
            >
              <Lock className="w-3.5 h-3.5 text-[#5C7266]" />
              <span>{activeStaff.name}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0">
          {activeView === 'billing' && (
            <QuickBillingView onOpenShift={() => setShiftModalMode('open')} />
          )}
          {activeView === 'returns' && <ReturnsView />}
          {activeView === 'expenses' && <ExpensesView />}
          {activeView === 'inventory' && <InventoryUpdateView />}
          {activeView === 'products' && <ProductsView />}
        </main>

        {shiftModalMode && (
          <ShiftModal mode={shiftModalMode} onClose={() => setShiftModalMode(null)} />
        )}
        {showOfflineQueue && (
          <OfflineQueueModal onClose={() => setShowOfflineQueue(false)} />
        )}

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border text-sm font-semibold shadow-sm no-print ${
              toast.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : toast.tone === 'info'
                  ? 'bg-[#ECFDF5] border-[#86EFAC] text-[#14532D]'
                  : 'bg-[#14532D] border-[#166534] text-white'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // ADMIN FULL MANAGEMENT SUITE (Clean White & Light Green Sidebar + Top Bar)
  // =========================================================================
  const renderSidebarContent = () => (
    <div className="h-full flex flex-col bg-white text-[#14221B] border-r border-[#DCEAE0] select-none">
      {/* Brand Header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#E5F0E8] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {settings?.logoUrl ? (
            <div className="w-8 h-8 rounded-lg bg-white border border-[#DCEAE0] p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={settings.logoUrl}
                alt={cafeName}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-lg bg-[#22C55E] text-white flex items-center justify-center shrink-0">
              <Coffee className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#14221B] tracking-tight truncate leading-none">
              {cafeName}
            </p>
            <p className="text-[11px] font-medium text-[#5C7266] mt-0.5 truncate">
              Admin Console
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#5C7266] hover:text-[#14221B] rounded-lg cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((groupName) => {
          const items = allowedNavItems.filter((item) => item.group === groupName);
          if (items.length === 0) return null;
          return (
            <div key={groupName}>
              <p className="px-2.5 mb-1.5 text-[11px] font-semibold text-[#7A9084]">
                {groupName}
              </p>
              <div className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  const count =
                    item.id === 'stock' && lowStockCount > 0
                      ? lowStockCount
                      : item.id === 'inventory' && lowSupplyCount > 0
                        ? lowSupplyCount
                        : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#DCFCE7] text-[#14532D] font-bold'
                          : 'text-[#475A50] hover:bg-[#F2F7F4] hover:text-[#14221B] font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#16A34A]' : 'text-[#7A9084]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count !== null && (
                        <span className="text-xs font-bold tabular-nums text-amber-600 shrink-0">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Staff Switch & Sign Out */}
      <div className="p-3 border-t border-[#E5F0E8] space-y-2.5 shrink-0 bg-[#F7FAF8]">
        <div className="flex items-center gap-2.5 px-1">
          <div className="w-8 h-8 rounded-lg bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D] flex items-center justify-center text-xs font-bold shrink-0">
            {getInitials(activeStaff.name)}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#14221B] truncate">{activeStaff.name}</p>
            <p className="text-[11px] text-[#5C7266] truncate">Admin Account</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={lockStation}
            className="flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-[#2E4237] bg-white hover:bg-[#ECFDF5] border border-[#DCEAE0] rounded-lg transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Switch User
          </button>
          <button
            type="button"
            onClick={signOutGoogle}
            className="flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-[#5C7266] bg-white hover:bg-red-50 hover:text-red-700 border border-[#DCEAE0] rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#14221B] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-[228px] shrink-0 sticky top-0 h-screen no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-[#14221B]/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-[240px] max-w-[82vw] h-full">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Desktop Workspace */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {!isOnline && (
          <div className="bg-amber-500 text-[#14221B] px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 no-print">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Offline mode — new orders are queued locally with provisional receipts and will sync
              automatically when internet returns.
            </span>
          </div>
        )}
        <header className="h-14 bg-white border-b border-[#DCEAE0] px-5 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-[#475A50] hover:text-[#14221B] rounded-lg border border-[#DCEAE0] cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-base font-bold text-[#14221B] truncate">{currentNav.label}</h1>
            <span className="hidden sm:inline text-[#C5D9CB]">·</span>
            <span className="hidden sm:inline text-xs font-medium text-[#5C7266] tabular-nums truncate">
              {activeShift
                ? `Shift Open · Drawer ${formatMoney(activeShift.expectedCash, currency)}`
                : 'Shift Closed'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {queuedOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOfflineQueue(true)}
                className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                  failedOfflineCount > 0
                    ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {syncingQueue
                    ? 'Syncing…'
                    : failedOfflineCount > 0
                      ? `${failedOfflineCount} Sync Failed`
                      : `${queuedOrders.length} Pending Sync`}
                </span>
              </button>
            )}
            {!activeShift ? (
              <button
                type="button"
                onClick={() => setShiftModalMode('open')}
                className="h-9 px-3.5 rounded-xl text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <DoorOpen className="w-4 h-4" />
                Open Shift
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShiftModalMode('close')}
                className="h-9 px-3.5 rounded-xl text-xs font-semibold text-[#14532D] bg-[#ECFDF5] hover:bg-[#DCFCE7] border border-[#BBF7D0] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <DoorClosed className="w-4 h-4 text-[#16A34A]" />
                Close Shift
              </button>
            )}

            {activeView !== 'billing' && (
              <button
                type="button"
                onClick={() => navigateTo('billing')}
                className="h-9 px-3.5 rounded-xl text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Receipt className="w-4 h-4" />
                New Order
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 min-w-0">
          {activeView === 'billing' && (
            <QuickBillingView onOpenShift={() => setShiftModalMode('open')} />
          )}
          {activeView === 'returns' && <ReturnsView />}
          {activeView === 'inventory' && <InventoryUpdateView />}
          {activeView === 'products' && <ProductsView />}
          {activeView === 'stock' && <StockReportView />}
          {activeView === 'purchases' && <PurchasesView />}
          {activeView === 'loyalty' && <LoyaltyOffersView onNavigate={navigateTo} />}
          {activeView === 'ledgers' && <LedgersView />}
          {activeView === 'expenses' && <ExpensesView />}
          {activeView === 'reports' && <ReportsShiftView />}
          {activeView === 'settings' && <SettingsView />}
        </main>
      </div>

      {shiftModalMode && (
        <ShiftModal mode={shiftModalMode} onClose={() => setShiftModalMode(null)} />
      )}
      {showOfflineQueue && (
        <OfflineQueueModal onClose={() => setShowOfflineQueue(false)} />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border text-sm font-semibold shadow-sm no-print ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : toast.tone === 'info'
                ? 'bg-[#ECFDF5] border-[#86EFAC] text-[#14532D]'
                : 'bg-[#14532D] border-[#166534] text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PosProvider>
        <PosShell />
      </PosProvider>
    </ErrorBoundary>
  );
}
