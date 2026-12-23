/* ============================================================
   Grocery Price Checker — app.js
   Enhanced edition: stock tracking, dark mode, keyboard shortcuts,
   CSV import, bulk actions, cards view, undo delete.
   ============================================================ */

const seedProducts = [
  { id: 1, name: "Alaska Evaporated Milk", category: "Dairy", unit: "370 ml", price: 48.5, stock: 24, lowStock: 6 },
  { id: 2, name: "Bear Brand Powdered Milk", category: "Dairy", unit: "300 g", price: 118, stock: 12, lowStock: 5 },
  { id: 3, name: "Coca-Cola Original", category: "Beverages", unit: "1.5 L", price: 89, stock: 8, lowStock: 10 },
  { id: 4, name: "Lucky Me! Pancit Canton", category: "Instant Noodles", unit: "60 g", price: 17.5, stock: 60, lowStock: 15 },
  { id: 5, name: "Nescafe 3in1 Original", category: "Coffee", unit: "10 sachets", price: 72, stock: 4, lowStock: 6 },
  { id: 6, name: "Piattos Cheese", category: "Snacks", unit: "85 g", price: 41.5, stock: 30, lowStock: 8 },
  { id: 7, name: "Silver Swan Soy Sauce", category: "Condiments", unit: "1 L", price: 61.75, stock: 18, lowStock: 5 },
  { id: 8, name: "Del Monte Tomato Sauce", category: "Canned Goods", unit: "250 g", price: 35.25, stock: 22, lowStock: 6 },
  { id: 9, name: "Oishi Pillows Chocolate", category: "Snacks", unit: "100 g", price: 32, stock: 0, lowStock: 8 },
  { id: 10, name: "Safeguard Soap", category: "Personal Care", unit: "130 g", price: 49.5, stock: 40, lowStock: 10 },
  { id: 11, name: "San Mig Coffee Sugar Free", category: "Coffee", unit: "10 sachets", price: 78, stock: 3, lowStock: 5 },
  { id: 12, name: "Clover Chips", category: "Snacks", unit: "70 g", price: 28.5, stock: 35, lowStock: 8 }
];

const storageKey = "grocer-price-checker-products";
const shoppingListKey = "grocer-price-checker-shopping-list";
const themeKey = "grocer-price-checker-theme";
const viewModeKey = "grocer-price-checker-view";
const pageSize = 8;

let products = [];
let shoppingList = [];
let currentPage = 1;
let selectedIds = new Set();
let toastTimer;
let searchDebounce;
let pendingImportRows = [];

/* ---------- DOM refs ---------- */
const $ = id => document.getElementById(id);
const rowsEl = $("productRows");
const cardsEl = $("cardsView");
const tableView = $("tableView");
const shoppingItemsEl = $("shoppingItems");
const stockAlertItemsEl = $("stockAlertItems");
const summaryRow = document.querySelector(".summary-row");
const searchInput = $("searchInput");
const categoryFilter = $("categoryFilter");
const sortSelect = $("sortSelect");
const viewModeSelect = $("viewMode");
const modalBackdrop = $("modalBackdrop");
const importModal = $("importModal");
const productForm = $("productForm");
const bulkActions = $("bulkActions");
const selectAllBox = $("selectAll");

/* ============================================================
   Persistence
   ============================================================ */

function normalizeProduct(p) {
  return {
    id: p.id,
    name: String(p.name).trim(),
    category: String(p.category).trim(),
    unit: String(p.unit).trim(),
    price: Number(p.price) || 0,
    stock: Number.isFinite(Number(p.stock)) ? Math.max(0, Math.floor(Number(p.stock))) : 0,
    lowStock: Number.isFinite(Number(p.lowStock)) ? Math.max(0, Math.floor(Number(p.lowStock))) : 5
  };
}

function isValidProduct(p) {
  return p &&
    (typeof p.id === "string" || typeof p.id === "number") &&
    typeof p.name === "string" && p.name.trim() &&
    typeof p.category === "string" && p.category.trim() &&
    typeof p.unit === "string" && p.unit.trim() &&
    Number.isFinite(Number(p.price)) && Number(p.price) >= 0;
}

function loadProducts() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === null) return seedProducts.map(p => normalizeProduct({ ...p }));
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved data is not a list.");
    const seen = new Set();
    return parsed.filter(p => {
      if (!isValidProduct(p) || seen.has(String(p.id))) return false;
      seen.add(String(p.id));
      return true;
    }).map(normalizeProduct);
  } catch (err) {
    console.error("Could not load products:", err);
    return seedProducts.map(p => normalizeProduct({ ...p }));
  }
}

