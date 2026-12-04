/**
 * Prism & Pages Bookstore — Shared Multi-Page Frontend Application
 */

const state = {
  books: [],
  cart: JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.CART) || '[]'),
  wishlist: JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.WISHLIST) || '[]'),
  user: JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.USER) || 'null'),
  promoCode: null,
  discountRate: 0,
  quoteIndex: 0,
  readerFontSize: 17,
  filters: {
    category: 'all',
    format: 'all',
    maxPrice: 50,
    minRating: 0,
    inStockOnly: false,
    discountsOnly: false,
    search: '',
    author: '',
    sort: 'featured',
    view: 'grid'
  }
};

const PROMO_CODES = {
  PRISM20: 0.20,
  READ10: 0.10
};

const FREE_SHIPPING_THRESHOLD = 50;
const SHIPPING_FEE = 6;

/* ==================== Helpers ==================== */
function escapeHTML(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'error' ? 'error' : ''}`;
  toast.innerHTML = `<span>${type === 'error' ? '⚠️' : '✅'}</span><span>${escapeHTML(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 250);
  }, 3000);
}

function saveCart() {
  localStorage.setItem(API_CONFIG.STORAGE_KEYS.CART, JSON.stringify(state.cart));
  updateBadges();
}

function saveWishlist() {
  localStorage.setItem(API_CONFIG.STORAGE_KEYS.WISHLIST, JSON.stringify(state.wishlist));
  updateBadges();
}

function getFormatPrice(basePrice, format) {
  if (format === 'eBook') return Math.round(basePrice * 0.8);
  if (format === 'Audiobook') return Math.round(basePrice * 0.9);
  return basePrice;
}

function renderBookCoverArt(book, compact = false) {
  return `
    <div class="book-art" style="background: ${book.gradient}; ${compact ? 'padding:10px;' : ''}">
      <div class="book-art-motif"></div>
      <div class="book-art-motif-2"></div>
      ${!compact ? `<span class="book-art-cat">${escapeHTML(book.categoryLabel)}</span>` : ''}
      <div class="book-art-title" style="${compact ? 'font-size:0.86rem;' : ''}">${escapeHTML(book.title)}</div>
      <div class="book-art-author" style="${compact ? 'font-size:0.68rem;' : ''}">${escapeHTML(book.author)}</div>
    </div>
  `;
}

function renderBookCardHTML(book) {
  const discountPct = book.oldPrice
    ? Math.round(((book.oldPrice - book.price) / book.oldPrice) * 100)
    : 0;
  const isWished = state.wishlist.includes(book.id);

  return `
    <article class="book-card">
      <div class="book-cover-wrap" data-open-book="${book.id}">
        <div class="book-badges">
          ${discountPct > 0 ? `<span class="discount-badge">-${discountPct}%</span>` : '<span></span>'}
          ${book.tag ? `<span class="tag-badge">${escapeHTML(book.tag)}</span>` : ''}
        </div>
        ${renderBookCoverArt(book)}
        <button type="button" class="wishlist-fab ${isWished ? 'active' : ''}" data-toggle-wish="${book.id}" title="Toggle Wishlist" aria-label="Toggle Wishlist">
          ${isWished ? '❤️' : '🤍'}
        </button>
      </div>

      <div class="book-info">
        <div class="book-meta-row">
          <span>${escapeHTML(book.categoryLabel)}</span>
          <span class="book-rating">★ ${book.rating} <span style="color:var(--text-light); font-weight:600;">(${book.reviewsCount})</span></span>
        </div>

        <h3 class="book-title" data-open-book="${book.id}">${escapeHTML(book.title)}</h3>
        <div class="book-author">By ${escapeHTML(book.author)}</div>

        <div class="book-formats-mini">
          ${book.formats.map(fmt => `<span class="format-chip">${escapeHTML(fmt)}</span>`).join('')}
          ${!book.inStock ? `<span class="format-chip" style="background:var(--coral-soft); color:var(--coral);">Out of Stock</span>` : ''}
        </div>

        <div class="book-footer">
          <div class="book-price">
            <span class="price-current">$${book.price}</span>
            ${book.oldPrice ? `<span class="price-old">$${book.oldPrice}</span>` : ''}
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-quick-add="${book.id}" ${!book.inStock ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}>
            ${book.inStock ? 'Add +' : 'Sold Out'}
          </button>
        </div>
      </div>
    </article>
  `;
}

/* ==================== Inject Shared Drawers & Modals ==================== */
function ensureSharedOverlays() {
  if (document.getElementById('globalOverlay')) return;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = `
    <div class="overlay" id="globalOverlay"></div>

    <aside class="drawer" id="cartDrawer" aria-label="Shopping Cart">
      <div class="drawer-header">
        <h3 style="font-weight:900;">🛒 Shopping Cart</h3>
        <button type="button" class="btn-icon" data-close-all aria-label="Close">✕</button>
      </div>
      <div class="drawer-body">
        <div class="shipping-progress-wrap">
          <div id="shippingProgressText">Add $50 more for free shipping!</div>
          <div class="progress-track">
            <div class="progress-fill" id="shippingProgressFill" style="width: 0%;"></div>
          </div>
        </div>
        <div id="cartItemsContainer"></div>
        <div id="promoSection" style="margin-top:18px; display:none;">
          <label style="font-size:0.84rem; font-weight:800; display:block; margin-bottom:6px;">Have a promo code? (Try PRISM20 or READ10)</label>
          <div style="display:flex; gap:8px;">
            <input type="text" id="promoInput" placeholder="Enter code..." style="flex:1; padding:9px 14px; border-radius:var(--radius-pill); border:1px solid var(--border-color); background:var(--bg-surface-alt); color:var(--text-main);" />
            <button type="button" class="btn btn-secondary btn-sm" id="applyPromoBtn">Apply</button>
          </div>
        </div>
      </div>
      <div class="drawer-footer" id="cartFooter">
        <div style="display:grid; gap:6px; font-size:0.9rem; margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between;"><span>Subtotal:</span><strong id="cartSubtotal">$0</strong></div>
          <div style="display:flex; justify-content:space-between; color:var(--emerald); display:none;" id="cartDiscountRow"><span>Discount:</span><strong id="cartDiscountAmount">$0</strong></div>
          <div style="display:flex; justify-content:space-between;"><span>Shipping:</span><strong id="cartShipping">$0</strong></div>
          <div style="display:flex; justify-content:space-between; font-size:1.1rem; padding-top:8px; border-top:1px solid var(--border-color);"><span>Total:</span><strong style="color:var(--primary);" id="cartTotal">$0</strong></div>
        </div>
        <button type="button" class="btn btn-primary" style="width:100%;" id="proceedCheckoutBtn">Proceed to Checkout 💳</button>
      </div>
    </aside>

    <aside class="drawer" id="wishlistDrawer" aria-label="Wishlist">
      <div class="drawer-header">
        <h3 style="font-weight:900;">❤️ Saved Wishlist</h3>
        <button type="button" class="btn-icon" data-close-all aria-label="Close">✕</button>
      </div>
      <div class="drawer-body" id="wishlistItemsContainer"></div>
    </aside>

    <div class="modal" id="bookModal" role="dialog" aria-modal="true" aria-labelledby="bookModalTitle">
      <div class="modal-header">
        <h3 id="bookModalTitle" style="font-weight:900;">Book Details</h3>
        <button type="button" class="btn-icon" data-close-all aria-label="Close">✕</button>
      </div>
      <div class="modal-body" id="bookModalBody"></div>
    </div>

    <div class="modal modal-sm" id="checkoutModal" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 style="font-weight:900;">📦 Complete Your Order</h3>
        <button type="button" class="btn-icon" data-close-all aria-label="Close">✕</button>
      </div>
      <div class="modal-body" id="checkoutModalBody"></div>
    </div>

    <div class="modal modal-sm" id="accountModal" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 style="font-weight:900;">👤 Account & Orders</h3>
        <button type="button" class="btn-icon" data-close-all aria-label="Close">✕</button>
      </div>
      <div class="modal-body" id="accountModalBody"></div>
    </div>

    <div class="toast-container" id="toastContainer"></div>
  `;
  document.body.appendChild(wrapper);
}

