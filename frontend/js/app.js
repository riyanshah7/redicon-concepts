// Shared Redicon Concepts Storefront Core (Cart, Auth, Search, Mega Menu, Chatbot, UI)

const GUEST_CART_KEY = 'rc_guest_cart_v1';
const GUEST_WISHLIST_KEY = 'rc_guest_wishlist_v1';
const SESSION_TOKEN_KEY = 'rc_session_token_v1';
const USER_CACHE_KEY = 'rc_user_cache_v1';

let publicConfigCache = null;
let categoriesCache = null;

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatInr(amount) {
  return '₹' + Number(amount || 0).toLocaleString('en-IN');
}

export function showToast(message, isError = false) {
  let container = document.getElementById('rc-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'rc-toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

export async function getPublicConfig() {
  if (publicConfigCache) return publicConfigCache;
  const res = await fetch('/api/config/public');
  if (!res.ok) throw new Error('Failed to load storefront config');
  publicConfigCache = await res.json();
  return publicConfigCache;
}

export async function getCategories() {
  if (categoriesCache) return categoriesCache;
  const res = await fetch('/api/categories');
  if (!res.ok) return [];
  const data = await res.json();
  categoriesCache = data.categories || [];
  return categoriesCache;
}

// Auth & Session Helpers
export function getAuthToken() {
  return localStorage.getItem(SESSION_TOKEN_KEY) || '';
}

export function getCachedUser() {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
  if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem(SESSION_TOKEN_KEY);
  localStorage.removeItem(USER_CACHE_KEY);
}

export async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function signInWithGoogleFirebase() {
  const cfg = await getPublicConfig();
  const [{ initializeApp, getApps, getApp }, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js'),
  ]);

  const app = getApps().length ? getApp() : initializeApp(cfg.firebase);
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  const idToken = await cred.user.getIdToken();
  const synced = await fetch('/api/auth/firebase-sync', {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await synced.json();
  if (!synced.ok) throw new Error(data.error || 'Google sign-in sync failed');
  setAuthSession(idToken, data.user);
  await mergeGuestCartToAccount();
  return data.user;
}

// Cart Management (DB when signed in, localStorage for guests)
export function getGuestCart() {
  try {
    return JSON.parse(localStorage.getItem(GUEST_CART_KEY) || '[]');
  } catch {
    return [];
  }
}

export function saveGuestCart(items) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
}

export async function getCartItems() {
  if (getAuthToken()) {
    try {
      const data = await apiFetch('/api/account/cart');
      return data.items || [];
    } catch {
      return getGuestCart();
    }
  }
  return getGuestCart();
}

export async function addToCart(product, quantity = 1) {
  const qty = Math.max(1, Number(quantity || 1));
  if (product.stockQty <= 0) {
    showToast('This item is currently out of stock.', true);
    return;
  }

  if (getAuthToken()) {
    try {
      await apiFetch('/api/account/cart/items', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, quantity: qty }),
      });
      await updateHeaderCounts();
      showToast(`Added "${product.name}" to cart`);
      return;
    } catch (err) {
      showToast(err.message, true);
      return;
    }
  }

  const cart = getGuestCart();
  const existing = cart.find((i) => i.productId === product.id);
  const unitPrice = product.discountPriceInr ?? product.priceInr;
  if (existing) {
    existing.quantity = Math.min(product.stockQty, existing.quantity + qty);
  } else {
    cart.push({
      productId: product.id,
      name: product.name,
      slug: product.slug,
      sku: product.sku,
      priceInr: product.priceInr,
      discountPriceInr: product.discountPriceInr,
      unitPriceInr: unitPrice,
      stockQty: product.stockQty,
      primaryImage: product.primaryImage || (product.images?.[0]?.imageUrl ?? ''),
      quantity: Math.min(product.stockQty, qty),
    });
  }
  saveGuestCart(cart);
  await updateHeaderCounts();
  showToast(`Added "${product.name}" to cart`);
}

export async function mergeGuestCartToAccount() {
  const guest = getGuestCart();
  if (!guest.length || !getAuthToken()) return;
  try {
    await apiFetch('/api/account/cart/merge', {
      method: 'POST',
      body: JSON.stringify({
        items: guest.map((g) => ({ productId: g.productId, quantity: g.quantity })),
      }),
    });
    localStorage.removeItem(GUEST_CART_KEY);
  } catch {
    // Non-fatal
  }
}

