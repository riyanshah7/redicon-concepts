import {
  apiFetch,
  clearAuthSession,
  escapeHtml,
  getAuthToken,
  getCachedUser,
  setAuthSession,
  showToast,
  signInWithGoogleFirebase,
} from './app.js';

export async function initAdminShell(activeTab) {
  const host = document.getElementById('admin-shell');
  const token = getAuthToken();
  const user = getCachedUser();

  if (!token || !user?.isAdmin) {
    renderAdminLoginGate(host);
    return false;
  }

  // Verify live RBAC check on server
  try {
    await apiFetch('/api/admin/overview');
  } catch (err) {
    renderAdminLoginGate(host, err.message);
    return false;
  }

  const navItems = [
    ['dashboard', 'Overview', '/admin/dashboard.html'],
    ['products', 'Products & Specs', '/admin/products.html'],
    ['categories', 'Categories', '/admin/categories.html'],
    ['orders', 'Orders & Tracking', '/admin/orders.html'],
    ['customers', 'Customers', '/admin/customers.html'],
    ['reviews', 'Review Moderation', '/admin/reviews.html'],
    ['settings', 'CMS & Policies', '/admin/settings.html'],
  ];

  const sidebar = document.getElementById('admin-sidebar');
  if (sidebar) {
    sidebar.innerHTML = `
      <div style="padding:8px 12px 18px;border-bottom:1px solid rgba(255,255,255,0.1);margin-bottom:8px;display:flex;align-items:center;gap:10px;">
        <img src="/assets/aistudio/images_1c7e6877.png" alt="Redicon Concepts Logo" style="width:36px;height:36px;border-radius:50%;background:#ffffff;padding:2px;object-fit:contain;flex-shrink:0;" />
        <div>
          <div style="font-family:var(--font-display);font-size:20px;font-weight:700;color:#ffffff;line-height:1.1;">REDICON ADMIN</div>
          <div style="font-size:11.5px;color:#94a3b8;">${escapeHtml(user.email)}</div>
        </div>
      </div>
      ${navItems
        .map(
          ([key, label, href]) =>
            `<a href="${href}" class="admin-nav-link ${activeTab === key ? 'active' : ''}">${label}</a>`,
        )
        .join('')}
      <div style="margin-top:auto;padding-top:20px;border-top:1px solid rgba(255,255,255,0.1);display:flex;flex-direction:column;gap:8px;">
        <a href="/" class="admin-nav-link">← View Storefront</a>
        <button id="admin-logout" type="button" class="btn btn-outline btn-sm" style="color:#ffffff;border-color:rgba(255,255,255,0.25);background:transparent;">Sign Out</button>
      </div>
    `;
    document.getElementById('admin-logout').addEventListener('click', () => {
      clearAuthSession();
      window.location.reload();
    });
  }
  return true;
}

function renderAdminLoginGate(host, errMessage = '') {
  host.style.display = 'block';
  host.innerHTML = `
    <div style="min-height:100vh;display:grid;place-items:center;background:var(--bg-subtle);padding:24px;">
      <div class="panel" style="max-width:440px;width:100%;padding:32px;">
        <div style="font-size:12px;font-weight:700;color:var(--accent);margin-bottom:6px;">RESTRICTED ADMIN PORTAL</div>
        <h1 style="font-family:var(--font-display);font-size:28px;margin:0 0 10px;">Redicon Concepts Admin Sign In</h1>
        <p style="font-size:13.5px;color:var(--ink-secondary);margin:0 0 18px;">
          Role-based administrator verification is required. Sign in with an authorized Redicon Concepts Google account.
        </p>
        ${errMessage ? `<div style="padding:10px;background:var(--accent-soft);color:var(--accent);font-size:13px;border-radius:4px;margin-bottom:14px;">${escapeHtml(errMessage)}</div>` : ''}
        <button id="admin-google-btn" type="button" class="btn btn-primary" style="width:100%;margin-bottom:14px;">Sign In with Google (Admin)</button>
        <form id="admin-email-form" style="padding-top:14px;border-top:1px solid var(--border-hairline);">
          <div class="form-group">
            <label class="form-label" for="adm-email">Admin Email</label>
            <input id="adm-email" class="form-control" type="email" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="adm-pass">Password</label>
            <input id="adm-pass" class="form-control" type="password" required />
          </div>
          <button type="submit" class="btn btn-dark" style="width:100%;">Sign In with Credentials</button>
        </form>
        <div style="margin-top:16px;text-align:center;">
          <a href="/" style="font-size:13px;color:var(--ink-muted);text-decoration:underline;">← Return to Storefront</a>
        </div>
      </div>
    </div>
  `;

  document.getElementById('admin-google-btn').addEventListener('click', async () => {
    try {
      const u = await signInWithGoogleFirebase();
      if (!u.isAdmin) {
        clearAuthSession();
        showToast('This Google account does not have administrator privileges.', true);
        return;
      }
      window.location.reload();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('admin-email-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const resp = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('adm-email').value.trim(),
          password: document.getElementById('adm-pass').value,
        }),
      });
      if (!resp.user?.isAdmin) {
        showToast('This account does not have administrator privileges.', true);
        return;
      }
      setAuthSession(resp.token, resp.user);
      window.location.reload();
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

export async function uploadImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch('/api/admin/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: reader.result }),
        });
        resolve(res.url);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}