function loadShoppingList() {
  try {
    const saved = localStorage.getItem(shoppingListKey);
    if (saved === null) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved shopping list is not a list.");
    return parsed.filter(item =>
      products.some(p => String(p.id) === String(item.productId)) &&
      Number.isSafeInteger(Number(item.quantity)) && Number(item.quantity) > 0
    ).map(item => ({ productId: item.productId, quantity: Number(item.quantity) }));
  } catch (err) {
    console.error("Could not load shopping list:", err);
    return [];
  }
}

function saveProducts() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(products));
    return true;
  } catch (err) {
    console.error("Could not save products:", err);
    showToast("Hindi na-save. Tingnan ang browser storage.", "error");
    return false;
  }
}

function saveShoppingList() {
  try {
    localStorage.setItem(shoppingListKey, JSON.stringify(shoppingList));
    return true;
  } catch (err) {
    console.error("Could not save shopping list:", err);
    showToast("Hindi na-save ang shopping list.", "error");
    return false;
  }
}

/* ============================================================
   Helpers
   ============================================================ */

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2
});
function formatPrice(price) { return pesoFormatter.format(Number(price) || 0); }
function priceInCents(price) { return Math.round((Number(price) || 0) * 100); }

function initials(name) {
  return String(name).trim().split(/\s+/).slice(0, 2).map(p => p.charAt(0)).join("").toUpperCase();
}

function stockState(product) {
  if (product.stock <= 0) return "out";
  if (product.stock <= product.lowStock) return "low";
  return "ok";
}

function stockBadge(product) {
  const state = stockState(product);
  const labels = { ok: "In stock", low: "Low stock", out: "Out of stock" };
  return `<span class="stock-badge stock-${state}">${product.stock} · ${labels[state]}</span>`;
}

/* ============================================================
   Filtering / sorting
   ============================================================ */

