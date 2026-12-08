/**
 * Đồng bộ dữ liệu Realtime qua Supabase (đơn hàng, Target tháng, Tồn kho, Rule.csv).
 * Sử dụng chung Supabase client đã xác thực từ window.SupabaseAuth.
 * - Chỉ ghi lên Supabase khi người dùng đã đăng nhập với quyền Admin (RLS bảo vệ ở Postgres).
 * - Hỗ trợ tự động tương thích ngược nếu bảng dashboard_state cũ chưa có cột inventory / rules.
 */
(function () {
  let channel = null;
  let saveTimer = null;
  let saving = false;
  let pending = false;
  let remoteReady = false;
  let supportsExtendedCols = true;

  function setStatus(message, kind = 'neutral') {
    const el = document.getElementById('syncStatusText');
    if (!el) return;
    el.textContent = message;
    el.className =
      'text-[10px] font-semibold mt-1 ' +
      (kind === 'good' ? 'text-emerald-700' : kind === 'bad' ? 'text-rose-600' : 'text-slate-500');
  }

  function isConfigured() {
    return Boolean(window.SupabaseAuth && window.SupabaseAuth.isConfigured());
  }

  function getClient() {
    return window.SupabaseAuth ? window.SupabaseAuth.getClient() : null;
  }

  function validRemoteData(data) {
    return Boolean(
      data &&
      Array.isArray(data.categories) &&
      Array.isArray(data.centerRecords) &&
      Array.isArray(data.gcsmRecords)
    );
  }

  function isMissingColumnError(error) {
    if (!error) return false;
    const msg = String(error.message || '') + ' ' + String(error.details || '');
    return error.code === '42703' || error.code === 'PGRST204' || /inventory|rules/i.test(msg);
  }

  function applyRemoteRow(row) {
    if (!row || !validRemoteData(row.data)) return false;

    window.AppStore.state.data = row.data;
    window.AppStore.state.storageSource = 'supabase';
    window.AppStore.saveJson(window.AppStore.KEYS.DATA, row.data);

    if (row.targets && typeof row.targets === 'object') {
      window.AppStore.saveJson(window.AppStore.KEYS.TARGETS, row.targets);
      window.AppStore.state.targets = row.targets;
    }

    if (row.inventory && Array.isArray(row.inventory.stock)) {
      window.AppStore.saveInventory(row.inventory, { sync: false });
    }

    if (Array.isArray(row.rules) && row.rules.length && window.RuleEngine) {
      window.RuleEngine.setRules(row.rules, false);
    }

    remoteReady = true;
    if (typeof window.renderDashboard === 'function') {
      window.renderDashboard();
    }

    const when = row.updated_at ? new Date(row.updated_at).toLocaleString('vi-VN') : '';
    const by = row.updated_by ? ` (${row.updated_by})` : '';
    setStatus('Supabase đã đồng bộ' + (when ? ' • ' + when : '') + by, 'good');
    return true;
  }

  async function selectSharedRow(client, table, rowId) {
    const fullCols = 'id,data,targets,inventory,rules,updated_at,updated_by,client_id';
    const baseCols = 'id,data,targets,updated_at,updated_by,client_id';

    let res = await client
      .from(table)
      .select(supportsExtendedCols ? fullCols : baseCols)
      .eq('id', rowId)
      .maybeSingle();

    if (res.error && supportsExtendedCols && isMissingColumnError(res.error)) {
      supportsExtendedCols = false;
      res = await client.from(table).select(baseCols).eq('id', rowId).maybeSingle();
    }
    return res;
  }

  async function loadSharedState(options = {}) {
    const client = getClient();
    if (!client) return { ok: false, message: 'Chưa cấu hình Supabase.' };

    const authState = window.SupabaseAuth.getState();
    if (!authState.canViewApp) {
      setStatus('Yêu cầu đăng nhập Supabase Auth', 'neutral');
      return { ok: false, message: 'Cần đăng nhập để đọc dữ liệu từ Supabase.' };
    }

    const cfg = window.AppStore.getConfig();
    const table = cfg.supabaseTable || 'dashboard_state';
    const rowId = cfg.supabaseRowId || 'main';
    setStatus('Đang tải từ Supabase…');

    const { data, error } = await selectSharedRow(client, table, rowId);

    if (error) {
      const hint =
        error.code === '42501'
          ? 'Bị chặn bởi RLS (kiểm tra quyền trong store_members)'
          : 'Lỗi đọc Supabase (kiểm tra bảng/RLS)';
      setStatus(hint, 'bad');
      console.error('Supabase read error:', error);
      if (options.verbose && window.showToast) {
        window.showToast(`Không tải được từ Supabase: ${error.message}`, 'error');
      }
      return { ok: false, message: error.message };
    }

    if (data) {
      applyRemoteRow(data);
      if (options.verbose && window.showToast) {
        window.showToast('Đã tải bản dữ liệu mới nhất từ Supabase Cloud.');
      }
      return { ok: true, hasData: true };
    }

    remoteReady = true;
    setStatus('Supabase sẵn sàng (chưa có bản ghi chung)', 'neutral');
    if (options.verbose && window.showToast) {
      window.showToast('Supabase đã kết nối nhưng chưa có dữ liệu trên Cloud. Bấm "Đẩy lên Cloud ngay" để lưu bản đầu tiên.', 'info');
    }
    return { ok: true, hasData: false };
  }

  function buildPayload(rowId) {
    const targets = window.AppStore.loadJson(window.AppStore.KEYS.TARGETS, {});
    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : {};
    const payload = {
      id: rowId,
      data: window.AppStore.state.data,
      targets,
      updated_at: new Date().toISOString(),
      updated_by: authState.user?.email || null,
      client_id: window.AppStore.getClientId()
    };
    if (supportsExtendedCols) {
      payload.inventory = window.AppStore.state.inventory || {};
      payload.rules = window.RuleEngine ? window.RuleEngine.getAllRules() : [];
    }
    return payload;
  }

  async function saveNow(force = false) {
    const client = getClient();
    if ((!pending && !force) || !client || !window.AppStore.state.data || saving) return false;

    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { isAdmin: false };
    if (!authState.isAdmin) {
      pending = false;
      if (force && window.showToast) {
        window.showToast('Chỉ tài khoản Admin mới có quyền ghi dữ liệu lên Supabase Cloud.', 'error');
      }
      return false;
    }

    pending = false;
    saving = true;
    setStatus('Đang đồng bộ lên Supabase…');

    const cfg = window.AppStore.getConfig();
    const table = cfg.supabaseTable || 'dashboard_state';
    const rowId = cfg.supabaseRowId || 'main';

    let payload = buildPayload(rowId);
    let { error } = await client.from(table).upsert(payload, { onConflict: 'id' });

    if (error && supportsExtendedCols && isMissingColumnError(error)) {
      supportsExtendedCols = false;
      payload = buildPayload(rowId);
      const retry = await client.from(table).upsert(payload, { onConflict: 'id' });
      error = retry.error;
      if (!error && window.showToast) {
        window.showToast('Đã đồng bộ đơn hàng & Target (chạy supabase-setup.sql để đồng bộ thêm Tồn kho & Rule.csv).', 'info');
      }
    }

    saving = false;

    if (error) {
      setStatus('Đồng bộ thất bại • kiểm tra RLS/Auth', 'bad');
      console.error('Supabase write error:', error);
      if (typeof window.showToast === 'function') {
        window.showToast('Không lưu được lên Supabase: ' + error.message, 'error');
      }
      return false;
    }

    remoteReady = true;
    window.AppStore.state.storageSource = 'supabase';
    setStatus('Đã lưu đồng bộ Supabase', 'good');
    if (force && window.showToast) {
      window.showToast('Đã đẩy toàn bộ dữ liệu hiện tại lên Supabase Cloud!');
    }
    if (pending) queueSave();
    return true;
  }

  function queueSave() {
    const client = getClient();
    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { isAdmin: false };
    if (!client || !remoteReady || !authState.isAdmin) return;
    pending = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow(false), 800);
  }

  async function pushNow() {
    if (!isConfigured()) {
      window.showToast?.('Chưa cấu hình Supabase URL & Publishable Key.', 'error');
      return false;
    }
    if (!window.SupabaseAuth.requireAdminAction('Đẩy dữ liệu lên Supabase Cloud')) {
      return false;
    }
    return saveNow(true);
  }

  async function pullNow() {
    if (!isConfigured()) {
      window.showToast?.('Chưa cấu hình Supabase URL & Publishable Key.', 'error');
      return { ok: false };
    }
    return loadSharedState({ verbose: true });
  }

  async function testConnection() {
    if (!isConfigured()) {
      return { ok: false, summary: 'Chưa điền Supabase Project URL và Publishable Key.' };
    }
    const client = getClient();
    if (!client) {
      return { ok: false, summary: 'Không khởi tạo được Supabase client.' };
    }
    const auth = await window.SupabaseAuth.verifyUser();
    if (!auth.isAuthenticated) {
      return {
        ok: false,
        summary: 'Kết nối Supabase thành công nhưng bạn chưa đăng nhập. Hãy bấm "Đăng nhập" để xác thực phiên.'
      };
    }
    if (auth.role === 'unassigned') {
      return {
        ok: false,
        summary: `Đã đăng nhập (${auth.user.email}) nhưng chưa có quyền trong bảng public.store_members.`
      };
    }
    const cfg = window.AppStore.getConfig();
    const { data, error } = await selectSharedRow(client, cfg.supabaseTable || 'dashboard_state', cfg.supabaseRowId || 'main');
    if (error) {
      return { ok: false, summary: `Lỗi truy vấn bảng ${cfg.supabaseTable || 'dashboard_state'}: ${error.message}` };
    }
    return {
      ok: true,
      summary: `Kết nối ổn định • Tài khoản: ${auth.user.email} (${auth.role.toUpperCase()}) • ${
        data ? 'Đã có dữ liệu Cloud' : 'Bảng sẵn sàng (chưa có bản ghi)'
      }${supportsExtendedCols ? ' • Hỗ trợ đồng bộ đủ 4 nhóm dữ liệu.' : ' • Chế độ cơ bản (chạy supabase-setup.sql để thêm Tồn kho & Rule).'}`
    };
  }

  function subscribe() {
    const client = getClient();
    if (!client) return;
    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { canViewApp: false };
    if (!authState.canViewApp) return;

    const cfg = window.AppStore.getConfig();
    const table = cfg.supabaseTable || 'dashboard_state';
    const rowId = cfg.supabaseRowId || 'main';
    const myId = window.AppStore.getClientId();

    if (channel) {
      try {
        client.removeChannel(channel);
      } catch (e) { /* ignore */ }
      channel = null;
    }

    channel = client
      .channel(`store-sync-${rowId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `id=eq.${rowId}` },
        (payload) => {
          const row = payload.new;
          if (!row || row.client_id === myId || pending || saving) return;
          applyRemoteRow(row);
        }
      )
      .subscribe();
  }

  async function reconnect() {
    remoteReady = false;
    supportsExtendedCols = true;

    const client = getClient();
    if (channel && client) {
      try {
        client.removeChannel(channel);
      } catch (e) { /* ignore */ }
      channel = null;
    }

    if (!isConfigured()) {
      setStatus('Chế độ cục bộ (LocalStorage)', 'neutral');
      return;
    }

    if (!client) {
      setStatus('Chưa khởi tạo kết nối Supabase', 'bad');
      return;
    }

    const authState = window.SupabaseAuth.getState();
    if (!authState.canViewApp) {
      setStatus('Đang khóa — cần đăng nhập Supabase Auth', 'neutral');
      return;
    }

    await loadSharedState();
    subscribe();
  }

  function getSetupSql() {
    return `-- Chạy trong Supabase Dashboard -> SQL Editor -> New query
CREATE TABLE IF NOT EXISTS public.store_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS store_members_role_idx ON public.store_members (role);
ALTER TABLE public.store_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.store_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.store_members TO authenticated;
DROP POLICY IF EXISTS "store_members_read_own" ON public.store_members;
CREATE POLICY "store_members_read_own" ON public.store_members FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

CREATE TABLE IF NOT EXISTS public.dashboard_state (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  targets jsonb NOT NULL DEFAULT '{}'::jsonb,
  inventory jsonb NOT NULL DEFAULT '{}'::jsonb,
  rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  client_id text
);
ALTER TABLE public.dashboard_state ADD COLUMN IF NOT EXISTS inventory jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.dashboard_state ADD COLUMN IF NOT EXISTS rules jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.dashboard_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dashboard_state_public_read" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_public_insert" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_public_update" ON public.dashboard_state;
REVOKE ALL ON TABLE public.dashboard_state FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.dashboard_state TO authenticated;
DROP POLICY IF EXISTS "dashboard_state_member_select" ON public.dashboard_state;
CREATE POLICY "dashboard_state_member_select" ON public.dashboard_state FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.store_members m WHERE m.user_id = (SELECT auth.uid()) AND m.role IN ('admin', 'viewer')));
DROP POLICY IF EXISTS "dashboard_state_admin_insert" ON public.dashboard_state;
CREATE POLICY "dashboard_state_admin_insert" ON public.dashboard_state FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.store_members m WHERE m.user_id = (SELECT auth.uid()) AND m.role = 'admin'));
DROP POLICY IF EXISTS "dashboard_state_admin_update" ON public.dashboard_state;
CREATE POLICY "dashboard_state_admin_update" ON public.dashboard_state FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.store_members m WHERE m.user_id = (SELECT auth.uid()) AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.store_members m WHERE m.user_id = (SELECT auth.uid()) AND m.role = 'admin'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'dashboard_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.dashboard_state;
  END IF;
END $$;`;
  }

  window.StoreSync = {
    reconnect,
    queueSave,
    pushNow,
    pullNow,
    testConnection,
    getSetupSql,
    isConfigured,
    isReady: () => remoteReady
  };
})();
