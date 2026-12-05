import React, { useMemo, useRef, useState } from 'react';
import {
  Edit3,
  FolderPlus,
  ImagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { usePos } from '../context/PosContext';
import { resolveProductImage } from '../lib/seedData';
import { compressProductPhoto, formatMoney } from '../lib/utils';
import {
  Product,
  PRODUCT_CATEGORIES,
  ProductCategory,
  ProductRecipeItem,
  ProductVariantType,
} from '../types/pos';

const IMAGE_PRESETS = [
  { label: 'None', url: '' },
  { label: 'Café Latte', url: '/menu/bf-cof-06.jpg' },
  { label: 'Softy Ice Cream', url: '/menu/bf-sft-01.jpg' },
  { label: 'Sundae Cup', url: '/menu/bf-sun-04.jpg' },
  { label: 'Boba Milk Tea', url: '/menu/bf-bmk-04.jpg' },
  { label: 'Fruit Iced Tea', url: '/menu/bf-fit-03.jpg' },
  { label: 'Fizzy Mocktail', url: '/menu/bf-fiz-02.jpg' },
  { label: 'Bakery / Cake', url: '/menu/bf-bak-04.jpg' },
];

export function ProductsView() {
  const {
    activeStaff,
    products,
    inventoryItems,
    settings,
    allCategories,
    addCategory,
    removeCategory,
    saveProduct,
    deleteProduct,
    toggleProductAvailable,
    syncOfficialBrewAndFrostMenu,
    showToast,
  } = usePos();
  const isAdmin = activeStaff?.role === 'admin';
  const currency = settings?.currency || '৳';
  const customCategories = settings?.customCategories || [];

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | string>('All');
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [syncingMenu, setSyncingMenu] = useState(false);

  // Add / Manage Categories Modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);

  // Delete confirmations
  const [deleteProductTarget, setDeleteProductTarget] = useState<Product | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'All' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter]);

  const openNew = () => {
    setEditing({
      sku: `BF-${String(products.length + 1).padStart(3, '0')}`,
      name: '',
      category: catFilter !== 'All' ? catFilter : allCategories[0] || 'Coffee',
      sellingPrice: 180,
      secondaryPrice: 180,
      variantType: 'none',
      costPrice: 75,
      stockQty: 40,
      parLevel: 10,
      unit: 'cup',
      customizable: true,
      available: true,
      imageUrl: '',
      recipe: [],
    });
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressProductPhoto(file, 360, 0.78);
      setEditing((prev) => (prev ? { ...prev, imageUrl: dataUrl } : prev));
      showToast('Product photo ready. Click Save Product to apply.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to process image file.',
        'error',
      );
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    setAddingCategory(true);
    try {
      await addCategory(clean);
      setNewCategoryName('');
    } finally {
      setAddingCategory(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name?.trim() || !editing.sku?.trim()) return;
    setSaving(true);
    try {
      const vType = (editing.variantType || 'none') as ProductVariantType;
      const basePrice = Number(editing.sellingPrice) || 0;
      const secPrice =
        vType === 'none' ? basePrice : Number(editing.secondaryPrice ?? basePrice) || 0;
      await saveProduct({
        id: editing.id,
        sku: editing.sku.trim(),
        name: editing.name.trim(),
        category: (editing.category || 'Coffee') as ProductCategory,
        sellingPrice: basePrice,
        secondaryPrice: secPrice,
        variantType: vType,
        costPrice: Number(editing.costPrice) || 0,
        stockQty: Number(editing.stockQty) || 0,
        parLevel: Number(editing.parLevel) || 0,
        unit: editing.unit?.trim() || 'cup',
        customizable: Boolean(editing.customizable),
        available: editing.available !== false,
        imageUrl: editing.imageUrl || '',
        recipe: (editing.recipe || []).filter(
          (r): r is ProductRecipeItem => Boolean(r.inventoryItemId) && Number(r.qtyPerUnit) > 0,
        ),
      });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const variantLabel = (p: Product) => {
    if (p.variantType === 'hot_iced') {
      return `Hot ${formatMoney(p.sellingPrice, currency)} / Iced ${formatMoney(p.secondaryPrice ?? p.sellingPrice, currency)}`;
    }
    if (p.variantType === 'regular_large') {
      return `R ${formatMoney(p.sellingPrice, currency)} / L ${formatMoney(p.secondaryPrice ?? p.sellingPrice, currency)}`;
    }
    return formatMoney(p.sellingPrice, currency);
  };

  return (
    <div className="p-5 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#14221B]">
            Menu Items, Categories &amp; Product Photos
          </h2>
          <p className="text-xs text-[#6B7E74]">
            {products.length} items across {allCategories.length} categories · Add custom
            categories, upload product photos, and configure pricing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCatModal(true)}
            className="h-9 px-3.5 rounded-lg bg-[#ECFDF5] border border-[#BBF7D0] hover:bg-[#DCFCE7] text-[#14532D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#16A34A]" />
            Add / Manage Categories
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={syncingMenu}
              onClick={async () => {
                setSyncingMenu(true);
                try {
                  await syncOfficialBrewAndFrostMenu();
                } finally {
                  setSyncingMenu(false);
                }
              }}
              className="h-9 px-3.5 rounded-lg bg-white border border-[#DCEAE0] hover:border-[#86EFAC] text-[#2E4237] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingMenu ? 'animate-spin' : ''}`} />
              {syncingMenu ? 'Syncing…' : 'Load Official 63-Item Menu'}
            </button>
          )}
          <button
            type="button"
            onClick={openNew}
            className="h-9 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 text-[#6B7E74] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, SKU, category…"
            className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
          />
        </div>
        <div className="flex-1 flex items-center gap-1 p-1 bg-white border border-[#DCEAE0] rounded-lg overflow-x-auto">
          {(['All', ...allCategories] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCatFilter(c)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                catFilter === c
                  ? 'bg-[#DCFCE7] text-[#14532D]'
                  : 'text-[#5C7266] hover:bg-[#F6FAF7] hover:text-[#14221B]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Compact Desktop Product Table */}
      <div className="bg-white border border-[#DCEAE0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F6FAF7] border-b border-[#DCEAE0] text-[#5C7266]">
                <th className="py-2.5 px-3 font-semibold w-12">Photo</th>
                <th className="py-2.5 px-3 font-semibold">SKU</th>
                <th className="py-2.5 px-3 font-semibold">Product</th>
                <th className="py-2.5 px-3 font-semibold">Category</th>
                <th className="py-2.5 px-3 font-semibold text-right">Cost</th>
                <th className="py-2.5 px-3 font-semibold text-right">Price ({currency})</th>
                <th className="py-2.5 px-3 font-semibold text-right">Stock</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF5F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#6B7E74]">
                    {isAdmin
                      ? 'No products match your filter. Click “Add Product” or “Load Official 63-Item Menu”.'
                      : 'No products match your filter. Click “Add Product” to add a new menu item.'}
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const thumb = resolveProductImage(p);
                  return (
                  <tr key={p.id} className="hover:bg-[#F6FAF7]">
                    <td className="py-2 px-3">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={p.name}
                          loading="lazy"
                          className="w-8 h-8 rounded-md object-cover border border-[#DCEAE0]"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditing(p)}
                          title="Upload photo"
                          className="w-8 h-8 rounded-md bg-[#F6FAF7] border border-dashed border-[#BBF7D0] hover:border-[#22C55E] flex items-center justify-center text-[#6B7E74] hover:text-[#15803D] cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[#6B7E74]">{p.sku}</td>
                    <td className="py-2 px-3">
                      <p className="font-semibold text-[#14221B]">{p.name}</p>
                      {p.recipe && p.recipe.length > 0 && (
                        <p className="text-[10px] text-[#15803D] font-medium">
                          Recipe: {p.recipe.length}{' '}
                          {p.recipe.length === 1 ? 'ingredient' : 'ingredients'} linked
                        </p>
                      )}
                    </td>
                    <td className="py-2 px-3 text-[#475A50]">{p.category}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#6B7E74]">
                      {formatMoney(p.costPrice, currency)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-[#14221B]">
                      {variantLabel(p)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#2E4237]">
                      {p.stockQty} {p.unit}
                    </td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => toggleProductAvailable(p.id, !p.available)}
                        className={`text-[11px] font-semibold cursor-pointer ${
                          p.available ? 'text-[#15803D]' : 'text-red-600'
                        }`}
                      >
                        {p.available ? 'Active' : 'Sold Out (86)'}
                      </button>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(p)}
                          className="px-2 py-1 rounded-md border border-[#DCEAE0] hover:border-[#22C55E] bg-white text-[#2E4237] hover:text-[#14532D] inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteProductTarget(p)}
                          className="p-1.5 rounded-md border border-[#DCEAE0] hover:bg-red-50 text-[#6B7E74] hover:text-red-700 cursor-pointer"
                          aria-label="Delete product"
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

      {/* Add / Manage Categories Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/35 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-md overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5F0E8] bg-[#F6FAF7]">
              <div>
                <h3 className="text-sm font-bold text-[#14221B]">Add &amp; Manage Categories</h3>
                <p className="text-[11px] text-[#6B7E74]">
                  New categories immediately appear in Quick Billing, Menu, and Sales Reports.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <form onSubmit={handleAddCategory} className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  maxLength={50}
                  autoFocus
                  placeholder="Enter new category name (e.g., Shakes, Combos)…"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="flex-1 h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={addingCategory || !newCategoryName.trim()}
                  className="h-9 px-4 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#0B2215] text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>

              <div className="max-h-64 overflow-y-auto divide-y divide-[#EEF5F0] border border-[#DCEAE0] rounded-lg">
                {allCategories.map((cat) => {
                  const isCustom =
                    customCategories.includes(cat) &&
                    !PRODUCT_CATEGORIES.includes(cat as ProductCategory);
                  const count = products.filter((p) => p.category === cat).length;
                  return (
                    <div
                      key={cat}
                      className="flex items-center justify-between px-3.5 py-2 text-xs bg-white"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[#14221B]">{cat}</span>
                        <span className="ml-2 text-[11px] font-mono text-[#6B7E74]">
                          {count} items
                        </span>
                      </div>
                      {isCustom ? (
                        <button
                          type="button"
                          onClick={() => setDeleteCategoryTarget(cat)}
                          className="text-[11px] text-red-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      ) : (
                        <span className="text-[10px] text-[#7A9084]">Built-in</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product & Photo Upload Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-[#14221B]/35 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-[#DCEAE0] rounded-xl w-full max-w-xl overflow-hidden shadow-sm"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5F0E8] bg-[#F6FAF7]">
              <h3 className="text-sm font-bold text-[#14221B]">
                {editing.id ? 'Edit Menu Product & Photo' : 'Add New Menu Product'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="w-8 h-8 rounded-lg border border-[#DCEAE0] bg-white flex items-center justify-center text-[#475A50] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
              {/* Product Photo Upload Section */}
              <div className="p-3.5 rounded-xl bg-[#F6FAF7] border border-[#DCEAE0] flex items-center gap-4">
                <div className="w-20 h-20 rounded-lg bg-white border border-[#DCEAE0] overflow-hidden shrink-0 flex items-center justify-center">
                  {resolveProductImage({
                    sku: editing.sku || '',
                    name: editing.name || '',
                    imageUrl: editing.imageUrl || '',
                  }) ? (
                    <img
                      src={resolveProductImage({
                        sku: editing.sku || '',
                        name: editing.name || '',
                        imageUrl: editing.imageUrl || '',
                      })}
                      alt={editing.name || 'Preview'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="w-6 h-6 text-[#96B3A1]" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-xs font-bold text-[#14221B]">Product Photo</p>
                    <p className="text-[11px] text-[#6B7E74]">
                      Upload JPG, PNG, or WebP from your computer (auto-optimized for fast POS
                      loading).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-8 px-3 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#14532D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingPhoto ? 'Processing…' : 'Upload Photo'}
                    </button>
                    <select
                      value={
                        IMAGE_PRESETS.some((p) => p.url === (editing.imageUrl || ''))
                          ? editing.imageUrl || ''
                          : ''
                      }
                      onChange={(e) => setEditing({ ...editing, imageUrl: e.target.value })}
                      className="h-8 px-2.5 text-xs bg-white border border-[#DCEAE0] rounded-lg text-[#475A50]"
                    >
                      <option value="">Or choose preset…</option>
                      {IMAGE_PRESETS.filter((p) => p.url).map((pr) => (
                        <option key={pr.label} value={pr.url}>
                          {pr.label}
                        </option>
                      ))}
                    </select>
                    {editing.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, imageUrl: '' })}
                        className="h-8 px-2.5 rounded-lg border border-[#DCEAE0] bg-white hover:text-red-700 text-[11px] font-medium text-[#5C7266] cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                    SKU
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={editing.sku || ''}
                    onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                    className="w-full h-9 px-3 text-xs font-mono bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={editing.name || ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#475A50]">Category</label>
                    <button
                      type="button"
                      onClick={() => setShowCatModal(true)}
                      className="text-[10px] font-semibold text-[#15803D] hover:underline cursor-pointer"
                    >
                      + New Category
                    </button>
                  </div>
                  <select
                    value={editing.category || allCategories[0] || 'Coffee'}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    className="w-full h-9 px-2.5 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  >
                    {allCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                    Variant Pricing Option
                  </label>
                  <select
                    value={editing.variantType || 'none'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        variantType: e.target.value as ProductVariantType,
                      })
                    }
                    className="w-full h-9 px-2.5 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  >
                    <option value="none">Single Price</option>
                    <option value="hot_iced">Hot / Iced Dual Price</option>
                    <option value="regular_large">Regular (R) / Large (L) Dual Price</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                    {editing.variantType === 'hot_iced'
                      ? `Hot Price (${currency})`
                      : editing.variantType === 'regular_large'
                        ? `Regular Price (${currency})`
                        : `Selling Price (${currency})`}
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={editing.sellingPrice ?? 0}
                    onChange={(e) =>
                      setEditing({ ...editing, sellingPrice: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>

                {editing.variantType && editing.variantType !== 'none' ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                      {editing.variantType === 'hot_iced'
                        ? `Iced Price (${currency})`
                        : `Large Price (${currency})`}
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      required
                      value={editing.secondaryPrice ?? editing.sellingPrice ?? 0}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          secondaryPrice: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                      Unit
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={editing.unit || 'cup'}
                      onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                      className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                    Cost Price ({currency})
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={editing.costPrice ?? 0}
                    onChange={(e) =>
                      setEditing({ ...editing, costPrice: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                    Current Stock
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={editing.stockQty ?? 0}
                    onChange={(e) =>
                      setEditing({ ...editing, stockQty: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                    Low-Stock Alert
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={editing.parLevel ?? 0}
                    onChange={(e) =>
                      setEditing({ ...editing, parLevel: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                {editing.variantType && editing.variantType !== 'none' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475A50] mb-1">
                      Unit
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={editing.unit || 'cup'}
                      onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                      className="w-full h-9 px-3 text-xs bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg focus:outline-none focus:border-[#22C55E]"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 text-xs text-[#475A50] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.customizable)}
                    onChange={(e) =>
                      setEditing({ ...editing, customizable: e.target.checked })
                    }
                    className="rounded border-[#DCEAE0] accent-[#16A34A]"
                  />
                  Enable drink / boba add-on modifiers
                </label>
                <label className="flex items-center gap-2 text-xs text-[#475A50] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.available !== false}
                    onChange={(e) => setEditing({ ...editing, available: e.target.checked })}
                    className="rounded border-[#DCEAE0] accent-[#16A34A]"
                  />
                  Active on Register
                </label>
              </div>

              {/* Optional Raw-Material Recipe Mapping */}
              <div className="pt-3 border-t border-[#E5F0E8] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#14221B]">
                      Raw-Material Recipe (Auto-Deduct on Sale)
                    </p>
                    <p className="text-[11px] text-[#6B7E74]">
                      Optional: link raw supplies (beans, milk, cups, syrup) deducted each time 1
                      unit is sold.
                    </p>
                  </div>
                  {inventoryItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const current = editing.recipe || [];
                        if (current.length >= 25) return;
                        const usedIds = new Set(current.map((r) => r.inventoryItemId));
                        const nextItem =
                          inventoryItems.find((i) => !usedIds.has(i.id)) || inventoryItems[0];
                        setEditing({
                          ...editing,
                          recipe: [
                            ...current,
                            { inventoryItemId: nextItem.id, qtyPerUnit: 1 },
                          ],
                        });
                      }}
                      className="h-7 px-2.5 rounded-lg bg-[#ECFDF5] hover:bg-[#DCFCE7] border border-[#BBF7D0] text-[#14532D] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      Add Ingredient
                    </button>
                  )}
                </div>

                {inventoryItems.length === 0 ? (
                  <p className="text-[11px] text-[#6B7E74] bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg px-3 py-2">
                    Add raw supply items in <strong>Inventory Update</strong> first to link recipes.
                  </p>
                ) : (editing.recipe || []).length === 0 ? (
                  <p className="text-[11px] text-[#6B7E74] bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg px-3 py-2">
                    No raw-material recipe linked yet. Menu product stock still updates normally.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(editing.recipe || []).map((row, idx) => {
                      const matchedInv = inventoryItems.find(
                        (it) => it.id === row.inventoryItemId,
                      );
                      return (
                        <div
                          key={`${row.inventoryItemId}-${idx}`}
                          className="flex items-center gap-2 bg-[#F6FAF7] border border-[#DCEAE0] rounded-lg p-2"
                        >
                          <select
                            value={row.inventoryItemId}
                            onChange={(e) => {
                              const next = [...(editing.recipe || [])];
                              next[idx] = { ...next[idx], inventoryItemId: e.target.value };
                              setEditing({ ...editing, recipe: next });
                            }}
                            className="flex-1 min-w-0 h-8 px-2 text-xs bg-white border border-[#DCEAE0] rounded-md"
                          >
                            {inventoryItems.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({it.unit})
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            step="any"
                            min="0.0001"
                            required
                            value={row.qtyPerUnit}
                            onChange={(e) => {
                              const next = [...(editing.recipe || [])];
                              next[idx] = {
                                ...next[idx],
                                qtyPerUnit: parseFloat(e.target.value) || 0,
                              };
                              setEditing({ ...editing, recipe: next });
                            }}
                            className="w-24 h-8 px-2 text-xs font-mono tabular-nums bg-white border border-[#DCEAE0] rounded-md"
                            placeholder="Qty"
                          />
                          <span className="text-[11px] text-[#5C7266] w-12 truncate">
                            {matchedInv?.unit || 'unit'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = (editing.recipe || []).filter((_, i) => i !== idx);
                              setEditing({ ...editing, recipe: next });
                            }}
                            className="p-1 text-[#6B7E74] hover:text-red-600 cursor-pointer"
                            title="Remove ingredient"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E5F0E8] bg-[#F6FAF7] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-[#475A50] bg-white border border-[#DCEAE0] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-bold text-[#0B2215] bg-[#4ADE80] hover:bg-[#22C55E] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteProductTarget)}
        title="Delete Menu Product?"
        message={
          deleteProductTarget
            ? `Permanently delete "${deleteProductTarget.name}" (${deleteProductTarget.sku}) from your menu? Past invoices will keep their history.`
            : ''
        }
        confirmLabel="Delete Product"
        busy={deleting}
        onCancel={() => setDeleteProductTarget(null)}
        onConfirm={async () => {
          if (!deleteProductTarget) return;
          setDeleting(true);
          try {
            await deleteProduct(deleteProductTarget.id);
            setDeleteProductTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteCategoryTarget)}
        title="Remove Custom Category?"
        message={
          deleteCategoryTarget
            ? `Remove custom category "${deleteCategoryTarget}"? Existing products in this category will remain untouched.`
            : ''
        }
        confirmLabel="Remove Category"
        busy={deleting}
        onCancel={() => setDeleteCategoryTarget(null)}
        onConfirm={async () => {
          if (!deleteCategoryTarget) return;
          setDeleting(true);
          try {
            await removeCategory(deleteCategoryTarget);
            setDeleteCategoryTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