function getVisibleProducts() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const category = categoryFilter.value;
  const result = products.filter(p => {
    const matchesCategory = category === "all" || p.category === category;
    const matchesSearch = !query ||
      p.name.toLocaleLowerCase().includes(query) ||
      p.category.toLocaleLowerCase().includes(query);
    return matchesCategory && matchesSearch;
  });

  const mode = sortSelect.value;
  result.sort((a, b) => {
    if (mode === "price-asc") return a.price - b.price;
    if (mode === "price-desc") return b.price - a.price;
    if (mode === "stock-asc") return a.stock - b.stock;
    if (mode === "stock-desc") return b.stock - a.stock;
    if (mode === "value-desc") {
      const valueDifference = priceInCents(b.price) * b.stock - priceInCents(a.price) * a.stock;
      return valueDifference || a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
  return result;
}

/* ============================================================
   Summary
   ============================================================ */

function updateSummary() {
  const categories = new Set(products.map(p => p.category));
  const average = products.length
    ? products.reduce((s, p) => s + priceInCents(p.price), 0) / products.length / 100
    : 0;
  const lowCount = products.filter(p => stockState(p) !== "ok").length;
  const inventoryValue = products.reduce((s, p) => s + priceInCents(p.price) * p.stock, 0) / 100;

  $("totalProducts").textContent = products.length.toLocaleString();
  $("totalCategories").textContent = categories.size.toLocaleString();
  $("averagePrice").textContent = formatPrice(average);
  $("lowStockCount").textContent = lowCount.toLocaleString();
  $("inventoryValue").textContent = formatPrice(inventoryValue);
  $("exportProducts").disabled = products.length === 0;
}

function activateSummaryAction(action) {
  if (!["products", "categories", "average-price", "low-stock", "inventory-value"].includes(action)) return;

  selectedIds.clear();
  if (action === "low-stock") {
    render();
    showSection("stock-alerts");
    return;
  }

  searchInput.value = "";
  categoryFilter.value = "all";
  currentPage = 1;
  if (action === "average-price") sortSelect.value = "price-asc";
  if (action === "inventory-value") sortSelect.value = "value-desc";

  showSection("price-list");
  render();
  if (action === "categories") categoryFilter.focus();
}

function updateCategories() {
  const selected = categoryFilter.value;
  const categories = [...new Set(products.map(p => p.category))].sort((a, b) => a.localeCompare(b));
  categoryFilter.innerHTML = '<option value="all">All categories</option>' +
    categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  categoryFilter.value = categories.includes(selected) ? selected : "all";

  const datalist = $("categorySuggestions");
  if (datalist) datalist.innerHTML = categories.map(c => `<option value="${escapeHtml(c)}"></option>`).join("");
}

/* ============================================================
   Render: main
   ============================================================ */

function render() {
  updateCategories();
  updateSummary();

  const visible = getVisibleProducts();
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  currentPage = Math.min(Math.max(1, currentPage), pageCount);
  const first = (currentPage - 1) * pageSize;
  const pageItems = visible.slice(first, first + pageSize);

  renderTable(pageItems);
  renderCards(pageItems);
  renderSelectionUI();

  const end = Math.min(first + pageItems.length, visible.length);
  $("showingCount").textContent =
    visible.length ? `Showing ${first + 1}–${end} of ${visible.length} products` : "Showing 0 products";
  $("pageIndicator").textContent = `${currentPage} / ${pageCount}`;
  $("previousPage").disabled = currentPage <= 1;
  $("nextPage").disabled = currentPage >= pageCount;

  // Keep select-all in sync with what's visible
  if (selectAllBox) {
    const ids = pageItems.map(p => String(p.id));
    const selectedOnPage = ids.filter(id => selectedIds.has(id));
    selectAllBox.checked = ids.length > 0 && selectedOnPage.length === ids.length;
    selectAllBox.indeterminate = selectedOnPage.length > 0 && selectedOnPage.length < ids.length;
  }

  renderShoppingList();
  renderStockAlerts();
}

function renderTable(items) {
  if (items.length === 0) {
    rowsEl.innerHTML = '<tr><td class="empty-cell" colspan="8">Walang nahanap na produkto. Subukan baguhin ang search o filter.</td></tr>';
    return;
  }
  rowsEl.innerHTML = items.map(p => {
    const lineValue = (priceInCents(p.price) * p.stock) / 100;
    const isSel = selectedIds.has(String(p.id));
    return `
      <tr class="${isSel ? "selected" : ""}" data-row-id="${escapeHtml(p.id)}">
        <td><input type="checkbox" class="row-select" data-id="${escapeHtml(p.id)}" ${isSel ? "checked" : ""} aria-label="Select ${escapeHtml(p.name)}"></td>
        <td><div class="product-cell"><span class="product-avatar">${escapeHtml(initials(p.name))}</span><span class="product-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</span></div></td>
        <td><span class="category-pill">${escapeHtml(p.category)}</span></td>
        <td>${escapeHtml(p.unit)}</td>
        <td>${stockBadge(p)}</td>
        <td class="price">${formatPrice(p.price)}</td>
        <td class="value-cell">${formatPrice(lineValue)}</td>
        <td><div class="row-actions">
          <button class="icon-button add-to-list" type="button" data-action="add" data-id="${escapeHtml(p.id)}" aria-label="Add ${escapeHtml(p.name)} to shopping list" title="Add to shopping list">
            <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
          </button>
          <button class="icon-button" type="button" data-action="duplicate" data-id="${escapeHtml(p.id)}" aria-label="Duplicate ${escapeHtml(p.name)}" title="Duplicate">
            <svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
          </button>
          <button class="icon-button" type="button" data-action="edit" data-id="${escapeHtml(p.id)}" aria-label="Edit ${escapeHtml(p.name)}" title="Edit">
            <svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg>
          </button>
          <button class="icon-button delete" type="button" data-action="delete" data-id="${escapeHtml(p.id)}" aria-label="Delete ${escapeHtml(p.name)}" title="Delete">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5m4-5v5"/></svg>
          </button>
        </div></td>
      </tr>`;
  }).join("");
}

function renderCards(items) {
  if (items.length === 0) {
    cardsEl.innerHTML = '<p class="shopping-empty">Walang nahanap na produkto.</p>';
    return;
  }
  cardsEl.innerHTML = items.map(p => `
    <article class="product-card" role="listitem">
      <div class="card-header">
        <span class="card-name">${escapeHtml(p.name)}</span>
        <span class="category-pill">${escapeHtml(p.category)}</span>
      </div>
      <div class="card-meta">
        <span>${escapeHtml(p.unit)}</span>
        ${stockBadge(p)}
      </div>
      <div class="card-price-row">
        <span class="card-price">${formatPrice(p.price)}</span>
        <div class="card-actions">
          <button class="icon-button add-to-list" type="button" data-action="add" data-id="${escapeHtml(p.id)}" aria-label="Add to shopping list">
            <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
          </button>
          <button class="icon-button" type="button" data-action="edit" data-id="${escapeHtml(p.id)}" aria-label="Edit ${escapeHtml(p.name)}">
            <svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg>
          </button>
          <button class="icon-button delete" type="button" data-action="delete" data-id="${escapeHtml(p.id)}" aria-label="Delete ${escapeHtml(p.name)}">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5m4-5v5"/></svg>
          </button>
        </div>
      </div>
    </article>`).join("");
}

function renderSelectionUI() {
  const count = selectedIds.size;
  bulkActions.classList.toggle("hidden", count === 0);
  $("selectionCount").textContent = `${count} selected`;
  $("bulkDelete").disabled = count === 0;
  $("bulkDuplicate").disabled = count === 0;
}

/* ============================================================
   Render: shopping list
   ============================================================ */

function renderShoppingList() {
  const entries = shoppingList.map(item => {
    const product = products.find(p => String(p.id) === String(item.productId));
    return product ? { product, quantity: item.quantity } : null;
  }).filter(Boolean);

  const itemCount = entries.reduce((s, e) => s + e.quantity, 0);
  const total = entries.reduce((s, e) => s + priceInCents(e.product.price) * e.quantity, 0) / 100;
  $("cartCount").textContent = itemCount;
  $("shoppingTotal").textContent = formatPrice(total);
  $("clearShoppingList").disabled = entries.length === 0;
  $("printShoppingList").disabled = entries.length === 0;

  if (entries.length === 0) {
    shoppingItemsEl.innerHTML = '<p class="shopping-empty">Wala pang laman ang listahan. Pindutin ang <strong>+</strong> sa tabi ng produkto para idagdag ito.</p>';
    return;
  }

  shoppingItemsEl.innerHTML = entries.map(({ product, quantity }) => `
    <article class="shopping-item">
      <div class="shopping-product">
        <strong>${escapeHtml(product.name)}</strong>
        <span>${formatPrice(product.price)} bawat ${escapeHtml(product.unit)}</span>
      </div>
      <div class="quantity-control" aria-label="Quantity for ${escapeHtml(product.name)}">
        <button type="button" data-cart-action="decrease" data-id="${escapeHtml(product.id)}" aria-label="Remove one ${escapeHtml(product.name)}">−</button>
        <span>${quantity}</span>
        <button type="button" data-cart-action="increase" data-id="${escapeHtml(product.id)}" aria-label="Add one ${escapeHtml(product.name)}">+</button>
      </div>
      <strong class="line-total">${formatPrice(priceInCents(product.price) * quantity / 100)}</strong>
      <button class="remove-item" type="button" data-cart-action="remove" data-id="${escapeHtml(product.id)}" aria-label="Remove ${escapeHtml(product.name)} from list">×</button>
    </article>`).join("");
}

/* ============================================================
   Render: stock alerts
   ============================================================ */

function renderStockAlerts() {
  const alerts = products
    .filter(p => stockState(p) !== "ok")
    .sort((a, b) => a.stock - b.stock);

  $("stockAlertCount").textContent = alerts.length;
  $("stockAlertTotal").textContent = alerts.length.toLocaleString();

  if (alerts.length === 0) {
    stockAlertItemsEl.innerHTML = '<p class="shopping-empty">Walang low-stock na produkto. Maayos ang lahat.</p>';
    return;
  }

  stockAlertItemsEl.innerHTML = alerts.map(p => `
    <article class="shopping-item">
      <div class="shopping-product">
        <strong>${escapeHtml(p.name)}</strong>
        <span>${escapeHtml(p.category)} · ${escapeHtml(p.unit)}</span>
      </div>
      <div>${stockBadge(p)}</div>
      <strong class="line-total">${formatPrice(p.price)}</strong>
      <button class="icon-button" type="button" data-action="edit" data-id="${escapeHtml(p.id)}" aria-label="Restock ${escapeHtml(p.name)}">
        <svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg>
      </button>
    </article>`).join("");
}

/* ============================================================
   Toast (with optional undo)
   ============================================================ */

function showToast(message, kind = "", onUndo = null) {
  const toast = $("toast");
  toast.className = "toast show" + (kind ? " " + kind : "") + (onUndo ? " undo" : "");
  if (onUndo) {
    toast.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" id="toastUndo">Undo</button>`;
    $("toastUndo").addEventListener("click", () => {
      onUndo();
      toast.classList.remove("show");
    }, { once: true });
  } else {
    toast.textContent = message;
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), onUndo ? 6000 : 2800);
}

/* ============================================================
   Modal: product add/edit
   ============================================================ */

function openModal(product = null) {
  productForm.reset();
  $("formError").hidden = true;
  $("editingId").value = product ? product.id : "";
  $("modalTitle").textContent = product ? "Edit Product" : "Add Product";
  if (product) {
    $("productName").value = product.name;
    $("productCategory").value = product.category;
    $("productUnit").value = product.unit;
    $("productPrice").value = product.price;
    $("productStock").value = product.stock;
    $("productLowStock").value = product.lowStock;
  } else {
    $("productStock").value = 0;
    $("productLowStock").value = 5;
  }
  modalBackdrop.hidden = false;
  setTimeout(() => $("productName").focus(), 50);
}

function closeModal() {
  modalBackdrop.hidden = true;
  productForm.reset();
}

productForm.addEventListener("submit", event => {
  event.preventDefault();
  const editingId = $("editingId").value;
  const price = Number($("productPrice").value);
  const stock = Number($("productStock").value);
  const lowStock = Number($("productLowStock").value);

  const product = {
    id: editingId || (globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)),
    name: $("productName").value.trim(),
    category: $("productCategory").value.trim(),
    unit: $("productUnit").value.trim(),
    price: Number.isFinite(price) ? price : NaN,
    stock: Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0,
    lowStock: Number.isFinite(lowStock) ? Math.max(0, Math.floor(lowStock)) : 5
  };

  if (!product.name || !product.category || !product.unit || !Number.isFinite(product.price) || product.price < 0) {
    const error = $("formError");
    error.textContent = "Ilagay ang wastong pangalan, kategorya, unit, at presyong hindi bababa sa zero.";
    error.hidden = false;
    return;
  }

  const previous = products;
  products = editingId
    ? products.map(item => String(item.id) === String(editingId) ? product : item)
    : [product, ...products];
  if (!saveProducts()) { products = previous; return; }

  closeModal();
  currentPage = 1;
  render();
  showToast(editingId ? "Na-update ang produkto." : "Naidagdag ang produkto.");
});

