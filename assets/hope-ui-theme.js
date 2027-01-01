/**
 * Hope UI Theme & Interaction Controller
 * - Điều khiển Sidebar (thu gọn mini trên desktop / drawer trên mobile)
 * - Đồng bộ 6 tab giữa Sidebar và thanh Pill Tabs qua SupabaseAuth Protected Route Guard
 * - Tìm kiếm nhanh toàn trang (#globalQuickSearch -> Đối soát đơn hàng)
 * - Chuyển ngôn ngữ VI / EN / ZH (mặc định VI khi tải trang)
 * - Tùy chỉnh chế độ Sáng / Tối / Tự động & 5 bảng màu Hope UI (lưu LocalStorage)
 */
(function () {
  const PREFS_KEY = 'oppo_hope_ui_prefs_v1';
  const DEFAULT_PREFS = {
    mode: 'light', // 'light' | 'dark' | 'auto'
    palette: 'theme-color-default',
    sidebar: 'expanded', // 'expanded' | 'mini'
    season: 'tet' // 'tet' | 'none'
  };

  const I18N = {
    vi: {
      tab_overview: 'Tổng quan điều hành',
      tab_sales: 'Phân tích bán hàng',
      tab_transactions: 'Đối soát đơn hàng',
      tab_tech_kpi: 'KPI Kỹ thuật & TAT',
      tab_promotions: 'Tiện ích khuyến mãi',
      tab_management: 'Quản lý dữ liệu',
      tab_guide: 'Hướng dẫn sử dụng',
      nav_quick_actions: 'Thao tác nhanh',
      nav_upload_center: 'Tải lên Center SO',
      nav_upload_gcsm: 'Tải lên GCSM SO',
      nav_ai_copilot: 'Trợ lý AI Gemini',
      search_placeholder: 'Tìm nhanh đơn hàng, sản phẩm, nhân viên...',
      banner_subtitle: 'Quản lý bán hàng, KPI dịch vụ GCSM, tồn kho, so sánh tháng trước & Trợ lý AI Gemini.',
      lbl_workspace: 'Không gian dữ liệu:',
      lbl_target_mode: 'Target đang áp dụng:',
      filter_from: 'Từ ngày',
      filter_to: 'Đến ngày',
      filter_staff: 'Nhân viên',
      filter_clear: 'Xóa bộ lọc',
      card_kpi_progress: 'Tiến Độ Hoàn Thành Điểm Theo Nhóm Hàng',
      spark_points: 'Xu hướng Điểm KPI / ngày',
      spark_rev: 'Xu hướng Doanh thu / ngày',
      spark_center: 'Nhịp đơn Center SO',
      spark_gcsm: 'Nhịp đơn Dịch vụ GCSM',
      card_dynamic_trend: 'Biểu Đồ Xu Hướng & Tiến Độ Target Động',
      card_staff_trend: 'Xu Hướng Đóng Góp Nhân Sự Theo Ngày',
      card_mom_title: 'So Sánh Cùng Thời Điểm Tháng Trước (Số Lượng & Doanh Thu)',
      card_bar: 'Biểu Đồ So Sánh Target & Thực Đạt',
      card_alerts: 'Cảnh Báo Quản Lý',
      card_insights: 'Cảnh Báo & Đề Xuất Hành Động',
      card_inventory: 'Chiến Lược Bán Hàng & Quản Trị Tồn Kho',
      card_trend: 'Xu Hướng Doanh Thu & Điểm Bán Theo Ngày',
      card_donut: 'Cơ Cấu Điểm Đạt Được',
      card_top_products: 'Top 10 Sản Phẩm / Model Bán Chạy Nhất',
      card_target_edit: 'Điều Chỉnh Target Tháng',
      lbl_select_month: 'Tháng áp dụng',
      btn_save_target: 'Lưu Target',
      btn_reset_target: 'Khôi phục gốc',
      menu_settings: 'Cài đặt giao diện',
      settings_color_mode: 'Chế độ màu',
      mode_auto: 'Tự động',
      mode_dark: 'Tối',
      mode_light: 'Sáng',
      settings_theme_color: 'Màu chủ đạo',
      color_default: 'Mặc định (Xanh)',
      color_green: 'OPPO Xanh lá',
      color_purple: 'Tím Royal',
      color_cyan: 'Xanh Đại dương',
      color_pink: 'Hồng Ruby',
      settings_sidebar: 'Kiểu thanh bên (Sidebar)',
      sidebar_expanded: 'Mở rộng',
      sidebar_mini: 'Thu gọn',
      season_btn_label: 'Tết',
      xmas_badge: 'Chúc Mừng Năm Mới 2027 • Xuân An Khang',
      settings_season: 'Chủ đề mùa lễ hội',
      season_christmas: 'Tết Nguyên Đán',
      season_none: 'Tiêu chuẩn',
      btn_reset_theme: 'Khôi phục giao diện mặc định'
    },
    en: {
      tab_overview: 'Executive Overview',
      tab_sales: 'Sales Analytics',
      tab_transactions: 'Order Reconciliation',
      tab_tech_kpi: 'Tech KPI & TAT',
      tab_promotions: 'Promotions',
      tab_management: 'Data Management',
      tab_guide: 'User Guide',
      nav_quick_actions: 'Quick Actions',
      nav_upload_center: 'Upload Center SO',
      nav_upload_gcsm: 'Upload GCSM SO',
      nav_ai_copilot: 'Gemini AI Copilot',
      search_placeholder: 'Quick search orders, products, staff...',
      banner_subtitle: 'Sales KPI, GCSM service operations, inventory, MoM comparison & Gemini AI Copilot.',
      lbl_workspace: 'Workspace:',
      lbl_target_mode: 'Active Target:',
      filter_from: 'From date',
      filter_to: 'To date',
      filter_staff: 'Staff',
      filter_clear: 'Clear filters',
      card_kpi_progress: 'KPI Progress by Category',
      spark_points: 'Daily KPI Score Trend',
      spark_rev: 'Daily Revenue Trend',
      spark_center: 'Center SO Daily Pace',
      spark_gcsm: 'GCSM Daily Pace',
      card_dynamic_trend: 'Dynamic Trend & Target Pace Hub',
      card_staff_trend: 'Daily Staff Contribution Trend',
      card_mom_title: 'Month-over-Month Same-Period Comparison (Qty & Revenue)',
      card_bar: 'Target vs Actual Chart',
      card_alerts: 'Management Alerts',
      card_insights: 'Alerts & Action Plan',
      card_inventory: 'Sales Strategy & Inventory Models',
      card_trend: 'Daily Revenue & Score Trend',
      card_donut: 'Score Breakdown',
      card_top_products: 'Top 10 Best-Selling Products / Models',
      card_target_edit: 'Monthly Target Configuration',
      lbl_select_month: 'Month',
      btn_save_target: 'Save Target',
      btn_reset_target: 'Reset Default',
      menu_settings: 'Theme Settings',
      settings_color_mode: 'Color Mode',
      mode_auto: 'Auto',
      mode_dark: 'Dark',
      mode_light: 'Light',
      settings_theme_color: 'Theme Color',
      color_default: 'Default (Blue)',
      color_green: 'OPPO Emerald',
      color_purple: 'Royal Purple',
      color_cyan: 'Ocean Cyan',
      color_pink: 'Ruby Pink',
      settings_sidebar: 'Sidebar Style',
      sidebar_expanded: 'Expanded',
      sidebar_mini: 'Mini',
      season_btn_label: 'Tet',
      xmas_badge: 'Lunar New Year 2027 • Happy Tet',
      settings_season: 'Seasonal Theme',
      season_christmas: 'Lunar New Year',
      season_none: 'Standard',
      btn_reset_theme: 'Reset Default Theme'
    },
    zh: {
      tab_overview: '运营总览',
      tab_sales: '销售分析',
      tab_transactions: '订单对账',
      tab_tech_kpi: '技术 KPI 与 TAT',
      tab_promotions: '促销工具',
      tab_management: '数据管理',
      tab_guide: '使用指南',
      nav_quick_actions: '快捷操作',
      nav_upload_center: '上传 Center SO',
      nav_upload_gcsm: '上传 GCSM SO',
      nav_ai_copilot: 'Gemini AI 助手',
      search_placeholder: '快速搜索订单、产品、员工...',
      banner_subtitle: '薄寮 OPPO 销售 KPI、GCSM 售后服务、库存、环比对比与 Gemini AI 助手。',
      lbl_workspace: '数据空间：',
      lbl_target_mode: '当前目标：',
      filter_from: '开始日期',
      filter_to: '结束日期',
      filter_staff: '员工',
      filter_clear: '清除筛选',
      card_kpi_progress: '各品类 KPI 进度',
      spark_points: '每日 KPI 积分趋势',
      spark_rev: '每日营业额趋势',
      spark_center: 'Center SO 每日节奏',
      spark_gcsm: 'GCSM 服务每日节奏',
      card_dynamic_trend: '动态趋势与目标进度追踪',
      card_staff_trend: '员工每日贡献趋势',
      card_mom_title: '上月同期对比（销量与营业额）',
      card_bar: '目标 vs 实际达成对比图',
      card_alerts: '管理预警',
      card_insights: '预警与行动建议',
      card_inventory: '销售策略与库存型号管理',
      card_trend: '每日营业额与积分趋势',
      card_donut: '积分构成',
      card_top_products: '热销产品 / 机型 TOP 10',
      card_target_edit: '月度目标设置',
      lbl_select_month: '适用月份',
      btn_save_target: '保存目标',
      btn_reset_target: '恢复默认',
      menu_settings: '界面设置',
      settings_color_mode: '颜色模式',
      mode_auto: '自动',
      mode_dark: '深色',
      mode_light: '浅色',
      settings_theme_color: '主题配色',
      color_default: '默认蓝',
      color_green: 'OPPO 翠绿',
      color_purple: '皇家紫',
      color_cyan: '海洋青',
      color_pink: '宝石红',
      settings_sidebar: '侧边栏样式',
      sidebar_expanded: '展开',
      sidebar_mini: '收起',
      season_btn_label: '新春',
      xmas_badge: '2027 新春快乐 • 万事如意',
      settings_season: '节日主题',
      season_christmas: '新春主题',
      season_none: '标准模式',
      btn_reset_theme: '恢复默认界面'
    }
  };

  let prefs = { ...DEFAULT_PREFS };
  let mediaQuery = null;
  let snowRafId = null;
  let snowFlakes = [];
  let snowInitialized = false;

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          mode: ['light', 'dark', 'auto'].includes(parsed.mode) ? parsed.mode : 'light',
          palette: /^theme-color-(default|green|purple|cyan|pink)$/.test(parsed.palette)
            ? parsed.palette
            : 'theme-color-default',
          sidebar: parsed.sidebar === 'mini' ? 'mini' : 'expanded',
          // Tự động nâng cấp người dùng cũ từ 'christmas' sang chủ đề 'tet'
          season: parsed.season === 'none' ? 'none' : 'tet'
        };
      }
    } catch (e) { /* ignore */ }
    return { ...DEFAULT_PREFS };
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (e) { /* ignore */ }
  }

  function resolveEffectiveTheme(mode) {
    if (mode === 'dark') return 'dark';
    if (mode === 'auto') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  }

  function stopSnowEffect() {
    if (snowRafId !== null) {
      cancelAnimationFrame(snowRafId);
      snowRafId = null;
    }
    const canvas = document.getElementById('hopeSnowCanvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function createFlake(width, height, spawnAtTop) {
    const isPeach = Math.random() < 0.32;
    return {
      x: Math.random() * width,
      y: spawnAtTop ? -16 - Math.random() * 44 : Math.random() * height,
      size: 4.5 + Math.random() * 4.5,
      vy: 0.45 + Math.random() * 0.72,
      phase: Math.random() * Math.PI * 2,
      driftAmp: 0.35 + Math.random() * 0.55,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.025,
      alpha: 0.62 + Math.random() * 0.32,
      isPeach
    };
  }

  function drawBlossom(ctx, f, isDark) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    const petalColor = f.isPeach
      ? (isDark ? `rgba(253, 164, 175, ${f.alpha.toFixed(2)})` : `rgba(244, 114, 182, ${(f.alpha * 0.88).toFixed(2)})`)
      : (isDark ? `rgba(253, 224, 71, ${f.alpha.toFixed(2)})` : `rgba(250, 204, 21, ${(f.alpha * 0.92).toFixed(2)})`);
    const coreColor = f.isPeach
      ? `rgba(253, 224, 71, ${Math.min(1, f.alpha + 0.1).toFixed(2)})`
      : `rgba(220, 38, 38, ${Math.min(1, f.alpha + 0.1).toFixed(2)})`;
    const pr = f.size * 0.42;
    const dist = f.size * 0.46;
    ctx.fillStyle = petalColor;
    for (let k = 0; k < 5; k += 1) {
      const ang = (k * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, f.size * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = coreColor;
    ctx.fill();
    ctx.restore();
  }

  function syncSnowEffect() {
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefs.season !== 'tet' || document.hidden || reduced) {
      stopSnowEffect();
      return;
    }
    const canvas = document.getElementById('hopeSnowCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 800;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const targetCount = w < 768 ? 16 : 26;
      if (!snowFlakes.length || Math.abs(snowFlakes.length - targetCount) > 5) {
        snowFlakes = Array.from({ length: targetCount }, () => createFlake(w, h, false));
      }
    };

    if (!snowInitialized) {
      snowInitialized = true;
      window.addEventListener('resize', () => {
        if (prefs.season === 'tet') resize();
      });
      document.addEventListener('visibilitychange', syncSnowEffect);
    }
    resize();

    if (snowRafId !== null) return;
    const renderFrame = () => {
      if (prefs.season !== 'tet' || document.hidden) {
        stopSnowEffect();
        return;
      }
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 800;
      const isDark = resolveEffectiveTheme(prefs.mode) === 'dark';
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < snowFlakes.length; i += 1) {
        const f = snowFlakes[i];
        f.phase += 0.016;
        f.y += f.vy;
        f.x += Math.sin(f.phase) * f.driftAmp;
        f.rot += f.vrot;
        if (f.y > h + 20) {
          snowFlakes[i] = createFlake(w, h, true);
          continue;
        }
        if (f.x < -16) f.x = w + 14;
        if (f.x > w + 16) f.x = -14;
        drawBlossom(ctx, f, isDark);
      }
      snowRafId = requestAnimationFrame(renderFrame);
    };
    snowRafId = requestAnimationFrame(renderFrame);
  }

  function applyTheme(refreshCharts = false) {
    const effective = resolveEffectiveTheme(prefs.mode);
    const isTet = prefs.season === 'tet';
    const html = document.documentElement;
    html.setAttribute('data-bs-theme', effective);
    html.setAttribute('data-hope-color', prefs.palette);
    html.setAttribute('data-hope-season', prefs.season);

    document.body.classList.toggle('sidebar-mini', prefs.sidebar === 'mini');

    // Sync Settings Drawer button states
    document.querySelectorAll('[data-hope-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-hope-mode') === prefs.mode);
    });
    document.querySelectorAll('[data-hope-palette]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-hope-palette') === prefs.palette);
    });
    document.querySelectorAll('[data-hope-sidebar]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-hope-sidebar') === prefs.sidebar);
    });
    document.querySelectorAll('[data-hope-season]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-hope-season') === prefs.season);
    });

    const seasonQuickBtn = document.getElementById('hopeSeasonToggleBtn');
    if (seasonQuickBtn) {
      seasonQuickBtn.classList.toggle('active', isTet);
      seasonQuickBtn.setAttribute('aria-pressed', String(isTet));
    }

    // Sync Quick Theme Toggle icon in top navbar (replace <i> cleanly so Lucide re-renders SVG)
    const quickBtn = document.getElementById('hopeThemeQuickToggle');
    if (quickBtn) {
      quickBtn.innerHTML =
        effective === 'dark'
          ? '<i data-lucide="sun" class="w-4 h-4"></i>'
          : '<i data-lucide="moon" class="w-4 h-4"></i>';
    }

    // Update Chart.js defaults for crisp readability in Dark/Light mode
    if (typeof window.Chart !== 'undefined') {
      window.Chart.defaults.color = effective === 'dark' ? '#cbd5e1' : '#475569';
      window.Chart.defaults.borderColor = effective === 'dark' ? '#2e354d' : '#e2e8f0';
    }

    if (refreshCharts && typeof window.refreshDashboardCharts === 'function') {
      window.refreshDashboardCharts();
    }
    syncSnowEffect();
    if (window.lucide) window.lucide.createIcons();
  }

  function activateTab(tabId) {
    if (window.SupabaseAuth && typeof window.SupabaseAuth.navigateTo === 'function') {
      window.SupabaseAuth.navigateTo(tabId);
    } else {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-tab') === tabId);
      });
      document.querySelectorAll('[data-sidebar-tab]').forEach((el) => {
        el.classList.toggle('active', el.getAttribute('data-sidebar-tab') === tabId);
      });
      document.querySelectorAll('.tab-content').forEach((sec) => sec.classList.add('hidden'));
      document.getElementById(`tab-${tabId}`)?.classList.remove('hidden');
    }
    // Auto-close mobile drawer after selecting a tab
    document.body.classList.remove('sidebar-open');
    if (tabId === 'all-regions' && window.AllRegionsHub && typeof window.AllRegionsHub.load === 'function') {
      window.AllRegionsHub.load(false);
    }
  }
  window.activateOppoTab = activateTab;

  function setOppoLanguage(lang, options = {}) {
    const code = I18N[lang] ? lang : 'vi';
    const dict = I18N[code];
    document.documentElement.lang = code;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) el.textContent = dict[key];
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (dict[key]) el.setAttribute('placeholder', dict[key]);
    });
    if (window.OppoI18n && typeof window.OppoI18n.applyLanguage === 'function') {
      window.OppoI18n.applyLanguage(code, { persist: options.persist !== false });
    }
    const badge = document.getElementById('currentLangBadge');
    if (badge) badge.textContent = code === 'zh' ? '中文' : code.toUpperCase();
    document.getElementById('langDropdownMenu')?.classList.add('hidden');
    if (window.lucide) window.lucide.createIcons();
  }
  window.setOppoLanguage = setOppoLanguage;

  function openSettingsDrawer() {
    if (window.GeminiCopilot && typeof window.GeminiCopilot.closeDrawer === 'function') {
      window.GeminiCopilot.closeDrawer();
    }
    document.getElementById('hopeSettingsBackdrop')?.classList.remove('hidden');
    document.getElementById('hopeSettingsDrawer')?.classList.add('open');
  }

  function closeSettingsDrawer() {
    document.getElementById('hopeSettingsBackdrop')?.classList.add('hidden');
    document.getElementById('hopeSettingsDrawer')?.classList.remove('open');
  }

  function init() {
    prefs = loadPrefs();
    applyTheme(false);

    const yearEl = document.getElementById('hopeFooterYear');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    // Watch OS color scheme when mode === 'auto'
    if (window.matchMedia) {
      mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => {
        if (prefs.mode === 'auto') applyTheme(true);
      };
      if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onChange);
      else if (mediaQuery.addListener) mediaQuery.addListener(onChange);
    }

    // Sidebar desktop mini toggle
    document.getElementById('hopeSidebarToggle')?.addEventListener('click', () => {
      prefs.sidebar = prefs.sidebar === 'mini' ? 'expanded' : 'mini';
      savePrefs();
      applyTheme(false);
    });

    // Mobile sidebar open/close
    document.getElementById('hopeMobileMenuBtn')?.addEventListener('click', () => {
      document.body.classList.toggle('sidebar-open');
    });
    document.getElementById('hopeSidebarBackdrop')?.addEventListener('click', () => {
      document.body.classList.remove('sidebar-open');
    });

    // Sidebar tab links & logo home link
    document.querySelectorAll('[data-sidebar-tab]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const tabId = link.getAttribute('data-sidebar-tab');
        if (tabId) activateTab(tabId);
      });
    });
    document.querySelector('[data-sidebar-home="true"]')?.addEventListener('click', (e) => {
      e.preventDefault();
      activateTab('overview');
    });

    // Sidebar AI Copilot button
    document.getElementById('sidebarOpenAiBtn')?.addEventListener('click', () => {
      document.body.classList.remove('sidebar-open');
      if (window.GeminiCopilot) {
        window.GeminiCopilot.openDrawer();
      }
    });

    // Global Quick Search -> jump to Đối soát đơn hàng (#transactions) and filter live
    const globalSearch = document.getElementById('globalQuickSearch');
    const txSearch = document.getElementById('txSearchInput');
    if (globalSearch && txSearch) {
      globalSearch.addEventListener('input', () => {
        txSearch.value = globalSearch.value;
        if (globalSearch.value.trim()) {
          activateTab('transactions');
        }
        txSearch.dispatchEvent(new Event('input'));
      });
    }

    // Language Switcher Dropdown
    const langBtn = document.getElementById('langDropdownBtn');
    const langMenu = document.getElementById('langDropdownMenu');
    if (langBtn && langMenu) {
      langBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isHidden = langMenu.classList.toggle('hidden');
        langBtn.setAttribute('aria-expanded', String(!isHidden));
      });
      document.addEventListener('click', (e) => {
        if (!langMenu.classList.contains('hidden') && !langMenu.contains(e.target) && !langBtn.contains(e.target)) {
          langMenu.classList.add('hidden');
          langBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }
    document.querySelectorAll('.lang-option').forEach((item) => {
      item.addEventListener('click', () => {
        setOppoLanguage(item.getAttribute('data-lang'));
      });
    });

    // Quick Festive Season Toggle (Tết Nguyên Đán / Tiêu chuẩn)
    document.getElementById('hopeSeasonToggleBtn')?.addEventListener('click', () => {
      prefs.season = prefs.season === 'tet' ? 'none' : 'tet';
      savePrefs();
      applyTheme(true);
      window.showToast?.(
        prefs.season === 'tet'
          ? 'Đã bật giao diện Tết Nguyên Đán 2027 — Chúc Mừng Năm Mới!'
          : 'Đã chuyển về giao diện tiêu chuẩn.',
        'info'
      );
    });

    // Quick Light/Dark Toggle in Top Navbar
    document.getElementById('hopeThemeQuickToggle')?.addEventListener('click', () => {
      const eff = resolveEffectiveTheme(prefs.mode);
      prefs.mode = eff === 'dark' ? 'light' : 'dark';
      savePrefs();
      applyTheme(true);
    });

    // Hope UI Settings Offcanvas Drawer
    document.getElementById('hopeSettingsBtn')?.addEventListener('click', openSettingsDrawer);
    document.getElementById('hopeSettingsClose')?.addEventListener('click', closeSettingsDrawer);
    document.getElementById('hopeSettingsBackdrop')?.addEventListener('click', closeSettingsDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSettingsDrawer();
    });

    document.querySelectorAll('[data-hope-season]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSeason = btn.getAttribute('data-hope-season') === 'none' ? 'none' : 'tet';
        prefs.season = nextSeason;
        savePrefs();
        applyTheme(true);
      });
    });

    document.querySelectorAll('[data-hope-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        prefs.mode = btn.getAttribute('data-hope-mode') || 'light';
        savePrefs();
        applyTheme(true);
      });
    });

    document.querySelectorAll('[data-hope-palette]').forEach((btn) => {
      btn.addEventListener('click', () => {
        prefs.palette = btn.getAttribute('data-hope-palette') || 'theme-color-default';
        savePrefs();
        applyTheme(true);
      });
    });

    document.querySelectorAll('[data-hope-sidebar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        prefs.sidebar = btn.getAttribute('data-hope-sidebar') === 'mini' ? 'mini' : 'expanded';
        savePrefs();
        applyTheme(false);
      });
    });

    document.getElementById('hopeResetThemeBtn')?.addEventListener('click', () => {
      prefs = { ...DEFAULT_PREFS };
      savePrefs();
      applyTheme(true);
      window.showToast?.('Đã khôi phục giao diện Hope UI mặc định.', 'info');
    });

    // Restore saved language (default VI)
    const savedLang = window.OppoI18n?.loadSavedLang ? window.OppoI18n.loadSavedLang() : 'vi';
    setOppoLanguage(savedLang || 'vi', { persist: false });
  }

  function setSeason(nextSeason) {
    prefs.season = nextSeason === 'none' ? 'none' : 'tet';
    savePrefs();
    applyTheme(true);
  }

  window.HopeUI = {
    applyTheme,
    setSeason,
    activateTab,
    setOppoLanguage,
    openSettingsDrawer,
    closeSettingsDrawer,
    getPrefs: () => ({ ...prefs }),
    isDark: () => resolveEffectiveTheme(prefs.mode) === 'dark'
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
