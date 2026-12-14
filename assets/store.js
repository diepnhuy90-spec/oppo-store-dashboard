/**
 * Quản lý trạng thái trung tâm (Store) và lưu trữ LocalStorage tách biệt theo từng tài khoản/không gian.
 * - Mỗi không gian dữ liệu (shared: main hoặc personal: user:<uid>) dùng khóa LocalStorage riêng để không ghi đè lẫn nhau.
 * - Hỗ trợ Target tháng riêng cho từng tài khoản (personalTargets) tách biệt với Target chung toàn cửa hàng.
 */
(function () {
  const KEYS = {
    DATA: 'my_oppo_dashboard_data_v1',
    TARGETS: 'my_oppo_dashboard_targets_v1',
    PERSONAL_TARGETS: 'my_oppo_dashboard_personal_targets_v2',
    BASE_TARGETS: 'my_oppo_dashboard_base_targets_v1',
    RULES: 'my_oppo_dashboard_rules_v1',
    COMMISSIONS: 'my_oppo_dashboard_commissions_v1',
    INVENTORY: 'my_oppo_dashboard_inventory_v1',
    BRANDING: 'my_oppo_dashboard_branding_v1',
    CONFIG: 'my_oppo_dashboard_config_v1',
    CLIENT_ID: 'my_oppo_dashboard_client_id_v1',
    PIN_UNLOCKED: 'my_oppo_dashboard_pin_unlocked_session',
    GEMINI_KEY: 'my_oppo_dashboard_gemini_key_local_v1'
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      console.warn('Không đọc được LocalStorage key:', key, err);
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn('Không ghi được LocalStorage key:', key, err);
      return false;
    }
  }

  function getConfig() {
    const base = window.STORE_DEFAULT_CONFIG || {};
    const saved = loadJson(KEYS.CONFIG, {});
    return { ...base, ...saved };
  }

  function saveConfig(next) {
    const merged = { ...getConfig(), ...next };
    delete merged.geminiApiKey;
    saveJson(KEYS.CONFIG, merged);
    return merged;
  }

  function clearLocalSupabaseOverride() {
    const saved = loadJson(KEYS.CONFIG, {});
    delete saved.supabaseUrl;
    delete saved.supabasePublishableKey;
    delete saved.supabaseAnonKey;
    delete saved.requireAuthForAllRoutes;
    saveJson(KEYS.CONFIG, saved);
    return getConfig();
  }

  function hasLocalSupabaseOverride() {
    const saved = loadJson(KEYS.CONFIG, {});
    return Boolean(saved.supabaseUrl || saved.supabasePublishableKey || saved.supabaseAnonKey);
  }

  function getSupabaseKey(cfg = getConfig()) {
    return String(cfg.supabasePublishableKey || cfg.supabaseAnonKey || '').trim();
  }

  function getGeminiApiKey() {
    try {
      return (sessionStorage.getItem(KEYS.GEMINI_KEY) || localStorage.getItem(KEYS.GEMINI_KEY) || '').trim();
    } catch (e) {
      return '';
    }
  }

  function saveGeminiApiKey(key, persistInBrowser = true) {
    const clean = String(key || '').trim();
    try {
      sessionStorage.removeItem(KEYS.GEMINI_KEY);
      localStorage.removeItem(KEYS.GEMINI_KEY);
      if (!clean) return true;
      if (persistInBrowser) {
        localStorage.setItem(KEYS.GEMINI_KEY, clean);
      } else {
        sessionStorage.setItem(KEYS.GEMINI_KEY, clean);
      }
      return true;
    } catch (e) {
      console.warn('Không lưu được Gemini API key:', e);
      return false;
    }
  }

  function getClientId() {
    let id = '';
    try {
      id = localStorage.getItem(KEYS.CLIENT_ID) || '';
      if (!id) {
        id = 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
        localStorage.setItem(KEYS.CLIENT_ID, id);
      }
    } catch (e) {
      id = 'web-ephemeral-' + Math.random().toString(36).slice(2, 8);
    }
    return id;
  }

  const state = {
    data: null,
    targets: loadJson(KEYS.TARGETS, {}),
    personalTargets: {},
    personalTargetUserId: null,
    targetMode: 'shared', // 'shared' | 'personal'
    inventory: loadJson(KEYS.INVENTORY, null),
    storageSource: 'default', // 'local' | 'demo' | 'default' | 'supabase'
    workspaceId: 'main',
    workspaceScope: 'shared', // 'shared' | 'personal'
    workspaceOwnerId: null,
    workspaceReadOnly: false,
    workspaceLabel: 'Dữ liệu chung cửa hàng'
  };

  function scopedKey(baseKey, wsId = state.workspaceId) {
    const clean = String(wsId || 'main').trim();
    if (!clean || clean === 'main') return baseKey;
    return `${baseKey}::${clean}`;
  }

  function personalTargetStorageKey(userId) {
    return `${KEYS.PERSONAL_TARGETS}::${String(userId || 'local')}`;
  }

  function extractRegionName(shopName, explicitRegion) {
    const cleanExplicit = String(explicitRegion || '').trim();
    if (cleanExplicit) return cleanExplicit;
    const raw = String(shopName || '').trim();
    const m = raw.match(/^OPPO\s+(?:Experience\s*&\s*Service\s*Store|Service\s*Store|Store|Shop)\s+(.+)$/i);
    if (m && m[1]) return m[1].trim();
    const m2 = raw.match(/^OPPO\s+(.+)$/i);
    if (m2 && m2[1]) return m2[1].trim();
    return 'Bạc Liêu';
  }

  function getActiveBranding() {
    const cfg = getConfig();
    const meta = state.data?.meta || {};
    const auth = window.SupabaseAuth?.getState ? window.SupabaseAuth.getState() : { configured: false };
    const isOwnPersonalWs = state.workspaceScope === 'personal' && auth.user?.id && state.workspaceOwnerId === auth.user.id;
    const isViewerPersonal = auth.configured && auth.role === 'viewer' && auth.user?.id;
    const savedLocal = loadJson(
      scopedKey(KEYS.BRANDING, isViewerPersonal ? `user:${auth.user.id}` : state.workspaceId),
      null
    );
    const authMetaBranding =
      (isOwnPersonalWs || isViewerPersonal) && auth.user?.user_metadata?.region_branding?.shopName
        ? auth.user.user_metadata.region_branding
        : null;

    let src = null;
    if (isViewerPersonal && (savedLocal?.shopName || authMetaBranding?.shopName)) {
      src = savedLocal?.shopName ? savedLocal : authMetaBranding;
    } else if (meta.customBranding && meta.shopName) {
      src = meta;
    } else if (savedLocal && savedLocal.shopName) {
      src = savedLocal;
    } else if (authMetaBranding) {
      src = authMetaBranding;
    } else if (state.workspaceScope === 'shared') {
      src = {
        shopName: cfg.shopName || meta.shopName || 'OPPO Experience & Service Store Bạc Liêu',
        regionName: cfg.regionName || '',
        subtitle: cfg.subtitle || 'Sales, KPI & Inventory Management Dashboard',
        brandCode: cfg.brandCode || 'VN001002'
      };
    } else {
      src = {
        shopName: meta.shopName || cfg.shopName || 'OPPO Experience & Service Store Bạc Liêu',
        regionName: meta.regionName || cfg.regionName || '',
        subtitle: meta.subtitle || cfg.subtitle || 'Sales, KPI & Inventory Management Dashboard',
        brandCode: meta.brandCode || cfg.brandCode || 'VN001002'
      };
    }

    const shopName = String(src.shopName || 'OPPO Experience & Service Store Bạc Liêu').trim();
    const regionName = extractRegionName(shopName, src.regionName);
    const subtitle = String(src.subtitle || cfg.subtitle || 'Sales, KPI & Inventory Management Dashboard').trim();
    const brandCode = String(src.brandCode || cfg.brandCode || 'VN001002').trim().slice(0, 12).toUpperCase();
    return {
      shopName,
      regionName,
      subtitle,
      brandCode,
      customBranding: Boolean(meta.customBranding || savedLocal?.customBranding || authMetaBranding?.customBranding)
    };
  }

  function saveWorkspaceBranding(branding, options = {}) {
    const prev = getActiveBranding();
    const regionName = String(branding?.regionName ?? prev.regionName ?? '').trim();
    const shopName =
      String(branding?.shopName || '').trim() ||
      (regionName ? `OPPO Experience & Service Store ${regionName}` : prev.shopName);
    const finalRegion = extractRegionName(shopName, regionName);
    const subtitle = String(branding?.subtitle ?? prev.subtitle ?? 'Sales, KPI & Inventory Management Dashboard').trim();
    const brandCode = String(branding?.brandCode ?? prev.brandCode ?? 'VN001002').trim().slice(0, 12).toUpperCase() || 'VN001002';

    const cleanBranding = {
      regionName: finalRegion,
      shopName,
      subtitle,
      brandCode,
      customBranding: true
    };

    const targetWsId = options.targetWorkspaceId || state.workspaceId;
    saveJson(scopedKey(KEYS.BRANDING, targetWsId), cleanBranding);

    if (state.data && targetWsId === state.workspaceId) {
      if (!state.data.meta || typeof state.data.meta !== 'object') {
        state.data.meta = {};
      }
      state.data.meta.regionName = finalRegion;
      state.data.meta.shopName = shopName;
      state.data.meta.subtitle = subtitle;
      state.data.meta.brandCode = brandCode;
      state.data.meta.customBranding = true;
    }

    if ((state.workspaceScope === 'shared' && !options.targetWorkspaceId) || !window.SupabaseAuth?.isConfigured?.()) {
      saveConfig({ regionName: finalRegion, shopName, subtitle, brandCode });
    }

    if (options.persist !== false && targetWsId === state.workspaceId && !state.workspaceReadOnly) {
      // Không chặn đồng bộ Cloud ngay cả khi LocalStorage của trình duyệt bị đầy dung lượng
      saveJson(scopedKey(KEYS.DATA), state.data);
      if (options.sync !== false && window.StoreSync) {
        window.StoreSync.queueSave();
      }
    }
    return cleanBranding;
  }

  function applyBrandingToMeta(targetData, branding) {
    if (!targetData || !branding || !branding.customBranding) return;
    if (!targetData.meta || typeof targetData.meta !== 'object') targetData.meta = {};
    targetData.meta.regionName = branding.regionName;
    targetData.meta.shopName = branding.shopName;
    targetData.meta.subtitle = branding.subtitle;
    targetData.meta.brandCode = branding.brandCode;
    targetData.meta.customBranding = true;
  }

  function hasValidPublicSnapshot(snap = window.PUBLIC_SHOP_SNAPSHOT) {
    return Boolean(
      snap &&
        snap.data &&
        Array.isArray(snap.data.categories) &&
        Array.isArray(snap.data.centerRecords) &&
        Array.isArray(snap.data.gcsmRecords)
    );
  }

  function loadWorkspaceFromLocal(wsId = state.workspaceId, options = {}) {
    const saved = loadJson(scopedKey(KEYS.DATA, wsId), null);
    const hasSaved = Boolean(saved && Array.isArray(saved.categories) && Array.isArray(saved.centerRecords) && Array.isArray(saved.gcsmRecords));
    const canUseSnap = wsId === 'main' && !options.skipSnapshot && hasValidPublicSnapshot();
    const useSnapshot = canUseSnap && (options.preferSnapshot || !hasSaved);

    if (useSnapshot) {
      const snap = window.PUBLIC_SHOP_SNAPSHOT;
      state.data = clone(snap.data);
      state.storageSource = 'snapshot';
      state.targets = snap.targets && typeof snap.targets === 'object' ? clone(snap.targets) : loadJson(scopedKey(KEYS.TARGETS, wsId), {});
      state.inventory = snap.inventory && Array.isArray(snap.inventory.stock) ? clone(snap.inventory) : loadJson(scopedKey(KEYS.INVENTORY, wsId), null);
    } else if (hasSaved) {
      state.data = saved;
      state.storageSource = 'local';
      state.targets = loadJson(scopedKey(KEYS.TARGETS, wsId), {});
      state.inventory = loadJson(scopedKey(KEYS.INVENTORY, wsId), null);
    } else {
      state.data = clone(window.DEFAULT_SHOP_DATA);
      state.storageSource = 'default';
      state.targets = loadJson(scopedKey(KEYS.TARGETS, wsId), {});
      state.inventory = loadJson(scopedKey(KEYS.INVENTORY, wsId), null);
    }

    const savedBranding = options.preferSnapshot ? null : loadJson(scopedKey(KEYS.BRANDING, wsId), null);
    if (savedBranding && savedBranding.customBranding) {
      applyBrandingToMeta(state.data, savedBranding);
    } else if (wsId === 'main' && !(useSnapshot && state.data.meta?.customBranding && state.data.meta?.shopName)) {
      const cfg = getConfig();
      if (cfg.shopName && state.data.meta) {
        state.data.meta.shopName = cfg.shopName;
        if (cfg.regionName) state.data.meta.regionName = cfg.regionName;
        if (cfg.subtitle) state.data.meta.subtitle = cfg.subtitle;
        if (cfg.brandCode) state.data.meta.brandCode = cfg.brandCode;
      }
    }
    return state.data;
  }

  function initData() {
    return loadWorkspaceFromLocal(state.workspaceId);
  }

  function setActiveWorkspace({ id = 'main', scope = 'shared', ownerId = null, readOnly = false, label = '', preferSnapshot = false }) {
    state.workspaceId = id;
    state.workspaceScope = scope;
    state.workspaceOwnerId = ownerId || null;
    state.workspaceReadOnly = Boolean(readOnly);
    state.workspaceLabel = label || (scope === 'personal' ? 'Không gian riêng của tôi' : 'Dữ liệu chung cửa hàng');
    loadWorkspaceFromLocal(id, { preferSnapshot });

    // Nạp quy tắc riêng của không gian nếu đã lưu cục bộ (hoặc từ snapshot công khai)
    if (window.RuleEngine) {
      const savedRules = preferSnapshot ? null : loadJson(scopedKey(KEYS.RULES, id), null);
      if (Array.isArray(savedRules) && savedRules.length) {
        window.RuleEngine.setRules(savedRules, false);
      } else if (
        state.storageSource === 'snapshot' &&
        Array.isArray(window.PUBLIC_SHOP_SNAPSHOT?.rules) &&
        window.PUBLIC_SHOP_SNAPSHOT.rules.length
      ) {
        window.RuleEngine.setRules(clone(window.PUBLIC_SHOP_SNAPSHOT.rules), false);
      } else {
        window.RuleEngine.resetRulesToDefault(false);
      }
      if (typeof window.RuleEngine.applyPendingRuleMigrations === 'function') {
        window.RuleEngine.applyPendingRuleMigrations(state.data, state.storageSource === 'local');
      }
      if (typeof window.RuleEngine.applyRulesToData === 'function') {
        window.RuleEngine.applyRulesToData(state.data, state.storageSource === 'local');
      }
    }
    return state.data;
  }

  function setPersonalTargets(userId, monthMap, options = {}) {
    state.personalTargetUserId = userId || null;
    state.personalTargets = monthMap && typeof monthMap === 'object' ? clone(monthMap) : {};
    if (userId) {
      saveJson(personalTargetStorageKey(userId), state.personalTargets);
    }
    if (options.targetMode) {
      state.targetMode = options.targetMode;
    }
  }

  function setTargetMode(mode) {
    state.targetMode = mode === 'personal' ? 'personal' : 'shared';
  }

  function persistData(options = {}) {
    const ok = saveJson(scopedKey(KEYS.DATA), state.data);
    if (ok && options.source) {
      state.storageSource = options.source;
    }
    if (ok && options.sync !== false && window.StoreSync) {
      window.StoreSync.queueSave();
    }
    return ok;
  }

  function getTargetsForDisplay(monthKey) {
    const month = monthKey || new Date().toISOString().slice(0, 7);
    if (state.targetMode === 'personal') {
      const personal = state.personalTargets?.[month];
      if (personal && typeof personal === 'object') {
        return { source: 'personal', values: personal };
      }
    }
    const wsTargets = state.targets?.[month];
    if (wsTargets && typeof wsTargets === 'object') {
      return { source: state.workspaceScope === 'personal' ? 'personal' : 'shared', values: wsTargets };
    }
    const configMonthTargets = window.STORE_DEFAULT_CONFIG?.defaultMonthlyTargets?.[month];
    if (configMonthTargets) {
      return { source: 'default', values: configMonthTargets };
    }
    return { source: 'base', values: null };
  }

  function applyTargets(monthKey) {
    if (!state.data || !Array.isArray(state.data.categories)) return;
    const baseTargets = {};
    (window.DEFAULT_SHOP_DATA?.categories || state.data.categories).forEach((c) => {
      baseTargets[c.key] = Number(c.target) || 0;
    });
    state.data.categories.forEach((c) => {
      if (baseTargets[c.key] !== undefined) {
        c.target = Number(baseTargets[c.key]) || 0;
      }
    });

    const month = monthKey || new Date().toISOString().slice(0, 7);
    const configMonthTargets = window.STORE_DEFAULT_CONFIG?.defaultMonthlyTargets?.[month];
    if (configMonthTargets) {
      state.data.categories.forEach((c) => {
        if (configMonthTargets[c.key] !== undefined) {
          c.target = Number(configMonthTargets[c.key]) || 0;
        }
      });
    }

    const wsTargets = state.targets?.[month];
    if (wsTargets) {
      state.data.categories.forEach((c) => {
        if (wsTargets[c.key] !== undefined) {
          c.target = Number(wsTargets[c.key]) || 0;
        }
      });
    }

    if (state.targetMode === 'personal' && state.personalTargets?.[month]) {
      const pTargets = state.personalTargets[month];
      state.data.categories.forEach((c) => {
        if (pTargets[c.key] !== undefined) {
          c.target = Number(pTargets[c.key]) || 0;
        }
      });
    }
  }

  function saveMonthTargets(monthKey, values, options = {}) {
    if (options.targetUserId) {
      const uid = options.targetUserId;
      const cur = loadJson(personalTargetStorageKey(uid), {});
      cur[monthKey] = values;
      saveJson(personalTargetStorageKey(uid), cur);
      if (state.personalTargetUserId === uid) {
        state.personalTargets[monthKey] = values;
        applyTargets(monthKey);
      }
      return true;
    }

    const key = scopedKey(KEYS.TARGETS);
    const targets = loadJson(key, {});
    targets[monthKey] = values;
    if (!saveJson(key, targets)) return false;
    state.targets = targets;
    applyTargets(monthKey);
    persistData({ source: 'local', sync: options.sync !== false });
    return true;
  }

  function resetMonthTargets(monthKey, options = {}) {
    if (options.targetUserId) {
      const uid = options.targetUserId;
      const cur = loadJson(personalTargetStorageKey(uid), {});
      delete cur[monthKey];
      saveJson(personalTargetStorageKey(uid), cur);
      if (state.personalTargetUserId === uid) {
        delete state.personalTargets[monthKey];
        applyTargets(monthKey);
      }
      return true;
    }

    const key = scopedKey(KEYS.TARGETS);
    const targets = loadJson(key, {});
    delete targets[monthKey];
    if (!saveJson(key, targets)) return false;
    state.targets = targets;
    applyTargets(monthKey);
    persistData({ source: 'local', sync: options.sync !== false });
    return true;
  }

  function resetToDefault(sync = true) {
    const activeBranding = getActiveBranding();
    try {
      localStorage.removeItem(scopedKey(KEYS.DATA));
    } catch (e) { /* ignore */ }
    state.data = clone(window.DEFAULT_SHOP_DATA);
    applyBrandingToMeta(state.data, activeBranding);
    state.storageSource = 'default';
    if (sync && window.StoreSync) window.StoreSync.queueSave();
    return state.data;
  }

  function loadDemoData(sync = false) {
    const activeBranding = getActiveBranding();
    state.data = clone(window.DEMO_SHOP_DATA);
    applyBrandingToMeta(state.data, activeBranding);
    state.storageSource = 'demo';
    saveJson(scopedKey(KEYS.DATA), state.data);
    if (sync && window.StoreSync) window.StoreSync.queueSave();
    return state.data;
  }

  function saveInventory(invObj, options = {}) {
    state.inventory = invObj;
    const ok = saveJson(scopedKey(KEYS.INVENTORY), invObj);
    // Không chặn đồng bộ Cloud ngay cả khi dữ liệu tồn kho làm đầy LocalStorage
    if (options.sync !== false && window.StoreSync) {
      window.StoreSync.queueSave();
    }
    return ok;
  }

  function saveRulesLocal(rules) {
    return saveJson(scopedKey(KEYS.RULES), rules);
  }

  function loadRulesLocal() {
    return loadJson(scopedKey(KEYS.RULES), null);
  }

  function saveCommissionsLocal(list) {
    return saveJson(scopedKey(KEYS.COMMISSIONS), list);
  }

  function loadCommissionsLocal() {
    return loadJson(scopedKey(KEYS.COMMISSIONS), null);
  }

  function exportBackupJson() {
    const safeCfg = { ...getConfig() };
    delete safeCfg.geminiApiKey;
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      workspaceId: state.workspaceId,
      workspaceScope: state.workspaceScope,
      config: safeCfg,
      data: state.data,
      targets: loadJson(scopedKey(KEYS.TARGETS), {}),
      personalTargets: state.personalTargets || {},
      rules: window.RuleEngine ? window.RuleEngine.getAllRules() : [],
      inventory: state.inventory
    };
    return JSON.stringify(payload, null, 2);
  }

  function importBackupJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || !parsed.data || !Array.isArray(parsed.data.categories)) {
      throw new Error('File sao lưu JSON không đúng cấu trúc hợp lệ.');
    }
    state.data = parsed.data;
    saveJson(scopedKey(KEYS.DATA), state.data);
    if (parsed.targets && typeof parsed.targets === 'object') {
      saveJson(scopedKey(KEYS.TARGETS), parsed.targets);
      state.targets = parsed.targets;
    }
    if (parsed.config && typeof parsed.config === 'object') {
      const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { isAdmin: true };
      if (auth.isAdmin) {
        saveConfig(parsed.config);
      }
    }
    if (Array.isArray(parsed.rules) && window.RuleEngine) {
      window.RuleEngine.setRules(parsed.rules, false);
    }
    if (parsed.inventory && Array.isArray(parsed.inventory.stock)) {
      saveInventory(parsed.inventory, { sync: false });
    }
    state.storageSource = 'local';
    if (window.StoreSync) window.StoreSync.queueSave();
    return true;
  }

  function buildPublicSnapshotPayload() {
    if (!state.data || !Array.isArray(state.data.categories)) {
      throw new Error('Chưa có dữ liệu hợp lệ để xuất bản công khai.');
    }
    const safeData = clone(state.data);
    if (safeData.meta && typeof safeData.meta === 'object') {
      delete safeData.meta.updatedBy;
      delete safeData.meta.updated_by;
    }
    if (safeData.commissionPolicy && typeof safeData.commissionPolicy === 'object') {
      delete safeData.commissionPolicy.updatedBy;
    }
    const cfg = getConfig();
    const sharedId = cfg.supabaseRowId || 'main';
    const targets =
      state.workspaceScope === 'shared'
        ? clone(loadJson(scopedKey(KEYS.TARGETS, sharedId), state.targets || {}))
        : clone(state.targets || {});
    return {
      format: 'oppo-store-public-snapshot-v1',
      cloudVersion: window.StoreSync?.getVersion ? window.StoreSync.getVersion() : null,
      exportedAt: new Date().toISOString(),
      data: safeData,
      targets: targets && typeof targets === 'object' ? targets : {},
      inventory: state.inventory && Array.isArray(state.inventory.stock) ? clone(state.inventory) : null,
      rules: window.RuleEngine ? clone(window.RuleEngine.getAllRules()) : []
    };
  }

  function exportPublicSnapshotJson() {
    return JSON.stringify(buildPublicSnapshotPayload());
  }

  function exportPublicSnapshotJs() {
    const payload = buildPublicSnapshotPayload();
    const json = JSON.stringify(payload)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return `/**\n * Bản chụp dữ liệu công khai cửa hàng (OPPO Store Dashboard).\n * Cập nhật lúc: ${payload.exportedAt}\n */\nwindow.PUBLIC_SHOP_SNAPSHOT = ${json};\n`;
  }

  async function loadPublicSnapshotFallback() {
    if (typeof window === 'undefined' || window.location?.protocol === 'file:') {
      return hasValidPublicSnapshot();
    }
    try {
      const resp = await fetch('data/public-snapshot.json', { cache: 'no-store' });
      if (resp.ok) {
        const fetched = await resp.json();
        if (hasValidPublicSnapshot(fetched)) {
          const curTime = window.PUBLIC_SHOP_SNAPSHOT?.exportedAt ? Date.parse(window.PUBLIC_SHOP_SNAPSHOT.exportedAt) || 0 : -1;
          const nextTime = fetched.exportedAt ? Date.parse(fetched.exportedAt) || 0 : 0;
          if (!hasValidPublicSnapshot() || nextTime >= curTime) {
            window.PUBLIC_SHOP_SNAPSHOT = fetched;
          }
        }
      }
    } catch (e) {
      // Bỏ qua nếu chưa có public-snapshot.json
    }
    return hasValidPublicSnapshot();
  }

  window.AppStore = {
    KEYS,
    state,
    clone,
    hasValidPublicSnapshot,
    loadPublicSnapshotFallback,
    scopedKey,
    personalTargetStorageKey,
    loadJson,
    saveJson,
    getConfig,
    saveConfig,
    extractRegionName,
    getActiveBranding,
    saveWorkspaceBranding,
    clearLocalSupabaseOverride,
    hasLocalSupabaseOverride,
    getSupabaseKey,
    getGeminiApiKey,
    saveGeminiApiKey,
    getClientId,
    initData,
    setActiveWorkspace,
    setPersonalTargets,
    setTargetMode,
    getTargetsForDisplay,
    persistData,
    applyTargets,
    saveMonthTargets,
    resetMonthTargets,
    resetToDefault,
    loadDemoData,
    saveInventory,
    saveRulesLocal,
    loadRulesLocal,
    saveCommissionsLocal,
    loadCommissionsLocal,
    exportBackupJson,
    exportPublicSnapshotJson,
    exportPublicSnapshotJs,
    importBackupJson
  };
})();