/* ============================================================
   Product actions
   ============================================================ */

function deleteProductById(id) {
  const previousProducts = products;
  const previousList = shoppingList;
  const removedProduct = products.find(p => String(p.id) === String(id));
  const removedListItem = shoppingList.find(i => String(i.productId) === String(id));

  products = products.filter(p => String(p.id) !== String(id));
  if (!saveProducts()) { products = previousProducts; return false; }

  shoppingList = shoppingList.filter(i => String(i.productId) !== String(id));
  saveShoppingList();

  selectedIds.delete(String(id));
  render();

  if (removedProduct) {
    showToast(`Nabura ang "${removedProduct.name}".`, "", () => {
      products = [removedProduct, ...products];
      if (removedListItem) shoppingList = [...shoppingList, removedListItem];
      saveProducts();
      saveShoppingList();
      render();
    });
  }
  return true;
}

function duplicateProduct(id) {
  const source = products.find(p => String(p.id) === String(id));
  if (!source) return;
  const copy = {
    ...source,
    id: globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2),
    name: source.name + " (copy)"
  };
  const previous = products;
  products = [copy, ...products];
  if (!saveProducts()) { products = previous; return; }
  render();
  showToast(`Na-duplicate: ${source.name}`);
}

/* ============================================================
   Shopping list actions
   ============================================================ */

