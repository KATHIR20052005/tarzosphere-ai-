import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sparkles,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  RefreshCw,
  FolderPlus,
  Package,
  AlertCircle,
  Loader2,
  Minus,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  fetchCustomProducts,
  createCustomProduct,
  updateCustomProduct,
  deleteCustomProduct,
  fetchCustomCategories,
  createCustomCategory,
  deleteCustomCategory,
  isValidImageUrl,
} from '../services/catalogDbService';
import { generateProductDescriptionRequest } from '../services/aiService';
import {
  convertUsdToInr,
  formatInr,
  formatCategoryName,
  getCategories,
} from '../services/productService';
import ProductImage from './ProductImage';

const DEFAULT_CATEGORY_FALLBACK = [
  'beauty',
  'fragrances',
  'furniture',
  'groceries',
  'laptops',
  'mens-shirts',
  'smartphones',
];

const EMPTY_PRODUCT_FORM = {
  id: '',
  title: '',
  category: 'smartphones',
  price: '',
  stockCount: '15',
  image: '',
  specifications: '',
  description: '',
  seoTitle: '',
  highlights: [],
  tags: [],
};

export default function AdminCatalogStudio({ mode = 'products' }) {
  const { showToast } = useToast();

  const [customProducts, setCustomProducts] = useState([]);
  const [customCategories, setCustomCategories] = useState([]);
  const [builtInCategories, setBuiltInCategories] = useState(DEFAULT_CATEGORY_FALLBACK);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Product form & edit state
  const [form, setForm] = useState(EMPTY_PRODUCT_FORM);
  const [editingProduct, setEditingProduct] = useState(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [updatingStockId, setUpdatingStockId] = useState('');
  const [deletingProductId, setDeletingProductId] = useState('');

  // AI Description Generator state (admin must explicitly approve before applying)
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiDraft, setAiDraft] = useState(null);

  // Category form state
  const [categoryName, setCategoryName] = useState('');
  const [categoryDescription, setCategoryDescription] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [deletingCategoryId, setDeletingCategoryId] = useState('');

  const loadCatalogData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [productsList, categoriesList, allCats] = await Promise.all([
        fetchCustomProducts(100),
        fetchCustomCategories(50),
        getCategories().catch(() => DEFAULT_CATEGORY_FALLBACK),
      ]);
      const customSlugs = new Set(
        categoriesList.map((c) => String(c.name || c.slug || '').trim().toLowerCase())
      );
      setCustomProducts(productsList);
      setCustomCategories(categoriesList);
      setBuiltInCategories(allCats.filter((cat) => !customSlugs.has(cat)));
    } catch (err) {
      setError(err?.message || 'Unable to load store catalog records from Firestore.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalogData();
  }, [loadCatalogData]);

  const allCategoryOptions = useMemo(() => {
    const unique = new Set(builtInCategories);
    customCategories.forEach((cat) => {
      const normalized = String(cat.name || cat.slug || '').trim().toLowerCase();
      if (normalized) unique.add(normalized);
    });
    return Array.from(unique);
  }, [builtInCategories, customCategories]);

  const previewInr = useMemo(() => {
    const usd = Number(form.price);
    if (!Number.isFinite(usd) || usd <= 0) return 0;
    return convertUsdToInr(usd);
  }, [form.price]);

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const resetProductForm = () => {
    setForm(EMPTY_PRODUCT_FORM);
    setEditingProduct(null);
    setAiDraft(null);
    setAiError('');
  };

  const handleStartEdit = (product) => {
    setEditingProduct(product);
    setForm({
      id: String(product.id),
      title: product.title || '',
      category: product.category || 'smartphones',
      price: String(product.price ?? ''),
      stockCount: String(product.stockCount ?? 0),
      image: product.image || '',
      specifications: '',
      description: product.description || '',
      seoTitle: product.seoTitle || '',
      highlights: Array.isArray(product.highlights) ? product.highlights : [],
      tags: Array.isArray(product.tags) ? product.tags : [],
    });
    setAiDraft(null);
    setAiError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGenerateAiDescription = async () => {
    const name = form.title.trim();
    const specs = form.specifications.trim();
    if (name.length < 2) {
      setAiError('Enter a product name before generating an AI description.');
      return;
    }
    if (specs.length < 5) {
      setAiError('Add a few key specifications (material, size, features, color) for accurate AI copy.');
      return;
    }

    setAiGenerating(true);
    setAiError('');
    setAiDraft(null);
    try {
      const generated = await generateProductDescriptionRequest({
        productName: name,
        category: form.category || 'general',
        specifications: specs,
      });
      setAiDraft({
        seoTitle: generated.seoTitle || '',
        description: generated.description || '',
        highlights: Array.isArray(generated.highlights) ? generated.highlights : [],
        tags: Array.isArray(generated.tags) ? generated.tags : [],
      });
      showToast('AI draft ready. Review and approve to apply it to the form.', 'success');
    } catch (err) {
      setAiError(err?.message || 'Unable to generate description right now.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleApproveAiDraft = () => {
    if (!aiDraft) return;
    setForm((prev) => ({
      ...prev,
      description: aiDraft.description,
      seoTitle: aiDraft.seoTitle,
      highlights: aiDraft.highlights,
      tags: aiDraft.tags,
    }));
    setAiDraft(null);
    showToast('AI description approved and applied. Click Save Product to publish.', 'success');
  };

  const handleDiscardAiDraft = () => {
    setAiDraft(null);
    setAiError('');
  };

  const handleSubmitProduct = async (e) => {
    e.preventDefault();
    const trimmedTitle = form.title.trim();
    const numericPrice = Number(form.price);
    const numericStock = Math.round(Number(form.stockCount));

    if (trimmedTitle.length < 2) {
      showToast('Product title must be at least 2 characters.', 'info');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      showToast('Enter a valid positive price in USD.', 'info');
      return;
    }
    if (!Number.isFinite(numericStock) || numericStock < 0) {
      showToast('Stock count must be 0 or higher.', 'info');
      return;
    }
    if (form.image.trim() && !isValidImageUrl(form.image.trim())) {
      showToast('Provide a valid http(s) image URL.', 'info');
      return;
    }
    if (form.description.trim().length < 10) {
      showToast('Add a product description (or generate and approve one with AI).', 'info');
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        title: trimmedTitle,
        category: form.category,
        price: numericPrice,
        stockCount: numericStock,
        image: form.image.trim(),
        description: form.description.trim(),
        seoTitle: form.seoTitle.trim(),
        highlights: form.highlights,
        tags: form.tags,
      };

      if (editingProduct) {
        const updated = await updateCustomProduct(
          editingProduct.id,
          payload,
          editingProduct.createdAt || null
        );
        setCustomProducts((prev) =>
          prev.map((item) => (String(item.id) === String(editingProduct.id) ? updated : item))
        );
        showToast(`Updated "${updated.title}" in store inventory.`, 'success');
      } else {
        const created = await createCustomProduct(payload);
        setCustomProducts((prev) => [created, ...prev]);
        showToast(`Added "${created.title}" to the live catalog.`, 'success');
      }
      resetProductForm();
    } catch (err) {
      console.error('Failed to save custom product:', err);
      showToast(err?.message || 'Unable to save product. Check admin permissions.', 'info');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleAdjustStock = async (product, delta) => {
    const nextStock = Math.max(0, Math.round((Number(product.stockCount) || 0) + delta));
    if (nextStock === Number(product.stockCount)) return;

    setUpdatingStockId(String(product.id));
    try {
      const updated = await updateCustomProduct(
        product.id,
        { stockCount: nextStock },
        product.createdAt || null
      );
      setCustomProducts((prev) =>
        prev.map((item) => (String(item.id) === String(product.id) ? updated : item))
      );
      showToast(`Stock for "${product.title}" set to ${nextStock}.`, 'success');
    } catch (err) {
      showToast(err?.message || 'Could not update inventory count.', 'info');
    } finally {
      setUpdatingStockId('');
    }
  };

  const handleDeleteProduct = async (product) => {
    if (!product?.id) return;
    setDeletingProductId(String(product.id));
    try {
      await deleteCustomProduct(product.id);
      setCustomProducts((prev) => prev.filter((item) => String(item.id) !== String(product.id)));
      if (editingProduct && String(editingProduct.id) === String(product.id)) {
        resetProductForm();
      }
      showToast(`Deleted "${product.title}" from store catalog.`, 'success');
    } catch (err) {
      showToast(err?.message || 'Could not delete product.', 'info');
    } finally {
      setDeletingProductId('');
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    const safeName = categoryName.trim();
    if (safeName.length < 2) {
      showToast('Category name must be at least 2 characters.', 'info');
      return;
    }

    setSavingCategory(true);
    try {
      const created = await createCustomCategory({
        name: safeName,
        description: categoryDescription.trim(),
      });
      setCustomCategories((prev) => {
        const withoutDup = prev.filter((c) => c.id !== created.id);
        return [created, ...withoutDup];
      });
      setCategoryName('');
      setCategoryDescription('');
      showToast(`Created category "${created.name}".`, 'success');
    } catch (err) {
      showToast(err?.message || 'Could not save category.', 'info');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (category) => {
    setDeletingCategoryId(category.id);
    try {
      await deleteCustomCategory(category.id);
      setCustomCategories((prev) => prev.filter((c) => c.id !== category.id));
      showToast(`Removed category "${category.name}".`, 'success');
    } catch (err) {
      showToast(err?.message || 'Could not remove category.', 'info');
    } finally {
      setDeletingCategoryId('');
    }
  };

  if (loading) {
    return (
      <div className="state-box" aria-busy="true">
        <Loader2 size={24} className="spin-icon" aria-hidden="true" />
        <p className="state-message" style={{ marginTop: '10px' }}>
          Loading {mode === 'categories' ? 'categories' : 'catalog & AI studio'}...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-box" role="alert">
        <div className="state-icon">
          <AlertCircle size={24} />
        </div>
        <h2 className="state-title">Catalog Unavailable</h2>
        <p className="state-message">{error}</p>
        <button type="button" className="btn btn-primary" onClick={loadCatalogData}>
          <RefreshCw size={15} aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (mode === 'categories') {
    return (
      <div className="admin-catalog-grid" role="tabpanel" aria-label="Category Management">
        <div className="review-card-panel">
          <h2 className="admin-customer-name" style={{ fontSize: '18px', marginBottom: '6px' }}>
            Add Store Category
          </h2>
          <p className="admin-sub-meta" style={{ marginBottom: '16px' }}>
            Custom categories automatically appear in the product filter bar and in the Add Product
            form.
          </p>

          <form onSubmit={handleAddCategory} className="checkout-form" noValidate>
            <div className="form-group">
              <label htmlFor="admin-cat-name" className="form-label">
                Category Name *
              </label>
              <input
                id="admin-cat-name"
                type="text"
                className="form-input"
                maxLength={80}
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="e.g., Smart Watches, Home Audio"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="admin-cat-desc" className="form-label">
                Description (optional)
              </label>
              <textarea
                id="admin-cat-desc"
                className="form-textarea"
                rows={3}
                maxLength={300}
                value={categoryDescription}
                onChange={(e) => setCategoryDescription(e.target.value)}
                placeholder="Short summary for internal merchandising notes..."
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingCategory || categoryName.trim().length < 2}
            >
              {savingCategory ? (
                <Loader2 size={16} className="spin-icon" aria-hidden="true" />
              ) : (
                <FolderPlus size={16} aria-hidden="true" />
              )}
              <span>{savingCategory ? 'Saving...' : 'Create Category'}</span>
            </button>
          </form>
        </div>

        <div className="review-card-panel">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '14px',
            }}
          >
            <h2 className="admin-customer-name" style={{ fontSize: '18px' }}>
              Active Categories ({allCategoryOptions.length})
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadCatalogData}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="admin-sub-meta" style={{ marginBottom: '10px', fontWeight: 600 }}>
            Custom Categories ({customCategories.length})
          </div>
          {customCategories.length === 0 ? (
            <p className="admin-sub-meta" style={{ marginBottom: '18px' }}>
              No custom categories created yet. Use the form on the left to add one.
            </p>
          ) : (
            <div style={{ marginBottom: '20px' }}>
              {customCategories.map((cat) => (
                <div key={cat.id} className="admin-category-row">
                  <div>
                    <div className="admin-customer-name">{cat.name}</div>
                    <div className="admin-sub-meta">
                      Slug: {cat.slug || cat.id}
                      {cat.description ? ` · ${cat.description}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={deletingCategoryId === cat.id}
                    onClick={() => handleDeleteCategory(cat)}
                    aria-label={`Delete category ${cat.name}`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>{deletingCategoryId === cat.id ? 'Removing...' : 'Delete'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="admin-sub-meta" style={{ marginBottom: '10px', fontWeight: 600 }}>
            Built-in Storefront Categories ({builtInCategories.length})
          </div>
          <div>
            {builtInCategories.map((cat) => (
              <div key={cat} className="admin-category-row">
                <div>
                  <div className="admin-customer-name">{formatCategoryName(cat)}</div>
                  <div className="admin-sub-meta">Core catalog category (read-only)</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-catalog-grid" role="tabpanel" aria-label="Products and AI Studio">
      {/* Left: Create / Edit Product + AI Description Generator */}
      <div className="review-card-panel">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '14px',
          }}
        >
          <div>
            <h2 className="admin-customer-name" style={{ fontSize: '18px' }}>
              {editingProduct ? `Edit Product #${editingProduct.id}` : 'Add New Product'}
            </h2>
            <p className="admin-sub-meta">
              Custom products persist in Firestore and appear immediately in search, recommendations,
              and checkout.
            </p>
          </div>
          {editingProduct && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetProductForm}>
              <X size={14} aria-hidden="true" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmitProduct} className="checkout-form" noValidate>
          <div className="form-group">
            <label htmlFor="admin-prod-title" className="form-label">
              Product Name *
            </label>
            <input
              id="admin-prod-title"
              type="text"
              className="form-input"
              maxLength={200}
              value={form.title}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              placeholder="e.g., Tarzo Wireless ANC Headphones"
              required
            />
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="admin-prod-category" className="form-label">
                Category *
              </label>
              <select
                id="admin-prod-category"
                className="form-select"
                value={form.category}
                onChange={(e) => handleFieldChange('category', e.target.value)}
              >
                {allCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {formatCategoryName(cat)}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="admin-prod-stock" className="form-label">
                Stock Quantity *
              </label>
              <input
                id="admin-prod-stock"
                type="number"
                min="0"
                step="1"
                className="form-input tabular-nums"
                value={form.stockCount}
                onChange={(e) => handleFieldChange('stockCount', e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="admin-prod-price" className="form-label">
                Price (USD) *
              </label>
              <input
                id="admin-prod-price"
                type="number"
                min="0.01"
                step="0.01"
                className="form-input tabular-nums"
                value={form.price}
                onChange={(e) => handleFieldChange('price', e.target.value)}
                placeholder="49.99"
                required
              />
              {previewInr > 0 && (
                <div className="admin-sub-meta tabular-nums" style={{ marginTop: '4px' }}>
                  Storefront price: <strong>{formatInr(previewInr)}</strong>
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="admin-prod-image" className="form-label">
                Image URL (https://)
              </label>
              <input
                id="admin-prod-image"
                type="url"
                className="form-input"
                maxLength={600}
                value={form.image}
                onChange={(e) => handleFieldChange('image', e.target.value)}
                placeholder="https://..."
              />
            </div>
          </div>

          {/* AI Product Description Generator */}
          <div className="ai-analyzer-card" style={{ marginBottom: '4px' }}>
            <div className="ai-analyzer-header">
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={16} aria-hidden="true" />
                <span>AI Product Description Generator</span>
              </strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={aiGenerating}
                onClick={handleGenerateAiDescription}
              >
                {aiGenerating ? (
                  <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                ) : (
                  <Sparkles size={14} aria-hidden="true" />
                )}
                <span>{aiGenerating ? 'Generating...' : 'Generate Draft'}</span>
              </button>
            </div>

            <div className="form-group" style={{ marginBottom: '8px' }}>
              <label htmlFor="admin-prod-specs" className="form-label">
                Key Specifications for Gemini
              </label>
              <textarea
                id="admin-prod-specs"
                className="form-textarea"
                rows={2}
                maxLength={1200}
                value={form.specifications}
                onChange={(e) => handleFieldChange('specifications', e.target.value)}
                placeholder="e.g., 40h battery, Bluetooth 5.3, matte navy earcups, USB-C fast charging, lightweight 240g"
              />
            </div>

            <p className="admin-sub-meta">
              Generated copy requires your explicit approval before it replaces the product form.
            </p>

            {aiError && (
              <div
                className="admin-sub-meta"
                role="alert"
                style={{ color: 'var(--danger-text)', marginTop: '8px' }}
              >
                {aiError}
              </div>
            )}

            {aiDraft && (
              <div className="admin-ai-preview-box">
                <div style={{ fontWeight: 700, marginBottom: '6px' }}>
                  Pending Admin Review — AI Draft
                </div>
                <div style={{ marginBottom: '6px' }}>
                  <strong>SEO Title:</strong> {aiDraft.seoTitle}
                </div>
                <div style={{ marginBottom: '8px' }}>
                  <strong>Description:</strong> {aiDraft.description}
                </div>
                {aiDraft.highlights.length > 0 && (
                  <>
                    <strong>Highlights:</strong>
                    <ul>
                      {aiDraft.highlights.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </>
                )}
                {aiDraft.tags.length > 0 && (
                  <div className="admin-sub-meta" style={{ marginBottom: '10px' }}>
                    <strong>Tags:</strong> {aiDraft.tags.join(', ')}
                  </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleApproveAiDraft}
                  >
                    <Check size={14} aria-hidden="true" />
                    <span>Approve & Apply to Form</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleDiscardAiDraft}
                  >
                    <X size={14} aria-hidden="true" />
                    <span>Discard</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="admin-prod-seo" className="form-label">
              SEO Title
            </label>
            <input
              id="admin-prod-seo"
              type="text"
              className="form-input"
              maxLength={120}
              value={form.seoTitle}
              onChange={(e) => handleFieldChange('seoTitle', e.target.value)}
              placeholder="Applied from AI draft or enter manually"
            />
          </div>

          <div className="form-group">
            <label htmlFor="admin-prod-desc" className="form-label">
              Product Description *
            </label>
            <textarea
              id="admin-prod-desc"
              className="form-textarea"
              rows={4}
              maxLength={3000}
              value={form.description}
              onChange={(e) => handleFieldChange('description', e.target.value)}
              placeholder="Describe the product clearly for customers..."
              required
            />
          </div>

          {form.highlights.length > 0 && (
            <div className="admin-sub-meta" style={{ marginBottom: '12px' }}>
              <strong>Approved Highlights:</strong> {form.highlights.length} bullet points attached.
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" disabled={savingProduct}>
              {savingProduct ? (
                <Loader2 size={16} className="spin-icon" aria-hidden="true" />
              ) : editingProduct ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Plus size={16} aria-hidden="true" />
              )}
              <span>
                {savingProduct
                  ? 'Saving...'
                  : editingProduct
                    ? 'Save Changes'
                    : 'Save Product to Store'}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={savingProduct}
              onClick={resetProductForm}
            >
              Clear Form
            </button>
          </div>
        </form>
      </div>

      {/* Right: Custom Products & Live Inventory Controls */}
      <div className="review-card-panel">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '14px',
          }}
        >
          <div>
            <h2 className="admin-customer-name" style={{ fontSize: '18px' }}>
              Custom Catalog & Inventory ({customProducts.length})
            </h2>
            <p className="admin-sub-meta">
              Adjust live stock counts, edit details, or remove custom listings.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadCatalogData}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        {customProducts.length === 0 ? (
          <div className="state-box" style={{ padding: '32px 16px' }}>
            <div className="state-icon">
              <Package size={22} />
            </div>
            <h3 className="state-title">No custom products yet</h3>
            <p className="state-message">
              Add your first product on the left. All 20 built-in catalog items with verified color
              variants remain active alongside custom listings.
            </p>
          </div>
        ) : (
          <div>
            {customProducts.map((product) => {
              const idStr = String(product.id);
              const isBusyStock = updatingStockId === idStr;
              const isDeleting = deletingProductId === idStr;
              return (
                <article key={idStr} className="admin-product-row">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <div className="ai-rec-thumb" style={{ width: '54px', height: '54px' }}>
                      <ProductImage src={product.image} alt={product.title} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="admin-customer-name" style={{ fontSize: '14px' }}>
                        {product.title}
                      </div>
                      <div className="admin-sub-meta tabular-nums">
                        ID #{product.id} · {formatCategoryName(product.category)} ·{' '}
                        <strong>{formatInr(convertUsdToInr(product.price))}</strong>
                      </div>
                      <div className="admin-sub-meta tabular-nums">
                        Stock:{' '}
                        <strong
                          style={{
                            color: Number(product.stockCount) > 0 ? '#15803d' : '#b91c1c',
                          }}
                        >
                          {Number(product.stockCount) || 0} units
                        </strong>
                        {product.seoTitle ? ' · AI SEO attached' : ''}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      flexWrap: 'wrap',
                      justifyContent: 'flex-end',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isBusyStock || Number(product.stockCount) <= 0}
                      onClick={() => handleAdjustStock(product, -1)}
                      aria-label={`Decrease stock for ${product.title}`}
                    >
                      <Minus size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isBusyStock}
                      onClick={() => handleAdjustStock(product, 1)}
                      aria-label={`Increase stock for ${product.title}`}
                    >
                      <Plus size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleStartEdit(product)}
                      aria-label={`Edit ${product.title}`}
                    >
                      <Edit3 size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isDeleting}
                      onClick={() => handleDeleteProduct(product)}
                      aria-label={`Delete ${product.title}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