export function getGuestWishlistIds() {
  try {
    return JSON.parse(localStorage.getItem(GUEST_WISHLIST_KEY) || '[]');
  } catch {
    return [];
  }
}

export async function toggleWishlist(productId) {
  if (getAuthToken()) {
    try {
      const res = await apiFetch(`/api/account/wishlist/${productId}`, { method: 'POST' });
      showToast(res.wishlisted ? 'Saved to your wishlist' : 'Removed from wishlist');
      return res.wishlisted;
    } catch (err) {
      showToast(err.message, true);
      return false;
    }
  }
  const ids = getGuestWishlistIds();
  const idx = ids.indexOf(productId);
  let wishlisted = false;
  if (idx >= 0) {
    ids.splice(idx, 1);
  } else {
    ids.push(productId);
    wishlisted = true;
  }
  localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(ids));
  showToast(wishlisted ? 'Saved to wishlist' : 'Removed from wishlist');
  return wishlisted;
}

export async function updateHeaderCounts() {
  const badge = document.getElementById('rc-cart-count');
  if (!badge) return;
  const items = await getCartItems();
  const totalQty = items.reduce((sum, i) => sum + Number(i.quantity || 0), 0);
  badge.textContent = String(totalQty);
}

// Inline SVG fallback for secondary slots without photography
export function fallbackSportIllustration(label = 'Sports Equipment') {
  return `
    <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:16px;background:linear-gradient(135deg,#f1f5f9,#e2e8f0);color:#334155;text-align:center;">
      <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
        <circle cx="12" cy="12" r="9"></circle>
        <path d="M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"></path>
      </svg>
      <span style="font-size:12.5px;font-weight:600;max-width:180px;">${escapeHtml(label)}</span>
    </div>
  `;
}