function changeShoppingQuantity(productId, change) {
  const previous = shoppingList;
  const existing = shoppingList.find(i => String(i.productId) === String(productId));
  const next = (existing?.quantity || 0) + change;
  shoppingList = next > 0
    ? (existing
        ? shoppingList.map(i => String(i.productId) === String(productId) ? { ...i, quantity: next } : i)
        : [...shoppingList, { productId, quantity: next }])
    : shoppingList.filter(i => String(i.productId) !== String(productId));

  if (!saveShoppingList()) { shoppingList = previous; return false; }
  renderShoppingList();
  return true;
}

/* ============================================================
   Bulk actions
   ============================================================ */

function bulkDelete() {
  const ids = [...selectedIds];
  if (ids.length === 0) return;
  if (!window.confirm(`Burahin ang ${ids.length} napiling produkto?`)) return;

  const previousProducts = products;
  const previousList = shoppingList;
  const removed = products.filter(p => ids.includes(String(p.id)));

  products = products.filter(p => !ids.includes(String(p.id)));
  if (!saveProducts()) { products = previousProducts; return; }
  shoppingList = shoppingList.filter(i => !ids.includes(String(i.productId)));
  saveShoppingList();

  selectedIds.clear();
  currentPage = 1;
  render();
  showToast(`Nabura ang ${removed.length} produkto.`, "", () => {
    products = [...removed, ...products];
    saveProducts();
    render();
  });
}