/* ==================== Bootstrap ==================== */
document.addEventListener('DOMContentLoaded', async () => {
  ensureSharedOverlays();
  initTheme();
  state.books = await BookstoreAPI.getBooks();

  // Read URL params for catalog cross-linking
  const params = new URLSearchParams(window.location.search);
  if (params.get('category')) state.filters.category = params.get('category');
  if (params.get('author')) state.filters.author = params.get('author');
  if (params.get('search')) {
    state.filters.search = params.get('search');
    const searchInput = document.getElementById('globalSearchInput');
    if (searchInput) searchInput.value = state.filters.search;
  }
  if (params.get('deals') === '1') state.filters.discountsOnly = true;

  // Page-specific initializers
  if (document.getElementById('heroShowcaseBooks')) renderHeroShowcase();
  if (document.getElementById('homeFeaturedGrid')) renderHomeFeaturedBooks();
  if (document.getElementById('categoriesGrid')) renderCategories();
  if (document.getElementById('quoteText')) renderQuote();
  if (document.getElementById('booksGrid')) {
    const discCheck = document.getElementById('discountsOnlyCheck');
    if (discCheck) discCheck.checked = state.filters.discountsOnly;
    applyFiltersAndRender();
  }
  if (document.getElementById('dealsGrid')) renderDealsPage();
  if (document.getElementById('bundlesGrid')) renderBundles();
  if (document.getElementById('authorsGrid')) renderAuthorsPage();
  if (document.getElementById('ordersTrackerList')) renderOrdersTracker();
  if (document.getElementById('cdHours')) startDealsCountdown();

  updateBadges();
  updateAccountButton();
  bindEvents();
});

/* ==================== Theme ==================== */
function initTheme() {
  const savedTheme = localStorage.getItem(API_CONFIG.STORAGE_KEYS.THEME) || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.textContent = savedTheme === 'dark' ? '☀️' : '🌙';
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(API_CONFIG.STORAGE_KEYS.THEME, next);
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.textContent = next === 'dark' ? '☀️' : '🌙';
}

/* ==================== Home Page Sections ==================== */
function renderHeroShowcase() {
  const container = document.getElementById('heroShowcaseBooks');
  const featured = state.books.filter(b => b.featured).slice(0, 3);
  container.innerHTML = featured.map(book => `
    <div class="showcase-book-card" data-open-book="${book.id}" title="${escapeHTML(book.title)}">
      <div style="aspect-ratio:3/4; border-radius:10px; overflow:hidden;">
        ${renderBookCoverArt(book, true)}
      </div>
      <div style="margin-top:8px; font-size:0.78rem; font-weight:800; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
        ${escapeHTML(book.title)}
      </div>
      <div style="font-size:0.74rem; opacity:0.9;">$${book.price}</div>
    </div>
  `).join('');
}

function renderHomeFeaturedBooks() {
  const grid = document.getElementById('homeFeaturedGrid');
  const topBooks = [...state.books].sort((a, b) => b.rating - a.rating).slice(0, 4);
  grid.innerHTML = topBooks.map(renderBookCardHTML).join('');
}

function renderCategories() {
  const grid = document.getElementById('categoriesGrid');
  const isCatalogPage = Boolean(document.getElementById('booksGrid'));
  grid.innerHTML = CATEGORIES.map(cat => {
    const count = cat.id === 'all'
      ? state.books.length
      : state.books.filter(b => b.category === cat.id).length;
    const isActive = isCatalogPage && state.filters.category === cat.id ? 'active' : '';
    return `
      <div class="category-card ${isActive}" data-cat="${cat.id}" style="--cat-color:${cat.color}; --cat-soft:${cat.soft};">
        <div class="category-icon">${cat.icon}</div>
        <h3>${escapeHTML(cat.name)}</h3>
        <span>${count} titles</span>
      </div>
    `;
  }).join('');
}

function renderQuote() {
  const quote = LITERARY_QUOTES[state.quoteIndex];
  document.getElementById('quoteText').textContent = quote.text;
  document.getElementById('quoteAuthor').textContent = quote.author;
}

