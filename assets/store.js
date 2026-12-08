/**
 * Quản lý trạng thái trung tâm (Store) và lưu trữ LocalStorage cho Dashboard.
 */
(function () {
  const KEYS = {
    DATA: 'my_oppo_dashboard_data_v1',
    TARGETS: 'my_oppo_dashboard_targets_v1',
    BASE_TARGETS: 'my_oppo_dashboard_base_targets_v1',
    RULES: 'my_oppo_dashboard_rules_v1',
    INVENTORY: 'my_oppo_dashboard_inventory_v1',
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
    // Không bao giờ lưu Gemini API Key vào config dùng chung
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
    inventory: loadJson(KEYS.INVENTORY, null),
    storageSource: 'default' // 'local' | 'demo' | 'default' | 'supabase'
  };

  function initData() {
    const saved = loadJson(KEYS.DATA, null);
    if (saved && Array.isArray(saved.categories) && Array.isArray(saved.centerRecords) && Array.isArray(saved.gcsmRecords)) {
      state.data = saved;
      state.storageSource = 'local';
    } else {
      state.data = clone(window.DEFAULT_SHOP_DATA);
      state.storageSource = 'default';
    }
    const cfg = getConfig();
    if (cfg.shopName && state.data.meta) {
      state.data.meta.shopName = cfg.shopName;
    }
    return state.data;
  }

  function persistData(options = {}) {
    const ok = saveJson(KEYS.DATA, state.data);
    if (ok && options.source) {
      state.storageSource = options.source;
    }
    if (ok && options.sync !== false && window.StoreSync) {
      window.StoreSync.queueSave();
    }
    return ok;
  }

  function applyTargets(monthKey) {
    if (!state.data || !Array.isArray(state.data.categories)) return;
    const targets = loadJson(KEYS.TARGETS, {});
    state.targets = targets;
    const baseTargets = {};
    (window.DEFAULT_SHOP_DATA?.categories || state.data.categories).forEach(c => {
      baseTargets[c.key] = Number(c.target) || 0;
    });
    state.data.categories.forEach(c => {
      if (baseTargets[c.key] !== undefined) {
        c.target = Number(baseTargets[c.key]) || 0;
      }
    });
    const month = monthKey || new Date().toISOString().slice(0, 7);
    const configMonthTargets = window.STORE_DEFAULT_CONFIG?.defaultMonthlyTargets?.[month];
    if (configMonthTargets) {
      state.data.categories.forEach(c => {
        if (configMonthTargets[c.key] !== undefined) {
          c.target = Number(configMonthTargets[c.key]) || 0;
        }
      });
    }
    const monthTargets = targets[month];
    if (monthTargets) {
      state.data.categories.forEach(c => {
        if (monthTargets[c.key] !== undefined) {
          c.target = Number(monthTargets[c.key]) || 0;
        }
      });
    }
  }

  function saveMonthTargets(monthKey, values) {
    const targets = loadJson(KEYS.TARGETS, {});
    targets[monthKey] = values;
    if (!saveJson(KEYS.TARGETS, targets)) return false;
    state.targets = targets;
    applyTargets(monthKey);
    persistData({ source: 'local' });
    return true;
  }

  function resetMonthTargets(monthKey) {
    const targets = loadJson(KEYS.TARGETS, {});
    delete targets[monthKey];
    if (!saveJson(KEYS.TARGETS, targets)) return false;
    state.targets = targets;
    applyTargets(monthKey);
    persistData({ source: 'local' });
    return true;
  }

  function resetToDefault(sync = true) {
    try {
      localStorage.removeItem(KEYS.DATA);
    } catch (e) { /* ignore */ }
    state.data = clone(window.DEFAULT_SHOP_DATA);
    const cfg = getConfig();
    if (cfg.shopName && state.data.meta) state.data.meta.shopName = cfg.shopName;
    state.storageSource = 'default';
    if (sync && window.StoreSync) window.StoreSync.queueSave();
    return state.data;
  }

  function loadDemoData(sync = false) {
    state.data = clone(window.DEMO_SHOP_DATA);
    const cfg = getConfig();
    if (cfg.shopName && state.data.meta) state.data.meta.shopName = cfg.shopName;
    state.storageSource = 'demo';
    saveJson(KEYS.DATA, state.data);
    if (sync && window.StoreSync) window.StoreSync.queueSave();
    return state.data;
  }

  function saveInventory(invObj, options = {}) {
    state.inventory = invObj;
    const ok = saveJson(KEYS.INVENTORY, invObj);
    if (ok && options.sync !== false && window.StoreSync) {
      window.StoreSync.queueSave();
    }
    return ok;
  }

  function exportBackupJson() {
    const safeCfg = { ...getConfig() };
    delete safeCfg.geminiApiKey;
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      config: safeCfg,
      data: state.data,
      targets: loadJson(KEYS.TARGETS, {}),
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
    saveJson(KEYS.DATA, state.data);
    if (parsed.targets && typeof parsed.targets === 'object') {
      saveJson(KEYS.TARGETS, parsed.targets);
      state.targets = parsed.targets;
    }
    if (parsed.config && typeof parsed.config === 'object') {
      saveConfig(parsed.config);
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

  window.AppStore = {
    KEYS,
    state,
    loadJson,
    saveJson,
    getConfig,
    saveConfig,
    clearLocalSupabaseOverride,
    hasLocalSupabaseOverride,
    getSupabaseKey,
    getGeminiApiKey,
    saveGeminiApiKey,
    getClientId,
    initData,
    persistData,
    applyTargets,
    saveMonthTargets,
    resetMonthTargets,
    resetToDefault,
    loadDemoData,
    saveInventory,
    exportBackupJson,
    importBackupJson
  };
})();