function bulkDuplicate() {
  const ids = [...selectedIds];
  if (ids.length === 0) return;
  const copies = products
    .filter(p => ids.includes(String(p.id)))
    .map(p => ({
      ...p,
      id: globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2),
      name: p.name + " (copy)"
    }));
  products = [...copies, ...products];
  saveProducts();
  selectedIds.clear();
  render();
  showToast(`Na-duplicate ang ${copies.length} produkto.`);
}

/* ============================================================
   CSV export / import
   ============================================================ */

function exportProductsCsv() {
  const csvCell = value => {
    const text = String(value);
    const safe = /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [
    ["Product", "Category", "Unit", "Price (PHP)", "Stock", "Low Stock"],
    ...[...products].sort((a, b) => a.name.localeCompare(b.name))
      .map(p => [p.name, p.category, p.unit, Number(p.price).toFixed(2), p.stock, p.lowStock])
  ].map(row => row.map(csvCell).join(",")).join("\r\n");

  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `grocery-price-list-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Na-download ang price list bilang CSV.");
}

function parseCsv(text) {
  // Minimal RFC-4180-ish parser handling quoted fields.
  const rows = [];
  let field = "";
  let row = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\r") { /* skip */ }
      else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else field += ch;
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ""));
}

function handleImportPreview(file) {
  const reader = new FileReader();
  reader.onload = e => {
    const text = String(e.target.result).replace(/^\uFEFF/, "");
    const rows = parseCsv(text);
    if (rows.length < 2) {
      showToast("Walang laman o kulang ang CSV file.", "error");
      return;
    }
    const header = rows[0].map(h => h.trim().toLowerCase());
    const idx = {
      name: header.findIndex(h => h === "product" || h === "name"),
      category: header.findIndex(h => h === "category"),
      unit: header.findIndex(h => h === "unit" || h === "unit / size" || h === "size"),
      price: header.findIndex(h => h.startsWith("price")),
      stock: header.findIndex(h => h === "stock"),
      lowStock: header.findIndex(h => h === "low stock" || h === "lowstock")
    };
    if (idx.name < 0 || idx.category < 0 || idx.unit < 0 || idx.price < 0) {
      showToast("Maling column headers. Kailangan: Product, Category, Unit, Price.", "error");
      return;
    }

    const parsed = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const name = (r[idx.name] || "").trim();
      const category = (r[idx.category] || "").trim();
      const unit = (r[idx.unit] || "").trim();
      const price = Number(r[idx.price]);
      if (!name || !category || !unit || !Number.isFinite(price) || price < 0) continue;
      parsed.push({
        id: globalThis.crypto?.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2),
        name, category, unit, price,
        stock: idx.stock >= 0 ? Math.max(0, Math.floor(Number(r[idx.stock]) || 0)) : 0,
        lowStock: idx.lowStock >= 0 ? Math.max(0, Math.floor(Number(r[idx.lowStock]) || 5)) : 5
      });
    }

    pendingImportRows = parsed;
    const preview = $("importPreview");
    preview.classList.remove("hidden");
    preview.innerHTML = `<strong>${parsed.length} valid rows found.</strong><br>` +
      parsed.slice(0, 5).map(p => `• ${escapeHtml(p.name)} — ${formatPrice(p.price)}`).join("<br>") +
      (parsed.length > 5 ? `<br>…and ${parsed.length - 5} more` : "");
    $("confirmImport").disabled = parsed.length === 0;
  };
  reader.readAsText(file);
}

function confirmImport() {
  if (pendingImportRows.length === 0) return;
  products = [...pendingImportRows, ...products];
  saveProducts();
  pendingImportRows = [];
  importModal.hidden = true;
  currentPage = 1;
  render();
  showToast(`Na-import ang ${products.length} produkto.`);
}

/* ============================================================
   Theme
   ============================================================ */

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.setAttribute("data-theme", theme);
  const sun = $("sunIcon"), moon = $("moonIcon");
  if (sun) sun.hidden = !dark;
  if (moon) moon.hidden = dark;
  try { localStorage.setItem(themeKey, theme); } catch (e) {}
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  applyTheme(current === "dark" ? "light" : "dark");
}

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(themeKey); } catch (e) {}
  if (saved === "dark" || saved === "light") { applyTheme(saved); return; }
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(prefersDark ? "dark" : "light");
}

/* ============================================================
   View mode (table / cards)
   ============================================================ */

function setViewMode(mode) {
  const cards = mode === "cards";
  viewModeSelect.value = mode;
  tableView.classList.toggle("hidden", cards);
  cardsEl.classList.toggle("hidden", !cards);
  try { localStorage.setItem(viewModeKey, mode); } catch (e) {}
}

/* ============================================================
   Navigation (sections)
   ============================================================ */

function showSection(id, updateHistory = true) {
  const modules = [...document.querySelectorAll(".app-module")];
  const target = modules.find(module => module.id === id);
  if (!target) {
    console.error(`Cannot open unknown app module: ${id}`);
    return;
  }

  modules.forEach(module => module.classList.toggle("hidden", module !== target));
  document.querySelectorAll(".nav-item[data-section]").forEach(link => {
    link.classList.toggle("active", link.dataset.section === id);
  });
  if (updateHistory && window.location.hash !== `#${id}`) {
    window.history.pushState({ section: id }, "", `#${id}`);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ============================================================
   Event wiring
   ============================================================ */

document.getElementById("openAdd").addEventListener("click", () => openModal());
$("closeModal").addEventListener("click", closeModal);
$("cancelModal").addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", e => { if (e.target === modalBackdrop) closeModal(); });

$("themeToggle").addEventListener("click", toggleTheme);

summaryRow.addEventListener("click", event => {
  const card = event.target.closest("[data-summary-action]");
  if (card) activateSummaryAction(card.dataset.summaryAction);
});

$("importProducts").addEventListener("click", () => {
  importModal.hidden = false;
  $("importPreview").classList.add("hidden");
  $("importFile").value = "";
  pendingImportRows = [];
  $("confirmImport").disabled = true;
});
$("closeImportModal").addEventListener("click", () => importModal.hidden = true);
$("cancelImport").addEventListener("click", () => importModal.hidden = true);
importModal.addEventListener("click", e => { if (e.target === importModal) importModal.hidden = true; });
$("importFile").addEventListener("change", e => {
  const file = e.target.files[0];
  if (file) handleImportPreview(file);
});
$("confirmImport").addEventListener("click", confirmImport);

$("exportProducts").addEventListener("click", exportProductsCsv);
$("printPriceList").addEventListener("click", () => window.print());

$("bulkDelete").addEventListener("click", bulkDelete);
$("bulkDuplicate").addEventListener("click", bulkDuplicate);
selectAllBox.addEventListener("change", () => {
  const visible = getVisibleProducts();
  const first = (currentPage - 1) * pageSize;
  const pageItems = visible.slice(first, first + pageSize);
  if (selectAllBox.checked) pageItems.forEach(p => selectedIds.add(String(p.id)));
  else pageItems.forEach(p => selectedIds.delete(String(p.id)));
  render();
});

// Table interactions (delegated)
rowsEl.addEventListener("click", handleProductAction);
cardsEl.addEventListener("click", handleProductAction);

function handleProductAction(event) {
  const rowSelect = event.target.closest(".row-select");
  if (rowSelect) {
    const id = String(rowSelect.dataset.id);
    if (rowSelect.checked) selectedIds.add(id); else selectedIds.delete(id);
    render();
    return;
  }
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === "add") {
    if (changeShoppingQuantity(id, 1)) showToast("Idinagdag sa shopping list.");
    return;
  }
  if (action === "edit") {
    const p = products.find(x => String(x.id) === String(id));
    if (p) openModal(p);
    return;
  }
  if (action === "duplicate") { duplicateProduct(id); return; }
  if (action === "delete") {
    const p = products.find(x => String(x.id) === String(id));
    if (p && window.confirm(`Burahin ang "${p.name}"?`)) deleteProductById(id);
  }
}

// Stock alert edit buttons
stockAlertItemsEl.addEventListener("click", event => {
  const button = event.target.closest("button[data-action='edit']");
  if (!button) return;
  const p = products.find(x => String(x.id) === String(button.dataset.id));
  if (p) openModal(p);
});

shoppingItemsEl.addEventListener("click", event => {
  const button = event.target.closest("button[data-cart-action]");
  if (!button) return;
  const { cartAction, id } = button.dataset;
  if (cartAction === "increase") changeShoppingQuantity(id, 1);
  if (cartAction === "decrease") changeShoppingQuantity(id, -1);
  if (cartAction === "remove") {
    const previous = shoppingList;
    shoppingList = shoppingList.filter(i => String(i.productId) !== String(id));
    if (!saveShoppingList()) shoppingList = previous;
    renderShoppingList();
  }
});

$("clearShoppingList").addEventListener("click", () => {
  if (!shoppingList.length || !window.confirm("Burahin ang lahat sa shopping list?")) return;
  const previous = shoppingList;
  shoppingList = [];
  if (!saveShoppingList()) { shoppingList = previous; return; }
  renderShoppingList();
});
$("printShoppingList").addEventListener("click", () => { if (shoppingList.length) window.print(); });

// Filters (debounced search)
searchInput.addEventListener("input", () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => { currentPage = 1; render(); }, 220);
});
categoryFilter.addEventListener("change", () => { currentPage = 1; render(); });
sortSelect.addEventListener("change", () => { currentPage = 1; render(); });
viewModeSelect.addEventListener("change", () => setViewMode(viewModeSelect.value));

