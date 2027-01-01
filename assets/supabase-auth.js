/**
 * Supabase Auth, Phân Quyền Đa Tài Khoản (admin / staff / viewer / pending) & Protected Routes.
 * - Xác thực phiên người dùng qua supabase.auth.getUser() (server-verified).
 * - Đọc vai trò & tên hiển thị từ public.store_members (RLS bảo vệ, không dùng user_metadata).
 * - Phân tách quyền ghi theo không gian dữ liệu để nhiều người dùng chung không bao giờ ghi đè nhau.
 */
(function () {
  const VALID_TABS = ['overview', 'sales', 'transactions', 'tech-kpi', 'promotions', 'management', 'guide', 'all-regions'];

  const ROLE_META = {
    admin: { label: 'Admin', desc: 'Toàn quyền cửa hàng, duyệt tài khoản & Target mọi người', badgeClass: 'bg-emerald-100 text-emerald-800' },
    staff: { label: 'Staff', desc: 'Không gian dữ liệu riêng & Target riêng, xem chỉ-đọc dữ liệu chung', badgeClass: 'bg-indigo-100 text-indigo-800' },
    viewer: { label: 'Viewer', desc: 'Chỉ xem dữ liệu chung & Target cá nhân (không được sửa)', badgeClass: 'bg-blue-100 text-blue-800' },
    pending: { label: 'Chờ duyệt', desc: 'Tài khoản mới đăng ký, chưa được cấp quyền xem dữ liệu', badgeClass: 'bg-amber-100 text-amber-800' }
  };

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
    role: 'local', // 'local' | 'guest' | 'pending' | 'unassigned' | 'viewer' | 'staff' | 'admin'
    displayName: '',
    members: [],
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
    const isStaff = isAuthenticated && state.role === 'staff';
    const isViewer = isAuthenticated && state.role === 'viewer';
    const canWritePersonal = !configured || (isAuthenticated && (state.role === 'admin' || state.role === 'staff'));
    const isMember = !configured || (isAuthenticated && (state.role === 'admin' || state.role === 'staff' || state.role === 'viewer'));
    const canViewApp = !configured || !requireAuthForAllRoutes() || isMember;
    return {
      ...state,
      configured,
      isAuthenticated,
      isAdmin,
      isStaff,
      isViewer,
      canWritePersonal,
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
    if (tabId === 'all-regions') {
      return s.isAuthenticated && s.isAdmin;
    }
    if (tabId === 'management') {
      // Admin & Staff đều mở được Tab 5 (Staff chỉ thấy Target riêng, Tồn kho riêng, Rule riêng & AI)
      return s.isAuthenticated && (s.role === 'admin' || s.role === 'staff');
    }
    if (requireAuthForAllRoutes()) {
      return s.isMember;
    }
    return true;
  }

  async function fetchMemberProfile(user) {
    if (!client || !user) return { role: 'guest', displayName: '', error: '' };
    try {
      let { data, error } = await client
        .from('store_members')
        .select('role,display_name')
        .eq('user_id', user.id)
        .maybeSingle();

      // Tương thích ngược nếu bảng store_members chưa có cột display_name
      if (error && (error.code === '42703' || error.code === 'PGRST204' || /display_name/i.test(String(error.message || '')))) {
        const retry = await client.from('store_members').select('role').eq('user_id', user.id).maybeSingle();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        const msg = String(error.message || '');
        if (error.code === '42P01' || /store_members/i.test(msg)) {
          return {
            role: 'unassigned',
            displayName: '',
            error: 'Chưa khởi tạo bảng public.store_members. Vui lòng chạy file supabase-setup.sql trong Supabase SQL Editor.'
          };
        }
        return { role: 'unassigned', displayName: '', error: msg };
      }

      if (data && ['admin', 'staff', 'viewer', 'pending'].includes(data.role)) {
        return {
          role: data.role,
          displayName: String(data.display_name || '').trim() || String(user.email || '').split('@')[0],
          error: ''
        };
      }
      return { role: 'pending', displayName: String(user.email || '').split('@')[0], error: '' };
    } catch (err) {
      return { role: 'unassigned', displayName: '', error: err.message || 'Không thể kiểm tra phân quyền.' };
    }
  }

  async function listMembers() {
    if (!client || !getState().isAdmin) {
      state.members = [];
      return [];
    }
    try {
      const { data, error } = await client
        .from('store_members')
        .select('user_id,email,display_name,role,created_at')
        .order('created_at', { ascending: true });
      if (error) {
        console.warn('Không tải được danh sách thành viên:', error.message);
        return state.members;
      }
      state.members = Array.isArray(data) ? data : [];
      return state.members;
    } catch (err) {
      console.warn('listMembers error:', err);
      return state.members;
    }
  }

  async function updateMember(userId, updates) {
    if (!client || !getState().isAdmin) {
      return { ok: false, error: 'Chỉ tài khoản Admin mới có quyền phân quyền thành viên.' };
    }
    if (userId === state.user?.id && updates.role && updates.role !== 'admin') {
      return { ok: false, error: 'Không thể tự hạ quyền Admin của chính mình để tránh mất quyền quản trị.' };
    }
    const payload = {};
    if (updates.role && ['admin', 'staff', 'viewer', 'pending'].includes(updates.role)) {
      payload.role = updates.role;
    }
    if (typeof updates.display_name === 'string') {
      payload.display_name = updates.display_name.trim().slice(0, 60);
    }
    const { error } = await client.from('store_members').update(payload).eq('user_id', userId);
    if (error) return { ok: false, error: error.message };
    await listMembers();
    notify();
    return { ok: true };
  }

  async function deleteMember(userId) {
    if (!client || !getState().isAdmin) {
      return { ok: false, error: 'Chỉ tài khoản Admin mới có quyền xóa tài khoản.' };
    }
    if (!userId) {
      return { ok: false, error: 'Thiếu mã tài khoản cần xóa.' };
    }
    if (userId === state.user?.id) {
      return { ok: false, error: 'Không thể tự xóa tài khoản Admin đang đăng nhập.' };
    }
    const target = (state.members || []).find((m) => m.user_id === userId);
    if (target && target.role === 'admin') {
      const adminCount = (state.members || []).filter((m) => m.role === 'admin').length;
      if (adminCount <= 1) {
        return { ok: false, error: 'Không thể xóa tài khoản Admin cuối cùng của cửa hàng.' };
      }
    }

    try {
      const { data, error } = await client.rpc('admin_delete_member', {
        target_user_id: userId
      });
      if (error) {
        const msg = String(error.message || '');
        const missingRpc =
          error.code === 'PGRST202' ||
          error.code === '42883' ||
          /admin_delete_member|schema cache|does not exist/i.test(msg);
        if (missingRpc) {
          return {
            ok: false,
            needsSqlSetup: true,
            error:
              'Cơ sở dữ liệu Supabase chưa cài đặt hàm xóa tài khoản (admin_delete_member). Hãy bấm "Copy SQL kích hoạt" và chạy trong Supabase SQL Editor.'
          };
        }
        return { ok: false, error: msg || 'Không thể xóa tài khoản.' };
      }

      state.members = (state.members || []).filter((m) => m.user_id !== userId);
      await listMembers();
      notify();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err?.message || 'Lỗi kết nối khi xóa tài khoản.' };
    }
  }

  async function verifyUser() {
    if (!client) {
      state.configured = false;
      state.loading = false;
      state.user = null;
      state.role = 'local';
      state.displayName = '';
      state.members = [];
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
      const { data, error } = await client.auth.getUser();
      if (error || !data?.user) {
        state.user = null;
        state.role = 'guest';
        state.displayName = '';
        state.members = [];
        state.roleError = '';
      } else {
        state.user = data.user;
        const profile = await fetchMemberProfile(data.user);
        state.role = profile.role;
        state.displayName = profile.displayName;
        state.roleError = profile.error;
        if (profile.role === 'admin') {
          await listMembers();
        } else {
          state.members = [];
        }
      }
    } catch (err) {
      console.error('Supabase verifyUser error:', err);
      state.user = null;
      state.role = 'guest';
      state.displayName = '';
      state.members = [];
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
    });
    document.querySelectorAll('[data-sidebar-tab]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-sidebar-tab') === tabId);
    });
    document.querySelectorAll('.tab-content').forEach((sec) => sec.classList.add('hidden'));
    document.getElementById(`tab-${tabId}`)?.classList.remove('hidden');
  }

  function buildGrantAdminSql(email) {
    const safeEmail = String(email || 'email-cua-ban@example.com').replace(/'/g, "''");
    return `INSERT INTO public.store_members (user_id, email, display_name, role)\nSELECT id, email, split_part(email, '@', 1), 'admin'\nFROM auth.users\nWHERE lower(email) = lower('${safeEmail}')\nON CONFLICT (user_id) DO UPDATE SET role = 'admin', email = EXCLUDED.email;`;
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
          <p class="text-xs text-slate-500">Hệ thống đang kiểm tra quyền truy cập và không gian dữ liệu của tài khoản.</p>
        </div>`;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    // Trường hợp 1: Viewer cố mở tuyến Quản lý dữ liệu (#management)
    if (s.isAuthenticated && s.role === 'viewer' && requestedTab === 'management') {
      gate.innerHTML = `
        <div class="max-w-lg mx-auto my-6 bg-white rounded-2xl border border-amber-200 p-6 shadow-sm space-y-4">
          <div class="flex items-start gap-3">
            <div class="p-2.5 rounded-xl bg-amber-50 text-amber-700 shrink-0">
              <i data-lucide="shield-alert" class="w-5 h-5"></i>
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-900">Tuyến đường được bảo vệ — Tài khoản chỉ có quyền Xem</h2>
              <p class="text-xs text-slate-600 mt-1">
                Tài khoản <b>${esc(s.user.email)}</b> đang ở quyền <b>Viewer (Chỉ xem)</b> nên không thể chỉnh sửa dữ liệu hay mở tab <b>Quản lý dữ liệu & Cài đặt</b>. Hãy liên hệ Quản trị viên để nâng lên quyền <b>Staff (Dữ liệu & Target riêng)</b> nếu cần tự quản lý số liệu.
              </p>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="authGateGoOverview" class="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold">Quay về Tổng quan</button>
            <button type="button" id="authGateSignOutBtn" class="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Đăng nhập tài khoản khác</button>
          </div>
        </div>`;
      document.getElementById('authGateGoOverview')?.addEventListener('click', () => navigateTo('overview'));
      document.getElementById('authGateSignOutBtn')?.addEventListener('click', () => signOut());
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    // Trường hợp 2: Tài khoản mới đăng ký (pending) hoặc chưa phân quyền (unassigned)
    if (s.isAuthenticated && (s.role === 'pending' || s.role === 'unassigned')) {
      const grantSql = buildGrantAdminSql(s.user.email);
      gate.innerHTML = `
        <div class="max-w-xl mx-auto my-6 bg-white rounded-2xl border border-amber-200 p-6 shadow-sm space-y-4">
          <div class="flex items-start gap-3">
            <div class="p-2.5 rounded-xl bg-amber-50 text-amber-700 shrink-0">
              <i data-lucide="clock" class="w-5 h-5"></i>
            </div>
            <div class="min-w-0">
              <h2 class="text-base font-bold text-slate-900">Tài khoản đã đăng ký — Đang chờ Quản trị viên duyệt quyền</h2>
              <p class="text-xs text-slate-600 mt-1">
                Xin chào <b>${esc(s.displayName || s.user.email)}</b> (<code>${esc(s.user.email)}</code>).
                Tài khoản của bạn đã xuất hiện trong bảng <b>Quản lý tài khoản</b> của Admin ở trạng thái <b>Chờ duyệt</b>. Hãy báo Quản trị viên cấp quyền <b>Staff (Dữ liệu & Target riêng)</b> hoặc <b>Viewer (Chỉ xem)</b>, sau đó bấm <b>Kiểm tra lại quyền</b>.
              </p>
              ${s.roleError ? `<p class="text-xs text-rose-600 mt-2 font-medium">${esc(s.roleError)}</p>` : ''}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="authRecheckRoleBtn" class="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold">Kiểm tra lại quyền</button>
            <button type="button" id="authGateSignOutBtn" class="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Đăng xuất</button>
            ${hasLocalOverride ? '<button type="button" id="authResetLocalSbBtn" class="rounded-lg border border-rose-200 text-rose-600 px-3 py-2 text-xs font-semibold hover:bg-rose-50">Về chế độ Offline</button>' : ''}
          </div>

          <details class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <summary class="cursor-pointer font-semibold text-slate-700">Dành cho chủ cửa hàng (cấp quyền Admin đầu tiên qua SQL)</summary>
            <div class="mt-2 rounded-lg bg-slate-900 text-slate-100 p-3 text-[11px] font-mono overflow-x-auto">
              <div class="flex items-center justify-between gap-2 mb-2 text-slate-400 font-sans">
                <span>Chạy trong Supabase SQL Editor:</span>
                <button type="button" id="authCopyGrantSqlBtn" class="rounded bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-semibold">Copy SQL</button>
              </div>
              <pre class="whitespace-pre-wrap">${esc(grantSql)}</pre>
            </div>
          </details>
        </div>`;

      document.getElementById('authCopyGrantSqlBtn')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(grantSql)
          .then(() => window.showToast?.('Đã sao chép SQL cấp quyền Admin!'))
          .catch(() => window.prompt('Nhấn Ctrl+C để sao chép SQL:', grantSql));
      });
      document.getElementById('authRecheckRoleBtn')?.addEventListener('click', async () => {
        await verifyUser();
        if (window.StoreSync) await window.StoreSync.reconnect();
      });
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
        ? 'Tạo tài khoản mới'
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
            <p class="text-xs text-slate-500">${esc(window.AppStore?.getActiveBranding?.().shopName || cfg.shopName || 'OPPO Store Dashboard')} • Phân quyền đa tài khoản</p>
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
          <span>Mỗi tài khoản có dữ liệu &amp; Target riêng (không ghi đè nhau)</span>
          ${!fullScreenBlock || !requireAuthForAllRoutes() ? '<button type="button" id="authGateCancelBtn" class="text-emerald-700 font-semibold hover:underline">Quay lại Xem Báo Cáo</button>' : ''}
        </div>

        ${
          hasLocalOverride
            ? `<div class="pt-2 border-t border-slate-100 text-center">
                <button type="button" id="authResetLocalSbBtn" class="text-[11px] text-rose-600 hover:underline font-medium">
                  Xóa cấu hình Supabase cục bộ để về chế độ Offline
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
          if (res.error) setFormMsg(res.error);
          else window.showToast?.(`Đăng nhập thành công: ${email}`);
        } else if (authFormMode === 'signup') {
          const res = await signUp(email, password);
          if (res.error) {
            setFormMsg(res.error);
          } else {
            setFormMsg(
              res.needsEmailConfirm
                ? 'Đăng ký thành công! Kiểm tra hộp thư để xác nhận email, sau đó báo Admin duyệt quyền trong bảng Quản lý tài khoản.'
                : 'Đăng ký thành công! Tài khoản đang chờ Admin duyệt quyền.',
              'success'
            );
          }
        } else {
          const res = await sendPasswordReset(email);
          if (res.error) setFormMsg(res.error);
          else setFormMsg('Đã gửi liên kết đặt lại mật khẩu đến email của bạn.', 'success');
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
    if (target !== 'login') intendedRoute = target;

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

  function requireWorkspaceWrite(actionLabel = 'chỉnh sửa dữ liệu') {
    if (!isConfigured()) {
      return window.AdminLock ? window.AdminLock.ensureUnlocked(actionLabel) : true;
    }
    const s = getState();
    if (!s.isAuthenticated) {
      window.showToast?.(`Vui lòng đăng nhập để thực hiện: ${actionLabel}`, 'error');
      navigateTo('login');
      return false;
    }
    if (!s.canWritePersonal) {
      window.showToast?.(`Tài khoản quyền ${s.role.toUpperCase()} chỉ được xem, không thể thực hiện: ${actionLabel}`, 'error');
      return false;
    }
    if (window.AppStore?.state?.workspaceReadOnly) {
      const hint =
        s.role === 'staff'
          ? 'Bạn đang xem Dữ liệu chung cửa hàng (chỉ đọc). Hãy chuyển sang "Không gian riêng của tôi" để tải file / chỉnh sửa mà không ghi đè người khác.'
          : 'Bạn đang giám sát không gian riêng của thành viên khác (chỉ đọc để chống ghi đè). Hãy chuyển về "Dữ liệu chung" hoặc "Không gian riêng của tôi".';
      window.showToast?.(hint, 'error');
      return false;
    }
    return true;
  }

  function requireSystemAdmin(actionLabel = 'thao tác quản trị hệ thống') {
    if (!isConfigured()) {
      return window.AdminLock ? window.AdminLock.ensureUnlocked(actionLabel) : true;
    }
    const s = getState();
    if (!s.isAuthenticated) {
      window.showToast?.(`Vui lòng đăng nhập tài khoản Admin để thực hiện: ${actionLabel}`, 'error');
      navigateTo('login');
      return false;
    }
    if (s.role !== 'admin') {
      window.showToast?.(`Chỉ tài khoản Admin mới có quyền: ${actionLabel}`, 'error');
      return false;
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
    state.displayName = '';
    state.members = [];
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
      pinBtn.classList.toggle('hidden', s.configured);
    }

    // Ẩn/hiện các khối chỉ dành riêng cho Admin và nút sửa/upload đối với khách chỉ xem
    document.querySelectorAll('.admin-only-panel').forEach((el) => {
      el.classList.toggle('hidden', s.configured && !s.isAdmin);
    });
    document.querySelectorAll('.write-action-control').forEach((el) => {
      el.classList.toggle('hidden', s.configured && !s.canWritePersonal);
    });
    const goCommBtn = document.getElementById('overviewGoCommissionRulesBtn');
    if (goCommBtn) {
      goCommBtn.classList.toggle('hidden', s.configured && !s.canWritePersonal);
    }

    if (mgmtTab) {
      const locked = s.configured && !s.canWritePersonal;
      let lockIcon = mgmtTab.querySelector('[data-route-lock]');
      if (locked && !lockIcon) {
        lockIcon = document.createElement('span');
        lockIcon.setAttribute('data-route-lock', '1');
        lockIcon.className = 'ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold';
        lockIcon.textContent = !s.isAuthenticated ? 'Admin' : 'Chỉ xem';
        mgmtTab.appendChild(lockIcon);
      } else if (locked && lockIcon) {
        lockIcon.textContent = !s.isAuthenticated ? 'Admin' : 'Chỉ xem';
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
        <div class="inline-flex items-center gap-1.5">
          <span class="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold">
            <i data-lucide="eye" class="w-3 h-3"></i> Chỉ xem
          </span>
          <button id="headerSignInBtn" type="button" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition">
            <i data-lucide="log-in" class="w-3.5 h-3.5"></i>
            <span>Đăng nhập</span>
          </button>
        </div>`;
      document.getElementById('headerSignInBtn')?.addEventListener('click', () => navigateTo('login'));
    } else {
      const meta = ROLE_META[s.role] || { label: 'Chờ quyền', badgeClass: 'bg-amber-100 text-amber-800' };
      const shownName = s.displayName || s.user.email;
      slot.innerHTML = `
        <div class="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs">
          <span class="max-w-[130px] truncate font-semibold text-slate-700" title="${esc(s.user.email)}">${esc(shownName)}</span>
          <span class="px-1.5 py-0.5 rounded ${meta.badgeClass} text-[10px] font-bold">${meta.label}</span>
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
      state.displayName = '';
      state.members = [];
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

      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
          const nextUid = session?.user?.id || null;
          const prevUid = state.user?.id || null;
          setTimeout(async () => {
            await verifyUser();
            if (window.StoreSync && (event === 'SIGNED_OUT' || nextUid !== prevUid)) {
              await window.StoreSync.reconnect();
            }
          }, 0);
        } else if (event === 'USER_UPDATED' && session?.user) {
          state.user = session.user;
          updateAuthUI();
          notify();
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

  async function updateRegionBranding(branding) {
    if (!client || !state.user || !branding) return { ok: false, skipped: true };
    try {
      const { data, error } = await client.auth.updateUser({
        data: { region_branding: branding }
      });
      if (error) return { ok: false, error: error.message };
      if (data?.user) {
        state.user = data.user;
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Không thể lưu tên khu vực lên hồ sơ tài khoản.' };
    }
  }

  window.SupabaseAuth = {
    VALID_TABS,
    ROLE_META,
    isSecretKey,
    isConfigured,
    getClient,
    getState,
    subscribe,
    canAccessRoute,
    navigateTo,
    enforceCurrentRoute,
    requireAdminAction: requireWorkspaceWrite,
    requireWorkspaceWrite,
    requireSystemAdmin,
    listMembers,
    updateMember,
    deleteMember,
    updateRegionBranding,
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