/* ==================== Catalog Page Filtering ==================== */
function applyFiltersAndRender() {
  const grid = document.getElementById('booksGrid');
  if (!grid) return;

  const f = state.filters;
  let filtered = state.books.filter(book => {
    if (f.category !== 'all' && book.category !== f.category) return false;
    if (f.format !== 'all' && !book.formats.includes(f.format)) return false;
    if (book.price > f.maxPrice) return false;
    if (book.rating < f.minRating) return false;
    if (f.inStockOnly && !book.inStock) return false;
    if (f.discountsOnly && !book.oldPrice) return false;
    if (f.author && book.author !== f.author) return false;
    if (f.search) {
      const q = f.search.toLowerCase();
      const hay = `${book.title} ${book.author} ${book.categoryLabel} ${book.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (f.sort === 'rating') filtered.sort((a, b) => b.rating - a.rating);
  else if (f.sort === 'price-asc') filtered.sort((a, b) => a.price - b.price);
  else if (f.sort === 'price-desc') filtered.sort((a, b) => b.price - a.price);
  else if (f.sort === 'newest') filtered.sort((a, b) => b.year - a.year);
  else filtered.sort((a, b) => Number(b.featured) - Number(a.featured) || b.reviewsCount - a.reviewsCount);

  const countEl = document.getElementById('resultsCount');
  if (countEl) countEl.textContent = filtered.length;

  const activeChip = document.getElementById('activeFilterChip');
  if (activeChip) {
    if (f.author) {
      activeChip.style.display = 'inline-flex';
      activeChip.textContent = `Author: ${f.author} ✕`;
    } else if (f.search) {
      activeChip.style.display = 'inline-flex';
      activeChip.textContent = `Search: "${f.search}" ✕`;
    } else {
      activeChip.style.display = 'none';
    }
  }

  grid.classList.toggle('list-view', f.view === 'list');

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <div style="font-size:2.6rem; margin-bottom:10px;">📚</div>
        <h3 style="font-weight:800; margin-bottom:6px;">No matching books found</h3>
        <p style="color:var(--text-muted); margin-bottom:16px;">Try relaxing your filters or searching with different keywords.</p>
        <button type="button" class="btn btn-primary btn-sm" id="emptyResetBtn">Show All Books</button>
      </div>
    `;
    document.getElementById('emptyResetBtn')?.addEventListener('click', resetAllFilters);
    return;
  }

  grid.innerHTML = filtered.map(renderBookCardHTML).join('');
}

function resetAllFilters() {
  state.filters = {
    category: 'all',
    format: 'all',
    maxPrice: 50,
    minRating: 0,
    inStockOnly: false,
    discountsOnly: false,
    search: '',
    author: '',
    sort: 'featured',
    view: state.filters.view
  };
  const searchEl = document.getElementById('globalSearchInput');
  if (searchEl) searchEl.value = '';
  const rangeEl = document.getElementById('priceRangeInput');
  if (rangeEl) rangeEl.value = 50;
  const priceLabel = document.getElementById('maxPriceLabel');
  if (priceLabel) priceLabel.textContent = '$50';
  const stockEl = document.getElementById('inStockOnlyCheck');
  if (stockEl) stockEl.checked = false;
  const discEl = document.getElementById('discountsOnlyCheck');
  if (discEl) discEl.checked = false;
  const sortEl = document.getElementById('sortSelect');
  if (sortEl) sortEl.value = 'featured';

  document.querySelectorAll('#formatFilterPills .filter-pill').forEach(p => {
    p.classList.toggle('active', p.dataset.format === 'all');
  });
  document.querySelectorAll('#ratingFilterPills .filter-pill').forEach(p => {
    p.classList.toggle('active', p.dataset.rating === '0');
  });

  if (document.getElementById('categoriesGrid')) renderCategories();
  applyFiltersAndRender();
}

/* ==================== Deals & Bundles Page ==================== */
function renderDealsPage() {
  const grid = document.getElementById('dealsGrid');
  const discounted = state.books.filter(b => b.oldPrice && b.oldPrice > b.price);
  grid.innerHTML = discounted.map(renderBookCardHTML).join('');
}

function renderBundles() {
  const grid = document.getElementById('bundlesGrid');
  grid.innerHTML = BOOK_BUNDLES.map(bundle => {
    const books = bundle.bookIds.map(id => state.books.find(b => b.id === id)).filter(Boolean);
    return `
      <div class="bundle-card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="badge" style="background:${bundle.gradient}; color:#fff;">${escapeHTML(bundle.badge)}</span>
          <span style="font-size:0.8rem; color:var(--text-muted); font-weight:700;">${escapeHTML(bundle.subtitle)}</span>
        </div>
        <h3 style="font-size:1.25rem; font-weight:900;">${escapeHTML(bundle.title)}</h3>
        <p style="color:var(--text-muted); font-size:0.9rem;">${escapeHTML(bundle.description)}</p>
        <div style="display:grid; gap:6px; background:var(--bg-surface-alt); padding:12px; border-radius:12px;">
          ${books.map(b => `<div style="font-size:0.85rem; font-weight:700;">📖 ${escapeHTML(b.title)} <span style="color:var(--text-muted); font-weight:600;">($${b.price})</span></div>`).join('')}
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; margin-top:auto; padding-top:8px;">
          <div>
            <strong style="font-size:1.35rem; color:var(--primary);">$${bundle.bundlePrice}</strong>
            <span class="price-old" style="margin-left:6px;">$${bundle.regularPrice}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-add-bundle="${bundle.id}">Add Bundle +</button>
        </div>
      </div>
    `;
  }).join('');
}

/* ==================== Authors Page ==================== */
function renderAuthorsPage() {
  const grid = document.getElementById('authorsGrid');
  grid.innerHTML = FEATURED_AUTHORS.map(author => `
    <div class="author-card" data-author-jump="${escapeHTML(author.name)}">
      <div class="author-avatar" style="background:${author.color};">${escapeHTML(author.name.charAt(0))}</div>
      <div>
        <h3 style="font-size:1.05rem; font-weight:800;">${escapeHTML(author.name)}</h3>
        <div style="font-size:0.82rem; color:var(--primary); font-weight:700; margin-bottom:6px;">${escapeHTML(author.role)}</div>
        <p style="font-size:0.86rem; color:var(--text-muted); margin-bottom:10px;">${escapeHTML(author.bio)}</p>
        <span class="badge" style="background:var(--bg-surface-alt); color:var(--text-main);">${author.booksCount} Titles → View Books</span>
      </div>
    </div>
  `).join('');
}

/* ==================== Contact & Orders Tracker Page ==================== */
async function renderOrdersTracker() {
  const container = document.getElementById('ordersTrackerList');
  if (!container) return;
  const orders = await BookstoreAPI.getOrders();

  if (orders.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div style="font-size:2.2rem; margin-bottom:8px;">📦</div>
        <h4 style="font-weight:800; margin-bottom:4px;">No Orders Placed Yet</h4>
        <p style="font-size:0.88rem; color:var(--text-muted); margin-bottom:14px;">Once you complete a checkout in the cart, your live orders will appear here.</p>
        <a href="catalog.html" class="btn btn-primary btn-sm">Explore Catalog</a>
      </div>
    `;
    return;
  }

  container.innerHTML = orders.map(ord => `
    <div style="border:1px solid var(--border-color); border-radius:14px; padding:16px; margin-bottom:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <strong style="color:var(--primary);">#${escapeHTML(ord.orderId)}</strong>
        <span class="badge" style="background:var(--emerald-soft); color:#047857;">${escapeHTML(ord.status)}</span>
      </div>
      <div style="font-size:0.84rem; color:var(--text-muted); margin-bottom:8px;">${escapeHTML(ord.createdAt)} • ${escapeHTML(ord.paymentMethod)}</div>
      <div style="font-size:0.88rem; font-weight:700;">${ord.items.map(i => `${escapeHTML(i.title)} (x${i.qty})`).join(', ')}</div>
      <div style="font-size:0.95rem; font-weight:900; margin-top:8px; color:var(--text-main);">Total: $${ord.totals.total}</div>
    </div>
  `).join('');
}

/* ==================== Cart & Wishlist ==================== */
function addToCart(bookId, format = 'Hardcover') {
  const book = state.books.find(b => b.id === Number(bookId));
  if (!book || !book.inStock) {
    showToast('Sorry, this title is currently out of stock', 'error');
    return;
  }

  const chosenFormat = book.formats.includes(format) ? format : book.formats[0];
  const existing = state.cart.find(item => item.bookId === book.id && item.format === chosenFormat);
  if (existing) existing.qty += 1;
  else state.cart.push({ bookId: book.id, format: chosenFormat, qty: 1 });

  saveCart();
  renderCartDrawer();
  showToast(`Added "${book.title}" (${chosenFormat}) to cart`);
}

function toggleWishlist(bookId) {
  const id = Number(bookId);
  const idx = state.wishlist.indexOf(id);
  const book = state.books.find(b => b.id === id);
  if (idx === -1) {
    state.wishlist.push(id);
    showToast(`Saved "${book?.title}" to wishlist ❤️`);
  } else {
    state.wishlist.splice(idx, 1);
    showToast('Removed from wishlist');
  }
  saveWishlist();
  if (document.getElementById('booksGrid')) applyFiltersAndRender();
  if (document.getElementById('homeFeaturedGrid')) renderHomeFeaturedBooks();
  if (document.getElementById('dealsGrid')) renderDealsPage();
  renderWishlistDrawer();
}

function updateBadges() {
  const totalCartItems = state.cart.reduce((sum, item) => sum + item.qty, 0);
  const cartEl = document.getElementById('cartCount');
  const wishEl = document.getElementById('wishlistCount');
  if (cartEl) cartEl.textContent = totalCartItems;
  if (wishEl) wishEl.textContent = state.wishlist.length;
}

function calculateCartTotals() {
  let subtotal = 0;
  state.cart.forEach(item => {
    const book = state.books.find(b => b.id === item.bookId);
    if (book) subtotal += getFormatPrice(book.price, item.format) * item.qty;
  });
  const discount = Math.round(subtotal * state.discountRate);
  const afterDiscount = subtotal - discount;
  const hasPhysical = state.cart.some(i => i.format === 'Hardcover');
  const shipping = subtotal === 0 || !hasPhysical || afterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
  const total = afterDiscount + shipping;
  return { subtotal, discount, shipping, total };
}

function renderCartDrawer() {
  const container = document.getElementById('cartItemsContainer');
  const promoSection = document.getElementById('promoSection');
  const footer = document.getElementById('cartFooter');
  if (!container) return;

  const { subtotal, discount, shipping, total } = calculateCartTotals();
  const progressPct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));
  document.getElementById('shippingProgressFill').style.width = `${progressPct}%`;
  document.getElementById('shippingProgressText').textContent =
    subtotal >= FREE_SHIPPING_THRESHOLD
      ? '🎉 You unlocked FREE shipping on this order!'
      : `Add $${FREE_SHIPPING_THRESHOLD - subtotal} more to unlock FREE shipping!`;

  if (state.cart.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div style="font-size:2.5rem; margin-bottom:8px;">🛒</div>
        <h4 style="font-weight:800; margin-bottom:6px;">Your cart is empty</h4>
        <p style="font-size:0.86rem; color:var(--text-muted);">Browse our colorful shelves and add your next favorite read.</p>
      </div>
    `;
    promoSection.style.display = 'none';
    footer.style.display = 'none';
    return;
  }

  promoSection.style.display = 'block';
  footer.style.display = 'block';

  container.innerHTML = state.cart.map((item, idx) => {
    const book = state.books.find(b => b.id === item.bookId);
    if (!book) return '';
    const unitPrice = getFormatPrice(book.price, item.format);
    return `
      <div class="cart-item">
        <div class="cart-item-thumb">${renderBookCoverArt(book, true)}</div>
        <div style="flex:1;">
          <div style="font-weight:800; font-size:0.94rem;">${escapeHTML(book.title)}</div>
          <div style="font-size:0.78rem; color:var(--text-muted); margin-bottom:6px;">Format: ${escapeHTML(item.format)} • $${unitPrice}</div>
          <div style="display:flex; align-items:center; justify-content:space-between;">
            <div class="qty-control">
              <button type="button" data-cart-qty="${idx}" data-delta="-1">-</button>
              <span style="font-weight:800; font-size:0.88rem;">${item.qty}</span>
              <button type="button" data-cart-qty="${idx}" data-delta="1">+</button>
            </div>
            <button type="button" data-cart-remove="${idx}" style="font-size:0.8rem; color:var(--coral); font-weight:700;">Remove 🗑️</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('cartSubtotal').textContent = `$${subtotal}`;
  const discountRow = document.getElementById('cartDiscountRow');
  if (discount > 0) {
    discountRow.style.display = 'flex';
    document.getElementById('cartDiscountAmount').textContent = `-$${discount} (${state.promoCode})`;
  } else {
    discountRow.style.display = 'none';
  }
  document.getElementById('cartShipping').textContent = shipping === 0 ? 'FREE 🎉' : `$${shipping}`;
  document.getElementById('cartTotal').textContent = `$${total}`;
}

function renderWishlistDrawer() {
  const container = document.getElementById('wishlistItemsContainer');
  if (!container) return;
  if (state.wishlist.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div style="font-size:2.5rem; margin-bottom:8px;">💝</div>
        <h4 style="font-weight:800; margin-bottom:6px;">Your wishlist is empty</h4>
        <p style="font-size:0.86rem; color:var(--text-muted);">Tap the heart icon on any book to save it for later.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = state.wishlist.map(id => {
    const book = state.books.find(b => b.id === id);
    if (!book) return '';
    return `
      <div class="cart-item">
        <div class="cart-item-thumb">${renderBookCoverArt(book, true)}</div>
        <div style="flex:1;">
          <div style="font-weight:800; font-size:0.94rem; cursor:pointer;" data-open-book="${book.id}">${escapeHTML(book.title)}</div>
          <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:8px;">${escapeHTML(book.author)} • <strong style="color:var(--primary);">$${book.price}</strong></div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" data-quick-add="${book.id}" ${!book.inStock ? 'disabled' : ''}>Move to Cart</button>
            <button type="button" class="btn btn-secondary btn-sm" data-toggle-wish="${book.id}">Remove</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

/* ==================== Book Details, Reader & Reviews Modal ==================== */
function openBookModal(bookId) {
  const book = state.books.find(b => b.id === Number(bookId));
  if (!book) return;

  let selectedFormat = book.formats[0];
  document.getElementById('bookModalTitle').textContent = book.title;
  const body = document.getElementById('bookModalBody');

  const renderModalContent = () => {
    const currentPrice = getFormatPrice(book.price, selectedFormat);
    const isWished = state.wishlist.includes(book.id);

    body.innerHTML = `
      <div class="book-detail-grid">
        <div>
          <div style="aspect-ratio:3/4; border-radius:16px; overflow:hidden; box-shadow:var(--shadow-md);">
            ${renderBookCoverArt(book)}
          </div>
          <button type="button" class="btn btn-secondary btn-sm" style="width:100%; margin-top:12px;" id="modalWishBtn">
            ${isWished ? '❤️ Saved in Wishlist' : '🤍 Add to Wishlist'}
          </button>
        </div>

        <div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
            <span class="badge" style="background:var(--teal-soft); color:var(--teal);">${escapeHTML(book.categoryLabel)}</span>
            <span class="badge" style="background:var(--amber-soft); color:#B45309;">★ ${book.rating} (${book.reviewsCount} reviews)</span>
          </div>

          <h2 style="font-size:1.55rem; font-weight:900; margin-bottom:4px;">${escapeHTML(book.title)}</h2>
          <p style="color:var(--text-muted); font-weight:700; margin-bottom:14px;">By ${escapeHTML(book.author)}</p>
          <p style="margin-bottom:14px;">${escapeHTML(book.description)}</p>

          <div style="margin-bottom:14px;">
            <div style="font-size:0.86rem; font-weight:800; margin-bottom:8px;">Select Edition:</div>
            <div class="filter-pills">
              ${book.formats.map(fmt => `
                <button type="button" class="filter-pill ${fmt === selectedFormat ? 'active' : ''}" data-modal-fmt="${escapeHTML(fmt)}">
                  ${escapeHTML(fmt)} ($${getFormatPrice(book.price, fmt)})
                </button>
              `).join('')}
            </div>
          </div>

          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; padding:14px; background:var(--bg-surface-alt); border-radius:14px;">
            <div>
              <span style="font-size:0.8rem; color:var(--text-muted); display:block;">Edition Price</span>
              <strong style="font-size:1.5rem; color:var(--primary);">$${currentPrice}</strong>
            </div>
            <button type="button" class="btn btn-primary" id="modalAddToCartBtn" ${!book.inStock ? 'disabled style="opacity:0.5;"' : ''}>
              ${book.inStock ? 'Add to Cart 🛒' : 'Out of Stock'}
            </button>
          </div>

          <div class="detail-specs">
            <div class="spec-box"><span>Publisher</span><strong>${escapeHTML(book.publisher)}</strong></div>
            <div class="spec-box"><span>Published</span><strong>${book.year}</strong></div>
            <div class="spec-box"><span>Length</span><strong>${book.pages} pages</strong></div>
            <div class="spec-box"><span>ISBN</span><strong>${escapeHTML(book.isbn)}</strong></div>
          </div>
        </div>
      </div>

      <div style="margin-top:24px; border-top:1px solid var(--border-color); padding-top:20px;">
        <div class="tabs-bar">
          <button type="button" class="tab-btn active" data-detail-tab="sample">📖 Read Free Sample</button>
          <button type="button" class="tab-btn" data-detail-tab="reviews">💬 Reader Reviews (${book.reviews.length})</button>
        </div>

        <div id="tabSamplePanel">
          <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
            <span style="font-weight:800; font-size:0.9rem;">Chapter Excerpt</span>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm" id="fontDecBtn">A-</button>
              <button type="button" class="btn btn-secondary btn-sm" id="fontIncBtn">A+</button>
            </div>
          </div>
          <div class="sample-reader" id="sampleReaderText" style="font-size:${state.readerFontSize}px;">
            ${escapeHTML(book.sampleText).replace(/\n/g, '<br/>')}
          </div>
        </div>

        <div id="tabReviewsPanel" style="display:none;">
          <form id="newReviewForm" class="form-grid" style="background:var(--bg-surface-alt); padding:16px; border-radius:14px; margin-bottom:18px;">
            <h4 style="font-weight:800;">Write a Review</h4>
            <div class="form-row-2">
              <div class="form-field">
                <label>Your Name</label>
                <input type="text" id="revName" value="${escapeHTML(state.user?.name || '')}" placeholder="e.g. Emma Stone" required />
              </div>
              <div class="form-field">
                <label>Rating</label>
                <select id="revRating">
                  <option value="5">★★★★★ (5/5 Loved it)</option>
                  <option value="4">★★★★☆ (4/5 Great)</option>
                  <option value="3">★★★☆☆ (3/5 Good)</option>
                  <option value="2">★★☆☆☆ (2/5 Fair)</option>
                </select>
              </div>
            </div>
            <div class="form-field">
              <label>Your Thoughts</label>
              <textarea id="revComment" rows="2" placeholder="Share what you liked about this book..." required></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm" style="justify-self:start;">Submit Review ✨</button>
          </form>

          <div style="display:grid; gap:10px;">
            ${book.reviews.length === 0
              ? '<p style="color:var(--text-muted); text-align:center;">No reviews yet. Be the first reader to review!</p>'
              : book.reviews.map(r => `
                <div style="padding:12px 14px; border:1px solid var(--border-color); border-radius:12px;">
                  <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                    <strong>${escapeHTML(r.user)}</strong>
                    <span style="color:#F59E0B; font-weight:800;">${'★'.repeat(r.rating)} <small style="color:var(--text-light);">${escapeHTML(r.date)}</small></span>
                  </div>
                  <p style="font-size:0.9rem; color:var(--text-muted);">${escapeHTML(r.comment)}</p>
                </div>
              `).join('')
            }
          </div>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-modal-fmt]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedFormat = btn.dataset.modalFmt;
        renderModalContent();
      });
    });

    document.getElementById('modalAddToCartBtn')?.addEventListener('click', () => {
      addToCart(book.id, selectedFormat);
    });

    document.getElementById('modalWishBtn')?.addEventListener('click', () => {
      toggleWishlist(book.id);
      renderModalContent();
    });

    body.querySelectorAll('[data-detail-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        body.querySelectorAll('[data-detail-tab]').forEach(t => t.classList.remove('active'));
        tabBtn.classList.add('active');
        const target = tabBtn.dataset.detailTab;
        document.getElementById('tabSamplePanel').style.display = target === 'sample' ? 'block' : 'none';
        document.getElementById('tabReviewsPanel').style.display = target === 'reviews' ? 'block' : 'none';
      });
    });

    document.getElementById('fontIncBtn')?.addEventListener('click', () => {
      state.readerFontSize = Math.min(25, state.readerFontSize + 2);
      document.getElementById('sampleReaderText').style.fontSize = `${state.readerFontSize}px`;
    });

    document.getElementById('fontDecBtn')?.addEventListener('click', () => {
      state.readerFontSize = Math.max(13, state.readerFontSize - 2);
      document.getElementById('sampleReaderText').style.fontSize = `${state.readerFontSize}px`;
    });

    document.getElementById('newReviewForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = document.getElementById('revName').value.trim();
      const rating = document.getElementById('revRating').value;
      const comment = document.getElementById('revComment').value.trim();
      try {
        const res = await BookstoreAPI.addReview(book.id, { user, rating, comment });
        const idx = state.books.findIndex(b => b.id === book.id);
        state.books[idx] = res.book;
        if (document.getElementById('booksGrid')) applyFiltersAndRender();
        showToast('Thank you! Your review has been published');
        openBookModal(book.id);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  };

  renderModalContent();
  openOverlayTarget('bookModal');
}

/* ==================== Checkout Modal ==================== */
function openCheckoutModal() {
  if (state.cart.length === 0) {
    showToast('Your cart is empty! Add a book first', 'error');
    return;
  }
  const { total } = calculateCartTotals();
  const body = document.getElementById('checkoutModalBody');

  body.innerHTML = `
    <form id="checkoutForm" class="form-grid">
      <div style="background:var(--bg-surface-alt); padding:12px 16px; border-radius:12px; display:flex; justify-content:space-between; align-items:center;">
        <span style="font-weight:700;">Order Total:</span>
        <strong style="font-size:1.25rem; color:var(--primary);">$${total}</strong>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label>Full Name</label>
          <input type="text" id="chkName" value="${escapeHTML(state.user?.name || '')}" required placeholder="Alex Morgan" />
        </div>
        <div class="form-field">
          <label>Phone Number</label>
          <input type="tel" id="chkPhone" required placeholder="+1 (555) 234-5678" />
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label>City</label>
          <input type="text" id="chkCity" required placeholder="New York / London..." />
        </div>
        <div class="form-field">
          <label>Payment Method</label>
          <select id="chkPayment">
            <option value="Credit / Debit Card">💳 Credit / Debit Card</option>
            <option value="Digital Wallet">📱 Apple Pay / Digital Wallet</option>
            <option value="Cash on Delivery">💵 Cash on Delivery</option>
          </select>
        </div>
      </div>

      <div class="form-field">
        <label>Shipping Address</label>
        <textarea id="chkAddress" rows="2" required placeholder="Street, apartment, postal code..."></textarea>
      </div>

      <button type="submit" class="btn btn-primary" style="width:100%; margin-top:6px;">Place Order Now 🚀</button>
    </form>
  `;

  document.getElementById('checkoutForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const orderPayload = {
      customer: {
        name: document.getElementById('chkName').value.trim(),
        phone: document.getElementById('chkPhone').value.trim(),
        city: document.getElementById('chkCity').value.trim(),
        address: document.getElementById('chkAddress').value.trim()
      },
      paymentMethod: document.getElementById('chkPayment').value,
      items: state.cart.map(item => {
        const b = state.books.find(x => x.id === item.bookId);
        return {
          bookId: item.bookId,
          title: b?.title || '',
          format: item.format,
          qty: item.qty,
          unitPrice: getFormatPrice(b?.price || 0, item.format)
        };
      }),
      totals: calculateCartTotals(),
      promoCode: state.promoCode
    };

    try {
      const created = await BookstoreAPI.createOrder(orderPayload);
      state.cart = [];
      state.promoCode = null;
      state.discountRate = 0;
      saveCart();
      renderCartDrawer();
      if (document.getElementById('ordersTrackerList')) renderOrdersTracker();

      body.innerHTML = `
        <div style="text-align:center; padding:16px 8px;">
          <div style="font-size:3.2rem; margin-bottom:10px;">🎉</div>
          <h3 style="font-weight:900; color:var(--emerald); margin-bottom:6px;">Order Confirmed!</h3>
          <p style="color:var(--text-muted); margin-bottom:16px;">Order Reference: <strong style="color:var(--primary);">#${escapeHTML(created.orderId)}</strong></p>
          <div style="background:var(--bg-surface-alt); padding:14px; border-radius:14px; text-align:left; font-size:0.9rem; margin-bottom:18px;">
            <div><strong>Recipient:</strong> ${escapeHTML(created.customer.name)}</div>
            <div><strong>Address:</strong> ${escapeHTML(created.customer.city)} — ${escapeHTML(created.customer.address)}</div>
            <div><strong>Total Paid:</strong> $${created.totals.total} (${escapeHTML(created.paymentMethod)})</div>
          </div>
          <button type="button" class="btn btn-primary" id="doneOrderBtn">Continue Browsing 📚</button>
        </div>
      `;
      document.getElementById('doneOrderBtn').addEventListener('click', closeAllOverlays);
      showToast(`Order #${created.orderId} confirmed!`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  openOverlayTarget('checkoutModal');
}

/* ==================== Account & Orders Modal ==================== */
function updateAccountButton() {
  const txt = document.getElementById('accountBtnText');
  if (txt) txt.textContent = state.user ? state.user.name : 'Account';
}

async function openAccountModal(defaultTab = 'profile') {
  const body = document.getElementById('accountModalBody');
  const orders = await BookstoreAPI.getOrders();

  const renderOrdersList = () => {
    if (orders.length === 0) {
      return '<p style="text-align:center; color:var(--text-muted); padding:20px;">You have not placed any orders yet.</p>';
    }
    return `<div style="display:grid; gap:12px;">
      ${orders.map(ord => `
        <div style="border:1px solid var(--border-color); border-radius:14px; padding:14px;">
          <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
            <strong style="color:var(--primary);">#${escapeHTML(ord.orderId)}</strong>
            <span class="badge" style="background:var(--emerald-soft); color:#047857;">${escapeHTML(ord.status)}</span>
          </div>
          <div style="font-size:0.84rem; color:var(--text-muted); margin-bottom:6px;">${escapeHTML(ord.createdAt)} • ${escapeHTML(ord.paymentMethod)}</div>
          <div style="font-size:0.88rem; font-weight:700;">${ord.items.length} item(s) — Total: $${ord.totals.total}</div>
        </div>
      `).join('')}
    </div>`;
  };

  if (state.user) {
    body.innerHTML = `
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${defaultTab === 'profile' ? 'active' : ''}" data-acc-tab="profile">👤 Profile</button>
        <button type="button" class="tab-btn ${defaultTab === 'orders' ? 'active' : ''}" data-acc-tab="orders">📦 Orders (${orders.length})</button>
      </div>
      <div id="accProfilePane" style="display:${defaultTab === 'profile' ? 'block' : 'none'};">
        <div style="background:var(--bg-surface-alt); padding:18px; border-radius:16px; margin-bottom:16px;">
          <h4 style="font-weight:900; font-size:1.15rem;">Welcome back, ${escapeHTML(state.user.name)} 👋</h4>
          <p style="color:var(--text-muted); font-size:0.9rem;">${escapeHTML(state.user.email)}</p>
        </div>
        <button type="button" class="btn btn-secondary" id="logoutBtn" style="width:100%; color:var(--coral); border-color:var(--coral);">Sign Out</button>
      </div>
      <div id="accOrdersPane" style="display:${defaultTab === 'orders' ? 'block' : 'none'};">
        ${renderOrdersList()}
      </div>
    `;

    body.querySelectorAll('[data-acc-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        body.querySelectorAll('[data-acc-tab]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('accProfilePane').style.display = btn.dataset.accTab === 'profile' ? 'block' : 'none';
        document.getElementById('accOrdersPane').style.display = btn.dataset.accTab === 'orders' ? 'block' : 'none';
      });
    });

    document.getElementById('logoutBtn')?.addEventListener('click', () => {
      localStorage.removeItem(API_CONFIG.STORAGE_KEYS.USER);
      state.user = null;
      updateAccountButton();
      closeAllOverlays();
      showToast('Signed out successfully');
    });
  } else {
    body.innerHTML = `
      <div class="tabs-bar">
        <button type="button" class="tab-btn ${defaultTab !== 'orders' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
        <button type="button" class="tab-btn" data-auth-tab="register">Register</button>
        <button type="button" class="tab-btn ${defaultTab === 'orders' ? 'active' : ''}" data-auth-tab="orders">Orders (${orders.length})</button>
      </div>

      <form id="loginForm" class="form-grid" style="display:${defaultTab !== 'orders' ? 'grid' : 'none'};">
        <div class="form-field"><label>Email Address</label><input type="email" id="loginEmail" required placeholder="reader@prismpages.com" /></div>
        <div class="form-field"><label>Password</label><input type="password" id="loginPass" required placeholder="••••••••" /></div>
        <button type="submit" class="btn btn-primary">Sign In ✨</button>
      </form>

      <form id="registerForm" class="form-grid" style="display:none;">
        <div class="form-field"><label>Full Name</label><input type="text" id="regName" required placeholder="Alex Morgan" /></div>
        <div class="form-field"><label>Email Address</label><input type="email" id="regEmail" required placeholder="alex@prismpages.com" /></div>
        <div class="form-field"><label>Password</label><input type="password" id="regPass" required minlength="6" placeholder="Minimum 6 characters" /></div>
        <button type="submit" class="btn btn-primary">Create Account 🚀</button>
      </form>

      <div id="guestOrdersPane" style="display:${defaultTab === 'orders' ? 'block' : 'none'};">
        ${renderOrdersList()}
      </div>
    `;

    body.querySelectorAll('[data-auth-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        body.querySelectorAll('[data-auth-tab]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const t = btn.dataset.authTab;
        document.getElementById('loginForm').style.display = t === 'login' ? 'grid' : 'none';
        document.getElementById('registerForm').style.display = t === 'register' ? 'grid' : 'none';
        document.getElementById('guestOrdersPane').style.display = t === 'orders' ? 'block' : 'none';
      });
    });

    document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        state.user = await BookstoreAPI.login(
          document.getElementById('loginEmail').value.trim(),
          document.getElementById('loginPass').value
        );
      } catch (err) { showToast(err.message, 'error'); return; }
      updateAccountButton();
      showToast(`Welcome back, ${state.user.name}!`);
      openAccountModal('profile');
    });

    document.getElementById('registerForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        state.user = await BookstoreAPI.register(
          document.getElementById('regName').value.trim(),
          document.getElementById('regEmail').value.trim(),
          document.getElementById('regPass').value
        );
      } catch (err) { showToast(err.message, 'error'); return; }
      updateAccountButton();
      showToast(`Account created! Welcome, ${state.user.name}!`);
      openAccountModal('profile');
    });
  }

  openOverlayTarget('accountModal');
}