export function renderProductCard(p) {
  const effectivePrice = p.discountPriceInr ?? p.priceInr;
  const hasDiscount = p.discountPriceInr && p.discountPriceInr < p.priceInr;
  const discountPct = hasDiscount ? Math.round(((p.priceInr - p.discountPriceInr) / p.priceInr) * 100) : 0;
  const rating = Number(p.avgRating || 0);
  const inStock = Number(p.stockQty || 0) > 0;
  const imgUrl = p.primaryImage || p.images?.[0]?.imageUrl || '';

  return `
    <article class="product-card" data-product-id="${p.id}">
      <a href="/product.html?slug=${encodeURIComponent(p.slug)}" class="product-media">
        ${
          imgUrl
            ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.name)}" loading="lazy" referrerpolicy="no-referrer" />`
            : fallbackSportIllustration(p.sport || p.name)
        }
        <button type="button" class="wishlist-float" data-wishlist-id="${p.id}" aria-label="Save to wishlist">♡</button>
      </a>
      <div class="product-body">
        <div class="product-meta-line">
          <span>${escapeHtml(p.sport)}</span>
          <span aria-hidden="true">·</span>
          <span>${escapeHtml(p.brand)}</span>
          ${p.isDemoData ? '<span aria-hidden="true">·</span><span>Sample Item</span>' : ''}
        </div>
        <a href="/product.html?slug=${encodeURIComponent(p.slug)}">
          <h3 class="product-title">${escapeHtml(p.name)}</h3>
        </a>
        <div class="product-price-row">
          <span class="price-current tabular-nums">${formatInr(effectivePrice)}</span>
          ${hasDiscount ? `<span class="price-mrp tabular-nums">${formatInr(p.priceInr)}</span>` : ''}
          ${hasDiscount ? `<span class="price-save tabular-nums">${discountPct}% off</span>` : ''}
        </div>
        <div class="product-status-line">
          <span>${inStock ? `In Stock (${p.stockQty})` : 'Out of Stock'}</span>
          <span class="tabular-nums">${rating > 0 ? `★ ${rating.toFixed(1)} (${p.reviewCount})` : 'New'}</span>
        </div>
        <div class="product-actions">
          <button type="button" class="btn btn-outline btn-sm" data-add-cart="${p.id}" ${!inStock ? 'disabled' : ''}>Add to Cart</button>
          <button type="button" class="btn btn-primary btn-sm" data-buy-now="${p.id}" ${!inStock ? 'disabled' : ''}>Buy Now</button>
        </div>
      </div>
    </article>
  `;
}

export function bindProductCardEvents(rootEl, productList) {
  const byId = new Map(productList.map((p) => [p.id, p]));
  rootEl.querySelectorAll('[data-add-cart]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = byId.get(Number(btn.dataset.addCart));
      if (p) await addToCart(p, 1);
    });
  });
  rootEl.querySelectorAll('[data-buy-now]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = byId.get(Number(btn.dataset.buyNow));
      if (p) {
        await addToCart(p, 1);
        window.location.href = '/checkout.html';
      }
    });
  });
  rootEl.querySelectorAll('[data-wishlist-id]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const active = await toggleWishlist(Number(btn.dataset.wishlistId));
      btn.classList.toggle('active', active);
      btn.textContent = active ? '♥' : '♡';
    });
  });
}

// Render Shared Header, Mega Menu, Footer & Chatbot
export async function initStorefrontShell(activePath = '') {
  const [cfg, cats] = await Promise.all([getPublicConfig(), getCategories()]);
  const ann = cfg.settings?.announcement_bar || {};
  const contact = cfg.settings?.contact_info || {};
  const logoSrc = contact.logoUrl || '/assets/aistudio/images_1c7e6877.png';
  const user = getCachedUser();

  if (!document.querySelector('link[rel="icon"]')) {
    const fav = document.createElement('link');
    fav.rel = 'icon';
    fav.type = 'image/png';
    fav.href = logoSrc;
    document.head.appendChild(fav);
  }

  const headerHost = document.getElementById('rc-header');
  if (headerHost) {
    headerHost.innerHTML = `
      <div class="announcement-bar">
        <span>${escapeHtml(ann.text || 'Redicon Concepts Mumbai · Nationwide Sports Equipment Supply')}</span>
        ${ann.ctaUrl ? `<a href="${escapeHtml(ann.ctaUrl)}">${escapeHtml(ann.ctaLabel || 'Shop Now')}</a>` : ''}
      </div>
      <header class="site-header">
        <div class="container header-inner">
          <a href="/" class="brand-wordmark" aria-label="Redicon Concepts Home">
            <img src="${escapeHtml(logoSrc)}" alt="Redicon Concepts Logo" />
            <span>REDICON <span class="accent">CONCEPTS</span></span>
          </a>

          <nav class="main-nav" aria-label="Primary Navigation">
            <a href="/shop.html" class="nav-link ${activePath === 'shop' ? 'active' : ''}">Shop All</a>
            <button type="button" id="rc-mega-trigger" class="nav-link" aria-expanded="false">Sports Categories ▾</button>
            <a href="/ai-finder.html" class="nav-link ${activePath === 'finder' ? 'active' : ''}">AI Product Finder</a>
            <a href="/about.html" class="nav-link ${activePath === 'about' ? 'active' : ''}">About Us</a>
            <a href="/contact.html" class="nav-link ${activePath === 'contact' ? 'active' : ''}">Contact</a>
          </nav>

          <div class="header-actions">
            <div class="search-wrap">
              <input id="rc-live-search" class="search-input" type="search" placeholder="Search sports gear, SKU..." autocomplete="off" aria-label="Search products" />
              <button id="rc-search-go" class="search-btn" type="button" aria-label="Submit search">🔍</button>
              <div id="rc-search-suggest" class="search-suggest"></div>
            </div>
            <a href="/wishlist.html" class="icon-btn hide-mobile" title="Wishlist">♡ <span class="hide-mobile">Wishlist</span></a>
            <a href="/account.html" class="icon-btn hide-mobile" id="rc-account-link">${user ? escapeHtml(user.fullName || 'Account') : 'Sign In'}</a>
            ${user?.isAdmin ? '<a href="/admin/dashboard.html" class="icon-btn hide-mobile">Admin</a>' : ''}
            <a href="/cart.html" class="icon-btn cart-btn">Cart (<span id="rc-cart-count" class="tabular-nums">0</span>)</a>
            <button id="rc-mobile-toggle" class="mobile-menu-toggle" type="button" aria-label="Toggle Menu">☰</button>
          </div>
        </div>

        <div id="rc-mega-menu" class="mega-menu">
          <div class="container">
            <div class="mega-grid">
              ${cats
                .filter((c) => !c.parentId)
                .slice(0, 12)
                .map(
                  (c) => `
                  <a href="/shop.html?category=${encodeURIComponent(c.slug)}" class="mega-cat-link">
                    <span class="mega-cat-title">${escapeHtml(c.name)}</span>
                    <span class="mega-cat-meta">${c.productCount || 0} products</span>
                  </a>
                `,
                )
                .join('')}
            </div>
          </div>
        </div>

        <div id="rc-mobile-drawer" class="mobile-drawer">
          <form id="rc-mobile-search-form" style="display:flex;gap:8px;margin-bottom:12px;">
            <input id="rc-mobile-search-input" class="form-control" type="search" placeholder="Search sports gear..." />
            <button type="submit" class="btn btn-dark btn-sm">Go</button>
          </form>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <a href="/shop.html" class="btn btn-outline" style="justify-content:flex-start;">Shop All Products</a>
            <a href="/ai-finder.html" class="btn btn-outline" style="justify-content:flex-start;">AI Product Finder</a>
            <a href="/track-order.html" class="btn btn-outline" style="justify-content:flex-start;">Track Order</a>
            <a href="/wishlist.html" class="btn btn-outline" style="justify-content:flex-start;">Wishlist</a>
            <a href="/account.html" class="btn btn-outline" style="justify-content:flex-start;">${user ? 'My Account' : 'Sign In / Register'}</a>
            <a href="/about.html" class="btn btn-outline" style="justify-content:flex-start;">About Us</a>
            <a href="/contact.html" class="btn btn-outline" style="justify-content:flex-start;">Contact Mumbai Team</a>
          </div>
        </div>
      </header>
    `;

    // Bind Mega Menu
    const megaTrigger = document.getElementById('rc-mega-trigger');
    const megaMenu = document.getElementById('rc-mega-menu');
    megaTrigger?.addEventListener('click', () => {
      const open = megaMenu.classList.toggle('open');
      megaTrigger.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => {
      if (megaMenu && !megaMenu.contains(e.target) && e.target !== megaTrigger) {
        megaMenu.classList.remove('open');
      }
    });

    // Mobile drawer
    document.getElementById('rc-mobile-toggle')?.addEventListener('click', () => {
      document.getElementById('rc-mobile-drawer')?.classList.toggle('open');
    });
    document.getElementById('rc-mobile-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = document.getElementById('rc-mobile-search-input').value.trim();
      window.location.href = `/shop.html?q=${encodeURIComponent(q)}`;
    });

    // Live Search Suggestions
    const searchInput = document.getElementById('rc-live-search');
    const suggestBox = document.getElementById('rc-search-suggest');
    let debounceTimer;
    searchInput?.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      const q = searchInput.value.trim();
      if (q.length < 2) {
        suggestBox.classList.remove('open');
        return;
      }
      debounceTimer = setTimeout(async () => {
        try {
          const resp = await fetch(`/api/products/suggest?q=${encodeURIComponent(q)}`);
          const data = await resp.json();
          if (!data.suggestions?.length) {
            suggestBox.innerHTML = `<div class="suggest-item">No matching products found. <a href="/ai-finder.html?q=${encodeURIComponent(q)}" style="color:var(--accent);font-weight:600;">Try AI Finder</a></div>`;
          } else {
            suggestBox.innerHTML = data.suggestions
              .map(
                (s) => `
                <a href="/product.html?slug=${encodeURIComponent(s.slug)}" class="suggest-item">
                  <div style="flex:1;">
                    <div style="font-weight:600;">${escapeHtml(s.name)}</div>
                    <div style="font-size:12px;color:var(--ink-muted);">${escapeHtml(s.sport)} · ${formatInr(s.discountPriceInr ?? s.priceInr)}</div>
                  </div>
                </a>
              `,
              )
              .join('');
          }
          suggestBox.classList.add('open');
        } catch {
          suggestBox.classList.remove('open');
        }
      }, 220);
    });

    document.getElementById('rc-search-go')?.addEventListener('click', () => {
      const q = searchInput.value.trim();
      window.location.href = `/shop.html?q=${encodeURIComponent(q)}`;
    });
    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        window.location.href = `/shop.html?q=${encodeURIComponent(searchInput.value.trim())}`;
      }
    });
    document.addEventListener('click', (e) => {
      if (suggestBox && !suggestBox.contains(e.target) && e.target !== searchInput) {
        suggestBox.classList.remove('open');
      }
    });
  }

  // Footer
  const footerHost = document.getElementById('rc-footer');
  if (footerHost) {
    footerHost.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div>
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;">
                <img src="${escapeHtml(logoSrc)}" alt="Redicon Concepts Logo" style="width:40px;height:40px;border-radius:50%;background:#ffffff;padding:2px;object-fit:contain;" />
                <h3 class="footer-heading" style="margin:0;">REDICON CONCEPTS</h3>
              </div>
              <p style="font-size:13.5px;line-height:1.65;margin:0 0 14px;">
                Sports equipment, training systems, and sports infrastructure supplied across India from Mumbai, Maharashtra.
              </p>
              <p style="font-size:13.5px;margin:0;">
                <strong>Landline:</strong> <a href="tel:02224101144">022 24101144</a><br/>
                <strong>Mobile / WhatsApp:</strong> <a href="tel:8424022111">8424022111</a><br/>
                <strong>Email:</strong> <a href="mailto:rediconconcepts@gmail.com">rediconconcepts@gmail.com</a>
              </p>
            </div>
            <div>
              <h4 class="footer-heading">Shop Equipment</h4>
              <ul class="footer-links">
                <li><a href="/shop.html">All Products</a></li>
                <li><a href="/ai-finder.html">AI Product Finder</a></li>
                <li><a href="/shop.html?bestseller=true">Best Sellers</a></li>
                <li><a href="/shop.html?newArrival=true">New Arrivals</a></li>
                <li><a href="/reviews.html">Customer Reviews</a></li>
              </ul>
            </div>
            <div>
              <h4 class="footer-heading">Support & Policies</h4>
              <ul class="footer-links">
                <li><a href="/track-order.html">Track Your Order</a></li>
                <li><a href="/faq.html">Frequently Asked Questions</a></li>
                <li><a href="/policies.html#shipping">Shipping Policy</a></li>
                <li><a href="/policies.html#returns">Return & Refund Policy</a></li>
                <li><a href="/policies.html#privacy">Privacy & Terms</a></li>
                <li><a href="/admin/dashboard.html">Admin Portal</a></li>
              </ul>
            </div>
            <div>
              <h4 class="footer-heading">Newsletter</h4>
              <p style="font-size:13px;margin:0 0 10px;">Receive product updates and institutional equipment catalogues.</p>
              <form id="rc-newsletter-form" style="display:flex;gap:8px;">
                <input id="rc-newsletter-email" class="form-control" type="email" required placeholder="you@academy.in" style="min-height:38px;" />
                <button type="submit" class="btn btn-primary btn-sm">Join</button>
              </form>
            </div>
          </div>
          <div class="footer-bottom">
            <span>© ${new Date().getFullYear()} Redicon Concepts, Mumbai, India. All rights reserved.</span>
            <span>Payments secured by Razorpay · INR (₹) Pricing</span>
          </div>
        </div>
      </footer>
    `;

    document.getElementById('rc-newsletter-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('rc-newsletter-email').value.trim();
      try {
        const resp = await apiFetch('/api/newsletter', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        showToast(resp.message);
        document.getElementById('rc-newsletter-email').value = '';
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  initFloatingSupportWidgets(contact);
  await updateHeaderCounts();
}

function initFloatingSupportWidgets(contact) {
  if (document.getElementById('rc-chatbot-launcher')) return;
  const waNum = (contact.whatsapp || '918424022111').replace(/\D/g, '');

  const waLink = document.createElement('a');
  waLink.className = 'whatsapp-float';
  waLink.href = `https://wa.me/${waNum}?text=${encodeURIComponent('Hello Redicon Concepts, I need assistance with sports equipment.')}`;
  waLink.target = '_blank';
  waLink.rel = 'noopener noreferrer';
  waLink.innerHTML = `💬 <span>WhatsApp Support</span>`;
  document.body.appendChild(waLink);

  const launcher = document.createElement('button');
  launcher.id = 'rc-chatbot-launcher';
  launcher.className = 'chatbot-launcher';
  launcher.type = 'button';
  launcher.textContent = 'May I Help You?';
  document.body.appendChild(launcher);

  const panel = document.createElement('div');
  panel.id = 'rc-chatbot-panel';
  panel.className = 'chatbot-panel';
  panel.innerHTML = `
    <div class="chatbot-head">
      <div>
        <div style="font-weight:700;font-size:14px;">Redicon Concepts Assistant</div>
        <div style="font-size:11.5px;color:#cbd5e1;">Mumbai · 022 24101144 / 8424022111</div>
      </div>
      <button type="button" id="rc-chatbot-close" style="background:none;border:none;color:#ffffff;font-size:18px;cursor:pointer;">✕</button>
    </div>
    <div id="rc-chatbot-messages" class="chatbot-messages">
      <div class="chat-msg bot">Hello! Welcome to Redicon Concepts. May I help you find the right sports equipment today?</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        <button type="button" class="btn btn-outline btn-sm rc-chat-quick" data-q="Shipping timelines">Shipping</button>
        <button type="button" class="btn btn-outline btn-sm rc-chat-quick" data-q="Payment methods">Payments</button>
        <button type="button" class="btn btn-outline btn-sm rc-chat-quick" data-q="Return policy">Returns</button>
        <button type="button" class="btn btn-outline btn-sm rc-chat-quick" data-q="Contact Mumbai team">Human Support</button>
      </div>
    </div>
    <form id="rc-chatbot-form" class="chatbot-input-row">
      <input id="rc-chatbot-input" class="form-control" type="text" placeholder="Ask about gear, shipping, returns..." style="min-height:38px;" />
      <button type="submit" class="btn btn-primary btn-sm">Send</button>
    </form>
  `;
  document.body.appendChild(panel);

  launcher.addEventListener('click', () => panel.classList.toggle('open'));
  document.getElementById('rc-chatbot-close').addEventListener('click', () => panel.classList.remove('open'));

  const msgsEl = document.getElementById('rc-chatbot-messages');
  async function sendChatQuery(text) {
    if (!text) return;
    const uDiv = document.createElement('div');
    uDiv.className = 'chat-msg user';
    uDiv.textContent = text;
    msgsEl.appendChild(uDiv);

    try {
      const data = await apiFetch('/api/chatbot/query', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      const bDiv = document.createElement('div');
      bDiv.className = 'chat-msg bot';
      let html = `<div>${escapeHtml(data.reply)}</div>`;
      if (data.products?.length) {
        html += data.products
          .map(
            (p) =>
              `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;"><a href="/product.html?slug=${encodeURIComponent(p.slug)}" style="font-weight:600;color:var(--accent);">${escapeHtml(p.name)}</a> · ${formatInr(p.priceInr)}</div>`,
          )
          .join('');
      }
      if (data.actions?.length) {
        html += `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">${data.actions
          .map(
            (a) =>
              `<a href="${escapeHtml(a.url)}" class="btn btn-outline btn-sm">${escapeHtml(a.label)}</a>`,
          )
          .join('')}</div>`;
      }
      bDiv.innerHTML = html;
      msgsEl.appendChild(bDiv);
    } catch {
      const errDiv = document.createElement('div');
      errDiv.className = 'chat-msg bot';
      errDiv.textContent = 'Assistant is momentarily busy. Please call 8424022111 or email rediconconcepts@gmail.com.';
      msgsEl.appendChild(errDiv);
    }
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  panel.querySelectorAll('.rc-chat-quick').forEach((btn) => {
    btn.addEventListener('click', () => sendChatQuery(btn.dataset.q));
  });

  document.getElementById('rc-chatbot-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('rc-chatbot-input');
    const txt = input.value.trim();
    input.value = '';
    sendChatQuery(txt);
  });
}
