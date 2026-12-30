/**
 * Đồng bộ dữ liệu đa không gian (Shared / Personal) & Target riêng qua Supabase Realtime.
 * - Tách biệt dữ liệu theo từng tài khoản: mỗi tài khoản Staff có dòng riêng id='user:<uid>', owner_id=<uid>.
 * - Kiểm tra phiên bản (Optimistic Concurrency via cột `version`) để KHÔNG BAO GIỜ ghi đè âm thầm khi nhiều thiết bị mở cùng lúc.
 * - Quản lý Target tháng riêng theo từng tài khoản trong bảng `public.user_targets`.
 */
(function () {
  let channel = null;
  let saveTimer = null;
  let saving = false;
  let pending = false;
  let remoteReady = false;
  let lastKnownVersion = null;
  let conflictInfo = null;
  let supportsV2Schema = true;
  let reconnectPromise = null;
  let publicRegions = [];
  let publicLiveMode = false;
  let activePublicRegionId = (() => {
    try {
      const p = new URLSearchParams(window.location.search || '');
      return String(p.get('region') || 'main').trim() || 'main';
    } catch (e) {
      return 'main';
    }
  })();

  function updatePublicRegionBarUI(mode = 'live', version = null) {
    const bar = document.getElementById('publicRegionBar');
    const sel = document.getElementById('publicRegionSelect');
    const badge = document.getElementById('publicRegionLiveBadge');
    const auth = window.SupabaseAuth?.getState ? window.SupabaseAuth.getState() : { configured: false };
    if (!bar) return;

    if (!auth.configured || auth.isAuthenticated) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    if (sel) {
      const nonMain = publicRegions.filter((r) => r.id !== 'main');
      const list = nonMain.length
        ? nonMain
        : publicRegions.length
        ? publicRegions
        : [{ id: 'main', region_name: 'Bạc Liêu', shop_name: 'OPPO Experience & Service Store Bạc Liêu' }];
      if (activePublicRegionId === 'main' && nonMain.length) {
        activePublicRegionId = nonMain[0].id;
      }
      sel.innerHTML = '';
      list.forEach((r) => {
        const opt = document.createElement('option');
        opt.value = r.id;
        const label =
          r.id === 'main'
            ? `OPPO ${r.region_name || 'Bạc Liêu'} (Cửa hàng chính)`
            : r.region_name
            ? `OPPO ${r.region_name}`
            : r.shop_name || r.id;
        opt.textContent = label;
        sel.appendChild(opt);
      });
      if (list.some((r) => r.id === activePublicRegionId)) {
        sel.value = activePublicRegionId;
      } else {
        activePublicRegionId = list[0].id;
        sel.value = activePublicRegionId;
      }
    }
    if (badge) {
      if (mode === 'live') {
        badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800';
        badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span><span>Trực tiếp${version ? ` • v${version}` : ''}</span>`;
      } else {
        badge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800';
        badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-blue-500"></span><span>Bản chụp dự phòng</span>`;
      }
    }
  }

  async function loadPublicRegions() {
    const client = getClient();
    if (!client) return [];
    try {
      const { data, error } = await client.rpc('list_public_regions');
      if (!error && Array.isArray(data) && data.length) {
        publicRegions = data;
        return publicRegions;
      }
    } catch (e) { /* ignore if RPC not installed yet */ }
    return publicRegions;
  }

  async function loadPublicRegionState(regionId, options = {}) {
    const client = getClient();
    if (!client) return { ok: false, message: 'Chưa cấu hình Supabase.' };
    const targetId = String(regionId || activePublicRegionId || 'main').trim() || 'main';
    activePublicRegionId = targetId;

    setStatus('Đang tải số liệu trực tiếp theo khu vực…');
    try {
      const { data, error } = await client.rpc('get_public_region_state', { target_id: targetId });
      if (!error && data && validRemoteData(data.data)) {
        publicLiveMode = true;
        window.AppStore.state.workspaceId = targetId;
        window.AppStore.state.workspaceScope = data.scope === 'personal' ? 'personal' : 'shared';
        window.AppStore.state.workspaceOwnerId = null;
        window.AppStore.state.workspaceReadOnly = true;
        const regObj = publicRegions.find((r) => r.id === targetId);
        window.AppStore.state.workspaceLabel = regObj ? `OPPO ${regObj.region_name}` : 'Dữ liệu công khai (Chỉ xem)';

        applyRemoteRow(data);
        const when = data.updated_at ? new Date(data.updated_at).toLocaleString('vi-VN') : '';
        const ver = lastKnownVersion ? ` • v${lastKnownVersion}` : '';
        setStatus(`Trực tiếp theo khu vực${ver}${when ? ' • ' + when : ''} (Chỉ xem)`, 'good');
        updatePublicRegionBarUI('live', lastKnownVersion);
        try {
          const url = new URL(window.location.href);
          if (targetId === 'main') url.searchParams.delete('region');
          else url.searchParams.set('region', targetId);
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        } catch (e) { /* ignore */ }
        if (options.verbose && window.showToast) {
          window.showToast(`Đã cập nhật số liệu trực tiếp (${window.AppStore.state.workspaceLabel}).`);
        }
        return { ok: true, hasData: true, source: 'public-rpc' };
      }
    } catch (e) { /* fallback below */ }

    publicLiveMode = false;
    return { ok: false, source: 'rpc-unavailable' };
  }

  async function selectPublicRegion(regionId) {
    const targetId = String(regionId || 'main').trim() || 'main';
    activePublicRegionId = targetId;
    const res = await loadPublicRegionState(targetId, { verbose: true });
    if (!res.ok && window.showToast) {
      window.showToast('Khu vực này chưa có dữ liệu hoặc chưa kích hoạt SQL xem trực tiếp theo khu vực.', 'info');
    }
    return res;
  }

  async function refreshPublicRegion(verbose = true) {
    await loadPublicRegions();
    const res = await loadPublicRegionState(activePublicRegionId, { verbose });
    if (!res.ok) {
      updatePublicRegionBarUI('snapshot', window.PUBLIC_SHOP_SNAPSHOT?.cloudVersion || null);
    }
    return res;
  }

  function setStatus(message, kind = 'neutral') {
    const el = document.getElementById('syncStatusText');
    if (!el) return;
    el.textContent = message;
    el.className =
      'text-[11px] font-semibold ' +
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

  function isMissingV2ColumnError(error) {
    if (!error) return false;
    const msg = String(error.message || '') + ' ' + String(error.details || '');
    return error.code === '42703' || error.code === 'PGRST204' || /version|scope|owner_id|inventory|rules/i.test(msg);
  }

  function renderConflictBanner() {
    const el = document.getElementById('syncConflictBanner');
    if (!el) return;
    if (!conflictInfo) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    const by = conflictInfo.by ? ` bởi ${conflictInfo.by}` : '';
    const when = conflictInfo.at ? ` lúc ${new Date(conflictInfo.at).toLocaleString('vi-VN')}` : '';
    el.className =
      'rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm';
    el.innerHTML = `
      <div class="flex items-start gap-2">
        <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-600 shrink-0 mt-0.5"></i>
        <div>
          <div class="font-bold">Phát hiện xung đột đồng bộ — Đã tự động chặn ghi đè!</div>
          <div class="text-[11px] text-amber-900 mt-0.5">Không gian dữ liệu này vừa có phiên bản mới hơn (v${conflictInfo.serverVersion || '?'}${by}${when}). Hãy chọn giữ bản trên Cloud hoặc xác nhận ghi đè bằng bản trên máy bạn.</div>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 shrink-0">
        <button id="conflictPullBtn" type="button" class="rounded-lg bg-white border border-amber-300 hover:bg-amber-100 px-3 py-1.5 font-semibold text-amber-950">Tải bản mới nhất</button>
        <button id="conflictForcePushBtn" type="button" class="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 font-semibold">Ghi đè bằng bản của tôi</button>
      </div>`;
    el.classList.remove('hidden');
    document.getElementById('conflictPullBtn')?.addEventListener('click', async () => {
      conflictInfo = null;
      renderConflictBanner();
      await pullNow();
    });
    document.getElementById('conflictForcePushBtn')?.addEventListener('click', async () => {
      if (!window.confirm('Bạn chắc chắn muốn ghi đè dữ liệu Cloud bằng bản trên máy bạn hiện tại?')) return;
      conflictInfo = null;
      renderConflictBanner();
      await saveNow(true, true);
    });
    if (window.lucide) window.lucide.createIcons();
  }

  function applyRemoteRow(row) {
    if (!row || !validRemoteData(row.data)) return false;

    lastKnownVersion = row.version != null ? Number(row.version) : 1;
    conflictInfo = null;
    renderConflictBanner();

    window.AppStore.state.data = row.data;
    window.AppStore.state.storageSource = 'supabase';
    window.AppStore.saveJson(window.AppStore.scopedKey(window.AppStore.KEYS.DATA), row.data);
    if (row.data.meta && row.data.meta.customBranding && row.data.meta.shopName) {
      window.AppStore.saveJson(window.AppStore.scopedKey(window.AppStore.KEYS.BRANDING), {
        regionName: row.data.meta.regionName || window.AppStore.extractRegionName(row.data.meta.shopName),
        shopName: row.data.meta.shopName,
        subtitle: row.data.meta.subtitle || '',
        brandCode: row.data.meta.brandCode || '',
        customBranding: true
      });
    }

    if (row.targets && typeof row.targets === 'object') {
      window.AppStore.saveJson(window.AppStore.scopedKey(window.AppStore.KEYS.TARGETS), row.targets);
      window.AppStore.state.targets = row.targets;
    }

    if (row.inventory && Array.isArray(row.inventory.stock)) {
      window.AppStore.saveInventory(row.inventory, { sync: false });
    }

    if (Array.isArray(row.rules) && row.rules.length && window.RuleEngine) {
      window.RuleEngine.setRules(row.rules, false);
    }

    let migratedRules = false;
    if (window.RuleEngine && typeof window.RuleEngine.applyPendingRuleMigrations === 'function') {
      migratedRules = window.RuleEngine.applyPendingRuleMigrations(window.AppStore.state.data, false);
    }

    let updatedRuleRows = 0;
    if (window.RuleEngine && typeof window.RuleEngine.applyRulesToData === 'function') {
      updatedRuleRows = window.RuleEngine.applyRulesToData(window.AppStore.state.data, false);
    }
    if ((migratedRules || updatedRuleRows > 0) && window.AppStore) {
      window.AppStore.saveJson(window.AppStore.scopedKey(window.AppStore.KEYS.DATA), window.AppStore.state.data);
    }

    remoteReady = true;
    if (typeof window.renderDashboard === 'function') {
      window.renderDashboard();
    }
    if ((migratedRules || updatedRuleRows > 0) && !window.AppStore.state.workspaceReadOnly) {
      queueSave();
    }

    const when = row.updated_at ? new Date(row.updated_at).toLocaleString('vi-VN') : '';
    const ver = lastKnownVersion ? ` • v${lastKnownVersion}` : '';
    const ro = window.AppStore.state.workspaceReadOnly ? ' (Chỉ đọc)' : '';
    setStatus(`Cloud đã đồng bộ${ver}${ro}${when ? ' • ' + when : ''}`, 'good');
    return true;
  }

  async function selectWorkspaceRow(client, table, wsId) {
    const v2Cols = 'id,scope,owner_id,version,data,targets,inventory,rules,updated_at,updated_by,client_id';
    const baseCols = 'id,data,targets,updated_at,updated_by,client_id';

    let res = await client
      .from(table)
      .select(supportsV2Schema ? v2Cols : baseCols)
      .eq('id', wsId)
      .maybeSingle();

    if (res.error && supportsV2Schema && isMissingV2ColumnError(res.error)) {
      supportsV2Schema = false;
      res = await client.from(table).select(baseCols).eq('id', wsId).maybeSingle();
    }
    return res;
  }

  async function loadUserTargets(userId) {
    const client = getClient();
    if (!client || !userId) return {};
    try {
      const { data, error } = await client
        .from('user_targets')
        .select('month_key,targets,updated_at,updated_by')
        .eq('user_id', userId);
      if (error) {
        if (error.code !== '42P01') {
          console.warn('loadUserTargets warning:', error.message);
        }
        return {};
      }
      const map = {};
      (data || []).forEach((row) => {
        if (row.month_key && row.targets && typeof row.targets === 'object') {
          map[row.month_key] = row.targets;
        }
      });
      return map;
    } catch (err) {
      console.warn('loadUserTargets exception:', err);
      return {};
    }
  }

  async function saveUserTarget(userId, monthKey, values) {
    const client = getClient();
    if (!client || !userId || !monthKey) {
      return { ok: false, error: 'Chưa kết nối Supabase hoặc thiếu thông tin tài khoản.' };
    }
    const auth = window.SupabaseAuth.getState();
    const { error } = await client.from('user_targets').upsert(
      {
        user_id: userId,
        month_key: monthKey,
        targets: values,
        updated_at: new Date().toISOString(),
        updated_by: auth.user?.email || null
      },
      { onConflict: 'user_id,month_key' }
    );
    if (error) return { ok: false, error: error.message };
    window.AppStore.saveMonthTargets(monthKey, values, { targetUserId: userId, sync: false });
    return { ok: true };
  }

  async function deleteUserTarget(userId, monthKey) {
    const client = getClient();
    if (!client || !userId || !monthKey) {
      return { ok: false, error: 'Chưa kết nối Supabase.' };
    }
    const { error } = await client.from('user_targets').delete().eq('user_id', userId).eq('month_key', monthKey);
    if (error) return { ok: false, error: error.message };
    window.AppStore.resetMonthTargets(monthKey, { targetUserId: userId, sync: false });
    return { ok: true };
  }

  async function loadAllMemberTargets(monthKey) {
    const client = getClient();
    if (!client || !window.SupabaseAuth?.getState().isAdmin || !monthKey) return {};
    try {
      const { data, error } = await client
        .from('user_targets')
        .select('user_id,targets,updated_at,updated_by')
        .eq('month_key', monthKey);
      if (error) return {};
      const byUser = {};
      (data || []).forEach((r) => {
        byUser[r.user_id] = r.targets || {};
      });
      return byUser;
    } catch (e) {
      return {};
    }
  }

  async function loadSharedState(options = {}) {
    const client = getClient();
    if (!client) return { ok: false, message: 'Chưa cấu hình Supabase.' };

    const authState = window.SupabaseAuth.getState();
    if (!authState.canViewApp) {
      setStatus('Đang khóa — cần đăng nhập Supabase Auth', 'neutral');
      return { ok: false, message: 'Cần đăng nhập để đọc dữ liệu từ Supabase.' };
    }

    const cfg = window.AppStore.getConfig();
    const table = cfg.supabaseTable || 'dashboard_state';
    const wsId = window.AppStore.state.workspaceId || 'main';

    // Chế độ khách xem công khai (chưa đăng nhập): ưu tiên đọc trực tiếp qua RPC theo khu vực
    if (!authState.isAuthenticated) {
      await loadPublicRegions();
      const pubRes = await loadPublicRegionState(activePublicRegionId, options);
      if (pubRes.ok) {
        return pubRes;
      }
    }

    setStatus(`Đang tải ${window.AppStore.state.workspaceLabel}…`);

    // Tải song song dữ liệu workspace và Target riêng của tài khoản đang xem
    const targetOwnerUid =
      window.AppStore.state.workspaceScope === 'personal' && window.AppStore.state.workspaceOwnerId
        ? window.AppStore.state.workspaceOwnerId
        : authState.user?.id || null;

    const [wsRes, personalMap] = await Promise.all([
      selectWorkspaceRow(client, table, wsId),
      targetOwnerUid ? loadUserTargets(targetOwnerUid) : Promise.resolve({})
    ]);

    if (targetOwnerUid) {
      const preferredTargetMode =
        window.AppStore.state.workspaceScope === 'personal'
          ? 'personal'
          : authState.role === 'staff'
          ? 'personal'
          : window.AppStore.state.targetMode;
      window.AppStore.setPersonalTargets(targetOwnerUid, personalMap, { targetMode: preferredTargetMode });
    }

    const { data, error } = wsRes;
    if (error) {
      const isRlsDenied = error.code === '42501' || /permission denied|row-level security/i.test(String(error.message || ''));
      let hasSnap = false;
      let snapUpdated = false;
      if (!authState.isAuthenticated && isRlsDenied) {
        const prevSnapRef = window.PUBLIC_SHOP_SNAPSHOT;
        if (typeof window.AppStore.loadPublicSnapshotFallback === 'function') {
          hasSnap = await window.AppStore.loadPublicSnapshotFallback();
          snapUpdated = prevSnapRef !== window.PUBLIC_SHOP_SNAPSHOT;
        } else {
          hasSnap = Boolean(window.AppStore.hasValidPublicSnapshot?.());
        }
      }
      if (!authState.isAuthenticated && isRlsDenied && hasSnap) {
        if (window.AppStore.state.storageSource !== 'snapshot' || snapUpdated) {
          window.AppStore.setActiveWorkspace({
            ...resolveWorkspaceDescriptor(null),
            preferSnapshot: true
          });
        }
        const snap = window.PUBLIC_SHOP_SNAPSHOT;
        const snapVer = snap?.cloudVersion ? ` • v${snap.cloudVersion}` : '';
        const snapAt = snap?.exportedAt ? ` • ${new Date(snap.exportedAt).toLocaleString('vi-VN')}` : '';
        conflictInfo = null;
        renderConflictBanner();
        remoteReady = true;
        setStatus(`Bản công khai đã nhúng${snapVer}${snapAt} (Chỉ xem)`, 'good');
        updatePublicRegionBarUI('snapshot', snap?.cloudVersion || null);
        console.info('Supabase public read disabled; displaying embedded public snapshot.');
        if (typeof window.renderDashboard === 'function') {
          window.renderDashboard();
        }
        return { ok: true, hasData: true, source: 'snapshot' };
      }

      const hint =
        !authState.isAuthenticated && isRlsDenied
          ? 'Chưa bật quyền xem công khai cho khách (chạy 1 lần SQL "Mở xem công khai")'
          : error.code === '42501'
          ? 'Bị chặn bởi RLS (kiểm tra quyền tài khoản)'
          : 'Lỗi đọc Supabase (kiểm tra bảng/RLS)';
      setStatus(hint, 'bad');
      if (!authState.isAuthenticated && isRlsDenied) {
        console.warn('Supabase guest read denied by RLS (public read SQL not yet executed).');
        const banner = document.getElementById('syncConflictBanner');
        if (banner) {
          banner.className = 'rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm';
          banner.innerHTML =
            '<div class="flex items-start gap-2">' +
            '<i data-lucide="lock" class="w-4 h-4 text-amber-600 shrink-0 mt-0.5"></i>' +
            '<div>' +
            '<div class="font-bold">Dữ liệu Cloud chưa mở quyền xem công khai cho khách chưa đăng nhập</div>' +
            '<div class="text-[11px] text-amber-900 mt-0.5">Quản trị viên (Admin) hãy bấm <b>Đăng nhập → Quản lý dữ liệu → Copy SQL mở xem công khai</b> và chạy 1 lần trong Supabase SQL Editor để link chia sẻ tải được số liệu mới nhất.</div>' +
            '</div></div>' +
            '<button type="button" onclick="window.SupabaseAuth?.navigateTo?.(\'login\')" class="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 font-semibold shrink-0">Đăng nhập Admin</button>';
          banner.classList.remove('hidden');
          if (window.lucide) window.lucide.createIcons();
        }
      } else {
        console.error('Supabase read error:', error);
      }
      if (options.verbose && window.showToast) {
        window.showToast(`Không tải được từ Supabase: ${error.message}`, 'error');
      }
      return { ok: false, message: error.message };
    }

    if (data) {
      // Nếu không gian riêng trên Cloud chưa gắn customBranding nhưng user_metadata có lưu từ trước -> giữ lại
      const isOwnPersonal =
        window.AppStore.state.workspaceScope === 'personal' &&
        authState.user?.id &&
        window.AppStore.state.workspaceOwnerId === authState.user.id;
      const authBrand = authState.user?.user_metadata?.region_branding;
      if (isOwnPersonal && authBrand?.customBranding && authBrand?.shopName && !data.data?.meta?.customBranding) {
        if (!data.data.meta || typeof data.data.meta !== 'object') data.data.meta = {};
        data.data.meta.regionName = authBrand.regionName;
        data.data.meta.shopName = authBrand.shopName;
        data.data.meta.subtitle = authBrand.subtitle;
        data.data.meta.brandCode = authBrand.brandCode;
        data.data.meta.customBranding = true;
      }
      applyRemoteRow(data);
      if (options.verbose && window.showToast) {
        window.showToast(`Đã tải dữ liệu mới nhất (${window.AppStore.state.workspaceLabel}).`);
      }
      return { ok: true, hasData: true };
    }

    lastKnownVersion = null;
    conflictInfo = null;
    renderConflictBanner();
    remoteReady = true;
    const roLabel = window.AppStore.state.workspaceReadOnly ? ' (Chỉ đọc)' : '';
    setStatus(`Sẵn sàng${roLabel} • Chưa có bản ghi Cloud`, 'neutral');
    if (typeof window.renderDashboard === 'function') window.renderDashboard();
    if (options.verbose && window.showToast) {
      window.showToast(`Không gian "${window.AppStore.state.workspaceLabel}" chưa có dữ liệu Cloud. Bạn có thể nạp file và bấm "Đẩy lên Cloud ngay".`, 'info');
    }
    return { ok: true, hasData: false };
  }

  function buildPayload(wsId, nextVersion) {
    const targets = window.AppStore.loadJson(window.AppStore.scopedKey(window.AppStore.KEYS.TARGETS), {});
    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : {};
    const scope = window.AppStore.state.workspaceScope === 'personal' ? 'personal' : 'shared';
    const ownerId = scope === 'personal' ? authState.user?.id || null : null;

    const payload = {
      id: wsId,
      data: window.AppStore.state.data,
      targets,
      updated_at: new Date().toISOString(),
      updated_by: authState.user?.email || null,
      client_id: window.AppStore.getClientId()
    };
    if (supportsV2Schema) {
      payload.scope = scope;
      payload.owner_id = ownerId;
      payload.version = nextVersion;
      payload.inventory = window.AppStore.state.inventory || {};
      payload.rules = window.RuleEngine ? window.RuleEngine.getAllRules() : [];
    }
    return payload;
  }

  async function inspectServerVersion(client, table, wsId) {
    const { data } = await client
      .from(table)
      .select('version,updated_by,updated_at')
      .eq('id', wsId)
      .maybeSingle();
    return data || null;
  }

  async function saveNow(force = false, forceOverwrite = false) {
    const client = getClient();
    if ((!pending && !force) || !client || !window.AppStore.state.data || saving) return false;

    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { canWritePersonal: false, isAdmin: false };
    const wsState = window.AppStore.state;
    const canWriteThisWs =
      !wsState.workspaceReadOnly &&
      (wsState.workspaceScope === 'shared' ? authState.isAdmin : authState.canWritePersonal && wsState.workspaceOwnerId === authState.user?.id);

    if (!canWriteThisWs) {
      pending = false;
      if (force && window.showToast) {
        window.showToast('Không gian hiện tại ở chế độ Chỉ đọc nên không ghi đè lên Cloud.', 'error');
      }
      return false;
    }

    pending = false;
    saving = true;
    setStatus('Đang đồng bộ an toàn lên Cloud…');

    const cfg = window.AppStore.getConfig();
    const table = cfg.supabaseTable || 'dashboard_state';
    const wsId = wsState.workspaceId || 'main';

    try {
      if (!supportsV2Schema) {
        const { error } = await client.from(table).upsert(buildPayload(wsId, 1), { onConflict: 'id' });
        if (error) throw error;
      } else if (forceOverwrite) {
        const latest = await inspectServerVersion(client, table, wsId);
        const nextVer = latest ? (Number(latest.version) || 1) + 1 : 1;
        const payload = buildPayload(wsId, nextVer);
        const { error } = await client.from(table).upsert(payload, { onConflict: 'id' });
        if (error) throw error;
        lastKnownVersion = nextVer;
      } else if (lastKnownVersion === null) {
        // Tạo bản ghi mới cho workspace này — nếu trùng khóa 23505 tức thiết bị khác vừa tạo trước!
        const payload = buildPayload(wsId, 1);
        const { data, error } = await client.from(table).insert(payload).select('version').single();
        if (error) {
          if (error.code === '23505') {
            const latest = await inspectServerVersion(client, table, wsId);
            conflictInfo = {
              serverVersion: latest?.version || 1,
              by: latest?.updated_by || '',
              at: latest?.updated_at || ''
            };
            renderConflictBanner();
            setStatus('Phát hiện bản lưu mới hơn — đã chặn ghi đè', 'bad');
            window.showToast?.('Không gian này vừa được thiết bị khác tạo mới! Hãy chọn Tải bản mới hoặc Ghi đè ở thanh cảnh báo.', 'error');
            return false;
          }
          throw error;
        }
        lastKnownVersion = Number(data?.version) || 1;
      } else {
        // Optimistic Concurrency Update: chỉ ghi nếu version trên máy chủ vẫn khớp lastKnownVersion
        const nextVer = lastKnownVersion + 1;
        const payload = buildPayload(wsId, nextVer);
        delete payload.id;
        const { data, error } = await client
          .from(table)
          .update(payload)
          .eq('id', wsId)
          .eq('version', lastKnownVersion)
          .select('version');
        if (error) throw error;
        if (!data || !data.length) {
          const latest = await inspectServerVersion(client, table, wsId);
          conflictInfo = {
            serverVersion: latest?.version || lastKnownVersion + 1,
            by: latest?.updated_by || '',
            at: latest?.updated_at || ''
          };
          renderConflictBanner();
          setStatus('Xung đột phiên bản — đã chặn ghi đè', 'bad');
          window.showToast?.('Phát hiện dữ liệu trên Cloud đã thay đổi bởi phiên khác — đã chặn ghi đè tự động!', 'error');
          return false;
        }
        lastKnownVersion = Number(data[0].version) || nextVer;
      }

      conflictInfo = null;
      renderConflictBanner();
      remoteReady = true;
      window.AppStore.state.storageSource = 'supabase';
      setStatus(`Đã lưu Cloud • v${lastKnownVersion || 1}`, 'good');
      if (force && window.showToast) {
        window.showToast(`Đã đẩy dữ liệu "${wsState.workspaceLabel}" lên Cloud (v${lastKnownVersion || 1})!`);
      }
      return true;
    } catch (error) {
      setStatus('Đồng bộ thất bại • kiểm tra RLS/Auth', 'bad');
      console.error('Supabase write error:', error);
      window.showToast?.('Không lưu được lên Supabase: ' + error.message, 'error');
      return false;
    } finally {
      saving = false;
      if (pending) queueSave();
    }
  }

  function queueSave() {
    const client = getClient();
    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { canWritePersonal: false, isAdmin: false };
    const ws = window.AppStore.state;
    const canWrite =
      !ws.workspaceReadOnly &&
      (ws.workspaceScope === 'shared' ? authState.isAdmin : authState.canWritePersonal && ws.workspaceOwnerId === authState.user?.id);
    if (!client || !remoteReady || !canWrite || conflictInfo) return;
    pending = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow(false, false), 800);
  }

  async function syncNowQuietly() {
    if (reconnectPromise) {
      try {
        await reconnectPromise;
      } catch (e) { /* ignore */ }
    }
    const client = getClient();
    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { canWritePersonal: false, isAdmin: false };
    const ws = window.AppStore.state;
    const canWrite =
      !ws.workspaceReadOnly &&
      (ws.workspaceScope === 'shared' ? authState.isAdmin : authState.canWritePersonal && ws.workspaceOwnerId === authState.user?.id);
    if (!client || !canWrite) return { ok: false, skipped: true };
    if (conflictInfo) return { ok: false, conflict: true };
    if (!remoteReady) {
      await loadSharedState();
    }
    if (!remoteReady) return { ok: false, error: 'Chưa kết nối xong không gian dữ liệu Cloud.' };
    clearTimeout(saveTimer);
    let waitMs = 0;
    while (saving && waitMs < 3000) {
      await new Promise((r) => setTimeout(r, 80));
      waitMs += 80;
    }
    pending = true;
    const saved = await saveNow(false, false);
    return { ok: Boolean(saved) };
  }

  async function pushNow() {
    if (!isConfigured()) {
      window.showToast?.('Chưa cấu hình Supabase URL & Publishable Key.', 'error');
      return false;
    }
    if (!window.SupabaseAuth.requireWorkspaceWrite('Đẩy dữ liệu lên Supabase Cloud')) {
      return false;
    }
    return saveNow(true, false);
  }

  async function pullNow() {
    if (!isConfigured()) {
      window.showToast?.('Chưa cấu hình Supabase URL & Publishable Key.', 'error');
      return { ok: false };
    }
    return loadSharedState({ verbose: true });
  }

  function resolveWorkspaceDescriptor(targetWsId) {
    const auth = window.SupabaseAuth.getState();
    const cfg = window.AppStore.getConfig();
    const sharedId = cfg.supabaseRowId || 'main';

    if (!auth.configured) {
      return { id: sharedId, scope: 'shared', ownerId: null, readOnly: false, label: 'Dữ liệu cục bộ' };
    }
    if (!auth.isAuthenticated) {
      return { id: sharedId, scope: 'shared', ownerId: null, readOnly: true, label: 'Dữ liệu chung cửa hàng (Chỉ xem công khai)' };
    }

    const myPersonalId = `user:${auth.user.id}`;
    const canUsePersonal = auth.role === 'admin' || auth.role === 'staff';
    const rawChosen = targetWsId || (canUsePersonal ? myPersonalId : sharedId);
    // Tự động chuyển khỏi 'main' (dữ liệu chung cũ) sang không gian riêng của tài khoản
    const chosen = canUsePersonal && rawChosen === sharedId ? myPersonalId : rawChosen;

    if (chosen === sharedId) {
      return {
        id: sharedId,
        scope: 'shared',
        ownerId: null,
        readOnly: auth.role !== 'admin',
        label: auth.role === 'admin' ? 'Dữ liệu chung cửa hàng' : 'Dữ liệu chung cửa hàng (Chỉ đọc)'
      };
    }

    if (chosen === myPersonalId) {
      return {
        id: myPersonalId,
        scope: 'personal',
        ownerId: auth.user.id,
        readOnly: !(auth.role === 'admin' || auth.role === 'staff'),
        label: `Không gian riêng (${auth.displayName || auth.user.email})`
      };
    }

    // Admin xem giám sát không gian riêng của thành viên khác (luôn Chỉ đọc để chống ghi đè)
    if (auth.role === 'admin' && chosen.startsWith('user:')) {
      const memberUid = chosen.slice(5);
      const member = (auth.members || []).find((m) => m.user_id === memberUid);
      const mLabel = member ? member.display_name || member.email : memberUid.slice(0, 8);
      return {
        id: chosen,
        scope: 'personal',
        ownerId: memberUid,
        readOnly: true,
        label: `Giám sát: ${mLabel} (Chỉ đọc)`
      };
    }

    return resolveWorkspaceDescriptor(auth.role === 'staff' ? myPersonalId : sharedId);
  }

  async function switchWorkspace(targetWsId) {
    const desc = resolveWorkspaceDescriptor(targetWsId);
    conflictInfo = null;
    lastKnownVersion = null;
    renderConflictBanner();
    window.AppStore.setActiveWorkspace(desc);

    const auth = window.SupabaseAuth.getState();
    if (desc.scope === 'personal') {
      window.AppStore.setTargetMode('personal');
    } else if (auth.role === 'admin') {
      window.AppStore.setTargetMode('shared');
    }

    if (isConfigured() && auth.canViewApp) {
      const loadRes = await loadSharedState();
      if (auth.isAuthenticated || (loadRes?.ok && loadRes?.source !== 'snapshot')) {
        subscribe();
      }
    } else if (typeof window.renderDashboard === 'function') {
      window.renderDashboard();
    }
  }

  async function testConnection() {
    if (!isConfigured()) {
      return { ok: false, summary: 'Chưa điền Supabase Project URL và Publishable Key.' };
    }
    const client = getClient();
    if (!client) return { ok: false, summary: 'Không khởi tạo được Supabase client.' };
    const auth = await window.SupabaseAuth.verifyUser();
    if (!auth.isAuthenticated) {
      return { ok: false, summary: 'Kết nối Supabase thành công nhưng bạn chưa đăng nhập.' };
    }
    if (!auth.isMember) {
      return { ok: false, summary: `Tài khoản (${auth.user.email}) đang ở trạng thái ${auth.role.toUpperCase()} — chờ Admin duyệt.` };
    }
    const cfg = window.AppStore.getConfig();
    const wsId = window.AppStore.state.workspaceId || 'main';
    const { data, error } = await selectWorkspaceRow(client, cfg.supabaseTable || 'dashboard_state', wsId);
    if (error) {
      return { ok: false, summary: `Lỗi truy vấn bảng ${cfg.supabaseTable || 'dashboard_state'}: ${error.message}` };
    }
    return {
      ok: true,
      summary: `Kết nối ổn định • ${auth.user.email} (${auth.role.toUpperCase()}) • Không gian: ${window.AppStore.state.workspaceLabel} • ${
        data ? `Đang đồng bộ v${data.version || 1}` : 'Sẵn sàng lưu bản đầu tiên'
      } • Đã bật chống ghi đè & Target riêng từng tài khoản.`
    };
  }

  function subscribe() {
    const client = getClient();
    if (!client) return;
    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { canViewApp: false };
    if (!authState.canViewApp) return;

    const cfg = window.AppStore.getConfig();
    const table = cfg.supabaseTable || 'dashboard_state';
    const wsId = window.AppStore.state.workspaceId || 'main';
    const myId = window.AppStore.getClientId();

    if (channel) {
      try {
        client.removeChannel(channel);
      } catch (e) { /* ignore */ }
      channel = null;
    }

    channel = client
      .channel(`store-sync-${wsId.replace(/[^a-zA-Z0-9_-]/g, '_')}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `id=eq.${wsId}` },
        (payload) => {
          const row = payload.new;
          if (!row || row.client_id === myId) return;
          if (pending || saving) {
            conflictInfo = {
              serverVersion: row.version || (lastKnownVersion || 1) + 1,
              by: row.updated_by || '',
              at: row.updated_at || ''
            };
            renderConflictBanner();
            return;
          }
          applyRemoteRow(row);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_targets' },
        async (payload) => {
          const changedUid = payload.new?.user_id || payload.old?.user_id;
          if (changedUid && changedUid === window.AppStore.state.personalTargetUserId) {
            const updated = await loadUserTargets(changedUid);
            window.AppStore.setPersonalTargets(changedUid, updated);
            if (typeof window.renderDashboard === 'function') window.renderDashboard();
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'store_members' },
        async (payload) => {
          const curAuth = window.SupabaseAuth?.getState ? window.SupabaseAuth.getState() : null;
          const changedUid = payload.new?.user_id || payload.old?.user_id;
          if (curAuth?.user?.id && changedUid === curAuth.user.id) {
            const removedOrLocked = payload.eventType === 'DELETE' || payload.new?.role === 'pending';
            if (removedOrLocked) {
              await window.SupabaseAuth.verifyUser();
              await reconnect();
              return;
            }
          }
          if (curAuth?.isAdmin && window.SupabaseAuth?.listMembers) {
            await window.SupabaseAuth.listMembers();
            if (typeof window.renderDashboard === 'function') window.renderDashboard();
          }
        }
      )
      .subscribe();
  }

  async function reconnect() {
    if (reconnectPromise) return reconnectPromise;
    reconnectPromise = (async () => {
      remoteReady = false;
      supportsV2Schema = true;
      conflictInfo = null;
      lastKnownVersion = null;
      renderConflictBanner();

      const client = getClient();
      if (channel && client) {
        try {
          client.removeChannel(channel);
        } catch (e) { /* ignore */ }
        channel = null;
      }

      if (!isConfigured()) {
        window.AppStore.setActiveWorkspace({ id: 'main', scope: 'shared', ownerId: null, readOnly: false, label: 'Chế độ cục bộ' });
        setStatus('Chế độ cục bộ (LocalStorage)', 'neutral');
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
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

      // Tự động chọn không gian mặc định an toàn theo vai trò (Staff -> Không gian riêng; Admin -> Chung; Viewer -> Chung chỉ đọc)
      const defaultDesc = resolveWorkspaceDescriptor(null);
      window.AppStore.setActiveWorkspace({
        ...defaultDesc,
        preferSnapshot: !authState.isAuthenticated
      });
      window.AppStore.setTargetMode(authState.role === 'staff' ? 'personal' : 'shared');

      const loadRes = await loadSharedState();
      if (authState.isAuthenticated) {
        updatePublicRegionBarUI('hidden');
        subscribe();
      } else if (loadRes?.ok && loadRes?.source !== 'snapshot' && loadRes?.source !== 'public-rpc') {
        subscribe();
      }
    })();
    try {
      return await reconnectPromise;
    } finally {
      reconnectPromise = null;
    }
  }

  function getDeleteAccountMigrationSql() {
    return `-- Kích hoạt chức năng Xóa tài khoản (chạy 1 lần trong Supabase -> SQL Editor)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

GRANT SELECT, UPDATE, DELETE ON TABLE public.store_members TO authenticated;
DROP POLICY IF EXISTS "store_members_admin_delete" ON public.store_members;
CREATE POLICY "store_members_admin_delete"
  ON public.store_members
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.is_store_admin())
    AND user_id <> (SELECT auth.uid())
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dashboard_state TO authenticated;
DROP POLICY IF EXISTS "dashboard_state_delete_scoped" ON public.dashboard_state;
CREATE POLICY "dashboard_state_delete_scoped"
  ON public.dashboard_state
  FOR DELETE
  TO authenticated
  USING (
    scope = 'personal'
    AND owner_id IS NOT NULL
    AND (
      (owner_id = (SELECT auth.uid()) AND (SELECT private.can_write_personal()))
      OR (SELECT private.is_store_admin())
    )
  );

CREATE OR REPLACE FUNCTION private.delete_store_member_by_admin(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_target_email text;
  v_target_role text;
  v_admin_count int;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Phiên đăng nhập không hợp lệ.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.store_members WHERE user_id = v_caller_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Chỉ tài khoản Admin mới có quyền xóa tài khoản.' USING ERRCODE = '42501';
  END IF;
  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'Thiếu mã tài khoản cần xóa.' USING ERRCODE = '22023';
  END IF;
  IF target_user_id = v_caller_id THEN
    RAISE EXCEPTION 'Không thể tự xóa tài khoản Admin đang đăng nhập.' USING ERRCODE = '42501';
  END IF;

  SELECT email, role INTO v_target_email, v_target_role
  FROM public.store_members WHERE user_id = target_user_id;

  IF v_target_role = 'admin' THEN
    SELECT count(*)::int INTO v_admin_count FROM public.store_members WHERE role = 'admin';
    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'Không thể xóa tài khoản Admin cuối cùng của cửa hàng.' USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM public.user_targets WHERE user_id = target_user_id;
  DELETE FROM public.dashboard_state WHERE scope = 'personal' AND owner_id = target_user_id;
  DELETE FROM public.store_members WHERE user_id = target_user_id;
  DELETE FROM auth.sessions WHERE user_id = target_user_id;
  DELETE FROM auth.users WHERE id = target_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'deleted_user_id', target_user_id,
    'email', COALESCE(v_target_email, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION private.delete_store_member_by_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.delete_store_member_by_admin(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_member(target_user_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.delete_store_member_by_admin(target_user_id);
$$;

REVOKE ALL ON FUNCTION public.admin_delete_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_member(uuid) TO authenticated;`;
  }

  function getPublicReadMigrationSql() {
    return `-- Mở quyền xem công khai trực tiếp theo khu vực (CHỈ ĐỌC, không lộ email/mật khẩu)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON TABLE public.dashboard_state TO anon;

DROP POLICY IF EXISTS "dashboard_state_anon_read_shared" ON public.dashboard_state;
CREATE POLICY "dashboard_state_anon_read_shared"
  ON public.dashboard_state
  FOR SELECT
  TO anon
  USING (scope = 'shared' AND owner_id IS NULL AND id = 'main');

CREATE OR REPLACE FUNCTION public.list_public_regions()
RETURNS TABLE (
  id text,
  scope text,
  region_name text,
  shop_name text,
  brand_code text,
  version bigint,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    ds.id,
    ds.scope,
    COALESCE(
      NULLIF(trim(ds.data->'meta'->>'regionName'), ''),
      NULLIF(trim(sm.display_name), ''),
      CASE WHEN ds.id = 'main' THEN 'Bạc Liêu' ELSE 'Khu vực khác' END
    ) AS region_name,
    COALESCE(
      NULLIF(trim(ds.data->'meta'->>'shopName'), ''),
      CASE WHEN ds.id = 'main' THEN 'OPPO Experience & Service Store Bạc Liêu' ELSE COALESCE(NULLIF(trim(sm.display_name), ''), ds.id) END
    ) AS shop_name,
    COALESCE(NULLIF(trim(ds.data->'meta'->>'brandCode'), ''), 'VN001002') AS brand_code,
    ds.version,
    ds.updated_at
  FROM public.dashboard_state ds
  LEFT JOIN public.store_members sm ON sm.user_id = ds.owner_id
  WHERE ds.id = 'main'
     OR (
       ds.scope = 'personal'
       AND ds.owner_id IS NOT NULL
       AND (
         jsonb_array_length(COALESCE(ds.data->'centerRecords', '[]'::jsonb)) > 0
         OR jsonb_array_length(COALESCE(ds.data->'gcsmRecords', '[]'::jsonb)) > 0
         OR COALESCE(NULLIF(trim(ds.data->'meta'->>'regionName'), ''), '') <> ''
         OR COALESCE(NULLIF(trim(ds.data->'meta'->>'shopName'), ''), '') <> ''
       )
     )
  ORDER BY CASE WHEN ds.id = 'main' THEN 0 ELSE 1 END, region_name ASC, ds.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.list_public_regions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_regions() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_region_state(target_id text DEFAULT 'main')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.dashboard_state%ROWTYPE;
  v_targets jsonb;
  v_personal_targets jsonb;
BEGIN
  IF target_id IS NULL OR length(trim(target_id)) = 0 THEN
    target_id := 'main';
  END IF;

  SELECT * INTO v_row
  FROM public.dashboard_state
  WHERE id = target_id AND scope IN ('shared', 'personal')
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_targets := COALESCE(v_row.targets, '{}'::jsonb);

  IF v_row.scope = 'personal' AND v_row.owner_id IS NOT NULL THEN
    SELECT jsonb_object_agg(ut.month_key, ut.targets)
    INTO v_personal_targets
    FROM public.user_targets ut
    WHERE ut.user_id = v_row.owner_id;

    IF v_personal_targets IS NOT NULL THEN
      v_targets := v_targets || v_personal_targets;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'scope', v_row.scope,
    'version', v_row.version,
    'data', v_row.data,
    'targets', v_targets,
    'inventory', COALESCE(v_row.inventory, '{}'::jsonb),
    'rules', COALESCE(v_row.rules, '[]'::jsonb),
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_region_state(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_region_state(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';`;
  }

  function getSetupSql() {
    return `${getPublicReadMigrationSql()}\n\n${getDeleteAccountMigrationSql()}`;
  }

  window.StoreSync = {
    reconnect,
    switchWorkspace,
    queueSave,
    syncNowQuietly,
    pushNow,
    pullNow,
    loadUserTargets,
    saveUserTarget,
    deleteUserTarget,
    loadAllMemberTargets,
    testConnection,
    getSetupSql,
    getPublicReadMigrationSql,
    getDeleteAccountMigrationSql,
    isConfigured,
    isReady: () => remoteReady,
    getVersion: () => lastKnownVersion,
    getPublicRegions: () => [...publicRegions],
    getActivePublicRegionId: () => activePublicRegionId,
    isPublicLiveMode: () => publicLiveMode,
    selectPublicRegion,
    refreshPublicRegion,
    updatePublicRegionBarUI
  };
})();