/* ==================== Overlay Management ==================== */
function openOverlayTarget(elementId) {
  closeAllOverlays();
  document.getElementById('globalOverlay')?.classList.add('active');
  document.getElementById(elementId)?.classList.add('active');
}

function closeAllOverlays() {
  document.getElementById('globalOverlay')?.classList.remove('active');
  document.querySelectorAll('.drawer, .modal').forEach(el => el.classList.remove('active'));
}

/* ==================== Deals Countdown ==================== */
function startDealsCountdown() {
  let remainingSeconds = 8 * 3600 + 42 * 60 + 19;
  const tick = () => {
    const hrs = Math.floor(remainingSeconds / 3600);
    const mins = Math.floor((remainingSeconds % 3600) / 60);
    const secs = remainingSeconds % 60;
    const hEl = document.getElementById('cdHours');
    if (!hEl) return;
    hEl.textContent = String(hrs).padStart(2, '0');
    document.getElementById('cdMinutes').textContent = String(mins).padStart(2, '0');
    document.getElementById('cdSeconds').textContent = String(secs).padStart(2, '0');
    if (remainingSeconds > 0) remainingSeconds -= 1;
  };
  tick();
  setInterval(tick, 1000);
}

/* ==================== Event Binding ==================== */
function bindEvents() {
  document.getElementById('themeToggleBtn')?.addEventListener('click', toggleTheme);

  document.querySelectorAll('[data-copy-code]').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.copyCode;
      navigator.clipboard?.writeText(code);
      showToast(`Copied promo code: ${code} 🎉`);
    });
  });

  // Live Global Search
  const searchInput = document.getElementById('globalSearchInput');
  const suggestionsBox = document.getElementById('searchSuggestions');

  if (searchInput && suggestionsBox) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      if (document.getElementById('booksGrid')) {
        state.filters.search = q;
        applyFiltersAndRender();
      }

      if (!q) {
        suggestionsBox.classList.remove('active');
        return;
      }

      const matches = state.books
        .filter(b => `${b.title} ${b.author}`.toLowerCase().includes(q.toLowerCase()))
        .slice(0, 5);

      if (matches.length === 0) {
        suggestionsBox.classList.remove('active');
        return;
      }

      suggestionsBox.innerHTML = matches.map(m => `
        <div class="suggestion-item" data-open-book="${m.id}">
          <div>
            <div style="font-weight:800; font-size:0.9rem;">${escapeHTML(m.title)}</div>
            <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHTML(m.author)}</div>
          </div>
          <strong style="color:var(--primary); font-size:0.88rem;">$${m.price}</strong>
        </div>
      `).join('');
      suggestionsBox.classList.add('active');
    });

    document.getElementById('globalSearchBtn')?.addEventListener('click', () => {
      const q = searchInput.value.trim();
      suggestionsBox.classList.remove('active');
      if (!document.getElementById('booksGrid') && q) {
        window.location.href = `catalog.html?search=${encodeURIComponent(q)}`;
      } else if (document.getElementById('booksGrid')) {
        state.filters.search = q;
        applyFiltersAndRender();
      }
    });
  }

  // Global Delegated Clicks
  document.addEventListener('click', (e) => {
    if (suggestionsBox && !e.target.closest('.header-search')) {
      suggestionsBox.classList.remove('active');
    }

    const openBookEl = e.target.closest('[data-open-book]');
    if (openBookEl && !e.target.closest('[data-toggle-wish]')) {
      suggestionsBox?.classList.remove('active');
      openBookModal(openBookEl.dataset.openBook);
      return;
    }

    const wishEl = e.target.closest('[data-toggle-wish]');
    if (wishEl) {
      toggleWishlist(wishEl.dataset.toggleWish);
      return;
    }

    const addEl = e.target.closest('[data-quick-add]');
    if (addEl) {
      addToCart(addEl.dataset.quickAdd);
      return;
    }

    const bundleEl = e.target.closest('[data-add-bundle]');
    if (bundleEl) {
      const bundle = BOOK_BUNDLES.find(b => b.id === bundleEl.dataset.addBundle);
      if (bundle) {
        bundle.bookIds.forEach(id => addToCart(id, 'Hardcover'));
        showToast(`Added "${bundle.title}" bundle to your cart!`);
      }
      return;
    }

    const catEl = e.target.closest('[data-cat]');
    if (catEl) {
      const cat = catEl.dataset.cat;
      if (document.getElementById('booksGrid')) {
        state.filters.category = cat;
        renderCategories();
        applyFiltersAndRender();
        document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.location.href = `catalog.html?category=${encodeURIComponent(cat)}`;
      }
      return;
    }

    const authorJump = e.target.closest('[data-author-jump]');
    if (authorJump) {
      window.location.href = `catalog.html?author=${encodeURIComponent(authorJump.dataset.authorJump)}`;
      return;
    }

    const cartQtyBtn = e.target.closest('[data-cart-qty]');
    if (cartQtyBtn) {
      const idx = Number(cartQtyBtn.dataset.cartQty);
      const delta = Number(cartQtyBtn.dataset.delta);
      state.cart[idx].qty += delta;
      if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
      saveCart();
      renderCartDrawer();
      return;
    }

    const cartRmBtn = e.target.closest('[data-cart-remove]');
    if (cartRmBtn) {
      state.cart.splice(Number(cartRmBtn.dataset.cartRemove), 1);
      saveCart();
      renderCartDrawer();
      return;
    }

    const faqBtn = e.target.closest('.faq-question');
    if (faqBtn) {
      faqBtn.closest('.faq-item')?.classList.toggle('open');
      return;
    }

    if (e.target.closest('[data-close-all]')) {
      closeAllOverlays();
    }
  });

  // Catalog Filters
  document.getElementById('activeFilterChip')?.addEventListener('click', () => {
    state.filters.author = '';
    state.filters.search = '';
    if (searchInput) searchInput.value = '';
    applyFiltersAndRender();
  });

  document.querySelectorAll('#formatFilterPills .filter-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#formatFilterPills .filter-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      state.filters.format = pill.dataset.format;
      applyFiltersAndRender();
    });
  });

  document.querySelectorAll('#ratingFilterPills .filter-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#ratingFilterPills .filter-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      state.filters.minRating = Number(pill.dataset.rating);
      applyFiltersAndRender();
    });
  });

  document.getElementById('priceRangeInput')?.addEventListener('input', (e) => {
    state.filters.maxPrice = Number(e.target.value);
    document.getElementById('maxPriceLabel').textContent = `$${e.target.value}`;
    applyFiltersAndRender();
  });

  document.getElementById('inStockOnlyCheck')?.addEventListener('change', (e) => {
    state.filters.inStockOnly = e.target.checked;
    applyFiltersAndRender();
  });

  document.getElementById('discountsOnlyCheck')?.addEventListener('change', (e) => {
    state.filters.discountsOnly = e.target.checked;
    applyFiltersAndRender();
  });

  document.getElementById('resetFiltersBtn')?.addEventListener('click', resetAllFilters);

  document.getElementById('sortSelect')?.addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    applyFiltersAndRender();
  });

  document.getElementById('gridViewBtn')?.addEventListener('click', () => {
    state.filters.view = 'grid';
    document.getElementById('gridViewBtn').classList.add('active');
    document.getElementById('listViewBtn').classList.remove('active');
    applyFiltersAndRender();
  });

  document.getElementById('listViewBtn')?.addEventListener('click', () => {
    state.filters.view = 'list';
    document.getElementById('listViewBtn').classList.add('active');
    document.getElementById('gridViewBtn').classList.remove('active');
    applyFiltersAndRender();
  });

  // Hero Random Book
  document.getElementById('heroRandomBookBtn')?.addEventListener('click', () => {
    const randomBook = state.books[Math.floor(Math.random() * state.books.length)];
    openBookModal(randomBook.id);
  });

  // Shared Drawers & Modals
  document.getElementById('globalOverlay')?.addEventListener('click', closeAllOverlays);

  document.getElementById('cartBtn')?.addEventListener('click', () => {
    renderCartDrawer();
    openOverlayTarget('cartDrawer');
  });

  document.getElementById('wishlistBtn')?.addEventListener('click', () => {
    renderWishlistDrawer();
    openOverlayTarget('wishlistDrawer');
  });

  document.getElementById('accountBtn')?.addEventListener('click', () => openAccountModal('profile'));
  document.getElementById('footerOrdersLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    openAccountModal('orders');
  });
  document.getElementById('footerWishlistLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    renderWishlistDrawer();
    openOverlayTarget('wishlistDrawer');
  });

  document.getElementById('applyPromoBtn')?.addEventListener('click', () => {
    const code = document.getElementById('promoInput').value.trim().toUpperCase();
    if (PROMO_CODES[code]) {
      state.promoCode = code;
      state.discountRate = PROMO_CODES[code];
      renderCartDrawer();
      showToast(`Applied ${Math.round(PROMO_CODES[code] * 100)}% discount!`);
    } else {
      showToast('Invalid promo code (try PRISM20 or READ10)', 'error');
    }
  });

  document.getElementById('proceedCheckoutBtn')?.addEventListener('click', openCheckoutModal);

  // Quotes
  document.getElementById('nextQuoteBtn')?.addEventListener('click', () => {
    state.quoteIndex = (state.quoteIndex + 1) % LITERARY_QUOTES.length;
    renderQuote();
  });

  document.getElementById('copyQuoteBtn')?.addEventListener('click', () => {
    const q = LITERARY_QUOTES[state.quoteIndex];
    navigator.clipboard?.writeText(`${q.text} ${q.author}`);
    showToast('Quote copied to clipboard 📋');
  });

  // Newsletter
  document.getElementById('newsletterForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('newsletterEmail').value.trim();
    try { await BookstoreAPI.subscribeNewsletter(email); }
    catch (err) { showToast(err.message, 'error'); return; }
    document.getElementById('newsletterEmail').value = '';
    showToast('Subscribed to Prism & Pages Club! 💌');
  });

  // Contact Page Form & Book Club Form
  document.getElementById('contactSupportForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('cntName').value.trim(),
      email: document.getElementById('cntEmail').value.trim(),
      topic: document.getElementById('cntTopic').value,
      message: document.getElementById('cntMessage').value.trim()
    };
    try { await BookstoreAPI.submitContactMessage(payload); }
    catch (err) { showToast(err.message, 'error'); return; }
    e.target.reset();
    showToast('Message sent! Our bookstore team will reply within 24 hours 💌');
  });

  document.getElementById('bookClubForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('clubEmail').value.trim();
    try { await BookstoreAPI.subscribeNewsletter(email); }
    catch (err) { showToast(err.message, 'error'); return; }
    e.target.reset();
    showToast('Welcome to the Prism Reading Club! Check your inbox 🎉');
  });

  // Mobile Menu
  document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
    const nav = document.querySelector('.nav-links');
    if (!nav) return;
    const isVisible = nav.style.display === 'flex';
    if (isVisible) {
      nav.style.display = '';
      nav.style.position = '';
    } else {
      nav.style.display = 'flex';
      nav.style.flexDirection = 'column';
      nav.style.position = 'absolute';
      nav.style.top = '100%';
      nav.style.right = '16px';
      nav.style.left = '16px';
      nav.style.background = 'var(--bg-surface)';
      nav.style.padding = '16px';
      nav.style.borderRadius = '16px';
      nav.style.boxShadow = 'var(--shadow-lg)';
      nav.style.border = '1px solid var(--border-color)';
    }
  });
}