$("previousPage").addEventListener("click", () => { currentPage--; render(); });
$("nextPage").addEventListener("click", () => { currentPage++; render(); });

// Nav links
document.querySelectorAll(".nav-item").forEach(a => {
  a.addEventListener("click", e => {
    e.preventDefault();
    showSection(a.dataset.section);
  });
});
window.addEventListener("popstate", () => {
  showSection(window.location.hash.slice(1) || "price-list", false);
});

// Shortcuts help
$("closeShortcuts").addEventListener("click", () => $("shortcutsHelp").classList.add("hidden"));
$("shortcutsHelp").addEventListener("click", e => {
  if (e.target === $("shortcutsHelp")) $("shortcutsHelp").classList.add("hidden");
});

// Keyboard shortcuts
document.addEventListener("keydown", event => {
  const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  const modalOpen = !modalBackdrop.hidden || !importModal.hidden;

  if (event.key === "Escape") {
    if (!modalBackdrop.hidden) closeModal();
    if (!importModal.hidden) importModal.hidden = true;
    if (!$("shortcutsHelp").classList.contains("hidden")) $("shortcutsHelp").classList.add("hidden");
    if (selectedIds.size) { selectedIds.clear(); render(); }
    return;
  }

  if (inField || modalOpen) return;

  if (event.key === "/") {
    event.preventDefault();
    searchInput.focus();
    return;
  }
  if (event.key.toLowerCase() === "n") { event.preventDefault(); openModal(); return; }
  if (event.key.toLowerCase() === "e") { event.preventDefault(); if (products.length) exportProductsCsv(); return; }
  if (event.key.toLowerCase() === "i") { event.preventDefault(); $("importProducts").click(); return; }
  if (event.key.toLowerCase() === "p") { event.preventDefault(); window.print(); return; }
  if (event.key.toLowerCase() === "t") { event.preventDefault(); toggleTheme(); return; }
  if (event.key === "?") { event.preventDefault(); $("shortcutsHelp").classList.remove("hidden"); return; }
  if (event.key === "1") { showSection("price-list"); return; }
  if (event.key === "2") { showSection("shopping-list"); return; }
  if (event.key === "3") { showSection("stock-alerts"); return; }
  if (event.key === "ArrowLeft") { if (currentPage > 1) { currentPage--; render(); } return; }
  if (event.key === "ArrowRight") { currentPage++; render(); return; }
  if (event.key === "Delete" && selectedIds.size) { bulkDelete(); return; }
});

/* ============================================================
   Boot
   ============================================================ */

function boot() {
  initTheme();
  products = loadProducts();
  shoppingList = loadShoppingList();

  let savedView = "table";
  try { savedView = localStorage.getItem(viewModeKey) || "table"; } catch (e) {}
  setViewMode(savedView);
  const initialModule = window.location.hash.slice(1);
  showSection(initialModule || "price-list", false);

  render();
}

boot();