/**
 * Supabase Auth & Protected Routes Guard cho OPPO Store Dashboard.
 * - Quản lý duy nhất 1 Supabase client đã bật persistSession & autoRefreshToken.
 * - Xác thực phiên người dùng qua supabase.auth.getUser() (server-verified, không chỉ tin getSession()).
 * - Kiểm tra vai trò (admin / viewer) từ bảng public.store_members (RLS bảo vệ, không dùng user_metadata).
 * - Bảo vệ tuyến đường (#overview, #sales, #transactions, #promotions, #management) & thao tác ghi.
 */
(function () {
  const VALID_TABS = ['overview', 'sales', 'transactions', 'promotions', 'management'];

  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let client = null;
  let authSubscription = null;
  let listeners = new Set();
  let intendedRoute = 'overview';
  let activeRoute = 'overview';
  let authFormMode = 'signin'; // 'signin' | 'signup' | 'reset'
  let initialized = false;

  const state = {
    configured: false,
    loading: false,
    user: null,
    role: 'local', // 'local' | 'guest' | 'unassigned' | 'viewer' | 'admin'
    roleError: '',
    lastError: ''
  };

  function isSecretKey(key) {
    const trimmed = String(key || '').trim();
    if (!trimmed) return false;
    if (/^sb_secret_/i.test(trimmed)) return true;
    const parts = trimmed.split('.');
    if (parts.length === 3) {
      try {
        const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (payload && payload.role === 'service_role') return true;
      } catch (e) { /* ignore non-JWT keys */ }
    }
    return false;
  }

  function isConfigured() {
    const cfg = window.AppStore ? window.AppStore.getConfig() : {};
    const url = String(cfg.supabaseUrl || '').trim();
    const key = window.AppStore ? window.AppStore.getSupabaseKey(cfg) : '';
    return Boolean(url && key && !isSecretKey(key));
  }

  function requireAuthForAllRoutes() {
    const cfg = window.AppStore ? window.AppStore.getConfig() : {};
    return cfg.requireAuthForAllRoutes !== false;
  }

  function getClient() {
    return client;
  }

  function getState() {
    const configured = isConfigured();
    const isAuthenticated = Boolean(configured && state.user);
    const isAdmin = !configured || (isAuthenticated && state.role === 'admin');
    const isMember = !configured || (isAuthenticated && (state.role === 'admin' || state.role === 'viewer'));
    const canViewApp = !configured || !requireAuthForAllRoutes() || isMember;
    return {
      ...state,
      configured,
      isAuthenticated,
      isAdmin,
      isMember,
      canViewApp,
      activeRoute,
      intendedRoute
    };
  }

  function notify() {
    const snapshot = getState();
    listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch (err) {
        console.error('Auth listener error:', err);
      }
    });
  }

  function subscribe(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function parseHashRoute() {
    const raw = String(window.location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
    if (raw === 'login') return 'login';
    if (VALID_TABS.includes(raw)) return raw;
    return 'overview';
  }

  function canAccessRoute(tabId) {
    if (!isConfigured()) return true;
    if (tabId === 'login') return true;
    const s = getState();
    if (tabId === 'management') {
      return s.isAuthenticated && s.role === 'admin';
    }
    if (requireAuthForAllRoutes()) {
      return s.isAuthenticated && (s.role === 'admin' || s.role === 'viewer');
    }
    return true;
  }

  async function fetchMemberRole(user) {
    if (!client || !user) return { role: 'guest', error: '' };
    try {
      const { data, error } = await client
        .from('store_members')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error) {
        // Nếu bảng store_members chưa được tạo trên Supabase, thông báo rõ ràng
        const msg = String(error.message || '');
        if (error.code === '42P01' || /store_members/i.test(msg)) {
          return {
            role: 'unassigned',
            error: 'Chưa khởi tạo bảng public.store_members. Vui lòng chạy file supabase-setup.sql trong Supabase SQL Editor.'
          };
        }
        return { role: 'unassigned', error: msg };
      }

      if (data && (data.role === 'admin' || data.role === 'viewer')) {
        return { role: data.role, error: '' };
      }
      return { role: 'unassigned', error: '' };
    } catch (err) {
      return { role: 'unassigned', error: err.message || 'Không thể kiểm tra phân quyền.' };
    }
  }

  async function verifyUser() {
    if (!client) {
      state.configured = false;
      state.loading = false;
      state.user = null;
      state.role = 'local';
      state.roleError = '';
      updateAuthUI();
      enforceCurrentRoute();
      notify();
      return getState();
    }

    state.configured = true;
    state.loading = true;
    state.lastError = '';
    updateAuthUI();

    try {
      // Luôn xác thực token với máy chủ Auth bằng getUser(), không tin nguyên getSession()
      const { data, error } = await client.auth.getUser();
      if (error || !data?.user) {
        state.user = null;
        state.role = 'guest';
        state.roleError = '';
      } else {
        state.user = data.user;
        const member = await fetchMemberRole(data.user);
        state.role = member.role;
        state.roleError = member.error;
      }
    } catch (err) {
      console.error('Supabase verifyUser error:', err);
      state.user = null;
      state.role = 'guest';
      state.lastError = err.message || 'Không thể kết nối máy chủ xác thực Supabase.';
    } finally {
      state.loading = false;
    }

    updateAuthUI();
    enforceCurrentRoute();
    notify();
    return getState();
  }

  function applyTabVisuals(tabId) {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isActive = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', isActive);
      btn.classList.toggle('border-emerald-600', isActive);
      btn.classList.toggle('text-emerald-700', isActive);
      btn.classList.toggle('font-semibold', isActive);
      btn.classList.toggle('border-transparent', !isActive);
      btn.classList.toggle('text-slate-500', !isActive);
      btn.classList.toggle('font-medium', !isActive);
    });
    document.querySelectorAll('.tab-content').forEach((sec) => sec.classList.add('hidden'));
    document.getElementById(`tab-${tabId}`)?.classList.remove('hidden');
  }

  function buildGrantAdminSql(email) {
    const safeEmail = String(email || 'email-cua-ban@example.com').replace(/'/g, "''");
    return `INSERT INTO public.store_members (user_id, email, role)\nSELECT id, email, 'admin'\nFROM auth.users\nWHERE lower(email) = lower('${safeEmail}')\nON CONFLICT (user_id) DO UPDATE SET role = 'admin', email = EXCLUDED.email;`;
  }

  function renderAuthGate(requestedTab) {
    const gate = document.getElementById('authGateView');
    const shell = document.getElementById('dashboardMainShell');
    if (!gate) return;

    const s = getState();
    const cfg = window.AppStore ? window.AppStore.getConfig() : {};
    const hasLocalOverride = window.AppStore && window.AppStore.hasLocalSupabaseOverride();
    const fullScreenBlock = requestedTab === 'login' || (requireAuthForAllRoutes() && !s.isMember);

    if (shell) {
      shell.classList.add('hidden');
    }
    gate.classList.remove('hidden');

    if (s.loading) {
      gate.innerHTML = `
        <div class="max-w-md mx-auto my-8 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm text-center space-y-3">
          <div class="w-10 h-10 mx-auto rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center animate-pulse">
            <i data-lucide="shield-check" class="w-5 h-5"></i>
          </div>
          <h2 class="text-base font-bold text-slate-900">Đang xác thực phiên đăng nhập Supabase…</h2>
          <p class="text-xs text-slate-500">Hệ thống đang kiểm tra quyền truy cập của tài khoản trên máy chủ.</p>
        </div>`;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    // Trường hợp 1: Đã đăng nhập nhưng là Viewer cố vào tuyến Quản trị (#management)
    if (s.isAuthenticated && s.role === 'viewer' && requestedTab === 'management') {
      gate.innerHTML = `
        <div class="max-w-lg mx-auto my-6 bg-white rounded-2xl border border-amber-200 p-6 shadow-sm space-y-4">
          <div class="flex items-start gap-3">
            <div class="p-2.5 rounded-xl bg-amber-50 text-amber-700 shrink-0">
              <i data-lucide="shield-alert" class="w-5 h-5"></i>
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-900">Tuyến đường được bảo vệ — Chỉ dành cho Quản trị viên</h2>
              <p class="text-xs text-slate-600 mt-1">
                Tài khoản <b>${esc(s.user.email)}</b> hiện có quyền <b>Viewer (Chỉ xem)</b> nên không thể mở tab <b>Quản lý dữ liệu & Cài đặt</b> hoặc chỉnh sửa dữ liệu cửa hàng.
              </p>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="authGateGoOverview" class="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold">Quay về Tổng quan</button>
            <button type="button" id="authGateSignOutBtn" class="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Đăng nhập tài khoản Admin khác</button>
          </div>
        </div>`;
      document.getElementById('authGateGoOverview')?.addEventListener('click', () => navigateTo('overview'));
      document.getElementById('authGateSignOutBtn')?.addEventListener('click', () => signOut());
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    // Trường hợp 2: Đã đăng nhập Supabase Auth nhưng chưa được thêm vào bảng public.store_members
    if (s.isAuthenticated && s.role === 'unassigned') {
      const grantSql = buildGrantAdminSql(s.user.email);
      gate.innerHTML = `
        <div class="max-w-xl mx-auto my-6 bg-white rounded-2xl border border-amber-200 p-6 shadow-sm space-y-4">
          <div class="flex items-start gap-3">
            <div class="p-2.5 rounded-xl bg-amber-50 text-amber-700 shrink-0">
              <i data-lucide="user-check" class="w-5 h-5"></i>
            </div>
            <div class="min-w-0">
              <h2 class="text-base font-bold text-slate-900">Tài khoản đã đăng nhập — Chờ cấp quyền cửa hàng</h2>
              <p class="text-xs text-slate-600 mt-1">
                Xin chào <b>${esc(s.user.email)}</b> (UID: <code class="bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">${esc(s.user.id)}</code>).
                Tài khoản của bạn chưa có trong bảng phân quyền <code class="bg-slate-100 px-1 py-0.5 rounded">public.store_members</code>.
              </p>
              ${s.roleError ? `<p class="text-xs text-rose-600 mt-2 font-medium">${esc(s.roleError)}</p>` : ''}
            </div>
          </div>

          <div class="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] font-mono overflow-x-auto">
            <div class="flex items-center justify-between gap-2 mb-2 text-slate-400 font-sans text-[11px]">
              <span>Nếu bạn là chủ cửa hàng, chạy câu lệnh này trong Supabase SQL Editor:</span>
              <button type="button" id="authCopyGrantSqlBtn" class="rounded bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-semibold">Copy SQL</button>
            </div>
            <pre class="whitespace-pre-wrap">${esc(grantSql)}</pre>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="authRecheckRoleBtn" class="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold">Tôi đã cấp quyền — Kiểm tra lại</button>
            <button type="button" id="authGateSignOutBtn" class="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Đăng xuất</button>
            ${hasLocalOverride ? '<button type="button" id="authResetLocalSbBtn" class="rounded-lg border border-rose-200 text-rose-600 px-3 py-2 text-xs font-semibold hover:bg-rose-50">Xóa cấu hình Supabase cục bộ</button>' : ''}
          </div>
        </div>`;

      document.getElementById('authCopyGrantSqlBtn')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(grantSql)
          .then(() => window.showToast?.('Đã sao chép SQL cấp quyền Admin!'))
          .catch(() => window.prompt('Nhấn Ctrl+C để sao chép SQL:', grantSql));
      });
      document.getElementById('authRecheckRoleBtn')?.addEventListener('click', () => verifyUser());
      document.getElementById('authGateSignOutBtn')?.addEventListener('click', () => signOut());
      document.getElementById('authResetLocalSbBtn')?.addEventListener('click', resetLocalSupabaseAndReload);
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    // Trường hợp 3: Chưa đăng nhập -> Hiển thị form Đăng nhập / Đăng ký / Quên mật khẩu
    const modeTitle =
      authFormMode === 'signup'
        ? 'Đăng ký tài khoản nhân sự'
        : authFormMode === 'reset'
        ? 'Khôi phục mật khẩu'
        : 'Đăng nhập Dashboard Cửa Hàng';
    const submitLabel =
      authFormMode === 'signup'
        ? 'Tạo tài khoản'
        : authFormMode === 'reset'
        ? 'Gửi email đặt lại mật khẩu'
        : 'Đăng nhập';

    gate.innerHTML = `
      <div class="max-w-md mx-auto my-6 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4 animate-fade-in">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center shrink-0 shadow-sm">
            <i data-lucide="lock" class="w-5 h-5"></i>
          </div>
          <div>
            <h2 class="text-base font-extrabold text-slate-900">${modeTitle}</h2>
            <p class="text-xs text-slate-500">${esc(cfg.shopName || 'OPPO Store Dashboard')} • Bảo vệ bởi Supabase Auth</p>
          </div>
        </div>

        <div class="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button type="button" data-auth-mode="signin" class="flex-1 py-1.5 rounded-lg transition ${authFormMode === 'signin' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">Đăng nhập</button>
          <button type="button" data-auth-mode="signup" class="flex-1 py-1.5 rounded-lg transition ${authFormMode === 'signup' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">Đăng ký</button>
          <button type="button" data-auth-mode="reset" class="flex-1 py-1.5 rounded-lg transition ${authFormMode === 'reset' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">Quên MK</button>
        </div>

        <div id="authFormMessage" class="hidden rounded-xl px-3 py-2 text-xs font-medium"></div>

        <form id="supabaseAuthForm" class="space-y-3">
          <label class="block text-xs font-semibold text-slate-700">Email công việc
            <input id="authEmailInput" type="email" required autocomplete="email" placeholder="ten@gmail.com" class="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600" />
          </label>
          ${
            authFormMode !== 'reset'
              ? `<label class="block text-xs font-semibold text-slate-700">Mật khẩu
                  <input id="authPasswordInput" type="password" required minlength="6" autocomplete="${authFormMode === 'signup' ? 'new-password' : 'current-password'}" placeholder="Tối thiểu 6 ký tự" class="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600" />
                </label>`
              : ''
          }
          <button id="authSubmitBtn" type="submit" class="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 text-sm font-bold shadow-sm transition">
            ${submitLabel}
          </button>
        </form>

        <div class="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Tuyến được bảo vệ: <code>#${esc(intendedRoute)}</code></span>
          ${!fullScreenBlock ? '<button type="button" id="authGateCancelBtn" class="text-emerald-700 font-semibold hover:underline">Quay lại báo cáo</button>' : ''}
        </div>

        ${
          hasLocalOverride
            ? `<div class="pt-2 border-t border-slate-100 text-center">
                <button type="button" id="authResetLocalSbBtn" class="text-[11px] text-rose-600 hover:underline font-medium">
                  Cấu hình Supabase cục bộ bị sai? Xóa để về chế độ Offline
                </button>
              </div>`
            : ''
        }
      </div>`;

    gate.querySelectorAll('[data-auth-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        authFormMode = btn.getAttribute('data-auth-mode');
        renderAuthGate(requestedTab);
      });
    });

    document.getElementById('authGateCancelBtn')?.addEventListener('click', () => navigateTo('overview'));
    document.getElementById('authResetLocalSbBtn')?.addEventListener('click', resetLocalSupabaseAndReload);

    document.getElementById('supabaseAuthForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('authEmailInput')?.value.trim() || '';
      const password = document.getElementById('authPasswordInput')?.value || '';
      const msgEl = document.getElementById('authFormMessage');
      const submitBtn = document.getElementById('authSubmitBtn');
      if (!email) return;

      const setFormMsg = (text, kind = 'error') => {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className =
          'rounded-xl px-3 py-2 text-xs font-medium ' +
          (kind === 'success'
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            : 'bg-rose-50 text-rose-700 border border-rose-200');
        msgEl.classList.remove('hidden');
      };

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Đang xử lý…';
      }

      try {
        if (authFormMode === 'signin') {
          const res = await signInWithPassword(email, password);
          if (res.error) {
            setFormMsg(res.error);
          } else {
            window.showToast?.(`Đăng nhập thành công: ${email}`);
          }
        } else if (authFormMode === 'signup') {
          const res = await signUp(email, password);
          if (res.error) {
            setFormMsg(res.error);
          } else {
            setFormMsg(
              res.needsEmailConfirm
                ? 'Đăng ký thành công! Kiểm tra hộp thư để xác nhận email, sau đó nhờ Admin cấp quyền trong bảng store_members.'
                : 'Đăng ký thành công! Đang kiểm tra phân quyền tài khoản…',
              'success'
            );
          }
        } else {
          const res = await sendPasswordReset(email);
          if (res.error) {
            setFormMsg(res.error);
          } else {
            setFormMsg('Đã gửi liên kết đặt lại mật khẩu đến email của bạn.', 'success');
          }
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = submitLabel;
        }
      }
    });

    if (window.lucide) window.lucide.createIcons();
  }

  function resetLocalSupabaseAndReload() {
    if (!window.confirm('Xóa cấu hình Supabase lưu cục bộ trên trình duyệt này và chuyển về chế độ Offline (LocalStorage)?')) {
      return;
    }
    window.AppStore.clearLocalSupabaseOverride();
    reconnect().then(() => {
      if (window.StoreSync) window.StoreSync.reconnect();
      navigateTo('management');
      window.showToast?.('Đã chuyển về chế độ cục bộ (LocalStorage).');
    });
  }

  function hideAuthGate() {
    const gate = document.getElementById('authGateView');
    const shell = document.getElementById('dashboardMainShell');
    if (gate) {
      gate.classList.add('hidden');
      gate.innerHTML = '';
    }
    if (shell) shell.classList.remove('hidden');
  }

  function navigateTo(tabId, options = {}) {
    const target = tabId === 'login' ? 'login' : VALID_TABS.includes(tabId) ? tabId : 'overview';
    if (target !== 'login') {
      intendedRoute = target;
    }

    if (target === 'login') {
      if (!isConfigured()) {
        navigateTo('management', options);
        window.showToast?.('Hãy cấu hình Supabase URL & Publishable Key trước khi bật đăng nhập.', 'info');
        return false;
      }
      if (getState().isMember) {
        return navigateTo(intendedRoute || 'overview', options);
      }
      activeRoute = 'login';
      if (options.updateHash !== false && window.location.hash !== '#login') {
        window.history.replaceState(null, '', '#login');
      }
      renderAuthGate('login');
      return false;
    }

    if (!canAccessRoute(target)) {
      activeRoute = target;
      renderAuthGate(target);
      return false;
    }

    activeRoute = target;
    hideAuthGate();
    applyTabVisuals(target);
    if (options.updateHash !== false && window.location.hash !== `#${target}`) {
      window.history.replaceState(null, '', `#${target}`);
    }
    return true;
  }

  function enforceCurrentRoute() {
    const hashRoute = parseHashRoute();
    const target = hashRoute === 'login' ? (getState().isMember ? intendedRoute : 'login') : hashRoute;
    navigateTo(target, { updateHash: false });
  }

  function requireAdminAction(actionLabel = 'thao tác quản trị') {
    if (isConfigured()) {
      const s = getState();
      if (!s.isAuthenticated) {
        window.showToast?.(`Vui lòng đăng nhập tài khoản Admin để thực hiện: ${actionLabel}`, 'error');
        navigateTo('login');
        return false;
      }
      if (s.role !== 'admin') {
        window.showToast?.(`Tài khoản hiện tại (${s.role}) không có quyền Admin để thực hiện: ${actionLabel}`, 'error');
        return false;
      }
      return true;
    }
    if (window.AdminLock) {
      return window.AdminLock.ensureUnlocked(actionLabel);
    }
    return true;
  }

  async function signInWithPassword(email, password) {
    if (!client) return { error: 'Chưa cấu hình kết nối Supabase.' };
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    await verifyUser();
    if (window.StoreSync) await window.StoreSync.reconnect();
    return { error: null };
  }

  async function signUp(email, password) {
    if (!client) return { error: 'Chưa cấu hình kết nối Supabase.' };
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin + window.location.pathname }
    });
    if (error) return { error: error.message };
    const needsEmailConfirm = !data.session;
    if (data.session) {
      await verifyUser();
      if (window.StoreSync) await window.StoreSync.reconnect();
    }
    return { error: null, needsEmailConfirm };
  }

  async function sendPasswordReset(email) {
    if (!client) return { error: 'Chưa cấu hình kết nối Supabase.' };
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname
    });
    if (error) return { error: error.message };
    return { error: null };
  }

  async function signOut() {
    if (client) {
      await client.auth.signOut();
    }
    state.user = null;
    state.role = isConfigured() ? 'guest' : 'local';
    state.roleError = '';
    if (window.StoreSync) await window.StoreSync.reconnect();
    updateAuthUI();
    enforceCurrentRoute();
    notify();
    window.showToast?.('Đã đăng xuất khỏi tài khoản Supabase.');
  }

  function updateAuthUI() {
    const slot = document.getElementById('authAccountSlot');
    const pinBtn = document.getElementById('adminLockToggleBtn');
    const mgmtTab = document.querySelector('.tab-btn[data-tab="management"]');
    const s = getState();

    if (pinBtn) {
      // Khi đã bật Supabase Auth, ẩn nút khóa PIN cục bộ để tránh nhầm lẫn với Auth thực tế
      pinBtn.classList.toggle('hidden', s.configured);
    }

    if (mgmtTab) {
      const locked = s.configured && !s.isAdmin;
      let lockIcon = mgmtTab.querySelector('[data-route-lock]');
      if (locked && !lockIcon) {
        lockIcon = document.createElement('span');
        lockIcon.setAttribute('data-route-lock', '1');
        lockIcon.className = 'ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold';
        lockIcon.textContent = 'Admin';
        mgmtTab.appendChild(lockIcon);
      } else if (!locked && lockIcon) {
        lockIcon.remove();
      }
    }

    if (!slot) return;

    if (!s.configured) {
      slot.innerHTML = `
        <button id="headerConnectCloudBtn" type="button" title="Thiết lập Supabase Auth & Lưu trữ Cloud" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition">
          <i data-lucide="cloud-upload" class="w-3.5 h-3.5"></i>
          <span class="hidden sm:inline">Kết nối Cloud</span>
        </button>`;
      document.getElementById('headerConnectCloudBtn')?.addEventListener('click', () => {
        navigateTo('management');
        document.getElementById('supabaseSettingsAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    } else if (!s.isAuthenticated) {
      slot.innerHTML = `
        <button id="headerSignInBtn" type="button" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition">
          <i data-lucide="log-in" class="w-3.5 h-3.5"></i>
          <span>Đăng nhập</span>
        </button>`;
      document.getElementById('headerSignInBtn')?.addEventListener('click', () => navigateTo('login'));
    } else {
      const roleBadge =
        s.role === 'admin'
          ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">Admin</span>'
          : s.role === 'viewer'
          ? '<span class="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">Viewer</span>'
          : '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">Chờ quyền</span>';
      slot.innerHTML = `
        <div class="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs">
          <span class="max-w-[130px] truncate font-semibold text-slate-700" title="${esc(s.user.email)}">${esc(s.user.email)}</span>
          ${roleBadge}
          <button id="headerSignOutBtn" type="button" title="Đăng xuất" class="text-slate-400 hover:text-rose-600 transition">
            <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
          </button>
        </div>`;
      document.getElementById('headerSignOutBtn')?.addEventListener('click', () => signOut());
    }

    if (window.lucide) window.lucide.createIcons();
  }

  async function reconnect() {
    if (authSubscription) {
      try {
        authSubscription.unsubscribe();
      } catch (e) { /* ignore */ }
      authSubscription = null;
    }
    client = null;

    const cfg = window.AppStore ? window.AppStore.getConfig() : {};
    const url = String(cfg.supabaseUrl || '').trim();
    const key = window.AppStore ? window.AppStore.getSupabaseKey(cfg) : '';

    if (key && isSecretKey(key)) {
      state.configured = false;
      state.user = null;
      state.role = 'local';
      window.showToast?.(
        'Cảnh báo bảo mật: Không được dùng Secret / service_role key trên trình duyệt! Hãy đổi sang Publishable Key (sb_publishable_...).',
        'error'
      );
      updateAuthUI();
      enforceCurrentRoute();
      notify();
      return getState();
    }

    if (!url || !key || !window.supabase || !window.supabase.createClient) {
      state.configured = false;
      state.user = null;
      state.role = 'local';
      state.roleError = '';
      updateAuthUI();
      enforceCurrentRoute();
      notify();
      return getState();
    }

    try {
      client = window.supabase.createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });

      const { data } = client.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') {
          // Tránh gọi API trực tiếp đồng bộ trong callback onAuthStateChange
          setTimeout(async () => {
            await verifyUser();
            if (window.StoreSync) {
              await window.StoreSync.reconnect();
            }
          }, 0);
        }
      });
      authSubscription = data?.subscription || null;
      await verifyUser();
    } catch (err) {
      console.error('SupabaseAuth init error:', err);
      client = null;
      state.configured = false;
      state.user = null;
      state.role = 'local';
      updateAuthUI();
      enforceCurrentRoute();
      notify();
    }

    return getState();
  }

  function initRouter() {
    if (initialized) return;
    initialized = true;
    window.addEventListener('hashchange', () => {
      const target = parseHashRoute();
      if (target !== activeRoute) {
        navigateTo(target, { updateHash: false });
      }
    });
  }

  window.SupabaseAuth = {
    VALID_TABS,
    isSecretKey,
    isConfigured,
    getClient,
    getState,
    subscribe,
    canAccessRoute,
    navigateTo,
    enforceCurrentRoute,
    requireAdminAction,
    verifyUser,
    signInWithPassword,
    signUp,
    sendPasswordReset,
    signOut,
    reconnect,
    initRouter,
    updateAuthUI
  };
})();
