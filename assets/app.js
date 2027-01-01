/**
 * Store KPI, Sales & Inventory Analytics Dashboard — Giao diện và điều phối nghiệp vụ chính.
 */
(function () {
  const charts = {};

  const fmtNumber = (n) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(Number(n) || 0);
  const fmtCurrency = (n) =>
    new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(n) || 0);
  const fmtPercent = (n) => `${((Number(n) || 0) * 100).toFixed(1)}%`;
  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Thống nhất quy tắc doanh thu: ưu tiên doanh thu bán lẻ cho Center SO, giá bán lẻ cho GCSM SO
  const getCenterRevenue = (r) => {
    if (r && r.receivable !== undefined && r.receivable !== null && r.receivable !== '') {
      return Number(r.receivable) || 0;
    }
    return Number(r?.retail_revenue) || 0;
  };
  const getGcsmRevenue = (r) => ((Number(r?.points) || 0) > 0 ? Number(r?.retail_price) || 0 : 0);

  let lastCommissionLedger = null;

  function getActiveStoreTotalTarget(data) {
    const totalCat = (data?.categories || []).find((c) => c.key === 'TOTAL');
    return Math.max(0, Number(totalCat?.target) || 0);
  }

  function computeActiveCommissionLedger() {
    const data = window.AppStore.state.data;
    if (!data || !window.CommissionEngine) return null;
    const activeMonth = document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);
    const from = document.getElementById('dashFrom')?.value || '';
    const to = document.getElementById('dashTo')?.value || '';
    const staff = document.getElementById('dashStaff')?.value || 'ALL';
    const auth = window.SupabaseAuth?.getState ? window.SupabaseAuth.getState() : { members: [] };
    const getStoreTargetForMonth = (ym) => {
      const res = window.AppStore.getTargetsForDisplay(ym);
      const val = res?.values?.TOTAL;
      if (val !== undefined && val !== null && Number(val) >= 0) return Number(val);
      return getActiveStoreTotalTarget(data);
    };

    lastCommissionLedger = window.CommissionEngine.computeCommissionLedger({
      data,
      defaultStoreTarget: getActiveStoreTotalTarget(data),
      getStoreTargetForMonth,
      activeMonth,
      dateFrom: from,
      dateTo: to,
      staffFilter: staff,
      members: auth.members || []
    });
    return lastCommissionLedger;
  }

  function getOrderCommissionEntry(r, srcLabel) {
    if (!lastCommissionLedger) computeActiveCommissionLedger();
    if (!lastCommissionLedger) return null;
    const rows = lastCommissionLedger.allEntries || [];
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].source === srcLabel && rows[i].record === r) return rows[i];
    }
    return null;
  }

  function resolvePrimaryStaffName(r, src) {
    const entry = getOrderCommissionEntry(r, src);
    if (entry?.primaryStaff) return entry.primaryStaff;
    return src === 'CENTER' ? resolveStaff(r.kpi_staff || r.creator) : resolveStaff(r.creator);
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    const bg =
      type === 'success'
        ? 'bg-emerald-700/95 text-white'
        : type === 'error'
        ? 'bg-rose-600/95 text-white'
        : 'bg-slate-800/95 text-white';
    const iconSvg =
      type === 'success'
        ? '<svg class="w-4 h-4 shrink-0 text-emerald-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
        : type === 'error'
        ? '<svg class="w-4 h-4 shrink-0 text-rose-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>'
        : '<svg class="w-4 h-4 shrink-0 text-sky-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
    toast.className = `lucian-toast ${bg} pl-3.5 pr-2.5 py-3 rounded-xl shadow-xl text-xs sm:text-sm font-medium flex items-center gap-2.5 max-w-sm`;
    const bodySpan = document.createElement('span');
    bodySpan.className = 'flex-1 leading-snug';
    bodySpan.textContent = message;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Đóng thông báo');
    closeBtn.className = 'p-1 rounded-lg hover:bg-white/15 text-white/80 hover:text-white transition shrink-0';
    closeBtn.innerHTML = '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    const bar = document.createElement('span');
    bar.className = 'lucian-toast-bar';
    toast.innerHTML = iconSvg;
    toast.appendChild(bodySpan);
    toast.appendChild(closeBtn);
    toast.appendChild(bar);
    container.appendChild(toast);

    const dismiss = () => {
      if (toast.dataset.closing) return;
      toast.dataset.closing = '1';
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px) scale(0.97)';
      setTimeout(() => toast.remove(), 260);
    };
    closeBtn.addEventListener('click', dismiss);
    setTimeout(dismiss, 3800);
  }
  window.showToast = showToast;

  function resolveStaff(v) {
    const raw = String(v || '').trim();
    if (!raw) return 'Chưa xác định';
    return raw.replace(/（[^）]*）|\([^)]*\)/g, '').trim() || 'Chưa xác định';
  }

  function filterRecords(src, includeStaff = true) {
    const data = window.AppStore.state.data;
    if (!data) return [];
    const rows = src === 'CENTER' ? data.centerRecords || [] : data.gcsmRecords || [];
    const from = document.getElementById('dashFrom')?.value || '';
    const to = document.getElementById('dashTo')?.value || '';
    const staff = includeStaff ? document.getElementById('dashStaff')?.value || 'ALL' : 'ALL';

    return rows.filter((r) => {
      const eligible =
        src === 'CENTER' ? window.RuleEngine.isCenterSales(r) : window.RuleEngine.isEligibleGcsm(r);
      if (!eligible) return false;
      const d = String(r.date || r.time || '').slice(0, 10);
      if ((from || to) && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (staff !== 'ALL') {
        const name = resolvePrimaryStaffName(r, src);
        if (window.RuleEngine.normStaff(name) !== window.RuleEngine.normStaff(staff)) return false;
      }
      return true;
    });
  }

  function recalculateActuals() {
    const data = window.AppStore.state.data;
    if (!data || !Array.isArray(data.categories)) return;
    // KPI cửa hàng tính trên tất cả nhân viên (có lọc theo khoảng ngày đang chọn)
    const rows = [...filterRecords('CENTER', false), ...filterRecords('GCSM', false)];
    const totals = {};
    rows.forEach((r) => {
      const k = window.RuleEngine.normKey(r.type || r.category || '');
      if (k) totals[k] = (totals[k] || 0) + (Number(r.points) || 0);
    });
    data.categories.forEach((c) => {
      const k = window.RuleEngine.normKey(c.key || c.name || '');
      c.actual =
        k === 'total'
          ? rows.reduce((s, r) => s + (Number(r.points) || 0), 0)
          : totals[k] || 0;
    });
  }

  function updateHeaderAndBadges() {
    const data = window.AppStore.state.data;
    const branding = window.AppStore.getActiveBranding();
    const titleEl = document.getElementById('shopTitle');
    const subEl = document.getElementById('shopSubtitle');
    const brandEl = document.getElementById('brandBadgeText');
    const fileEl = document.getElementById('currentFileName');
    const updatedEl = document.getElementById('lastUpdatedText');
    const countEl = document.getElementById('recordCountSummary');
    const badgeEl = document.getElementById('storageBadge');

    if (titleEl) titleEl.textContent = branding.shopName;
    if (subEl) subEl.textContent = branding.subtitle;
    if (brandEl) brandEl.textContent = branding.brandCode;
    document.title = `${branding.shopName} — Hope UI Dashboard`;

    const sideFootTitleEl = document.getElementById('sidebarFooterTitle');
    const sideFootSubEl = document.getElementById('sidebarFooterSub');
    const footStoreEl = document.getElementById('hopeFooterStore');
    const footRegionEl = document.getElementById('hopeFooterRegion');
    const homeLinkEl = document.querySelector('[data-sidebar-home="true"]');

    if (sideFootTitleEl) sideFootTitleEl.textContent = `OPPO Service ${branding.regionName}`;
    if (sideFootSubEl) sideFootSubEl.textContent = `Khu vực • OPPO ${branding.regionName}`;
    if (footStoreEl) footStoreEl.textContent = branding.shopName;
    if (footRegionEl) footRegionEl.textContent = `OPPO ${branding.regionName}`;
    if (homeLinkEl) homeLinkEl.setAttribute('title', branding.shopName);

    const wsState = window.AppStore.state;
    const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { configured: false, isMember: true, isAdmin: true };
    const isInspectingOther =
      auth.configured &&
      auth.isAdmin &&
      wsState.workspaceScope === 'personal' &&
      wsState.workspaceOwnerId &&
      wsState.workspaceOwnerId !== auth.user?.id;
    const canEditRegion = !isInspectingOther && (!auth.configured || auth.isMember);
    document.getElementById('editRegionBtn')?.classList.toggle('hidden', !canEditRegion);

    if (fileEl) fileEl.textContent = data.meta?.fileName || 'Chưa có dữ liệu upload';
    if (updatedEl) updatedEl.textContent = data.meta?.uploadedAt || '';

    const centerValid = (data.centerRecords || []).filter(window.RuleEngine.isCenterSales).length;
    const gcsmValid = (data.gcsmRecords || []).filter(window.RuleEngine.isEligibleGcsm).length;
    if (countEl) {
      countEl.textContent = `${gcsmValid} giao dịch GCSM SO hoàn tất • ${centerValid} đơn Center SO hiệu lực`;
    }

    const src = window.AppStore.state.storageSource;
    if (badgeEl) {
      if (src === 'supabase') {
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
        badgeEl.innerHTML = '<i data-lucide="cloud" class="w-3.5 h-3.5"></i> Đồng bộ Supabase';
      } else if (src === 'local') {
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
        badgeEl.innerHTML = '<i data-lucide="hard-drive" class="w-3.5 h-3.5"></i> Đã lưu trên trình duyệt';
      } else if (src === 'snapshot') {
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
        badgeEl.innerHTML = '<i data-lucide="globe" class="w-3.5 h-3.5"></i> Dữ liệu công khai (Snapshot)';
      } else if (src === 'demo') {
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-semibold bg-amber-50 text-amber-700 border border-amber-200';
        badgeEl.innerHTML = '<i data-lucide="flask-conical" class="w-3.5 h-3.5"></i> Dữ liệu Demo kiểm thử';
      } else {
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-semibold bg-blue-50 text-blue-700 border border-blue-200';
        badgeEl.innerHTML = '<i data-lucide="database" class="w-3.5 h-3.5"></i> Khởi tạo trống (sẵn sàng nạp file)';
      }
    }

    const cStatus = document.getElementById('mgCenterStatus');
    const gStatus = document.getElementById('mgGcsmStatus');
    if (cStatus) cStatus.textContent = data.meta?.centerFileName || `${(data.centerRecords || []).length} dòng`;
    if (gStatus) gStatus.textContent = data.meta?.gcsmFileName || `${(data.gcsmRecords || []).length} dòng`;
  }

  function populateStaffSelect() {
    const data = window.AppStore.state.data;
    const select = document.getElementById('dashStaff');
    if (!select || !data) return;
    const current = select.value;
    const map = new Map();
    const policy = window.CommissionEngine ? window.CommissionEngine.getPolicy(data) : null;
    [
      ...(data.centerRecords || []).flatMap((r) => [
        resolveStaff(r.kpi_staff_1 || r.kpi_staff || r.creator),
        resolveStaff(r.kpi_staff_2 || ''),
        resolveStaff(r.creator)
      ]),
      ...(data.gcsmRecords || []).map((r) => resolveStaff(r.creator)),
      ...Object.values(policy?.staffProfiles || {}).map((p) => resolveStaff(p.name))
    ]
      .filter((n) => n && n !== 'Chưa xác định')
      .forEach((n) => map.set(window.RuleEngine.normStaff(n), n));

    select.innerHTML =
      '<option value="ALL">Tất cả nhân viên</option>' +
      Array.from(map.values())
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
        .join('');
    if (Array.from(select.options).some((o) => o.value === current)) {
      select.value = current;
    }
  }

  function normalizeInvCategoryGroup(rawCat) {
    const c = String(rawCat || '').trim();
    if (/phone/i.test(c)) return 'Phone';
    if (/iot/i.test(c)) return 'IoT';
    if (/accessor|phu kien|phụ kiện/i.test(c)) return 'Accessories';
    return c || 'Khác';
  }

  function computeInventoryStats(inv) {
    const toNum = window.RuleEngine.toNum;
    const stock = Array.isArray(inv?.stock) ? inv.stock : [];
    const active = stock.filter((r) => toNum(r['Tồn hiện tại']) > 0);
    const sumCol = (rows) => rows.reduce((s, r) => s + toNum(r['Tồn hiện tại']), 0);
    const total = sumCol(active);
    const retail = sumCol(active.filter((r) => String(r['Loại'] || '').toLowerCase() === 'retailer'));
    const demo = sumCol(active.filter((r) => String(r['Loại'] || '').toLowerCase() === 'demo'));
    const phone = sumCol(active.filter((r) => /phone/i.test(r['Hạng mục'] || '')));
    const iot = sumCol(active.filter((r) => /iot/i.test(r['Hạng mục'] || '')));
    const access = sumCol(active.filter((r) => /accessor/i.test(r['Hạng mục'] || '')));

    const soldMap = {};
    [...filterRecords('CENTER', false), ...filterRecords('GCSM', false)].forEach((r) => {
      const qty = toNum(r.qty);
      [r.model, r.product].forEach((label) => {
        const k = window.RuleEngine.normKey(label);
        if (k) soldMap[k] = (soldMap[k] || 0) + qty;
      });
    });

    const modelsMap = new Map();
    active.forEach((r) => {
      const qty = toNum(r['Tồn hiện tại']);
      const name = String(
        r['Tên sản phẩm'] || r['Product'] || r['Product Details'] || r['Model'] || r['Tên hàng'] || r['Mã hàng'] || 'Chưa rõ'
      ).trim();
      const cat = normalizeInvCategoryGroup(r['Hạng mục'] || r['Category']);
      const isDemo = String(r['Loại'] || '').toLowerCase() === 'demo';
      const color = String(r['Màu'] || r['Color'] || '').trim();
      const key = `${window.RuleEngine.normKey(name)}::${cat}`;
      let item = modelsMap.get(key);
      if (!item) {
        item = {
          name,
          category: cat,
          total: 0,
          retail: 0,
          demo: 0,
          colorsSet: new Set()
        };
        modelsMap.set(key, item);
      }
      item.total += qty;
      if (isDemo) item.demo += qty;
      else item.retail += qty;
      if (color) item.colorsSet.add(color);
    });

    const models = Array.from(modelsMap.values())
      .map((m) => {
        const normName = window.RuleEngine.normKey(m.name);
        const mappedModel = window.RuleEngine.ruleFor(m.name)?.model;
        const normMapped = mappedModel ? window.RuleEngine.normKey(mappedModel) : '';
        const hasSold =
          Object.prototype.hasOwnProperty.call(soldMap, normName) ||
          (normMapped && Object.prototype.hasOwnProperty.call(soldMap, normMapped));
        const sold = hasSold ? (soldMap[normName] || (normMapped ? soldMap[normMapped] : 0) || 0) : null;
        return {
          name: m.name,
          category: m.category,
          total: m.total,
          retail: m.retail,
          demo: m.demo,
          colors: Array.from(m.colorsSet),
          sold
        };
      })
      .sort((a, b) => b.total - a.total || b.retail - a.retail || a.name.localeCompare(b.name, 'vi'));

    return {
      hasAny: stock.length > 0,
      hasStock: stock.length > 0,
      stock,
      active,
      total,
      retail,
      demo,
      phone,
      iot,
      access,
      models
    };
  }

  function renderHeroCards() {
    const data = window.AppStore.state.data;
    const totalCat = data.categories.find((c) => c.key === 'TOTAL') || { target: 0, actual: 0 };
    const phoneCat = data.categories.find((c) => c.key === 'PHONE') || { target: 0, actual: 0 };
    const totalPct = totalCat.target > 0 ? totalCat.actual / totalCat.target : 0;
    const phonePct = phoneCat.target > 0 ? phoneCat.actual / phoneCat.target : 0;

    // Lọc theo ngày giống Category Grid (không lọc nhân viên để giữ KPI cửa hàng)
    const centerRows = filterRecords('CENTER', false);
    const gcsmRows = filterRecords('GCSM', false);
    const centerRev = centerRows.reduce((s, r) => s + getCenterRevenue(r), 0);
    const gcsmRev = gcsmRows.reduce((s, r) => s + getGcsmRevenue(r), 0);
    const totalRev = centerRev + gcsmRev;

    const a7Count = centerRows.filter((r) => /a7\s*pro/i.test(r.model || r.product || '')).reduce((s, r) => s + (Number(r.qty) || 0), 0);
    const invStats = computeInventoryStats(window.AppStore.state.inventory);

    const cards = [
      {
        title: 'TỔNG ĐIỂM HOÀN THÀNH',
        value: `${fmtNumber(totalCat.actual)} / ${fmtNumber(totalCat.target)}`,
        sub: `Đạt ${fmtPercent(totalPct)} chỉ tiêu tháng`,
        badge: totalPct >= 1 ? 'Vượt Target' : 'Đang chạy',
        badgeColor: totalPct >= 1 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800',
        icon: 'award',
        iconBg: 'bg-[#e8f5ee] text-[#046A38]'
      },
      {
        title: 'ĐIỂM BÁN PHONE',
        value: `${fmtNumber(phoneCat.actual)} / ${fmtNumber(phoneCat.target)}`,
        sub: `Hoàn thành ${fmtPercent(phonePct)} • A7 Pro: ${fmtNumber(a7Count)} máy`,
        badge: phonePct >= 1 ? 'Hoàn thành' : 'Cần tăng tốc',
        badgeColor: phonePct >= 1 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800',
        icon: 'smartphone',
        iconBg: 'bg-[#e8f5ee] text-[#046A38]'
      },
      {
        title: 'DOANH THU BÁN LẺ GHI NHẬN',
        value: fmtCurrency(totalRev),
        sub: `Center SO: ${fmtCurrency(centerRev)} • GCSM: ${fmtCurrency(gcsmRev)}`,
        badge: 'Theo bộ lọc ngày',
        badgeColor: 'bg-[#e8f5ee] text-[#046A38]',
        icon: 'banknote',
        iconBg: 'bg-[#e8f5ee] text-[#046A38]'
      }
    ];

    document.getElementById('heroKpiCards').innerHTML = cards
      .map(
        (c) => `
      <div ${c.id ? `id="${c.id}"` : ''} ${c.action ? `data-hero-action="${c.action}" role="button" tabindex="0"` : ''} class="lucian-kpi-card bg-white rounded-2xl border border-slate-200 p-5 shadow-sm ${c.action ? 'cursor-pointer hover:border-amber-300' : ''}">
        <div class="flex items-start justify-between">
          <div class="lucian-kpi-icon p-2.5 rounded-xl ${c.iconBg}">
            <i data-lucide="${c.icon}" class="w-5 h-5"></i>
          </div>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${c.badgeColor}">${c.badge}</span>
        </div>
        <div class="mt-4">
          <p class="text-[11px] font-bold tracking-wider text-[#008B56] dark:text-emerald-300 uppercase">${c.title}</p>
          <p class="lucian-kpi-val text-lg sm:text-xl font-extrabold text-[#046A38] dark:text-emerald-200 mt-1">${c.value}</p>
          <p class="text-xs font-medium text-[#046A38]/80 dark:text-slate-300 mt-1">${c.sub}</p>
        </div>
      </div>`
      )
      .join('');
  }

  function renderCategoryGrid() {
    const subCats = window.AppStore.state.data.categories.filter((c) => c.key !== 'TOTAL');
    document.getElementById('categoryProgressGrid').innerHTML = subCats
      .map((cat) => {
        const pct = cat.target > 0 ? cat.actual / cat.target : cat.actual > 0 ? 1 : 0;
        const pctDisplay = cat.target > 0 ? `${(pct * 100).toFixed(1)}%` : cat.actual > 0 ? '100%' : '0%';
        const barWidth = Math.min(pct * 100, 100);

        let barColor = 'bg-emerald-500';
        let textColor = 'text-emerald-700';
        let bgBadge = 'bg-emerald-50';
        if (cat.target > 0 && pct < 0.8) {
          barColor = 'bg-rose-500';
          textColor = 'text-rose-700';
          bgBadge = 'bg-rose-50';
        } else if (cat.target > 0 && pct < 1) {
          barColor = 'bg-amber-500';
          textColor = 'text-amber-700';
          bgBadge = 'bg-amber-50';
        }

        return `
        <div class="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-white transition">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-bold text-slate-800">${esc(cat.name)}</span>
            <span class="text-xs font-bold px-2 py-0.5 rounded-md ${bgBadge} ${textColor}">${pctDisplay}</span>
          </div>
          <div class="flex items-baseline justify-between text-xs mb-2">
            <span class="text-slate-500">Thực đạt: <strong class="text-slate-900 text-sm">${fmtNumber(cat.actual)}</strong></span>
            <span class="text-slate-500">Target: <strong class="text-slate-700">${fmtNumber(cat.target)}</strong></span>
          </div>
          <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
            <div class="h-full ${barColor} progress-bar-fill rounded-full" style="width: ${barWidth}%"></div>
          </div>
        </div>`;
      })
      .join('');
  }

  function destroyChart(id) {
    if (charts[id]) {
      charts[id].destroy();
      delete charts[id];
    }
  }

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-bs-theme') === 'dark';
  }

  let overviewTrendView = 'pace'; // 'pace' | 'daily' | 'weekday' | 'category'
  let overviewTrendMetric = 'points'; // 'points' | 'revenue' | 'qty'
  let staffTrendMetric = 'points'; // 'points' | 'revenue' | 'qty'

  function getHopePrimaryHex() {
    try {
      const val = getComputedStyle(document.documentElement).getPropertyValue('--hope-primary').trim();
      if (/^#[0-9a-f]{6}$/i.test(val)) return val;
    } catch (e) { /* ignore */ }
    return '#3a57e8';
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || '#3a57e8').replace('#', '');
    if (clean.length !== 6) return `rgba(58, 87, 232, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function listCalendarDates(minIso, maxIso, maxDays = 45) {
    if (!minIso || !maxIso) return [];
    const start = new Date(minIso + 'T00:00:00');
    const end = new Date(maxIso + 'T00:00:00');
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];
    const diffDays = Math.round((end - start) / 86400000) + 1;
    const effectiveStart = diffDays > maxDays ? new Date(end.getTime() - (maxDays - 1) * 86400000) : start;
    const out = [];
    for (let d = new Date(effectiveStart); d <= end; d.setDate(d.getDate() + 1)) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      out.push(`${y}-${m}-${day}`);
    }
    return out;
  }

  function buildDailyAggSeries(centerRows, gcsmRows) {
    const map = {};
    const ensure = (iso) => {
      if (!map[iso]) {
        map[iso] = {
          points: 0,
          revenue: 0,
          qty: 0,
          centerOrders: 0,
          gcsmOrders: 0,
          byCat: { PHONE: 0, 'OPPO CARE': 0, 'TAI NGHE': 0, MDCL: 0, OTHER: 0 }
        };
      }
      return map[iso];
    };
    const normCatBucket = (rawType) => {
      const k = window.RuleEngine.normKey(rawType || '');
      if (k === 'phone') return 'PHONE';
      if (k === 'oppo care') return 'OPPO CARE';
      if (k === 'tai nghe') return 'TAI NGHE';
      if (k === 'mdcl') return 'MDCL';
      return 'OTHER';
    };

    centerRows.forEach((r) => {
      const iso = String(r.date || r.time || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const b = ensure(iso);
      const pts = Number(r.points) || 0;
      const rev = getCenterRevenue(r);
      const qty = Number(r.qty) || 0;
      b.points += pts;
      b.revenue += rev;
      b.qty += qty;
      b.centerOrders += 1;
      const catKey = normCatBucket(r.type || r.category);
      b.byCat[catKey] += overviewTrendMetric === 'revenue' ? rev : overviewTrendMetric === 'qty' ? qty : pts;
    });

    gcsmRows.forEach((r) => {
      const iso = String(r.date || r.time || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const b = ensure(iso);
      const pts = Number(r.points) || 0;
      const rev = getGcsmRevenue(r);
      const qty = Number(r.qty) || 0;
      b.points += pts;
      b.revenue += rev;
      b.qty += qty;
      b.gcsmOrders += 1;
      const catKey = normCatBucket(r.type || r.category);
      b.byCat[catKey] += overviewTrendMetric === 'revenue' ? rev : overviewTrendMetric === 'qty' ? qty : pts;
    });

    const rawDates = Object.keys(map).sort();
    const dates = rawDates.length ? listCalendarDates(rawDates[0], rawDates[rawDates.length - 1], 45) : [];
    return { dates, rawDates, map };
  }

  function renderSparklineCards() {
    const centerRows = filterRecords('CENTER', true);
    const gcsmRows = filterRecords('GCSM', true);
    const { dates, rawDates, map } = buildDailyAggSeries(centerRows, gcsmRows);
    const dark = isDarkTheme();
    const primary = getHopePrimaryHex();

    const formatDeltaBadge = (series) => {
      if (series.length < 2) return { text: series.length ? 'Ngày đầu' : '—', cls: 'bg-slate-100 text-slate-600' };
      const cur = series[series.length - 1] || 0;
      const prev = series[series.length - 2] || 0;
      if (prev === 0 && cur === 0) return { text: '0%', cls: 'bg-slate-100 text-slate-500' };
      if (prev === 0 && cur > 0) return { text: '▲ Mới', cls: 'bg-emerald-100 text-emerald-700' };
      const pct = ((cur - prev) / prev) * 100;
      if (pct > 0.5) return { text: `▲ +${pct.toFixed(0)}%`, cls: 'bg-emerald-100 text-emerald-700' };
      if (pct < -0.5) return { text: `▼ ${pct.toFixed(0)}%`, cls: 'bg-rose-100 text-rose-700' };
      return { text: '0%', cls: 'bg-slate-100 text-slate-600' };
    };

    const labels = dates.length ? dates.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`) : ['—', '—'];
    const configs = [
      {
        chartId: 'sparkChartPoints',
        valId: 'sparkValPoints',
        deltaId: 'sparkDeltaPoints',
        color: primary,
        data: dates.length ? dates.map((d) => Number((map[d]?.points || 0).toFixed(1))) : [0, 0],
        totalText: `${fmtNumber(rawDates.reduce((s, d) => s + (map[d]?.points || 0), 0))} điểm`,
        unit: 'điểm',
        fmtPoint: (v) => `${fmtNumber(v)} điểm`
      },
      {
        chartId: 'sparkChartRev',
        valId: 'sparkValRev',
        deltaId: 'sparkDeltaRev',
        color: '#059669',
        data: dates.length ? dates.map((d) => Math.round(map[d]?.revenue || 0)) : [0, 0],
        totalText: fmtCurrency(rawDates.reduce((s, d) => s + (map[d]?.revenue || 0), 0)),
        unit: 'VND',
        fmtPoint: (v) => fmtCurrency(v)
      },
      {
        chartId: 'sparkChartCenter',
        valId: 'sparkValCenter',
        deltaId: 'sparkDeltaCenter',
        color: '#0284c7',
        data: dates.length ? dates.map((d) => map[d]?.centerOrders || 0) : [0, 0],
        totalText: `${fmtNumber(centerRows.length)} đơn`,
        unit: 'đơn',
        fmtPoint: (v) => `${fmtNumber(v)} đơn Center`
      },
      {
        chartId: 'sparkChartGcsm',
        valId: 'sparkValGcsm',
        deltaId: 'sparkDeltaGcsm',
        color: '#7c3aed',
        data: dates.length ? dates.map((d) => map[d]?.gcsmOrders || 0) : [0, 0],
        totalText: `${fmtNumber(gcsmRows.length)} đơn`,
        unit: 'đơn',
        fmtPoint: (v) => `${fmtNumber(v)} đơn GCSM`
      }
    ];

    configs.forEach((cfg) => {
      const canvas = document.getElementById(cfg.chartId);
      if (!canvas) return;
      const valEl = document.getElementById(cfg.valId);
      const deltaEl = document.getElementById(cfg.deltaId);
      if (valEl) valEl.textContent = cfg.totalText;
      const delta = formatDeltaBadge(cfg.data);
      if (deltaEl) {
        deltaEl.textContent = delta.text;
        deltaEl.className = `px-2 py-0.5 rounded-full text-[10px] font-bold ${delta.cls}`;
      }

      destroyChart(cfg.chartId);
      charts[cfg.chartId] = new Chart(canvas, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              data: cfg.data,
              borderColor: cfg.color,
              backgroundColor: hexToRgba(cfg.color, dark ? 0.24 : 0.14),
              borderWidth: 2.2,
              fill: true,
              tension: 0.42,
              pointRadius: dates.length <= 14 ? 2.5 : 0,
              pointHoverRadius: 4.5,
              pointBackgroundColor: cfg.color
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 450 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              displayColors: false,
              callbacks: {
                title: (items) => (items[0]?.label ? `Ngày ${items[0].label}` : ''),
                label: (ctx) => cfg.fmtPoint(ctx.parsed.y)
              }
            }
          },
          scales: {
            x: { display: false },
            y: { display: false, beginAtZero: true }
          }
        }
      });
    });
  }

  function renderDynamicTrendHub() {
    const canvas = document.getElementById('overviewDynamicTrendChart');
    if (!canvas) return;

    const data = window.AppStore.state.data;
    const centerRows = filterRecords('CENTER', true);
    const gcsmRows = filterRecords('GCSM', true);
    const { dates, rawDates, map } = buildDailyAggSeries(centerRows, gcsmRows);
    const dark = isDarkTheme();
    const gridColor = dark ? '#2e354d' : '#f1f5f9';
    const primary = getHopePrimaryHex();

    const totalCat = (data?.categories || []).find((c) => c.key === 'TOTAL') || { target: 0, actual: 0 };
    const monthTarget = Number(totalCat.target) || 0;
    const metricVal = (bucket) => {
      if (!bucket) return 0;
      if (overviewTrendMetric === 'revenue') return Number((bucket.revenue / 1e6).toFixed(2));
      if (overviewTrendMetric === 'qty') return bucket.qty || 0;
      return Number((bucket.points || 0).toFixed(1));
    };
    const fmtMetric = (v) => {
      if (overviewTrendMetric === 'revenue') return `${fmtNumber(v)} tr`;
      if (overviewTrendMetric === 'qty') return `${fmtNumber(v)} SP`;
      return `${fmtNumber(v)} điểm`;
    };
    const metricAxisTitle =
      overviewTrendMetric === 'revenue' ? 'Triệu VNĐ' : overviewTrendMetric === 'qty' ? 'Số lượng (SP)' : 'Điểm KPI';

    // Determine active month & T-1 same-month-day map if available
    const dashTo = document.getElementById('dashTo')?.value || '';
    const activeYM =
      (dashTo && dashTo.slice(0, 7)) ||
      (rawDates.length ? rawDates[rawDates.length - 1].slice(0, 7) : '') ||
      document.getElementById('mgTargetMonth')?.value ||
      new Date().toISOString().slice(0, 7);
    const totalDaysInMonth = daysInMonthIso(activeYM);

    // Filter current month records for accurate Pace/Burn-up
    const staffFilter = document.getElementById('dashStaff')?.value || 'ALL';
    const matchStaff = (r, src) => {
      if (staffFilter === 'ALL') return true;
      const name = src === 'CENTER' ? resolveStaff(r.kpi_staff || r.creator) : resolveStaff(r.creator);
      return window.RuleEngine.normStaff(name) === window.RuleEngine.normStaff(staffFilter);
    };

    const prevDayMap = {};
    const rawPrevCenter = Array.isArray(data?.prevCenterRecords) ? data.prevCenterRecords : [];
    const rawPrevGcsm = Array.isArray(data?.prevGcsmRecords) ? data.prevGcsmRecords : [];
    const hasPrevData = rawPrevCenter.length > 0 || rawPrevGcsm.length > 0;
    if (hasPrevData) {
      rawPrevCenter
        .filter((r) => window.RuleEngine.isCenterSales(r) && matchStaff(r, 'CENTER'))
        .forEach((r) => {
          const iso = String(r.date || r.time || '').slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
          const d = Number(iso.slice(8, 10));
          if (!prevDayMap[d]) prevDayMap[d] = { points: 0, revenue: 0, qty: 0 };
          prevDayMap[d].points += Number(r.points) || 0;
          prevDayMap[d].revenue += getCenterRevenue(r);
          prevDayMap[d].qty += Number(r.qty) || 0;
        });
      rawPrevGcsm
        .filter((r) => window.RuleEngine.isEligibleGcsm(r) && matchStaff(r, 'GCSM'))
        .forEach((r) => {
          const iso = String(r.date || r.time || '').slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
          const d = Number(iso.slice(8, 10));
          if (!prevDayMap[d]) prevDayMap[d] = { points: 0, revenue: 0, qty: 0 };
          prevDayMap[d].points += Number(r.points) || 0;
          prevDayMap[d].revenue += getGcsmRevenue(r);
          prevDayMap[d].qty += Number(r.qty) || 0;
        });
    }

    // Pace KPIs (always calculated for the right-hand Forecast & Pace Summary card)
    const monthDates = rawDates.filter((d) => d.startsWith(activeYM));
    const latestMonthDay = monthDates.length
      ? Number(monthDates[monthDates.length - 1].slice(8, 10))
      : rawDates.length
      ? Number(rawDates[rawDates.length - 1].slice(8, 10))
      : 0;
    const totalPointsSoFar = monthDates.length
      ? monthDates.reduce((s, d) => s + (map[d]?.points || 0), 0)
      : rawDates.reduce((s, d) => s + (map[d]?.points || 0), 0);
    const totalRevSoFar = rawDates.reduce((s, d) => s + (map[d]?.revenue || 0), 0);
    const activeElapsedDays = Math.max(latestMonthDay || rawDates.length || 1, 1);
    const avgPtsPerDay = totalPointsSoFar / activeElapsedDays;
    const avgRevPerDay = totalRevSoFar / activeElapsedDays;
    const idealPtsToday = monthTarget > 0 ? monthTarget * (activeElapsedDays / totalDaysInMonth) : 0;
    const paceGap = totalPointsSoFar - idealPtsToday;
    const projectedEndPts = avgPtsPerDay * totalDaysInMonth;
    const remainingDays = Math.max(totalDaysInMonth - activeElapsedDays, 0);
    const neededPerDay =
      monthTarget > totalPointsSoFar && remainingDays > 0 ? (monthTarget - totalPointsSoFar) / remainingDays : 0;

    let bestDay = { date: '', pts: 0, rev: 0 };
    rawDates.forEach((d) => {
      const p = map[d]?.points || 0;
      const rv = map[d]?.revenue || 0;
      if (p > bestDay.pts || (p === bestDay.pts && rv > bestDay.rev)) {
        bestDay = { date: d, pts: p, rev: rv };
      }
    });

    const pillEl = document.getElementById('paceStatusPill');
    const summaryEl = document.getElementById('overviewPaceSummary');
    const tipEl = document.getElementById('overviewPaceTip');
    if (pillEl) {
      if (!rawDates.length) {
        pillEl.textContent = 'Chưa có dữ liệu';
        pillEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600';
      } else if (monthTarget > 0 && projectedEndPts >= monthTarget) {
        pillEl.textContent = 'Đúng nhịp về đích';
        pillEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800';
      } else if (monthTarget > 0 && projectedEndPts >= monthTarget * 0.85) {
        pillEl.textContent = 'Sát nhịp Target';
        pillEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800';
      } else {
        pillEl.textContent = 'Cần tăng tốc';
        pillEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800';
      }
    }

    if (summaryEl) {
      const paceGapText =
        monthTarget > 0
          ? `${paceGap >= 0 ? '+' : ''}${fmtNumber(paceGap)} điểm (${paceGap >= 0 ? 'vượt nhịp' : 'hụt nhịp'})`
          : 'Chưa đặt Target';
      summaryEl.innerHTML = `
        <div class="rounded-xl bg-white border border-slate-200 px-3 py-2.5">
          <div class="text-[10px] font-bold uppercase text-slate-400">Nhịp TB thực tế (${activeElapsedDays} ngày)</div>
          <div class="text-sm font-extrabold text-slate-900 mt-0.5">${fmtNumber(avgPtsPerDay)} điểm/ngày</div>
          <div class="text-[11px] text-slate-500 mt-0.5">Doanh thu TB: ${fmtCurrency(avgRevPerDay)}/ngày</div>
        </div>
        <div class="rounded-xl bg-white border border-slate-200 px-3 py-2.5">
          <div class="text-[10px] font-bold uppercase text-slate-400">So với nhịp Target chuẩn hôm nay</div>
          <div class="text-sm font-extrabold mt-0.5 ${paceGap >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${paceGapText}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">Mốc chuẩn ngày ${activeElapsedDays}: ${fmtNumber(idealPtsToday)} điểm</div>
        </div>
        <div class="rounded-xl bg-white border border-slate-200 px-3 py-2.5">
          <div class="text-[10px] font-bold uppercase text-slate-400">Dự báo cuối tháng (${totalDaysInMonth} ngày)</div>
          <div class="text-sm font-extrabold text-slate-900 mt-0.5">${fmtNumber(projectedEndPts)} / ${fmtNumber(monthTarget)} điểm</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${
            monthTarget > 0 ? `Dự kiến đạt ${fmtPercent(projectedEndPts / monthTarget)} Target` : 'Theo tốc độ hiện tại'
          }</div>
        </div>
        <div class="rounded-xl bg-white border border-slate-200 px-3 py-2.5">
          <div class="text-[10px] font-bold uppercase text-slate-400">Mục tiêu mỗi ngày còn lại (${remainingDays} ngày)</div>
          <div class="text-sm font-extrabold text-slate-900 mt-0.5">${
            totalPointsSoFar >= monthTarget && monthTarget > 0 ? 'Đã đạt Target!' : `${fmtNumber(neededPerDay)} điểm/ngày`
          }</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${
            bestDay.date ? `Ngày cao điểm: ${fmtDateVN(bestDay.date)} (${fmtNumber(bestDay.pts)} điểm)` : 'Chưa có giao dịch'
          }</div>
        </div>`;
    }

    if (tipEl) {
      if (!rawDates.length) {
        tipEl.textContent = 'Upload dữ liệu Center SO / GCSM SO (hoặc bấm Demo) để xem đường chạy Target và dự báo theo ngày.';
      } else if (monthTarget > 0 && neededPerDay > avgPtsPerDay) {
        tipEl.innerHTML = `Cần tăng tốc thêm <b>+${fmtNumber(neededPerDay - avgPtsPerDay)} điểm/ngày</b> trong ${remainingDays} ngày còn lại để cán mốc <b>${fmtNumber(monthTarget)} điểm</b>.`;
      } else if (monthTarget > 0) {
        tipEl.innerHTML = `Nhịp hiện tại (<b>${fmtNumber(avgPtsPerDay)} điểm/ngày</b>) đang đủ để hoàn thành Target tháng.`;
      } else {
        tipEl.textContent = 'Thiết lập Target tháng trong Tab Quản lý dữ liệu để kích hoạt đường nhịp chuẩn.';
      }
    }

    // Build Chart based on selected view mode
    const subEl = document.getElementById('overviewTrendSub');
    let chartType = 'line';
    let labels = [];
    let datasets = [];

    if (overviewTrendView === 'pace') {
      if (subEl) {
        subEl.textContent =
          overviewTrendMetric === 'points'
            ? `Lũy kế thực tế tháng ${activeYM} vs Nhịp Target (${fmtNumber(monthTarget)} điểm) & Dự báo cuối tháng`
            : `Lũy kế ${metricAxisTitle} tháng ${activeYM} & Dự báo cuối tháng`;
      }
      const dayNums = Array.from({ length: totalDaysInMonth }, (_, i) => i + 1);
      labels = dayNums.map((d) => `${String(d).padStart(2, '0')}/${activeYM.slice(5, 7)}`);

      const curDayMap = {};
      monthDates.forEach((iso) => {
        curDayMap[Number(iso.slice(8, 10))] = map[iso];
      });
      // Fallback if filtered dates are from another month
      const useMap = monthDates.length
        ? curDayMap
        : Object.fromEntries(rawDates.map((iso) => [Number(iso.slice(8, 10)), map[iso]]));
      const maxActualDay = Object.keys(useMap).length ? Math.max(...Object.keys(useMap).map(Number)) : 0;

      let cumActual = 0;
      const actualCumSeries = [];
      const forecastSeries = [];
      let lastActualVal = 0;
      dayNums.forEach((d) => {
        if (d <= maxActualDay && maxActualDay > 0) {
          cumActual += metricVal(useMap[d]);
          const rounded = Number(cumActual.toFixed(2));
          actualCumSeries.push(rounded);
          lastActualVal = rounded;
          forecastSeries.push(d === maxActualDay ? rounded : null);
        } else {
          actualCumSeries.push(null);
          if (maxActualDay > 0) {
            const avgDailyMetric = lastActualVal / maxActualDay;
            forecastSeries.push(Number((avgDailyMetric * d).toFixed(2)));
          } else {
            forecastSeries.push(null);
          }
        }
      });

      datasets.push({
        label: 'Lũy kế thực tế',
        data: actualCumSeries,
        borderColor: primary,
        backgroundColor: hexToRgba(primary, dark ? 0.2 : 0.12),
        borderWidth: 2.8,
        fill: true,
        tension: 0.25,
        pointRadius: 3,
        pointHoverRadius: 5,
        spanGaps: false
      });

      if (maxActualDay > 0 && maxActualDay < totalDaysInMonth) {
        datasets.push({
          label: 'Dự báo theo nhịp hiện tại',
          data: forecastSeries,
          borderColor: '#f59e0b',
          borderDash: [5, 5],
          borderWidth: 2,
          fill: false,
          tension: 0.15,
          pointRadius: 0,
          spanGaps: true
        });
      }

      if (overviewTrendMetric === 'points' && monthTarget > 0) {
        datasets.push({
          label: `Nhịp Target chuẩn (${fmtNumber(monthTarget)})`,
          data: dayNums.map((d) => Number(((monthTarget * d) / totalDaysInMonth).toFixed(1))),
          borderColor: '#059669',
          borderDash: [7, 4],
          borderWidth: 2,
          fill: false,
          tension: 0,
          pointRadius: 0
        });
      }

      if (hasPrevData) {
        let prevCum = 0;
        const prevSeries = dayNums.map((d) => {
          prevCum += metricVal(prevDayMap[d]);
          return Number(prevCum.toFixed(2));
        });
        datasets.push({
          label: 'Lũy kế tháng trước (T-1)',
          data: prevSeries,
          borderColor: '#7c3aed',
          borderDash: [3, 3],
          borderWidth: 2,
          fill: false,
          tension: 0.25,
          pointRadius: 0
        });
      }
    } else if (overviewTrendView === 'daily') {
      if (subEl) {
        subEl.textContent = `Biến động ${metricAxisTitle} từng ngày kèm đường trung bình trượt 3 ngày`;
      }
      labels = dates.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`);
      const dailyVals = dates.map((d) => metricVal(map[d]));
      const ma3 = dailyVals.map((_, idx) => {
        const start = Math.max(0, idx - 2);
        const slice = dailyVals.slice(start, idx + 1);
        return Number((slice.reduce((s, x) => s + x, 0) / slice.length).toFixed(2));
      });
      chartType = 'bar';
      datasets.push({
        type: 'bar',
        label: `${metricAxisTitle} theo ngày`,
        data: dailyVals,
        backgroundColor: hexToRgba(primary, 0.72),
        borderRadius: 6,
        barPercentage: 0.65
      });
      datasets.push({
        type: 'line',
        label: 'Xu hướng TB 3 ngày',
        data: ma3,
        borderColor: '#f59e0b',
        borderWidth: 2.5,
        tension: 0.4,
        fill: false,
        pointRadius: 2.5
      });
      if (hasPrevData) {
        datasets.push({
          type: 'line',
          label: 'Cùng ngày tháng trước (T-1)',
          data: dates.map((iso) => metricVal(prevDayMap[Number(iso.slice(8, 10))])),
          borderColor: '#7c3aed',
          borderDash: [4, 4],
          borderWidth: 2,
          tension: 0.35,
          fill: false,
          pointRadius: 0
        });
      }
    } else if (overviewTrendView === 'weekday') {
      if (subEl) {
        subEl.textContent = `Tổng & Trung bình ${metricAxisTitle} theo các thứ trong tuần (phát hiện ngày cao điểm)`;
      }
      const wdNames = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
      const wdTotals = [0, 0, 0, 0, 0, 0, 0];
      const wdDays = [0, 0, 0, 0, 0, 0, 0];
      dates.forEach((iso) => {
        const dt = new Date(iso + 'T00:00:00');
        const jsDay = dt.getDay(); // 0=Sun..6=Sat
        const idx = jsDay === 0 ? 6 : jsDay - 1;
        wdTotals[idx] += metricVal(map[iso]);
        wdDays[idx] += 1;
      });
      labels = wdNames;
      chartType = 'bar';
      datasets.push({
        type: 'bar',
        label: `Tổng ${metricAxisTitle}`,
        data: wdTotals.map((v) => Number(v.toFixed(2))),
        backgroundColor: wdTotals.map((_, i) => (i >= 4 ? '#059669' : hexToRgba(primary, 0.78))),
        borderRadius: 7,
        barPercentage: 0.58
      });
      datasets.push({
        type: 'line',
        label: 'TB mỗi ngày',
        data: wdTotals.map((v, i) => (wdDays[i] ? Number((v / wdDays[i]).toFixed(2)) : 0)),
        borderColor: '#f59e0b',
        borderWidth: 2.5,
        tension: 0.35,
        pointRadius: 3.5
      });
    } else {
      if (subEl) {
        subEl.textContent = `Diễn biến từng nhóm hàng (${metricAxisTitle}) qua các ngày`;
      }
      labels = dates.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`);
      const catDefs = [
        { key: 'PHONE', label: 'Phone', color: primary },
        { key: 'OPPO CARE', label: 'OPPO Care', color: '#059669' },
        { key: 'TAI NGHE', label: 'Tai Nghe', color: '#7c3aed' },
        { key: 'MDCL', label: 'MDCL', color: '#d97706' },
        { key: 'OTHER', label: 'Nhóm khác', color: '#64748b' }
      ];
      catDefs.forEach((cd) => {
        const series = dates.map((iso) => {
          const rawVal = map[iso]?.byCat?.[cd.key] || 0;
          return overviewTrendMetric === 'revenue' ? Number((rawVal / 1e6).toFixed(2)) : Number(rawVal.toFixed(1));
        });
        if (series.some((x) => x > 0) || cd.key === 'PHONE') {
          datasets.push({
            label: cd.label,
            data: series,
            borderColor: cd.color,
            backgroundColor: hexToRgba(cd.color, 0.08),
            borderWidth: 2.3,
            tension: 0.35,
            fill: false,
            pointRadius: 2.5
          });
        }
      });
    }

    destroyChart('overviewDynamicTrendChart');
    charts['overviewDynamicTrendChart'] = new Chart(canvas, {
      type: chartType,
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 450 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${fmtMetric(ctx.parsed.y)}`
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: gridColor },
            title: { display: true, text: metricAxisTitle }
          },
          x: {
            grid: { display: false },
            ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12, font: { size: 11 } }
          }
        }
      }
    });
  }

  let staffTrendStyle = 'stacked'; // 'stacked' (Cột chồng theo ngày) | 'cumulative' (Lũy kế cả tháng)

  function renderStaffTrendChart() {
    const canvas = document.getElementById('staffTrendChart');
    if (!canvas) return;
    const centerRows = filterRecords('CENTER', true);
    const gcsmRows = filterRecords('GCSM', true);
    const dark = isDarkTheme();
    const gridColor = dark ? '#2e354d' : '#f1f5f9';

    const staffTotals = new Map();
    const dailyByStaff = new Map();
    const allDateSet = new Set();

    const addEntry = (staffRaw, iso, pts, rev, qty) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const name = resolveStaff(staffRaw);
      const sk = window.RuleEngine.normStaff(name);
      if (!sk || name === 'Chưa xác định') return;
      allDateSet.add(iso);
      const tot = staffTotals.get(sk) || { name, points: 0, revenue: 0, qty: 0 };
      tot.points += pts;
      tot.revenue += rev;
      tot.qty += qty;
      staffTotals.set(sk, tot);

      if (!dailyByStaff.has(sk)) dailyByStaff.set(sk, {});
      const sMap = dailyByStaff.get(sk);
      if (!sMap[iso]) sMap[iso] = { points: 0, revenue: 0, qty: 0 };
      sMap[iso].points += pts;
      sMap[iso].revenue += rev;
      sMap[iso].qty += qty;
    };

    centerRows.forEach((r) =>
      addEntry(resolvePrimaryStaffName(r, 'CENTER'), String(r.date || r.time || '').slice(0, 10), Number(r.points) || 0, getCenterRevenue(r), Number(r.qty) || 0)
    );
    gcsmRows.forEach((r) =>
      addEntry(resolvePrimaryStaffName(r, 'GCSM'), String(r.date || r.time || '').slice(0, 10), Number(r.points) || 0, getGcsmRevenue(r), Number(r.qty) || 0)
    );

    const sortedRawDates = Array.from(allDateSet).sort();
    const dates = sortedRawDates.length ? listCalendarDates(sortedRawDates[0], sortedRawDates[sortedRawDates.length - 1], 45) : [];
    const labels = dates.length ? dates.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`) : ['Chưa có dữ liệu'];
    const palette = ['#046A38', '#2563EB', '#F59E0B', '#7C3AED', '#E11D48'];
    const topStaff = Array.from(staffTotals.entries())
      .sort((a, b) => b[1].points - a[1].points || b[1].revenue - a[1].revenue)
      .slice(0, 5);

    const isCumulative = staffTrendStyle === 'cumulative';
    const metricAxisTitle =
      (isCumulative ? 'Lũy kế ' : '') +
      (staffTrendMetric === 'revenue' ? 'Triệu VNĐ' : staffTrendMetric === 'qty' ? 'Số lượng (SP)' : 'Điểm KPI');
    const fmtVal = (v) =>
      staffTrendMetric === 'revenue' ? `${fmtNumber(v)} tr` : staffTrendMetric === 'qty' ? `${fmtNumber(v)} SP` : `${fmtNumber(v)} điểm`;

    const datasets = topStaff.length
      ? topStaff.map(([sk, info], idx) => {
          const sMap = dailyByStaff.get(sk) || {};
          let running = 0;
          const seriesData = dates.map((d) => {
            const row = sMap[d];
            let v = 0;
            if (row) {
              if (staffTrendMetric === 'revenue') v = Number((row.revenue / 1e6).toFixed(2));
              else if (staffTrendMetric === 'qty') v = row.qty;
              else v = Number(row.points.toFixed(1));
            }
            if (isCumulative) {
              running = Number((running + v).toFixed(2));
              return running;
            }
            return v;
          });
          const col = palette[idx % palette.length];
          if (isCumulative) {
            return {
              label: info.name,
              data: seriesData,
              borderColor: col,
              backgroundColor: hexToRgba(col, 0.08),
              borderWidth: 2.5,
              tension: 0.25,
              fill: false,
              pointRadius: 0,
              pointHoverRadius: 5
            };
          }
          return {
            label: info.name,
            data: seriesData,
            backgroundColor: col,
            borderRadius: 4,
            borderSkipped: false,
            maxBarThickness: 22
          };
        })
      : [{ label: 'Chưa có dữ liệu', data: [0], backgroundColor: '#cbd5e1', borderColor: '#cbd5e1' }];

    destroyChart('staffTrendChart');
    charts['staffTrendChart'] = new Chart(canvas, {
      type: isCumulative ? 'line' : 'bar',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 400 },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8, font: { size: 11, weight: 'bold' } } },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${fmtVal(ctx.parsed.y)}`,
              footer: (items) => {
                if (isCumulative || items.length <= 1) return '';
                const sum = items.reduce((s, it) => s + (Number(it.parsed.y) || 0), 0);
                return `Tổng ngày: ${fmtVal(Number(sum.toFixed(2)))}`;
              }
            }
          }
        },
        scales: {
          y: {
            stacked: !isCumulative,
            beginAtZero: true,
            grid: { color: gridColor },
            title: { display: true, text: metricAxisTitle }
          },
          x: {
            stacked: !isCumulative,
            grid: { display: false },
            ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 }
          }
        }
      }
    });

    document.querySelectorAll('[data-staff-style]').forEach((b) => {
      const act = b.dataset.staffStyle === staffTrendStyle;
      b.className = act
        ? 'staff-style-btn px-2.5 py-1.5 rounded-lg bg-[#046A38] text-white shadow-sm transition'
        : 'staff-style-btn px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-[#046A38] transition';
    });
  }

  function renderCharts() {
    const subCats = window.AppStore.state.data.categories.filter((c) => c.key !== 'TOTAL');
    const dark = isDarkTheme();
    const gridColor = dark ? '#2e354d' : '#f1f5f9';
    const donutBorder = dark ? '#1e2233' : '#ffffff';
    const targetBarColor = dark ? '#475569' : '#cbd5e1';
    const primary = getHopePrimaryHex();

    renderSparklineCards();
    renderDynamicTrendHub();
    renderStaffTrendChart();

    destroyChart('categoryBarChart');
    charts['categoryBarChart'] = new Chart(document.getElementById('categoryBarChart'), {
      type: 'bar',
      data: {
        labels: subCats.map((c) => c.name),
        datasets: [
          { label: 'Target Tháng', data: subCats.map((c) => c.target), backgroundColor: targetBarColor, borderRadius: 6, barPercentage: 0.7 },
          { label: 'Thực Đạt', data: subCats.map((c) => c.actual), backgroundColor: primary, borderRadius: 6, barPercentage: 0.7 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'top', labels: { usePointStyle: true, font: { size: 12 } } } },
        scales: { y: { beginAtZero: true, grid: { color: gridColor } }, x: { grid: { display: false } } }
      }
    });

    destroyChart('categoryDoughnutChart');
    const nonZeroCats = subCats.filter((c) => c.actual > 0);
    charts['categoryDoughnutChart'] = new Chart(document.getElementById('categoryDoughnutChart'), {
      type: 'doughnut',
      data: {
        labels: nonZeroCats.length ? nonZeroCats.map((c) => c.name) : ['Chưa có điểm'],
        datasets: [
          {
            data: nonZeroCats.length ? nonZeroCats.map((c) => c.actual) : [1],
            backgroundColor: nonZeroCats.length
              ? [primary, '#059669', '#7c3aed', '#d97706', '#e11d48', '#0d9488', '#0284c7', '#64748b']
              : [dark ? '#2e354d' : '#e2e8f0'],
            borderWidth: 2,
            borderColor: donutBorder
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, padding: 14, font: { size: 11 } } } }
      }
    });

    destroyChart('dailyTrendChart');
    const dailyMap = {};
    filterRecords('CENTER', true).forEach((r) => {
      if (!r.date) return;
      if (!dailyMap[r.date]) dailyMap[r.date] = { points: 0, rev: 0 };
      dailyMap[r.date].points += Number(r.points) || 0;
      dailyMap[r.date].rev += getCenterRevenue(r) / 1000000;
    });
    filterRecords('GCSM', true).forEach((r) => {
      if (!r.date) return;
      if (!dailyMap[r.date]) dailyMap[r.date] = { points: 0, rev: 0 };
      dailyMap[r.date].points += Number(r.points) || 0;
      dailyMap[r.date].rev += getGcsmRevenue(r) / 1000000;
    });

    const sortedDates = Object.keys(dailyMap).sort();
    charts['dailyTrendChart'] = new Chart(document.getElementById('dailyTrendChart'), {
      type: 'line',
      data: {
        labels: sortedDates.map((d) => d.slice(5)),
        datasets: [
          {
            label: 'Điểm đạt được',
            data: sortedDates.map((d) => dailyMap[d].points),
            borderColor: primary,
            backgroundColor: hexToRgba(primary, 0.14),
            fill: true,
            tension: 0.35,
            yAxisID: 'y'
          },
          {
            label: 'Doanh thu (Triệu VNĐ)',
            data: sortedDates.map((d) => Number(dailyMap[d].rev.toFixed(2))),
            borderColor: '#059669',
            backgroundColor: 'transparent',
            borderDash: [5, 5],
            tension: 0.35,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          y: { type: 'linear', position: 'left', beginAtZero: true, grid: { color: gridColor }, title: { display: true, text: 'Điểm' } },
          y1: { type: 'linear', position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: 'Triệu VNĐ' } },
          x: { grid: { display: false } }
        }
      }
    });
  }
  window.refreshDashboardCharts = () => {
    if (!window.AppStore?.state?.data) return;
    renderCharts();
    renderMomComparison();
    if (typeof window.renderTechKpiTab === 'function') window.renderTechKpiTab();
  };

  function renderAlertsAndInsights() {
    const data = window.AppStore.state.data;
    const alerts = [];
    data.categories
      .filter((c) => c.key !== 'TOTAL' && c.target > 0 && c.actual < c.target)
      .forEach((c) => alerts.push([`${c.name} còn thiếu ${fmtNumber(c.target - c.actual)}`, `Hoàn thành ${fmtPercent(c.actual / c.target)}`, c.actual / c.target < 0.8]));
    if (!(data.centerRecords || []).length) alerts.push(['Chưa có dữ liệu Center SO', 'Upload file Excel Center SO để theo dõi bán hàng.', true]);
    if (!(data.gcsmRecords || []).length) alerts.push(['Chưa có dữ liệu GCSM SO', 'Upload file Excel GCSM SO để theo dõi dịch vụ.', true]);
    if (!alerts.length) alerts.push(['Các nhóm KPI đang đạt kế hoạch', 'Tiếp tục duy trì tiến độ hiện tại.', false]);

    document.getElementById('mgAlerts').innerHTML = alerts
      .map(
        (x) =>
          `<div class="rounded-xl border p-3 ${x[2] ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}">` +
          `<div class="font-semibold text-sm">${esc(x[0])}</div><div class="text-xs mt-1">${esc(x[1])}</div></div>`
      )
      .join('');

    const insightsRoot = document.getElementById('mgOverviewInsights');
    if (!insightsRoot) return;
    const items = [];
    const month = document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);
    const [yy, mm] = month.split('-').map(Number);
    const daysInMonth = new Date(yy, mm, 0).getDate();
    const now = new Date();
    const isCurrent = now.getFullYear() === yy && now.getMonth() + 1 === mm;
    const elapsed = isCurrent ? Math.min(now.getDate(), daysInMonth) : new Date(yy, mm, 0) < new Date(now.getFullYear(), now.getMonth(), 1) ? daysInMonth : 0;
    const remaining = Math.max(0, daysInMonth - elapsed);

    const total = data.categories.find((c) => c.key === 'TOTAL');
    if (total && Number(total.target) > 0) {
      const gap = Math.max(0, Number(total.target) - Number(total.actual));
      const rate = Number(total.actual) / Number(total.target);
      const needed = remaining > 0 ? gap / remaining : gap;
      const pace = elapsed > 0 ? Number(total.actual) / elapsed : 0;
      items.push({
        level: rate >= 1 ? 'good' : rate < 0.8 ? 'high' : 'warn',
        title: rate >= 1 ? 'Đã hoàn thành Target tổng điểm' : `Tiến độ tổng điểm đạt ${fmtPercent(rate)}`,
        body:
          rate >= 1
            ? 'Tiếp tục duy trì nhịp bán và giữ chất lượng doanh thu.'
            : `Còn thiếu ${fmtNumber(gap)} điểm. ${remaining > 0 ? `Cần đạt trung bình ${fmtNumber(needed)} điểm/ngày trong ${remaining} ngày còn lại.` : 'Đã kết thúc tháng; cần rà soát kế hoạch.'}`,
        action:
          rate >= 1
            ? 'Ưu tiên nhóm hàng có biên độ đóng góp tốt và bán kèm phụ kiện.'
            : pace >= needed && elapsed > 0
            ? 'Tốc độ hiện tại đang đáp ứng nhịp cần thiết; duy trì kiểm tra cuối ngày.'
            : 'Giao chỉ tiêu điểm còn thiếu theo ca/ngày và đẩy mạnh tư vấn nhóm hàng đang chậm.'
      });
    }

    const behind = data.categories
      .filter((c) => c.key !== 'TOTAL' && Number(c.target) > 0 && Number(c.actual) < Number(c.target))
      .sort((a, b) => Number(a.actual) / Number(a.target) - Number(b.actual) / Number(b.target));
    if (behind.length) {
      const c = behind[0];
      const gap = Number(c.target) - Number(c.actual);
      const pct = Number(c.actual) / Number(c.target);
      items.push({
        level: pct < 0.8 ? 'high' : 'warn',
        title: `Ưu tiên kéo nhóm ${c.name}`,
        body: `Đạt ${fmtPercent(pct)}, còn thiếu ${fmtNumber(gap)} điểm.`,
        action: `Tập trung tư vấn đúng nhu cầu ở nhóm ${c.name} và rà soát đơn chưa ghi nhận điểm.`
      });
    } else {
      items.push({
        level: 'good',
        title: 'Các nhóm hàng đều đạt Target',
        body: 'Không ghi nhận nhóm hàng nào dưới chỉ tiêu.',
        action: 'Tiếp tục duy trì độ phủ sản phẩm và bán kèm phụ kiện / OPPO Care.'
      });
    }

    const center = filterRecords('CENTER', false);
    const gcsm = filterRecords('GCSM', false);
    const staffMap = new Map();
    const addStaff = (raw, pts) => {
      const name = resolveStaff(raw);
      const k = window.RuleEngine.normStaff(name);
      if (!k) return;
      const cur = staffMap.get(k) || { name, points: 0 };
      cur.points += Number(pts) || 0;
      staffMap.set(k, cur);
    };
    center.forEach((r) => addStaff(resolvePrimaryStaffName(r, 'CENTER'), r.points));
    gcsm.forEach((r) => addStaff(resolvePrimaryStaffName(r, 'GCSM'), r.points));
    const staffList = Array.from(staffMap.values()).sort((a, b) => b.points - a.points);
    if (staffList.length) {
      const totalPts = staffList.reduce((s, x) => s + x.points, 0);
      const top = staffList[0];
      items.push({
        level: 'info',
        title: 'Đóng góp nhân sự',
        body: `${top.name} đang dẫn đầu với ${fmtNumber(top.points)} điểm (${fmtPercent(totalPts ? top.points / totalPts : 0)}) trong tổng ${staffList.length} nhân sự phát sinh đơn.`,
        action: 'Chia sẻ kịch bản tư vấn chốt đơn hiệu quả và cân bằng cơ hội bán hàng giữa các ca.'
      });
    }

    const styles = {
      high: 'border-rose-200 bg-rose-50',
      warn: 'border-amber-200 bg-amber-50',
      good: 'border-emerald-200 bg-emerald-50',
      info: 'border-sky-200 bg-sky-50'
    };
    const labels = { high: 'Cần ưu tiên', warn: 'Theo dõi', good: 'Tích cực', info: 'Gợi ý quản lý' };
    insightsRoot.innerHTML = items
      .map(
        (x) =>
          `<article class="rounded-xl border p-4 ${styles[x.level]}">` +
          `<div class="flex items-center justify-between gap-2"><h4 class="font-bold text-sm text-slate-900">${esc(x.title)}</h4>` +
          `<span class="shrink-0 text-[10px] font-bold uppercase">${labels[x.level]}</span></div>` +
          `<p class="text-xs text-slate-700 mt-2">${esc(x.body)}</p>` +
          `<p class="text-xs font-semibold text-slate-800 mt-2">Đề xuất: ${esc(x.action)}</p></article>`
      )
      .join('');
  }

  let selectedCommissionStaffKey = null;
  let lastCommissionStaffMap = new Map();

  function roleBadgeHtml(role) {
    if (role === 'CHT') {
      return '<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold" title="Cửa hàng trưởng (CHT)">Store Leader</span>';
    }
    if (role === 'KTV') {
      return '<span class="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">KTV</span>';
    }
    if (role === 'CX_PROBATION') {
      return '<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold">Thử việc</span>';
    }
    return '<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">CX</span>';
  }

  function renderStaffCommissionDetail(ledger) {
    const panel = document.getElementById('staffCommissionDetailPanel');
    if (!panel || !ledger) return;
    const selectedFilter = document.getElementById('dashStaff')?.value || 'ALL';
    let targetKey = selectedCommissionStaffKey;
    if (selectedFilter !== 'ALL') {
      targetKey = window.RuleEngine.normStaff(selectedFilter);
    }
    const staff = targetKey ? ledger.staffMap.get(targetKey) : null;
    if (!staff) {
      panel.classList.add('hidden');
      panel.innerHTML = '';
      return;
    }

    const items = [...(staff.items || [])].sort((a, b) => (a.tsMs - b.tsMs) || (a.seq - b.seq));
    const rowsHtml = items
      .map((it) => {
        const srcBadge =
          it.source === 'CENTER'
            ? '<span class="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold whitespace-nowrap">Center</span>'
            : '<span class="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 text-[10px] font-semibold whitespace-nowrap">GCSM</span>';
        const modeHtml =
          it.recipientRole === 'KPI_ONLY' || !it.eligible
            ? `<span class="text-slate-400 font-medium">Chỉ tính điểm KPI</span><div class="text-[10px] text-slate-400">${esc(it.eligReason)}</div>`
            : it.isCoSell
            ? it.recipientRole === 'CO_TECH'
              ? `<span class="text-indigo-700 font-semibold">Phối hợp 40% KTV</span><div class="text-[10px] text-slate-500">CX/CHT: ${esc(it.primaryStaff)}</div>`
              : `<span class="text-amber-800 font-semibold">Phối hợp 60% Chính</span><div class="text-[10px] text-slate-500">KTV: ${esc(it.coTech)}</div>`
            : it.isCrossStore
            ? '<span class="text-teal-700 font-semibold">Hỗ trợ CH khác (100%)</span>'
            : '<span class="text-slate-700 font-medium">Bán độc lập (100%)</span>';

        const cumText = !it.eligible
          ? `<span class="text-slate-400">KPI: ${fmtNumber(it.rawPoints)}đ (0đ HH)</span>`
          : it.fixed30K
          ? `${fmtNumber(it.cumBefore)} → ${fmtNumber(it.cumAfter)}đ (30K)`
          : `${fmtNumber(it.cumBefore)} → ${fmtNumber(it.cumAfter)} / ${fmtNumber(it.targetUsed)}đ`;

        const splitText = !it.eligible
          ? '<span class="text-slate-400">0đ HH</span>'
          : it.overTargetPts !== 0
          ? `<span class="text-emerald-700">${fmtNumber(it.inTargetPts)}×30K</span> + <span class="text-amber-700 font-bold">${fmtNumber(it.overTargetPts)}×40K</span>`
          : `<span class="text-emerald-700">${fmtNumber(it.inTargetPts)}×30K</span>`;

        return (
          `<tr class="hover:bg-white/80">` +
          `<td class="py-2 px-2 whitespace-nowrap"><div class="text-[11px] font-medium text-slate-700">${esc(it.time)}</div><div class="text-[10px] font-mono text-slate-500">${srcBadge} ${esc(it.order_no)}</div></td>` +
          `<td class="py-2 px-2 font-medium text-slate-800">${esc(it.product)}<div class="text-[10px] text-slate-500">SL: ${fmtNumber(it.qty)} • ${esc(it.ruleLabel)}</div></td>` +
          `<td class="py-2 px-2 text-[11px]">${modeHtml}</td>` +
          `<td class="py-2 px-2 text-right font-mono text-[11px] text-slate-600 whitespace-nowrap">${cumText}</td>` +
          `<td class="py-2 px-2 text-right text-[11px] whitespace-nowrap">${splitText}</td>` +
          `<td class="py-2 px-2 text-right text-slate-600 whitespace-nowrap">${fmtCurrency(it.totalCommission)}</td>` +
          `<td class="py-2 px-2 text-right font-bold ${it.recipientCommission > 0 ? 'text-amber-700' : it.recipientCommission < 0 ? 'text-rose-600' : 'text-slate-400'} whitespace-nowrap">${fmtCurrency(it.recipientCommission)} <span class="text-[10px] font-normal text-slate-500">(${it.recipientSharePct}%)</span></td>` +
          `</tr>`
        );
      })
      .join('');

    const targetLabel =
      staff.role === 'CX'
        ? staff.personalTarget > 0
          ? `Target cá nhân: ${fmtNumber(staff.monthlyPoints)} / ${fmtNumber(staff.personalTarget)}đ (${fmtPercent(staff.completionRate)})`
          : 'CX chưa giao Target → tạm tính 30K/đ'
        : staff.role === 'CHT' && !ledger.policy.storeHasCx
        ? `Target CH (CHT kiêm CX): ${fmtNumber(ledger.storeCumPoints)} / ${fmtNumber(ledger.storeTarget)}đ (${fmtPercent(staff.completionRate)})`
        : staff.role === 'CHT'
        ? 'Cửa hàng trưởng (CH có CX → Cố định 30K/đ)'
        : staff.role === 'KTV'
        ? 'Kỹ thuật viên (40% phối hợp / 30K độc lập)'
        : 'CX thử việc (Cố định 30K/đ)';

    panel.classList.remove('hidden');
    panel.innerHTML =
      `<div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-200/80">` +
      `<div>` +
      `<div class="text-xs font-extrabold text-slate-900 flex flex-wrap items-center gap-2">` +
      `<span>Chi tiết hoa hồng theo thời gian: ${esc(staff.name)}</span>` +
      `${roleBadgeHtml(staff.role)}` +
      `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px]">${fmtCurrency(staff.totalCommission)}</span>` +
      `</div>` +
      `<div class="text-[11px] text-slate-600 mt-1">${targetLabel} • Độc lập: <b>${fmtCurrency(staff.soloCommission)}</b> • Phối hợp Chính (60%): <b>${fmtCurrency(staff.coSellPrimaryCommission)}</b> • Phối hợp KTV (40%): <b>${fmtCurrency(staff.coSellTechCommission)}</b></div>` +
      `</div>` +
      `<button type="button" data-close-commission-detail="true" class="rounded-lg border border-amber-300 bg-white hover:bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">Đóng chi tiết</button>` +
      `</div>` +
      `<div class="overflow-x-auto max-h-80 rounded-lg border border-amber-200/70 bg-white">` +
      `<table class="w-full text-left text-xs">` +
      `<thead class="bg-slate-50 sticky top-0 text-[11px] text-slate-600 border-b">` +
      `<tr>` +
      `<th class="py-2 px-2">Thời gian / Mã đơn</th>` +
      `<th class="py-2 px-2">Sản phẩm &amp; Quy tắc</th>` +
      `<th class="py-2 px-2">Phối hợp</th>` +
      `<th class="py-2 px-2 text-right">Lũy kế lũy tiến</th>` +
      `<th class="py-2 px-2 text-right">Tách 30K / 40K</th>` +
      `<th class="py-2 px-2 text-right">Tổng HH đơn</th>` +
      `<th class="py-2 px-2 text-right">NV thực nhận</th>` +
      `</tr>` +
      `</thead>` +
      `<tbody class="divide-y divide-slate-100">${rowsHtml || '<tr><td colspan="7" class="py-4 text-center text-slate-400">Không có đơn hàng phát sinh hoa hồng trong kỳ lọc.</td></tr>'}</tbody>` +
      `</table>` +
      `</div>`;
  }

  function renderStaffAndProducts() {
    const ledger = computeActiveCommissionLedger();
    const staffArr = ledger ? ledger.staffList : [];
    lastCommissionStaffMap = ledger ? ledger.staffMap : new Map();

    const totalStaffPts = staffArr.reduce((s, x) => s + x.kpiTotalPoints, 0);
    const totalCommission = staffArr.reduce((s, x) => s + x.totalCommission, 0);

    const totalBadge = document.getElementById('overviewCommissionTotalBadge');
    if (totalBadge) totalBadge.textContent = `Tổng hoa hồng: ${fmtCurrency(totalCommission)}`;

    if (window.U047CommissionPeriod && typeof window.U047CommissionPeriod.render === 'function') {
      window.U047CommissionPeriod.render(ledger, selectedCommissionStaffKey);
    }

    const policyBar = document.getElementById('overviewCommissionPolicyBar');
    if (policyBar && ledger) {
      const hasMissingTargetCx = staffArr.some((s) => s.role === 'CX' && s.personalTarget <= 0 && s.pointsOwned > 0);
      const structureText = ledger.policy.storeHasCx
        ? 'Cửa hàng CÓ CX (CHT 30K cố định)'
        : 'Cửa hàng KHÔNG CÓ CX (CHT 30K/40K theo Target CH)';
      const gcsmParts = [];
      if (ledger.policy.includeGcsmMdcl) gcsmParts.push('MDCL');
      if (ledger.policy.includeGcsmEligible) gcsmParts.push('OPPO Care/Sạc DP');
      const gcsmText = gcsmParts.length
        ? `Center SO + ${gcsmParts.join(' + ')} GCSM (loại Ốp lưng/VT HM)`
        : 'Chỉ tính HH Center SO (GCSM tính điểm KPI)';
      policyBar.innerHTML =
        `<span class="font-bold text-slate-800">Quy tắc đang chạy:</span>` +
        `<span class="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-semibold">${structureText}</span>` +
        `<span class="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">KPI toàn CH: ${fmtNumber(ledger.storeKpiTotalPoints)} / ${fmtNumber(ledger.storeTarget)}đ (CT ${fmtNumber(ledger.storeKpiCenterPoints)} + GC ${fmtNumber(ledger.storeKpiGcsmPoints)})</span>` +
        `<span class="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold">Điểm tính HH: ${fmtNumber(ledger.storeCumPoints)}đ</span>` +
        `<span class="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 font-semibold">${gcsmText}</span>` +
        (hasMissingTargetCx
          ? '<span class="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 font-bold">Có CX chưa nhập Target cá nhân (đang tạm tính 30K/đ)</span>'
          : '') +
        (ledger.hasReturns
          ? '<span class="px-2 py-0.5 rounded-full bg-rose-100 border border-rose-300 text-rose-800 font-bold">Có đơn trả hàng: kiểm tra đối chiếu Bán lẻ/Tài chính nếu đổi bậc 30K/40K</span>'
          : '');
    }

    document.getElementById('mgStaffBody').innerHTML =
      staffArr
        .map((x) => {
          const isOpen = selectedCommissionStaffKey === x.key;
          let targetSubHtml = '';
          if (x.role === 'CX') {
            if (x.personalTarget > 0) {
              const pctColor = x.completionRate > 1 ? 'text-amber-700 font-extrabold' : 'text-emerald-700 font-bold';
              targetSubHtml = `<div class="text-[10px] ${pctColor}">Target: ${fmtNumber(x.monthlyPoints)}/${fmtNumber(x.personalTarget)}đ (${fmtPercent(x.completionRate)})</div>`;
            } else if (x.pointsOwned > 0) {
              targetSubHtml = '<div class="text-[10px] text-amber-700 font-semibold">Chưa có Target → tạm 30K</div>';
            }
          } else if (x.role === 'CHT') {
            targetSubHtml = ledger.policy.storeHasCx
              ? '<div class="text-[10px] text-slate-500">CH có CX • Cố định 30K</div>'
              : `<div class="text-[10px] text-indigo-700 font-bold">Target CH: ${fmtNumber(ledger.storeCumPoints)}/${fmtNumber(ledger.storeTarget)}đ (${fmtPercent(x.completionRate)})</div>`;
          } else if (x.role === 'KTV') {
            targetSubHtml = '<div class="text-[10px] text-purple-700">KTV (40% PH / 30K ĐL)</div>';
          } else {
            targetSubHtml = '<div class="text-[10px] text-slate-500">Thử việc • Cố định 30K</div>';
          }

          const gcsmSubHtml =
            x.kpiGcsmPoints > 0 && x.gcsmPoints !== x.kpiGcsmPoints
              ? x.gcsmPoints > 0
                ? `<div class="text-[10px] text-blue-700">Tính HH: ${fmtNumber(x.gcsmPoints)}đ</div>`
                : '<div class="text-[10px] text-slate-400">0đ HH (HM/tắt)</div>'
              : '';

          const ptsCommHtml =
            `<div><span class="font-bold text-emerald-700">${fmtNumber(x.inTargetPts)}đ</span> (30K)` +
            (x.overTargetPts > 0
              ? ` <span class="font-extrabold text-amber-700">+${fmtNumber(x.overTargetPts)}đ</span> (40K)`
              : '') +
            `</div>` +
            targetSubHtml +
            (x.coSellPointsAssisted > 0
              ? `<div class="text-[10px] text-indigo-700">Phối hợp KTV: ${fmtNumber(x.coSellPointsAssisted)}đ</div>`
              : '');

          const modeCell =
            `<div class="inline-flex flex-wrap justify-center gap-1 text-[10px]">` +
            `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">ĐL: ${x.soloOrders}</span>` +
            (x.coSellPrimaryOrders + x.coSellTechOrders > 0
              ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">PH: ${x.coSellPrimaryOrders + x.coSellTechOrders}</span>`
              : '') +
            (x.crossStoreOrders > 0
              ? `<span class="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700">CH khác: ${x.crossStoreOrders}</span>`
              : '') +
            `</div>`;

          return (
            `<tr class="hover:bg-slate-50">` +
            `<td class="p-2 font-semibold"><div class="flex items-center gap-1.5">${esc(x.name)} ${roleBadgeHtml(x.role)}</div></td>` +
            `<td class="p-2 text-right font-medium text-slate-700">${fmtNumber(x.kpiCenterPoints)}</td>` +
            `<td class="p-2 text-right font-medium text-slate-700">${fmtNumber(x.kpiGcsmPoints)}${gcsmSubHtml}</td>` +
            `<td class="p-2 text-right font-bold text-emerald-700">${fmtNumber(x.kpiTotalPoints)}</td>` +
            `<td class="p-2 text-right">${ptsCommHtml}</td>` +
            `<td class="p-2 text-right">${fmtCurrency(x.revenue)}</td>` +
            `<td class="p-2 text-center">${modeCell}</td>` +
            `<td class="p-2 text-right font-extrabold text-amber-700">${fmtCurrency(x.totalCommission)}</td>` +
            `<td class="p-2 text-center">` +
            `<button type="button" data-commission-staff="${esc(x.key)}" class="px-2 py-0.5 rounded-md text-[11px] font-semibold border transition ${isOpen ? 'bg-amber-600 text-white border-amber-600' : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'}">` +
            `${isOpen ? 'Đang xem' : `Xem ${x.items.length} đơn`}` +
            `</button></td>` +
            `<td class="p-2 text-right">${fmtPercent(totalStaffPts ? x.kpiTotalPoints / totalStaffPts : 0)}</td></tr>`
          );
        })
        .join('') || '<tr><td colspan="10" class="p-4 text-center text-slate-400">Chưa có dữ liệu giao dịch phù hợp</td></tr>';

    renderStaffCommissionDetail(ledger);

    // 2. Product Table & Top 10
    const center = filterRecords('CENTER', true);
    const gcsm = filterRecords('GCSM', true);
    const prodMap = new Map();
    const addP = (r, src) => {
      const name = src === 'CENTER' ? r.model || r.product : r.product || r.model;
      if (!name) return;
      const cur = prodMap.get(name) || { name, type: r.type || r.category || 'Khác', qty: 0, rev: 0, points: 0 };
      cur.qty += Number(r.qty) || 0;
      cur.rev += src === 'CENTER' ? getCenterRevenue(r) : getGcsmRevenue(r);
      cur.points += Number(r.points) || 0;
      prodMap.set(name, cur);
    };
    center.forEach((r) => addP(r, 'CENTER'));
    gcsm.forEach((r) => addP(r, 'GCSM'));

    const prodArr = Array.from(prodMap.values()).sort((a, b) => b.points - a.points || b.rev - a.rev);
    document.getElementById('mgProductBody').innerHTML =
      prodArr
        .map(
          (x) =>
            `<tr><td class="p-2 font-semibold">${esc(x.name)}</td><td class="p-2">${esc(x.type)}</td>` +
            `<td class="p-2 text-right">${fmtNumber(x.qty)}</td><td class="p-2 text-right">${fmtCurrency(x.rev)}</td>` +
            `<td class="p-2 text-right font-bold text-emerald-700">${fmtNumber(x.points)}</td></tr>`
        )
        .join('') || '<tr><td colspan="5" class="p-4 text-center text-slate-400">Chưa có dữ liệu sản phẩm</td></tr>';

    document.getElementById('topProductsTableBody').innerHTML =
      prodArr
        .slice(0, 10)
        .map(
          (p, idx) =>
            `<tr class="hover:bg-slate-50"><td class="py-2.5 pr-2 font-bold text-slate-400">${idx + 1}</td>` +
            `<td class="py-2.5 px-2 font-semibold text-slate-800">${esc(p.name)}</td>` +
            `<td class="py-2.5 px-2"><span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">${esc(p.type || '-')}</span></td>` +
            `<td class="py-2.5 px-2 text-right font-medium">${fmtNumber(p.qty)}</td>` +
            `<td class="py-2.5 px-2 text-right text-slate-600">${fmtCurrency(p.rev)}</td>` +
            `<td class="py-2.5 pl-2 text-right font-bold text-emerald-700">${fmtNumber(p.points)}</td></tr>`
        )
        .join('') || '<tr><td colspan="6" class="py-6 text-center text-slate-400">Chưa có dữ liệu</td></tr>';

    renderStaffAssessment();
    if (window.SalesAnalyticsHub && typeof window.SalesAnalyticsHub.render === 'function') {
      window.SalesAnalyticsHub.render({
        centerRecords: center,
        gcsmRecords: gcsm,
        getCenterRev: getCenterRevenue,
        getGcsmRev: getGcsmRevenue,
        ledgerStaff: ledger ? ledger.staffList : []
      });
    }
  }

  function renderStaffAssessment() {
    const root = document.getElementById('mgStaffAssessment');
    if (!root) return;
    const ledger = lastCommissionLedger || computeActiveCommissionLedger();
    const allStaffRaw = ledger ? ledger.allStaffList : [];
    const list = ledger ? ledger.staffList : [];

    if (!list.length) {
      root.innerHTML =
        '<div class="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-500 text-center">Chưa có giao dịch phù hợp để đánh giá nhân sự.</div>';
      return;
    }

    const catStatsMap = new Map();
    const prodStatsMap = new Map();
    (ledger.windowEntries || []).forEach((it) => {
      if (!it.primaryKey) return;
      const kPts = Number(it.rawPoints) || 0;
      if (!catStatsMap.has(it.primaryKey)) catStatsMap.set(it.primaryKey, new Map());
      if (!prodStatsMap.has(it.primaryKey)) prodStatsMap.set(it.primaryKey, new Map());
      const cMap = catStatsMap.get(it.primaryKey);
      const cCur = cMap.get(it.type || 'KHÁC') || { points: 0, qty: 0 };
      cCur.points += kPts;
      cCur.qty += it.qty;
      cMap.set(it.type || 'KHÁC', cCur);

      const pMap = prodStatsMap.get(it.primaryKey);
      const pName = it.model || it.product || 'Chưa rõ';
      const pCur = pMap.get(pName) || { points: 0, qty: 0 };
      pCur.points += kPts;
      pCur.qty += it.qty;
      pMap.set(pName, pCur);
    });

    const teamPoints = allStaffRaw.reduce((s, x) => s + x.kpiTotalPoints, 0);
    const teamRevenue = allStaffRaw.reduce((s, x) => s + x.revenue, 0);
    const teamCommission = allStaffRaw.reduce((s, x) => s + x.totalCommission, 0);

    const cats = window.AppStore.state.data.categories;
    const cards = list
      .map((x) => {
        const idx = allStaffRaw.indexOf(x);
        const share = teamPoints ? x.kpiTotalPoints / teamPoints : 0;
        const revShare = teamRevenue ? x.revenue / teamRevenue : 0;
        const xCats = catStatsMap.get(x.key) || new Map();
        const xProds = prodStatsMap.get(x.key) || new Map();
        const topCat = Array.from(xCats.entries()).sort((a, b) => b[1].points - a[1].points)[0];
        const strongest = topCat ? topCat[0] : 'Chưa xác định';
        const weakCats = cats
          .filter((c) => c.key !== 'TOTAL' && Number(c.target) > 0)
          .map((c) => {
            const found = Array.from(xCats.entries()).find(
              ([name]) => window.RuleEngine.normKey(name) === window.RuleEngine.normKey(c.name) || window.RuleEngine.normKey(name) === window.RuleEngine.normKey(c.key)
            );
            return { name: c.name, points: found ? found[1].points : 0 };
          })
          .sort((a, b) => a.points - b.points);
        const weakest = weakCats.find((c) => c.points === 0) || weakCats[0];
        const rank = idx === 0 ? 'Dẫn đầu' : idx < Math.max(2, Math.ceil(allStaffRaw.length / 3)) ? 'Nhóm khá' : 'Cần cải thiện';
        let verdict = 'Đang có đóng góp tốt';
        let plan = [
          'Duy trì hiệu suất hiện tại và nâng tỷ lệ chuyển đổi từ khách tư vấn.',
          `Phát triển thêm nhóm ${weakest ? weakest.name : strongest} để đa dạng điểm.`,
          'Kết hợp tư vấn phụ kiện / OPPO Care khi chốt máy.'
        ];
        if (x.role === 'KTV' && x.pointsOwned === 0) {
          verdict = 'KTV phối hợp bán hàng';
          plan = [
            'Tiếp tục hỗ trợ CX chốt đơn phối hợp (hưởng 40% hoa hồng đơn).',
            'Ghi nhận đầy đủ tên KTV phối hợp trên Center SO để chia đúng 60/40.',
            'Chủ động tư vấn phụ kiện/dịch vụ cho khách sửa chữa để tăng đơn KTV.'
          ];
        } else if (idx === 0 && share >= 0.25) {
          verdict = 'Nhân sự dẫn đầu';
          plan = [
            'Duy trì nhịp bán và chia sẻ kinh nghiệm chốt đơn cho đội nhóm.',
            `Tiếp tục khai thác nhóm ${strongest} đồng thời mở rộng thêm nhóm hàng khác.`,
            'Theo dõi chất lượng đơn và đẩy mạnh điểm vượt Target (>100% đạt 40K/đ).'
          ];
        } else if (x.pointsOwned === 0) {
          verdict = 'Chưa phát sinh điểm';
          plan = [
            'Rà soát các giao dịch chưa có điểm hoặc thông tin người lên đơn.',
            'Chủ động tiếp cận khách hàng có nhu cầu Phone, IoT và phụ kiện.',
            'Theo dõi kết quả theo từng ca làm việc.'
          ];
        } else if (share < 0.1 || idx >= Math.ceil(allStaffRaw.length * 0.67)) {
          verdict = 'Cần tăng tốc';
          plan = [
            'Tăng lượt tiếp cận và đặt mục tiêu giao dịch tối thiểu mỗi ca.',
            `Ưu tiên cải thiện nhóm ${weakest ? weakest.name : 'đang có điểm thấp'}.`,
            'Rà soát cuối ngày các tình huống khách chưa chốt.'
          ];
        }

        const topProds = Array.from(xProds.entries())
          .sort((a, b) => b[1].qty - a[1].qty)
          .slice(0, 2)
          .map(([n]) => esc(n))
          .join(' • ');

        return (
          `<article class="rounded-xl border border-slate-200 overflow-hidden">` +
          `<div class="flex flex-col md:flex-row md:items-center md:justify-between gap-2 bg-slate-50 px-4 py-3 border-b border-slate-100">` +
          `<div><div class="font-bold text-sm text-slate-900 flex flex-wrap items-center gap-1.5">${idx + 1}. ${esc(x.name)} ${roleBadgeHtml(x.role)}</div>` +
          `<div class="text-[11px] text-slate-500 mt-0.5">Xếp hạng ${idx + 1}/${allStaffRaw.length} • ${esc(rank)} • ${esc(verdict)}</div></div>` +
          `<div class="flex flex-wrap items-center gap-2"><span class="text-xs font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">Hoa hồng: ${fmtCurrency(x.totalCommission)}</span>` +
          `<div class="text-sm font-extrabold text-emerald-700">${fmtNumber(x.kpiTotalPoints)} điểm KPI <span class="text-xs font-medium text-slate-500">(${fmtPercent(share)})</span></div></div></div>` +
          `<div class="grid grid-cols-2 lg:grid-cols-6 gap-2 p-3">` +
          [
            ['Center SO / GCSM SO', `${fmtNumber(x.kpiCenterPoints)} / ${fmtNumber(x.kpiGcsmPoints)} đ`],
            ['Điểm HH (30K / 40K)', `${fmtNumber(x.inTargetPts)} / ${fmtNumber(x.overTargetPts)} đ`],
            ['Doanh thu', fmtCurrency(x.revenue)],
            ['Hoa hồng 30K/40K', fmtCurrency(x.totalCommission)],
            ['ĐL / Phối hợp', `${x.soloOrders} ĐL / ${x.coSellPrimaryOrders + x.coSellTechOrders} PH`],
            ['Số lượng', `${fmtNumber(x.qty)} SP`]
          ]
            .map((z) => `<div class="rounded-lg bg-white border border-slate-100 p-2"><div class="text-[10px] text-slate-500">${z[0]}</div><div class="text-xs font-bold text-slate-800 mt-1">${z[1]}</div></div>`)
            .join('') +
          `</div><div class="grid grid-cols-1 lg:grid-cols-2 gap-3 px-4 pb-4">` +
          `<div class="rounded-lg border border-slate-100 p-3"><div class="text-xs font-bold text-slate-700 mb-2">Nhận xét kết quả</div>` +
          `<p class="text-xs text-slate-600">Đóng góp ${fmtPercent(share)} điểm, ${fmtPercent(revShare)} doanh thu nhóm và <b>${fmtCurrency(x.totalCommission)}</b> hoa hồng (Độc lập ${fmtCurrency(x.soloCommission)} • Phối hợp ${fmtCurrency(x.coSellPrimaryCommission + x.coSellTechCommission)}). Thế mạnh: <b>${esc(strongest)}</b>.</p>` +
          `<p class="text-[11px] text-slate-500 mt-2">Sản phẩm nổi bật: ${topProds || 'Chưa có'}</p></div>` +
          `<div class="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3"><div class="text-xs font-bold text-slate-700 mb-2">Kế hoạch hành động</div>` +
          `<ol class="list-decimal pl-4 space-y-1 text-xs text-slate-600">${plan.map((p) => `<li>${esc(p)}</li>`).join('')}</ol></div></div></article>`
        );
      })
      .join('');

    root.innerHTML =
      `<div class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">` +
      `<div class="rounded-xl bg-slate-50 p-3"><div class="text-[11px] text-slate-500">Nhân sự có phát sinh</div><div class="text-xl font-extrabold mt-1">${list.length}</div></div>` +
      `<div class="rounded-xl bg-slate-50 p-3"><div class="text-[11px] text-slate-500">Tổng điểm đội nhóm</div><div class="text-xl font-extrabold mt-1">${fmtNumber(teamPoints)}</div></div>` +
      `<div class="rounded-xl bg-slate-50 p-3"><div class="text-[11px] text-slate-500">Tổng doanh thu</div><div class="text-lg font-extrabold mt-1">${fmtCurrency(teamRevenue)}</div></div>` +
      `<div class="rounded-xl bg-amber-50 border border-amber-200/70 p-3"><div class="text-[11px] text-amber-800 font-semibold">Tổng hoa hồng nhóm</div><div class="text-lg font-extrabold text-amber-700 mt-1">${fmtCurrency(teamCommission)}</div></div>` +
      `<div class="rounded-xl bg-slate-50 p-3"><div class="text-[11px] text-slate-500">Tổng giao dịch</div><div class="text-xl font-extrabold mt-1">${fmtNumber((ledger.windowEntries || []).length)}</div></div></div>${cards}`;
  }

  function populateTransactionFilters() {
    const data = window.AppStore.state.data;
    const types = new Set();
    (data.centerRecords || []).forEach((r) => {
      if (r.type) types.add(String(r.type).toUpperCase());
    });
    (data.gcsmRecords || []).forEach((r) => {
      if (r.type) types.add(String(r.type).toUpperCase());
    });
    const select = document.getElementById('txTypeFilter');
    if (!select) return;
    const current = select.value;
    select.innerHTML =
      '<option value="ALL">Tất cả nhóm hàng</option>' +
      Array.from(types)
        .sort()
        .map((t) => `<option value="${esc(t)}">${esc(t)}</option>`)
        .join('');
    if (types.has(current)) select.value = current;
  }

  function renderTransactionsTable() {
    const sourceFilter = document.getElementById('txSourceFilter')?.value || 'ALL';
    const typeFilter = document.getElementById('txTypeFilter')?.value || 'ALL';
    const commFilter = document.getElementById('txCommFilter')?.value || 'ALL';
    const search = (document.getElementById('txSearchInput')?.value || '').toLowerCase().trim();
    const ledger = lastCommissionLedger || computeActiveCommissionLedger();
    const entries = ledger ? ledger.filteredEntries || [] : [];
    const staffDir = (ledger?.directory || []).slice().sort((a, b) => {
      const aTech = a.role === 'KTV' ? 0 : 1;
      const bTech = b.role === 'KTV' ? 0 : 1;
      return (aTech - bTech) || a.name.localeCompare(b.name, 'vi');
    });
    const canEditOrders = !window.AppStore.state.workspaceReadOnly && (!window.SupabaseAuth?.isConfigured?.() || window.SupabaseAuth.getState().isAdmin || window.AppStore.state.workspaceScope === 'personal');

    const filtered = entries
      .filter((item) => {
        if (sourceFilter !== 'ALL' && item.source !== sourceFilter) return false;
        if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
        if (commFilter === 'SOLO' && (!item.eligible || item.isCoSell)) return false;
        if (commFilter === 'COSELL' && (!item.eligible || !item.isCoSell)) return false;
        if (commFilter === 'OVER_TARGET' && !(item.overTargetPts > 0)) return false;
        if (commFilter === 'CROSS_STORE' && !item.isCrossStore) return false;
        if (commFilter === 'EXCLUDED' && item.eligible) return false;
        if (search) {
          const hay = `${item.order_no} ${item.product} ${item.primaryStaff} ${item.coTech} ${item.type}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.tsMs - a.tsMs) || (b.seq - a.seq));

    const displayList = filtered.slice(0, 200);
    document.getElementById('txTableBody').innerHTML =
      displayList
        .map((item) => {
          const ov = item.override || { mode: 'AUTO', coTech: '', crossStore: false };
          const effectiveMode = ov.mode || 'AUTO';
          const showCoTechPicker = effectiveMode === 'COSELL' || (effectiveMode === 'AUTO' && item.isCoSell);
          const selectedCoTech = ov.coTech || item.coTech || '';
          const techOptionsHtml =
            '<option value="">-- Chọn KTV phối hợp --</option>' +
            staffDir
              .filter((s) => s.key !== item.primaryKey)
              .map(
                (s) =>
                  `<option value="${esc(s.name)}" ${window.RuleEngine.normStaff(selectedCoTech) === s.key ? 'selected' : ''}>${esc(s.name)} (${s.role === 'KTV' ? 'KTV' : s.role})</option>`
              )
              .join('');

          const controlHtml = canEditOrders
            ? `<div class="space-y-1 min-w-[165px]">` +
              `<select data-tx-mode="${esc(item.orderKey)}" class="w-full border border-slate-200 rounded px-1.5 py-1 text-[11px] bg-white font-medium">` +
              `<option value="AUTO" ${effectiveMode === 'AUTO' ? 'selected' : ''}>Tự động (${item.isCoSell && ov.mode !== 'COSELL' ? 'PH 60/40' : 'Độc lập'})</option>` +
              `<option value="COSELL" ${effectiveMode === 'COSELL' ? 'selected' : ''}>Phối hợp KTV (60/40)</option>` +
              `<option value="SOLO" ${effectiveMode === 'SOLO' ? 'selected' : ''}>Ép Độc lập (100%)</option>` +
              `<option value="EXCLUDE" ${effectiveMode === 'EXCLUDE' ? 'selected' : ''}>Loại trừ / Vật tư HM</option>` +
              `</select>` +
              (showCoTechPicker
                ? `<select data-tx-cotech="${esc(item.orderKey)}" class="w-full border border-indigo-200 rounded px-1.5 py-1 text-[10px] bg-indigo-50/70 text-indigo-900 font-semibold">${techOptionsHtml}</select>`
                : '') +
              `<label class="inline-flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer">` +
              `<input type="checkbox" data-tx-cross="${esc(item.orderKey)}" ${item.isCrossStore ? 'checked' : ''} class="rounded border-slate-300" />` +
              `<span>Hỗ trợ CH khác</span>` +
              `</label></div>`
            : `<div class="text-[11px]">` +
              (item.isCoSell
                ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">PH 60/40 • KTV: ${esc(item.coTech)}</span>`
                : item.eligible
                ? '<span class="text-slate-600">Độc lập 100%</span>'
                : `<span class="text-slate-400">${esc(item.eligReason)}</span>`) +
              (item.isCrossStore ? '<div class="text-[10px] text-teal-700">Hỗ trợ CH khác</div>' : '') +
              `</div>`;

          const ptsHtml = !item.eligible
            ? `<span class="text-slate-400">${fmtNumber(item.rawPoints)}</span>`
            : item.overTargetPts !== 0
            ? `<div><span class="text-emerald-700">${fmtNumber(item.inTargetPts)}</span>+<span class="text-amber-700 font-extrabold">${fmtNumber(item.overTargetPts)}</span></div><div class="text-[10px] text-slate-400">${fmtNumber(item.cumBefore)}→${fmtNumber(item.cumAfter)}</div>`
            : `<div>${fmtNumber(item.points)}</div><div class="text-[10px] text-slate-400">${fmtNumber(item.cumBefore)}→${fmtNumber(item.cumAfter)}</div>`;

          const commHtml = !item.eligible
            ? `<div class="text-slate-400">0 ₫</div><div class="text-[10px] text-slate-400">${esc(item.eligReason)}</div>`
            : item.isCoSell
            ? `<div class="font-extrabold text-amber-700">${fmtCurrency(item.totalCommission)}</div><div class="text-[10px] text-indigo-700">60%: ${fmtCurrency(item.primaryCommission)} • 40%: ${fmtCurrency(item.techCommission)}</div>`
            : `<div class="font-bold text-amber-700">${fmtCurrency(item.totalCommission)}</div><div class="text-[10px] text-slate-500">${item.overTargetPts > 0 ? 'Có 40K/đ' : '30K/đ'}</div>`;

          return (
            `<tr class="hover:bg-slate-50">` +
            `<td class="py-2 px-2.5"><span class="px-2 py-0.5 rounded text-[10px] font-semibold ${item.source === 'CENTER' ? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'}">${item.source === 'CENTER' ? 'Center SO' : 'GCSM SO'}</span></td>` +
            `<td class="py-2 px-2.5 text-slate-500 whitespace-nowrap">${esc(item.time)}</td>` +
            `<td class="py-2 px-2.5 font-mono text-[11px] text-slate-600">${esc(item.order_no)}</td>` +
            `<td class="py-2 px-2.5 font-medium text-slate-800">${esc(item.product)}</td>` +
            `<td class="py-2 px-2.5 text-slate-500">${esc(item.type || '-')}</td>` +
            `<td class="py-2 px-2.5"><div class="font-semibold text-slate-700">${esc(item.primaryStaff)}</div><div>${roleBadgeHtml(item.primaryRole)}</div></td>` +
            `<td class="py-2 px-2.5">${controlHtml}</td>` +
            `<td class="py-2 px-2 text-right">${fmtNumber(item.qty)}</td>` +
            `<td class="py-2 px-2.5 text-right text-slate-600">${fmtCurrency(item.revenue)}</td>` +
            `<td class="py-2 px-2.5 text-right font-bold ${item.points > 0 ? 'text-emerald-700' : 'text-slate-400'}">${ptsHtml}</td>` +
            `<td class="py-2 px-2.5 text-right" title="${esc(item.ruleLabel || '')}">${commHtml}</td>` +
            `</tr>`
          );
        })
        .join('') || '<tr><td colspan="11" class="py-6 text-center text-slate-400">Không có giao dịch nào phù hợp bộ lọc.</td></tr>';

    document.getElementById('txPaginationInfo').textContent = `Hiển thị ${displayList.length} / ${filtered.length} giao dịch phù hợp`;
  }

  let invModelCategoryFilter = 'ALL';
  let invModelSearchQuery = '';

  function renderInventoryModelsTable(stats) {
    const tbody = document.getElementById('invModelsTableBody');
    const pill = document.getElementById('invModelsCountPill');
    if (!tbody || !stats) return;

    const q = window.RuleEngine.normKey(invModelSearchQuery);
    const filtered = (stats.models || []).filter((m) => {
      if (invModelCategoryFilter === 'DEMO') {
        if (m.demo <= 0) return false;
      } else if (invModelCategoryFilter !== 'ALL') {
        if (m.category !== invModelCategoryFilter) return false;
      }
      if (q) {
        const hay = window.RuleEngine.normKey(`${m.name} ${m.category} ${m.colors.join(' ')}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const filteredUnits = filtered.reduce((s, m) => s + (invModelCategoryFilter === 'DEMO' ? m.demo : m.total), 0);
    if (pill) {
      pill.textContent = `${fmtNumber(filtered.length)} / ${fmtNumber(stats.models.length)} model • ${fmtNumber(filteredUnits)} SP`;
    }

    if (!filtered.length) {
      tbody.innerHTML =
        '<tr><td colspan="7" class="py-6 text-center text-slate-400">Không có model tồn kho nào khớp bộ lọc hiện tại.</td></tr>';
      return;
    }

    const catBadgeCls = (cat) => {
      if (cat === 'Phone') return 'bg-blue-50 text-blue-700';
      if (cat === 'IoT') return 'bg-violet-50 text-violet-700';
      if (cat === 'Accessories') return 'bg-amber-50 text-amber-700';
      return 'bg-slate-100 text-slate-600';
    };

    tbody.innerHTML = filtered
      .map(
        (m, idx) => `
      <tr class="hover:bg-slate-50 border-t border-slate-100">
        <td class="py-2 px-2.5 text-slate-400 font-medium">${idx + 1}</td>
        <td class="py-2 px-2.5">
          <div class="font-semibold text-slate-800">${esc(m.name)}</div>
          ${m.colors.length ? `<div class="text-[10px] text-slate-400 mt-0.5">${esc(m.colors.slice(0, 6).join(' • '))}${m.colors.length > 6 ? ` (+${m.colors.length - 6})` : ''}</div>` : ''}
        </td>
        <td class="py-2 px-2.5"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${catBadgeCls(m.category)}">${esc(m.category)}</span></td>
        <td class="py-2 px-2.5 text-right text-slate-600">${fmtNumber(m.retail)}</td>
        <td class="py-2 px-2.5 text-right ${m.demo > 0 ? 'text-amber-600 font-semibold' : 'text-slate-400'}">${fmtNumber(m.demo)}</td>
        <td class="py-2 px-2.5 text-right font-extrabold text-slate-900">${fmtNumber(m.total)}</td>
        <td class="py-2 px-2.5 text-right">${m.sold === null ? '<span class="text-slate-300">—</span>' : `<span class="font-semibold text-emerald-700">${fmtNumber(m.sold)}</span>`}</td>
      </tr>`
      )
      .join('');
  }

  function renderInventoryPanel() {
    const root = document.getElementById('mgInventoryPanel');
    const quickBadge = document.getElementById('overviewInvQuickBadge');
    const uploadSummaryEl = document.getElementById('mgInvUploadSummary');
    const inv = window.AppStore.state.inventory;
    const stats = computeInventoryStats(inv);

    if (uploadSummaryEl) {
      if (stats.hasAny) {
        const at = inv?.loadedAt ? new Date(inv.loadedAt).toLocaleString('vi-VN') : 'Vừa nạp';
        uploadSummaryEl.textContent = `Đã nạp: ${fmtNumber(stats.stock.length)} dòng Center (${fmtNumber(stats.total)} SP • ${fmtNumber(stats.models.length)} model) • Lúc ${at}`;
        uploadSummaryEl.className = 'rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-medium text-emerald-800';
      } else {
        uploadSummaryEl.textContent = 'Chưa nạp file tồn kho nào vào không gian hiện tại.';
        uploadSummaryEl.className = 'rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] font-medium text-slate-600';
      }
    }

    if (quickBadge) {
      if (stats.hasAny) {
        quickBadge.textContent = `${fmtNumber(stats.total)} SP đang tồn • ${fmtNumber(stats.models.length)} model`;
        quickBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700';
      } else {
        quickBadge.textContent = 'Chưa nạp dữ liệu';
        quickBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700';
      }
    }

    if (!root) return;
    if (!stats.hasAny) {
      root.innerHTML = `
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-sm text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <strong>Chưa có dữ liệu tồn kho.</strong>
            <p class="text-xs text-slate-500 mt-1">Vào tab <b>Quản Lý Dữ Liệu</b> để upload file <i>Tồn kho Center (.csv/.xlsx)</i> (hoặc cấu hình URL GitHub của riêng bạn).</p>
          </div>
          <button type="button" id="invEmptyGoMgmtBtn" class="shrink-0 rounded-lg bg-slate-900 text-white px-3 py-2 text-xs font-semibold">Đi tới Quản Lý Dữ Liệu</button>
        </div>`;
      return;
    }

    const { total, retail, demo, phone, iot, access, models } = stats;
    const phoneModelsCount = models.filter((m) => m.category === 'Phone').length;
    const iotModelsCount = models.filter((m) => m.category === 'IoT').length;
    const accessModelsCount = models.filter((m) => m.category === 'Accessories').length;
    const card = (label, val, sub) =>
      `<div class="rounded-xl border border-slate-200 bg-white p-3"><div class="text-[11px] text-slate-500">${label}</div><div class="text-2xl font-extrabold text-slate-900 mt-1">${val}</div><div class="text-[11px] text-slate-500 mt-1">${sub}</div></div>`;

    const breakdownBars = [
      { label: 'Phone', val: phone, cls: 'bg-blue-500', base: total },
      { label: 'IoT', val: iot, cls: 'bg-violet-500', base: total },
      { label: 'Accessories (Phụ kiện)', val: access, cls: 'bg-amber-500', base: total },
      { label: 'Demo trưng bày', val: demo, cls: 'bg-emerald-500', base: total }
    ];

    const filterButtons = [
      { key: 'ALL', label: `Tất cả (${models.length})` },
      { key: 'Phone', label: `Phone (${phoneModelsCount})` },
      { key: 'IoT', label: `IoT (${iotModelsCount})` },
      { key: 'Accessories', label: `Phụ kiện (${accessModelsCount})` },
      { key: 'DEMO', label: `Demo (${models.filter((m) => m.demo > 0).length})` }
    ];

    root.innerHTML =
      `<div class="grid grid-cols-2 xl:grid-cols-4 gap-3">` +
      card('Tổng tồn hiện tại', fmtNumber(total), `Retailer ${fmtNumber(retail)} • Demo ${fmtNumber(demo)}`) +
      card('Điện thoại', fmtNumber(phone), `${fmtNumber(phoneModelsCount)} model đang tồn`) +
      card('IoT', fmtNumber(iot), `${fmtNumber(iotModelsCount)} model đang tồn`) +
      card('Phụ kiện', fmtNumber(access), `${fmtNumber(accessModelsCount)} model đang tồn`) +
      `</div>` +
      `<div class="mt-4 rounded-xl border border-slate-200 p-4">` +
      `<div class="flex flex-wrap items-center justify-between gap-2 mb-3">` +
      `<div class="font-semibold text-sm text-slate-900">Cơ cấu tồn kho theo nhóm hàng</div>` +
      `<span class="text-[11px] text-slate-500">Cập nhật lúc: ${esc(inv.loadedAt ? new Date(inv.loadedAt).toLocaleString('vi-VN') : 'Vừa nạp')}</span></div>` +
      `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">` +
      breakdownBars
        .map((b) => {
          const share = b.base > 0 ? (b.val / b.base) * 100 : 0;
          return (
            `<div><div class="flex justify-between text-xs mb-1"><span class="text-slate-600">${b.label}</span><b>${fmtNumber(b.val)} (${share.toFixed(1)}%)</b></div>` +
            `<div class="h-2 rounded-full bg-slate-100 overflow-hidden"><div class="h-full ${b.cls} rounded-full" style="width:${Math.min(100, share)}%"></div></div></div>`
          );
        })
        .join('') +
      `</div></div>` +
      `<div class="mt-4 rounded-xl border border-slate-200 overflow-hidden">` +
      `<div class="p-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">` +
      `<div class="flex flex-wrap items-center gap-2">` +
      `<div class="font-bold text-sm text-slate-900">Danh Sách Các Model Tồn Kho</div>` +
      `<span id="invModelsCountPill" class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">${fmtNumber(models.length)} model • ${fmtNumber(total)} SP</span>` +
      `</div>` +
      `<div class="flex flex-wrap items-center gap-2">` +
      `<div class="inline-flex flex-wrap rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold gap-0.5">` +
      filterButtons
        .map((fb) => {
          const active = invModelCategoryFilter === fb.key;
          return `<button type="button" data-inv-cat="${fb.key}" class="inv-cat-filter-btn px-2.5 py-1 rounded-lg ${active ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">${fb.label}</button>`;
        })
        .join('') +
      `</div>` +
      `<input id="invModelSearchInput" type="search" value="${esc(invModelSearchQuery)}" placeholder="Tìm model, màu sắc..." class="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white w-48 focus:outline-none focus:ring-2 focus:ring-emerald-500/30" />` +
      `</div></div>` +
      `<div class="max-h-[460px] overflow-y-auto overflow-x-auto">` +
      `<table class="w-full text-left text-xs">` +
      `<thead class="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200"><tr>` +
      `<th class="py-2.5 px-2.5 w-10">#</th>` +
      `<th class="py-2.5 px-2.5">Model / Tên sản phẩm</th>` +
      `<th class="py-2.5 px-2.5">Nhóm</th>` +
      `<th class="py-2.5 px-2.5 text-right">Retailer</th>` +
      `<th class="py-2.5 px-2.5 text-right">Demo</th>` +
      `<th class="py-2.5 px-2.5 text-right">Tổng tồn</th>` +
      `<th class="py-2.5 px-2.5 text-right">Đã bán (lọc)</th>` +
      `</tr></thead>` +
      `<tbody id="invModelsTableBody"></tbody>` +
      `</table></div></div>`;

    renderInventoryModelsTable(stats);
  }

  let targetEditorCache = {}; // cache map userId -> monthTargets for Admin target editor
  let memberMonthTargetsCache = {}; // cache map userId -> targets for current month in Admin member table

  function renderWorkspaceBar() {
    const bar = document.getElementById('workspaceBar');
    const wsSelect = document.getElementById('workspaceSelect');
    const targetModeSelect = document.getElementById('targetModeSelect');
    const badge = document.getElementById('workspaceAccessBadge');
    if (!bar || !wsSelect || !targetModeSelect) return;

    const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { configured: false };
    if (!auth.configured || !auth.isAuthenticated || !auth.isMember) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    const cfg = window.AppStore.getConfig();
    const sharedId = cfg.supabaseRowId || 'main';
    const myPersonalId = `user:${auth.user.id}`;
    const myName = auth.displayName || auth.user.email;

    const options = [];
    if (auth.role === 'admin') {
      options.push({ value: myPersonalId, label: `Không gian của tôi — ${myName} (Ghi độc lập)` });
      (auth.members || [])
        .filter((m) => m.user_id !== auth.user.id && (m.role === 'staff' || m.role === 'admin'))
        .forEach((m) => {
          options.push({
            value: `user:${m.user_id}`,
            label: `Giám sát: ${m.display_name || m.email} (Chỉ đọc)`
          });
        });
    } else if (auth.role === 'staff') {
      options.push({ value: myPersonalId, label: `Không gian của tôi — ${myName} (Ghi độc lập)` });
    } else {
      options.push({ value: sharedId, label: 'Dữ liệu chỉ xem' });
    }

    const curWs = window.AppStore.state.workspaceId || myPersonalId;
    wsSelect.innerHTML = options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    if (options.some((o) => o.value === curWs)) {
      wsSelect.value = curWs;
    } else if (options.length) {
      wsSelect.value = options[0].value;
    }

    targetModeSelect.value = window.AppStore.state.targetMode === 'personal' ? 'personal' : 'shared';

    const readOnly = Boolean(window.AppStore.state.workspaceReadOnly);
    const ver = window.StoreSync?.getVersion ? window.StoreSync.getVersion() : null;
    if (badge) {
      if (readOnly) {
        badge.className =
          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200';
        badge.innerHTML = '<i data-lucide="eye" class="w-3.5 h-3.5"></i> Chỉ đọc (Chống ghi đè)';
      } else {
        badge.className =
          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200';
        badge.innerHTML = `<i data-lucide="shield-check" class="w-3.5 h-3.5"></i> Đang ghi an toàn${ver ? ` (v${ver})` : ''}`;
      }
    }
  }

  function populateTargetOwnerSelect() {
    const sel = document.getElementById('mgTargetOwner');
    const wrap = document.getElementById('mgTargetOwnerWrap');
    if (!sel) return;

    const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { configured: false };
    if (!auth.configured || !auth.isAuthenticated) {
      if (wrap) wrap.classList.add('hidden');
      sel.innerHTML = '<option value="SHARED">Target chung toàn cửa hàng</option>';
      sel.value = 'SHARED';
      return;
    }

    if (wrap) wrap.classList.remove('hidden');
    const prevVal = sel.value;
    const myKey = `USER:${auth.user.id}`;
    const myName = auth.displayName || auth.user.email;
    const opts = [];

    if (auth.role === 'admin') {
      opts.push({ value: 'SHARED', label: 'Target chung toàn cửa hàng' });
      opts.push({ value: myKey, label: `Target riêng của tôi (${myName})` });
      (auth.members || [])
        .filter((m) => m.user_id !== auth.user.id)
        .forEach((m) => {
          opts.push({
            value: `USER:${m.user_id}`,
            label: `Target riêng: ${m.display_name || m.email} (${m.role})`
          });
        });
    } else {
      // Staff chỉ chỉnh Target riêng của chính mình
      opts.push({ value: myKey, label: `Target riêng của tôi (${myName})` });
    }

    sel.innerHTML = opts.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    if (opts.some((o) => o.value === prevVal)) {
      sel.value = prevVal;
    } else if (auth.role === 'staff') {
      sel.value = myKey;
    } else if (window.AppStore.state.targetMode === 'personal') {
      sel.value = myKey;
    } else {
      sel.value = 'SHARED';
    }
  }

  async function renderTargetEditorInputs() {
    const data = window.AppStore.state.data;
    const targetRoot = document.getElementById('mgTargetEditor');
    const ownerSel = document.getElementById('mgTargetOwner');
    const tagEl = document.getElementById('mgTargetScopeTag');
    const hintEl = document.getElementById('mgTargetOwnerHint');
    if (!targetRoot || !data) return;

    const month = document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);
    const ownerVal = ownerSel?.value || 'SHARED';

    let valuesMap = null;
    if (ownerVal.startsWith('USER:')) {
      const uid = ownerVal.slice(5);
      if (tagEl) {
        tagEl.textContent = 'Target riêng tài khoản';
        tagEl.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700';
      }
      if (hintEl) {
        hintEl.textContent = 'Lưu trực tiếp vào bảng user_targets riêng của tài khoản này (không ảnh hưởng Target của người khác).';
      }
      if (uid === window.AppStore.state.personalTargetUserId) {
        valuesMap = window.AppStore.state.personalTargets?.[month] || null;
      } else {
        if (!targetEditorCache[uid] && window.StoreSync?.loadUserTargets) {
          targetEditorCache[uid] = await window.StoreSync.loadUserTargets(uid);
        }
        valuesMap = targetEditorCache[uid]?.[month] || null;
      }
    } else {
      if (tagEl) {
        tagEl.textContent = 'Target chung cửa hàng';
        tagEl.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700';
      }
      if (hintEl) {
        hintEl.textContent = 'Áp dụng làm mục tiêu chung toàn cửa hàng (chỉ Admin được chỉnh sửa).';
      }
      valuesMap = window.AppStore.state.targets?.[month] || null;
    }

    const fallbackMonth = window.STORE_DEFAULT_CONFIG?.defaultMonthlyTargets?.[month] || {};
    targetRoot.innerHTML = data.categories
      .map((c) => {
        const val =
          valuesMap && valuesMap[c.key] !== undefined
            ? Number(valuesMap[c.key])
            : fallbackMonth[c.key] !== undefined
            ? Number(fallbackMonth[c.key])
            : Number(c.target || 0);
        return (
          `<label class="flex items-center justify-between gap-3 text-sm"><span>${esc(c.name)}</span>` +
          `<input type="number" min="0" step="0.1" data-mg-target="${esc(c.key)}" value="${val}" class="w-32 border rounded-lg px-2 py-1.5 text-right"></label>`
        );
      })
      .join('');
  }

  async function renderAdminMembersTable(refreshFromServer = false) {
    const tbody = document.getElementById('membersTableBody');
    const pendingBadge = document.getElementById('pendingMembersBadge');
    if (!tbody) return;

    const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { configured: false };
    if (!auth.configured || !auth.isAdmin) {
      return;
    }

    const members = refreshFromServer ? await window.SupabaseAuth.listMembers() : auth.members || [];
    const month = document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);
    if (window.StoreSync?.loadAllMemberTargets) {
      memberMonthTargetsCache = await window.StoreSync.loadAllMemberTargets(month);
    }

    const pendingCount = members.filter((m) => m.role === 'pending').length;
    if (pendingBadge) {
      pendingBadge.textContent = `${pendingCount} chờ duyệt`;
      pendingBadge.classList.toggle('hidden', pendingCount === 0);
    }

    if (!members.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-4 text-center text-slate-400">Chưa có tài khoản nào trong bảng store_members.</td></tr>';
      return;
    }

    tbody.innerHTML = members
      .map((m) => {
        const isSelf = m.user_id === auth.user?.id;
        const mTarget = memberMonthTargetsCache[m.user_id];
        const totalTargetText =
          mTarget && mTarget.TOTAL !== undefined
            ? `<span class="font-bold text-indigo-700">${fmtNumber(mTarget.TOTAL)} điểm</span>`
            : '<span class="text-slate-400">Mặc định</span>';

        return `
          <tr class="hover:bg-slate-50 ${m.role === 'pending' ? 'bg-amber-50/40' : ''}" data-member-row="${esc(m.user_id)}">
            <td class="py-2 px-3">
              <input type="text" data-member-name="${esc(m.user_id)}" value="${esc(m.display_name || '')}" placeholder="Tên nhân viên" class="w-36 border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium" />
            </td>
            <td class="py-2 px-3 font-medium text-slate-700">
              ${esc(m.email)} ${isSelf ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">Bạn</span>' : ''}
            </td>
            <td class="py-2 px-3">
              <select data-member-role="${esc(m.user_id)}" ${isSelf ? 'disabled title="Không thể tự hạ quyền Admin của chính mình"' : ''} class="border border-slate-300 rounded-lg px-2 py-1 text-xs font-semibold bg-white">
                <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Admin (Toàn quyền)</option>
                <option value="staff" ${m.role === 'staff' ? 'selected' : ''}>Staff (Dữ liệu &amp; Target riêng)</option>
                <option value="viewer" ${m.role === 'viewer' ? 'selected' : ''}>Viewer (Chỉ xem chung)</option>
                <option value="pending" ${m.role === 'pending' ? 'selected' : ''}>Chờ duyệt / Khóa</option>
              </select>
            </td>
            <td class="py-2 px-3 text-right">${totalTargetText}</td>
            <td class="py-2 px-3 text-right whitespace-nowrap space-x-1.5">
              <button type="button" data-save-member="${esc(m.user_id)}" class="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-semibold">Lưu quyền</button>
              <button type="button" data-edit-member-target="${esc(m.user_id)}" class="rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-2.5 py-1 text-[11px] font-semibold">Sửa Target</button>
              <button type="button" data-delete-member="${esc(m.user_id)}" ${isSelf ? 'disabled title="Không thể tự xóa tài khoản Admin đang đăng nhập"' : ''} class="rounded-lg border border-rose-200 bg-rose-50 text-rose-700 px-2.5 py-1 text-[11px] font-semibold ${isSelf ? 'opacity-40 cursor-not-allowed' : 'hover:bg-rose-100'}">Xóa</button>
            </td>
          </tr>`;
      })
      .join('');
  }

  function renderManagementEditors() {
    populateTargetOwnerSelect();
    renderTargetEditorInputs();
    renderRuleTable();
    renderCommissionPolicyEditor();
    populateSettingsForm();
    renderAdminMembersTable(false);
  }

  function renderCommissionPolicyEditor() {
    const tbody = document.getElementById('commissionStaffConfigBody');
    if (!tbody || !window.CommissionEngine) return;
    const ledger = lastCommissionLedger || computeActiveCommissionLedger();
    const policy = ledger ? ledger.policy : window.CommissionEngine.getPolicy(window.AppStore.state.data);
    const dir = ledger ? ledger.directory : [];

    const hasCxEl = document.getElementById('commStoreHasCxSelect');
    if (hasCxEl) hasCxEl.value = policy.storeHasCx ? 'true' : 'false';
    const gcsmMdclChk = document.getElementById('commIncludeGcsmMdclChk');
    if (gcsmMdclChk) gcsmMdclChk.checked = Boolean(policy.includeGcsmMdcl);
    const gcsmChk = document.getElementById('commIncludeGcsmChk');
    if (gcsmChk) gcsmChk.checked = Boolean(policy.includeGcsmEligible);
    const targetOvEl = document.getElementById('commStoreTargetOverrideInput');
    if (targetOvEl) targetOvEl.value = policy.storeTargetOverride > 0 ? String(policy.storeTargetOverride) : '';
    const countEl = document.getElementById('commissionCountText');
    if (countEl) {
      const storeTxt = ledger ? `Target CH: ${fmtNumber(ledger.storeTarget)}đ` : '';
      countEl.textContent = `${dir.length} nhân sự${storeTxt ? ` • ${storeTxt}` : ''}`;
    }

    tbody.innerHTML =
      dir
        .map((s) => {
          const stats = ledger?.staffMap?.get(s.key) || null;
          const role = s.role || 'CX';
          const disableTarget = role === 'KTV' || role === 'CX_PROBATION' || role === 'CHT';
          const targetPlaceholder =
            role === 'CHT'
              ? policy.storeHasCx
                ? '30K cố định'
                : 'Dùng Target CH'
              : role === 'KTV'
              ? 'Không giao Target'
              : role === 'CX_PROBATION'
              ? 'Thử việc 30K'
              : 'Nhập Target CX...';
          const monthlyPts = stats ? stats.monthlyPoints : 0;
          const kpiCt = stats ? stats.kpiCenterPoints : 0;
          const kpiGc = stats ? stats.kpiGcsmPoints : 0;
          const kpiTot = stats ? stats.kpiTotalPoints : 0;
          const pctTxt =
            role === 'CX' && s.personalTarget > 0
              ? ` (${fmtPercent(monthlyPts / s.personalTarget)})`
              : role === 'CHT' && !policy.storeHasCx && ledger?.storeTarget > 0
              ? ` (${fmtPercent(ledger.storeCumPoints / ledger.storeTarget)})`
              : '';
          const commAmt = stats ? stats.totalCommission : 0;
          const isSavedProfile = Boolean(policy.staffProfiles?.[s.key]);

          return (
            `<tr class="hover:bg-slate-50" data-comm-staff-row="${esc(s.key)}" data-comm-name="${esc(s.name)}">` +
            `<td class="py-2 px-3 font-semibold text-slate-800">${esc(s.name)} ${roleBadgeHtml(role)}</td>` +
            `<td class="py-2 px-3">` +
            `<select data-comm-role="${esc(s.key)}" class="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white font-medium">` +
            `<option value="CX" ${role === 'CX' ? 'selected' : ''}>CX (30K / 40K Target riêng)</option>` +
            `<option value="CHT" ${role === 'CHT' ? 'selected' : ''}>Store Leader (CHT)</option>` +
            `<option value="KTV" ${role === 'KTV' ? 'selected' : ''}>KTV (40% PH / 30K ĐL)</option>` +
            `<option value="CX_PROBATION" ${role === 'CX_PROBATION' ? 'selected' : ''}>CX thử việc (30K cố định)</option>` +
            `</select></td>` +
            `<td class="py-2 px-3 text-right">` +
            `<input type="number" min="0" step="1" data-comm-target="${esc(s.key)}" value="${disableTarget ? '' : s.personalTarget || ''}" ${disableTarget ? 'disabled' : ''} placeholder="${esc(targetPlaceholder)}" class="w-32 border border-slate-300 rounded-lg px-2 py-1 text-xs text-right disabled:bg-slate-100 disabled:text-slate-400" />` +
            `</td>` +
            `<td class="py-2 px-3 text-right text-slate-700 font-medium"><div>HH: ${fmtNumber(monthlyPts)}đ${pctTxt}</div><div class="text-[10px] text-slate-500">KPI: ${fmtNumber(kpiTot)}đ (CT ${fmtNumber(kpiCt)} + GC ${fmtNumber(kpiGc)})</div></td>` +
            `<td class="py-2 px-3 text-right font-bold ${commAmt > 0 ? 'text-amber-700' : 'text-slate-400'}">${fmtCurrency(commAmt)}</td>` +
            `<td class="py-2 px-3 text-right">` +
            (isSavedProfile
              ? `<button type="button" data-comm-remove="${esc(s.key)}" class="text-rose-600 hover:underline text-xs">Đặt lại</button>`
              : '<span class="text-[10px] text-slate-400">Mặc định</span>') +
            `</td></tr>`
          );
        })
        .join('') || '<tr><td colspan="6" class="py-4 text-center text-slate-400">Chưa có nhân sự nào trong dữ liệu.</td></tr>';
  }

  function renderRuleTable() {
    const tbody = document.getElementById('ruleTableBody');
    if (!tbody) return;
    const search = (document.getElementById('ruleSearchInput')?.value || '').toLowerCase().trim();
    const rules = window.RuleEngine.getAllRules().filter((r) => {
      if (!search) return true;
      return `${r.model} ${r.type}`.toLowerCase().includes(search);
    });
    const countEl = document.getElementById('ruleCountText');
    if (countEl) countEl.textContent = `${window.RuleEngine.getAllRules().length} quy tắc`;

    tbody.innerHTML =
      rules
        .map(
          (r) => `
      <tr class="hover:bg-slate-50">
        <td class="py-1.5 px-2 font-medium text-slate-800">${esc(r.model)}</td>
        <td class="py-1.5 px-2 text-right font-bold text-emerald-700">${r.points}</td>
        <td class="py-1.5 px-2"><span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">${esc(r.type || '-')}</span></td>
        <td class="py-1.5 px-2 text-right">
          <button type="button" data-delete-rule="${esc(r.model)}" class="text-rose-600 hover:underline text-xs">Xóa</button>
        </td>
      </tr>`
        )
        .join('') || '<tr><td colspan="4" class="py-4 text-center text-slate-400">Không tìm thấy quy tắc phù hợp.</td></tr>';
  }

  function ensureAdminAccess(actionLabel) {
    if (window.SupabaseAuth) {
      return window.SupabaseAuth.requireAdminAction(actionLabel);
    }
    if (window.AdminLock) {
      return window.AdminLock.ensureUnlocked(actionLabel);
    }
    return true;
  }

  function getDashboardContextSnapshot() {
    const data = window.AppStore.state.data;
    if (!data) return null;
    const center = filterRecords('CENTER', true);
    const gcsm = filterRecords('GCSM', true);
    const centerRev = center.reduce((s, r) => s + getCenterRevenue(r), 0);
    const gcsmRev = gcsm.reduce((s, r) => s + getGcsmRevenue(r), 0);

    const categories = (data.categories || []).map((c) => {
      const pct = c.target > 0 ? c.actual / c.target : c.actual > 0 ? 1 : 0;
      return {
        key: c.key,
        name: c.name,
        actual: Number(c.actual) || 0,
        target: Number(c.target) || 0,
        pctText: c.target > 0 ? fmtPercent(pct) : c.actual > 0 ? '100%' : '0%'
      };
    });

    const prodMap = new Map();
    const ledger = lastCommissionLedger || computeActiveCommissionLedger();
    const pushProd = (prod, type, points, qty, rev) => {
      const pk = window.RuleEngine.normKey(prod) || 'khac';
      const pcur = prodMap.get(pk) || { name: prod || 'Chưa rõ', type: type || 'Khác', qty: 0, points: 0, revenue: 0 };
      pcur.qty += qty;
      pcur.points += points;
      pcur.revenue += rev;
      prodMap.set(pk, pcur);
    };

    center.forEach((r) =>
      pushProd(r.model || r.product, r.type || r.category, Number(r.points) || 0, Number(r.qty) || 0, getCenterRevenue(r))
    );
    gcsm.forEach((r) =>
      pushProd(r.product || r.model, r.type || r.category, Number(r.points) || 0, Number(r.qty) || 0, getGcsmRevenue(r))
    );

    const staff = (ledger?.staffList || []).map((x) => ({
      name: x.name,
      role: x.role,
      personalTarget: x.personalTarget,
      monthlyPoints: Number(x.monthlyPoints.toFixed(1)),
      completionPct: x.completionRate > 0 ? fmtPercent(x.completionRate) : null,
      centerPoints: Number(x.kpiCenterPoints.toFixed(1)),
      gcsmPoints: Number(x.kpiGcsmPoints.toFixed(1)),
      points: Number(x.kpiTotalPoints.toFixed(1)),
      inTargetPts: Number(x.inTargetPts.toFixed(1)),
      overTargetPts: Number(x.overTargetPts.toFixed(1)),
      soloOrders: x.soloOrders,
      coSellOrders: x.coSellPrimaryOrders + x.coSellTechOrders,
      revenue: x.revenue,
      commission: x.totalCommission,
      revenueFormatted: fmtCurrency(x.revenue),
      commissionFormatted: fmtCurrency(x.totalCommission)
    }));

    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => b.points - a.points || b.qty - a.qty)
      .slice(0, 12)
      .map((p) => ({
        ...p,
        points: Number(p.points.toFixed(1)),
        revenueFormatted: fmtCurrency(p.revenue)
      }));

    let inventory = null;
    const invStatsSnap = computeInventoryStats(window.AppStore.state.inventory);
    if (invStatsSnap.hasAny) {
      inventory = {
        total: invStatsSnap.total,
        retail: invStatsSnap.retail,
        demo: invStatsSnap.demo,
        phone: invStatsSnap.phone,
        iot: invStatsSnap.iot,
        access: invStatsSnap.access,
        modelCount: invStatsSnap.models.length,
        topModels: invStatsSnap.models.slice(0, 20).map((m) => ({
          name: m.name,
          category: m.category,
          total: m.total,
          retail: m.retail,
          demo: m.demo
        }))
      };
    }

    const promoHighlights = [];
    if (window.OPPO_PROMOTION_DATA && Array.isArray(window.OPPO_PROMOTION_DATA.records)) {
      window.OPPO_PROMOTION_DATA.records.slice(0, 8).forEach((rec) => {
        if (rec.model) {
          promoHighlights.push(
            `[IoT ${rec.group || ''}] ${rec.model}: giá KM ${rec.promoRaw || rec.retailRaw || '—'}${rec.bundle ? ' | ' + rec.bundle : ''}`
          );
        }
      });
    }
    if (typeof window.OPPO_PHONE_PROMOTION_CSV === 'string') {
      const lines = window.OPPO_PHONE_PROMOTION_CSV.split(/\r?\n/).slice(2, 12);
      lines.forEach((line) => {
        const cols = line.split(',');
        if (cols[0] && cols[3]) {
          promoHighlights.push(`[Phone] ${cols[0].trim()}: RRP ${cols[1]?.trim() || '—'} -> Thực thu ${cols[3]?.trim() || '—'}`);
        }
      });
    }

    const mom = computeMomComparison();

    return {
      storageSource: window.AppStore.state.storageSource,
      filters: {
        from: document.getElementById('dashFrom')?.value || '',
        to: document.getElementById('dashTo')?.value || '',
        staff: document.getElementById('dashStaff')?.value || 'ALL'
      },
      counts: { center: center.length, gcsm: gcsm.length },
      revenue: {
        center: centerRev,
        gcsm: gcsmRev,
        total: centerRev + gcsmRev,
        centerFormatted: fmtCurrency(centerRev),
        gcsmFormatted: fmtCurrency(gcsmRev),
        totalFormatted: fmtCurrency(centerRev + gcsmRev)
      },
      categories,
      commissionPolicy: ledger
        ? {
            storeHasCx: ledger.policy.storeHasCx,
            includeGcsmEligible: ledger.policy.includeGcsmEligible,
            storeTarget: ledger.storeTarget,
            storeCumPoints: ledger.storeCumPoints,
            totalCommission: (ledger.staffList || []).reduce((s, x) => s + x.totalCommission, 0),
            totalCommissionFormatted: fmtCurrency((ledger.staffList || []).reduce((s, x) => s + x.totalCommission, 0))
          }
        : null,
      staff,
      topProducts,
      inventory,
      promoHighlights,
      techKpi: typeof window.getTechKpiContextSummary === 'function' ? window.getTechKpiContextSummary() : null,
      mom: mom.hasPrev
        ? {
            periodLabel: mom.periodLabel,
            mode: mom.mode,
            curQty: mom.totals.curQty,
            prevQty: mom.totals.prevQty,
            diffQty: mom.totals.diffQty,
            pctQtyText: mom.totals.pctQty === null ? 'Mới' : fmtPercent(mom.totals.pctQty),
            curRevFormatted: fmtCurrency(mom.totals.curRev),
            prevRevFormatted: fmtCurrency(mom.totals.prevRev),
            diffRevFormatted: fmtCurrency(mom.totals.diffRev),
            pctRevText: mom.totals.pctRev === null ? 'Mới' : fmtPercent(mom.totals.pctRev),
            byCategory: mom.byCategory.slice(0, 10).map((c) => ({
              name: c.name,
              curQty: c.curQty,
              prevQty: c.prevQty,
              curRevFormatted: fmtCurrency(c.curRev),
              prevRevFormatted: fmtCurrency(c.prevRev)
            }))
          }
        : null
    };
  }
  window.getDashboardContextSnapshot = getDashboardContextSnapshot;

  let momMetricMode = 'revenue'; // 'revenue' | 'qty'

  function fmtDateVN(isoDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return isoDate || '—';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  function shiftMonthIso(ym, deltaMonths) {
    if (!/^\d{4}-\d{2}$/.test(String(ym || ''))) return '';
    const [y, m] = ym.split('-').map(Number);
    const dt = new Date(y, m - 1 + deltaMonths, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }

  function daysInMonthIso(ym) {
    const [y, m] = String(ym || '2026-12').split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }

  function computeMomComparison() {
    const data = window.AppStore.state.data;
    const mode = document.getElementById('momCompareMode')?.value || 'samePeriod';
    const staffFilter = document.getElementById('dashStaff')?.value || 'ALL';
    const dashFrom = document.getElementById('dashFrom')?.value || '';
    const dashTo = document.getElementById('dashTo')?.value || '';

    const rawPrevCenter = Array.isArray(data?.prevCenterRecords) ? data.prevCenterRecords : [];
    const rawPrevGcsm = Array.isArray(data?.prevGcsmRecords) ? data.prevGcsmRecords : [];
    const hasPrev = rawPrevCenter.length > 0 || rawPrevGcsm.length > 0;

    const curCenter = filterRecords('CENTER', true);
    const curGcsm = filterRecords('GCSM', true);

    if (!hasPrev) {
      return { hasPrev: false, mode, periodLabel: 'Chưa nạp dữ liệu tháng trước', totalPrevRaw: 0 };
    }

    const matchStaff = (r, src) => {
      if (staffFilter === 'ALL') return true;
      const name = src === 'CENTER' ? resolveStaff(r.kpi_staff || r.creator) : resolveStaff(r.creator);
      return window.RuleEngine.normStaff(name) === window.RuleEngine.normStaff(staffFilter);
    };

    const eligiblePrevCenter = rawPrevCenter.filter((r) => window.RuleEngine.isCenterSales(r) && matchStaff(r, 'CENTER'));
    const eligiblePrevGcsm = rawPrevGcsm.filter((r) => window.RuleEngine.isEligibleGcsm(r) && matchStaff(r, 'GCSM'));

    const curDates = [...curCenter, ...curGcsm]
      .map((r) => String(r.date || r.time || '').slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();

    const prevDatesAll = [...eligiblePrevCenter, ...eligiblePrevGcsm]
      .map((r) => String(r.date || r.time || '').slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();

    const activeCurYM =
      (dashTo && dashTo.slice(0, 7)) ||
      (curDates.length ? curDates[curDates.length - 1].slice(0, 7) : '') ||
      document.getElementById('mgTargetMonth')?.value ||
      new Date().toISOString().slice(0, 7);

    const detectedPrevYM =
      (prevDatesAll.length ? prevDatesAll[prevDatesAll.length - 1].slice(0, 7) : '') ||
      shiftMonthIso(activeCurYM, -1);

    const pad2 = (n) => String(n).padStart(2, '0');
    let curFromDate = dashFrom || (curDates.length ? `${activeCurYM}-01` : `${activeCurYM}-01`);
    let curToDate = dashTo || (curDates.length ? curDates[curDates.length - 1] : `${activeCurYM}-${pad2(new Date().getDate())}`);

    let prevFromDate = `${detectedPrevYM}-01`;
    let prevToDate = `${detectedPrevYM}-${pad2(daysInMonthIso(detectedPrevYM))}`;

    let prevCenter = eligiblePrevCenter;
    let prevGcsm = eligiblePrevGcsm;

    if (mode === 'samePeriod') {
      const fromDay = /^\d{4}-\d{2}-\d{2}$/.test(curFromDate) ? Number(curFromDate.slice(8, 10)) : 1;
      const toDay = /^\d{4}-\d{2}-\d{2}$/.test(curToDate) ? Number(curToDate.slice(8, 10)) : daysInMonthIso(activeCurYM);
      const maxPrevDay = daysInMonthIso(detectedPrevYM);
      prevFromDate = `${detectedPrevYM}-${pad2(Math.min(fromDay, maxPrevDay))}`;
      prevToDate = `${detectedPrevYM}-${pad2(Math.min(toDay, maxPrevDay))}`;

      const inPrevWindow = (r) => {
        const d = String(r.date || r.time || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
        return d >= prevFromDate && d <= prevToDate;
      };
      prevCenter = eligiblePrevCenter.filter(inPrevWindow);
      prevGcsm = eligiblePrevGcsm.filter(inPrevWindow);
    }

    const periodLabel =
      mode === 'samePeriod'
        ? `${fmtDateVN(curFromDate)} – ${fmtDateVN(curToDate)}  vs  ${fmtDateVN(prevFromDate)} – ${fmtDateVN(prevToDate)}`
        : `${fmtDateVN(curFromDate)} – ${fmtDateVN(curToDate)}  vs  Cả tháng ${detectedPrevYM.slice(5, 7)}/${detectedPrevYM.slice(0, 4)}`;

    const catNameMap = new Map();
    const catOrder = [];
    (data.categories || [])
      .filter((c) => c.key !== 'TOTAL')
      .forEach((c) => {
        const k = window.RuleEngine.normKey(c.key || c.name);
        catNameMap.set(k, c.name);
        catOrder.push(k);
      });

    const catMap = new Map();
    const prodMap = new Map();

    const ensureCat = (rawType) => {
      const k = window.RuleEngine.normKey(rawType || '') || 'khac';
      if (!catMap.has(k)) {
        catMap.set(k, {
          key: k,
          name: catNameMap.get(k) || String(rawType || 'Khác').toUpperCase(),
          curQty: 0,
          prevQty: 0,
          curRev: 0,
          prevRev: 0,
          curPoints: 0,
          prevPoints: 0
        });
      }
      return catMap.get(k);
    };

    const ensureProd = (rawName, rawType) => {
      const label = String(rawName || 'Chưa rõ').trim() || 'Chưa rõ';
      const k = window.RuleEngine.normKey(label) || 'khac';
      if (!prodMap.has(k)) {
        prodMap.set(k, {
          key: k,
          name: label,
          type: String(rawType || 'Khác').toUpperCase(),
          curQty: 0,
          prevQty: 0,
          curRev: 0,
          prevRev: 0
        });
      }
      return prodMap.get(k);
    };

    const totals = {
      curQty: 0,
      prevQty: 0,
      curRev: 0,
      prevRev: 0,
      curPoints: 0,
      prevPoints: 0,
      curOrders: curCenter.length + curGcsm.length,
      prevOrders: prevCenter.length + prevGcsm.length,
      curCenterOrders: curCenter.length,
      curGcsmOrders: curGcsm.length,
      prevCenterOrders: prevCenter.length,
      prevGcsmOrders: prevGcsm.length
    };

    const accumulate = (rows, src, isCurrent) => {
      rows.forEach((r) => {
        const qty = Number(r.qty) || 0;
        const rev = src === 'CENTER' ? getCenterRevenue(r) : getGcsmRevenue(r);
        const pts = Number(r.points) || 0;
        const type = r.type || r.category || 'Khác';
        const prodName = src === 'CENTER' ? r.model || r.product : r.product || r.model;

        const c = ensureCat(type);
        const p = ensureProd(prodName, type);
        if (isCurrent) {
          totals.curQty += qty;
          totals.curRev += rev;
          totals.curPoints += pts;
          c.curQty += qty;
          c.curRev += rev;
          c.curPoints += pts;
          p.curQty += qty;
          p.curRev += rev;
        } else {
          totals.prevQty += qty;
          totals.prevRev += rev;
          totals.prevPoints += pts;
          c.prevQty += qty;
          c.prevRev += rev;
          c.prevPoints += pts;
          p.prevQty += qty;
          p.prevRev += rev;
        }
      });
    };

    accumulate(curCenter, 'CENTER', true);
    accumulate(curGcsm, 'GCSM', true);
    accumulate(prevCenter, 'CENTER', false);
    accumulate(prevGcsm, 'GCSM', false);

    const calcPct = (cur, prev) => (prev > 0 ? (cur - prev) / prev : cur > 0 ? null : 0);

    totals.diffQty = totals.curQty - totals.prevQty;
    totals.pctQty = calcPct(totals.curQty, totals.prevQty);
    totals.diffRev = totals.curRev - totals.prevRev;
    totals.pctRev = calcPct(totals.curRev, totals.prevRev);
    totals.diffPoints = totals.curPoints - totals.prevPoints;
    totals.pctPoints = calcPct(totals.curPoints, totals.prevPoints);
    totals.diffOrders = totals.curOrders - totals.prevOrders;
    totals.pctOrders = calcPct(totals.curOrders, totals.prevOrders);

    const byCategory = Array.from(catMap.values())
      .filter((c) => c.curQty > 0 || c.prevQty > 0 || c.curRev > 0 || c.prevRev > 0)
      .map((c) => ({
        ...c,
        diffQty: c.curQty - c.prevQty,
        pctQty: calcPct(c.curQty, c.prevQty),
        diffRev: c.curRev - c.prevRev,
        pctRev: calcPct(c.curRev, c.prevRev)
      }))
      .sort((a, b) => {
        const ia = catOrder.indexOf(a.key);
        const ib = catOrder.indexOf(b.key);
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        return b.curRev - a.curRev;
      });

    const topProducts = Array.from(prodMap.values())
      .map((p) => ({
        ...p,
        diffQty: p.curQty - p.prevQty,
        pctQty: calcPct(p.curQty, p.prevQty),
        diffRev: p.curRev - p.prevRev,
        pctRev: calcPct(p.curRev, p.prevRev)
      }))
      .sort((a, b) => Math.abs(b.diffRev) - Math.abs(a.diffRev) || Math.abs(b.diffQty) - Math.abs(a.diffQty))
      .slice(0, 8);

    return {
      hasPrev: true,
      mode,
      periodLabel,
      totalPrevRaw: eligiblePrevCenter.length + eligiblePrevGcsm.length,
      totals,
      byCategory,
      topProducts,
      curCenter,
      curGcsm,
      prevCenter,
      prevGcsm
    };
  }

  function renderDeltaPill(diff, pct) {
    if (pct === null && diff > 0) {
      return '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">▲ Mới</span>';
    }
    if (diff > 0) {
      return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">▲ +${(pct * 100).toFixed(1)}%</span>`;
    }
    if (diff < 0) {
      return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">▼ ${(pct * 100).toFixed(1)}%</span>`;
    }
    return '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">0.0%</span>';
  }

  function renderMomComparison() {
    const pillEl = document.getElementById('momPeriodPill');
    const emptyEl = document.getElementById('momEmptyState');
    const contentEl = document.getElementById('momContentWrap');
    const clearBtn = document.getElementById('clearPrevMonthBtn');
    const fileMetaEl = document.getElementById('momPrevFileMeta');
    const mgmtStatusEl = document.getElementById('mgPrevMgmtStatus');
    if (!pillEl || !emptyEl || !contentEl) return;

    const data = window.AppStore.state.data;
    const mom = computeMomComparison();

    const prevCenterCount = (data?.prevCenterRecords || []).length;
    const prevGcsmCount = (data?.prevGcsmRecords || []).length;
    const prevFiles = [data?.meta?.prevCenterFileName, data?.meta?.prevGcsmFileName].filter(Boolean).join(' + ');

    if (mgmtStatusEl) {
      mgmtStatusEl.textContent = mom.hasPrev
        ? `Center T-1: ${prevCenterCount} dòng • GCSM T-1: ${prevGcsmCount} dòng`
        : 'Chưa có dữ liệu T-1';
    }

    if (!mom.hasPrev) {
      pillEl.textContent = 'Chưa nạp dữ liệu tháng trước';
      pillEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600';
      emptyEl.classList.remove('hidden');
      contentEl.classList.add('hidden');
      clearBtn?.classList.add('hidden');
      fileMetaEl?.classList.add('hidden');
      destroyChart('momComparisonChart');
      return;
    }

    pillEl.textContent = mom.periodLabel;
    pillEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200';
    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');
    clearBtn?.classList.remove('hidden');

    if (fileMetaEl) {
      fileMetaEl.textContent = `Nguồn T-1: ${prevFiles || `Center (${prevCenterCount} dòng) • GCSM (${prevGcsmCount} dòng)`}${
        mom.mode === 'samePeriod' ? ` • Tổng đơn hợp lệ cả file T-1: ${mom.totalPrevRaw} đơn` : ''
      }`;
      fileMetaEl.classList.remove('hidden');
    }

    const t = mom.totals;
    const signNum = (n) => (n > 0 ? `+${fmtNumber(n)}` : fmtNumber(n));
    const signCur = (n) => (n > 0 ? `+${fmtCurrency(n)}` : fmtCurrency(n));

    const summaryCards = [
      {
        title: 'SỐ LƯỢNG BÁN RA (SL)',
        cur: `${fmtNumber(t.curQty)} SP`,
        prev: `T-1: ${fmtNumber(t.prevQty)} SP`,
        diffText: `${signNum(t.diffQty)} SP`,
        diff: t.diffQty,
        pct: t.pctQty,
        icon: 'package',
        iconBg: 'bg-blue-50 text-blue-600'
      },
      {
        title: 'DOANH THU BÁN LẺ',
        cur: fmtCurrency(t.curRev),
        prev: `T-1: ${fmtCurrency(t.prevRev)}`,
        diffText: signCur(t.diffRev),
        diff: t.diffRev,
        pct: t.pctRev,
        icon: 'banknote',
        iconBg: 'bg-emerald-50 text-emerald-600'
      },
      {
        title: 'TỔNG ĐIỂM KPI',
        cur: `${fmtNumber(t.curPoints)} điểm`,
        prev: `T-1: ${fmtNumber(t.prevPoints)} điểm`,
        diffText: `${signNum(t.diffPoints)} điểm`,
        diff: t.diffPoints,
        pct: t.pctPoints,
        icon: 'award',
        iconBg: 'bg-amber-50 text-amber-600'
      },
      {
        title: 'TỔNG SỐ ĐƠN HỢP LỆ',
        cur: `${fmtNumber(t.curOrders)} đơn`,
        prev: `T-1: ${fmtNumber(t.prevOrders)} đơn (C:${t.prevCenterOrders} | G:${t.prevGcsmOrders})`,
        diffText: `${signNum(t.diffOrders)} đơn`,
        diff: t.diffOrders,
        pct: t.pctOrders,
        icon: 'receipt',
        iconBg: 'bg-indigo-50 text-indigo-600'
      }
    ];

    document.getElementById('momSummaryCards').innerHTML = summaryCards
      .map(
        (c) => `
      <div class="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 hover:bg-white transition">
        <div class="flex items-center justify-between gap-2">
          <span class="p-2 rounded-lg ${c.iconBg}"><i data-lucide="${c.icon}" class="w-4 h-4"></i></span>
          ${renderDeltaPill(c.diff, c.pct)}
        </div>
        <div class="mt-2.5">
          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">${c.title}</div>
          <div class="text-lg font-extrabold text-slate-900 mt-0.5">${c.cur}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${c.prev}</div>
          <div class="text-[11px] font-bold mt-1 ${c.diff > 0 ? 'text-emerald-700' : c.diff < 0 ? 'text-rose-600' : 'text-slate-500'}">Chênh lệch: ${c.diffText}</div>
        </div>
      </div>`
      )
      .join('');

    // Synced-Cursor Small Multiples (#400): Doanh thu, SL Phone, SL IoT, Điểm KPI
    destroyChart('momComparisonChart');
    if (window.U400MomMultiples && typeof window.U400MomMultiples.render === 'function') {
      window.U400MomMultiples.render('u400MomMultiplesHost', {
        curCenter: mom.curCenter,
        curGcsm: mom.curGcsm,
        prevCenter: mom.prevCenter,
        prevGcsm: mom.prevGcsm,
        mode: mom.mode,
        getCenterRev: getCenterRevenue,
        getGcsmRev: getGcsmRevenue
      });
    }

    // Category Table
    const catBody = document.getElementById('momCategoryTableBody');
    if (catBody) {
      const rowsHtml = mom.byCategory
        .map(
          (c) => `
        <tr class="hover:bg-slate-50">
          <td class="py-2 px-3 font-semibold text-slate-800">${esc(c.name)}</td>
          <td class="py-2 px-2 text-right font-bold text-slate-900">${fmtNumber(c.curQty)}</td>
          <td class="py-2 px-2 text-right text-slate-500">${fmtNumber(c.prevQty)}</td>
          <td class="py-2 px-2 text-right">
            <div class="font-semibold ${c.diffQty > 0 ? 'text-emerald-700' : c.diffQty < 0 ? 'text-rose-600' : 'text-slate-500'}">${signNum(c.diffQty)}</div>
            <div class="mt-0.5">${renderDeltaPill(c.diffQty, c.pctQty)}</div>
          </td>
          <td class="py-2 px-2 text-right font-bold text-slate-900">${fmtCurrency(c.curRev)}</td>
          <td class="py-2 px-2 text-right text-slate-500">${fmtCurrency(c.prevRev)}</td>
          <td class="py-2 px-3 text-right">
            <div class="font-semibold ${c.diffRev > 0 ? 'text-emerald-700' : c.diffRev < 0 ? 'text-rose-600' : 'text-slate-500'}">${signCur(c.diffRev)}</div>
            <div class="mt-0.5">${renderDeltaPill(c.diffRev, c.pctRev)}</div>
          </td>
        </tr>`
        )
        .join('');

      const footerRow = `
        <tr class="bg-emerald-50/60 font-bold border-t-2 border-emerald-200">
          <td class="py-2.5 px-3 text-emerald-950">TỔNG CỘNG</td>
          <td class="py-2.5 px-2 text-right text-emerald-950">${fmtNumber(t.curQty)}</td>
          <td class="py-2.5 px-2 text-right text-slate-600">${fmtNumber(t.prevQty)}</td>
          <td class="py-2.5 px-2 text-right">${renderDeltaPill(t.diffQty, t.pctQty)}</td>
          <td class="py-2.5 px-2 text-right text-emerald-950">${fmtCurrency(t.curRev)}</td>
          <td class="py-2.5 px-2 text-right text-slate-600">${fmtCurrency(t.prevRev)}</td>
          <td class="py-2.5 px-3 text-right">${renderDeltaPill(t.diffRev, t.pctRev)}</td>
        </tr>`;

      catBody.innerHTML = (rowsHtml || '<tr><td colspan="7" class="py-4 text-center text-slate-400">Không có giao dịch nào trong kỳ so sánh.</td></tr>') + (rowsHtml ? footerRow : '');
    }

    // Top Moving Products Table
    const prodBody = document.getElementById('momProductTableBody');
    if (prodBody) {
      prodBody.innerHTML =
        mom.topProducts
          .map(
            (p) => `
          <tr class="hover:bg-slate-50">
            <td class="py-2 px-3 font-medium text-slate-800">${esc(p.name)}</td>
            <td class="py-2 px-2"><span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">${esc(p.type)}</span></td>
            <td class="py-2 px-2 text-right font-bold text-slate-900">${fmtNumber(p.curQty)}</td>
            <td class="py-2 px-2 text-right text-slate-500">${fmtNumber(p.prevQty)}</td>
            <td class="py-2 px-2 text-right font-semibold ${p.diffQty > 0 ? 'text-emerald-700' : p.diffQty < 0 ? 'text-rose-600' : 'text-slate-500'}">${signNum(p.diffQty)}</td>
            <td class="py-2 px-2 text-right font-bold text-slate-900">${fmtCurrency(p.curRev)}</td>
            <td class="py-2 px-2 text-right text-slate-500">${fmtCurrency(p.prevRev)}</td>
            <td class="py-2 px-3 text-right font-bold ${p.diffRev > 0 ? 'text-emerald-700' : p.diffRev < 0 ? 'text-rose-600' : 'text-slate-500'}">${signCur(p.diffRev)}</td>
          </tr>`
          )
          .join('') || '<tr><td colspan="8" class="py-4 text-center text-slate-400">Chưa có biến động sản phẩm.</td></tr>';
    }
  }

  function handlePrevSalesUpload(file, src) {
    if (!file) return;
    if (!ensureAdminAccess(`Upload file ${src === 'CENTER' ? 'Center SO Tháng trước' : 'GCSM SO Tháng trước'}`)) {
      return;
    }
    const rd = new FileReader();
    rd.onerror = () => showToast('Không đọc được file Excel tháng trước. Hãy kiểm tra định dạng .xlsx.', 'error');
    rd.onload = (e) => {
      try {
        const { sheetName, records } = window.RuleEngine.parseSalesWorkbook(e.target.result, src);
        const data = window.AppStore.state.data;
        const key = src === 'CENTER' ? 'prevCenterRecords' : 'prevGcsmRecords';
        const metaKey = src === 'CENTER' ? 'prevCenterFileName' : 'prevGcsmFileName';
        const oldRecords = data[key];
        const oldMeta = { ...data.meta };

        data[key] = records;
        data.meta[metaKey] = file.name;
        data.meta.prevUploadedAt = `Cập nhật T-1 lúc ${new Date().toLocaleString('vi-VN')}`;

        if (!window.AppStore.persistData({ source: 'local' })) {
          data[key] = oldRecords;
          data.meta = oldMeta;
          throw new Error('Bộ nhớ trình duyệt không đủ dung lượng để lưu file tháng trước.');
        }
        renderDashboard();
        showToast(`Đã nạp ${src === 'CENTER' ? 'Center SO' : 'GCSM SO'} tháng trước: ${records.length} dòng từ "${sheetName}".`);
      } catch (err) {
        console.error(err);
        showToast(err.message || 'Lỗi đọc file Excel tháng trước.', 'error');
      }
    };
    rd.readAsArrayBuffer(file);
  }

  function clearPrevMonthData() {
    if (!ensureAdminAccess('Xóa dữ liệu tháng trước (T-1)')) return;
    if (!window.confirm('Xóa dữ liệu Center SO & GCSM SO tháng trước (T-1) khỏi không gian hiện tại?')) return;
    const data = window.AppStore.state.data;
    if (!data) return;
    data.prevCenterRecords = [];
    data.prevGcsmRecords = [];
    if (data.meta) {
      data.meta.prevCenterFileName = '';
      data.meta.prevGcsmFileName = '';
      data.meta.prevUploadedAt = '';
    }
    window.AppStore.persistData({ source: 'local' });
    renderDashboard();
    showToast('Đã xóa dữ liệu so sánh tháng trước (T-1).', 'info');
  }

  function populateSettingsForm() {
    const cfg = window.AppStore.getConfig();
    const branding = window.AppStore.getActiveBranding();
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val || '';
    };
    setVal('cfgRegionName', branding.regionName);
    setVal('cfgShopName', branding.shopName);
    setVal('cfgSubtitle', branding.subtitle);
    setVal('cfgBrandCode', branding.brandCode);

    const wsState = window.AppStore.state;
    const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { configured: false, canWritePersonal: true };
    const readOnly = Boolean(wsState.workspaceReadOnly || (auth.configured && !auth.canWritePersonal));
    const scopeBadge = document.getElementById('brandingScopeBadge');
    if (scopeBadge) {
      if (readOnly) {
        scopeBadge.textContent = 'Chỉ đọc (không sửa được)';
        scopeBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800';
      } else if (wsState.workspaceScope === 'personal') {
        scopeBadge.textContent = `Riêng tài khoản (${auth.displayName || auth.user?.email || 'Cá nhân'})`;
        scopeBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700';
      } else if (auth.configured) {
        scopeBadge.textContent = 'Dữ liệu chung toàn cửa hàng';
        scopeBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700';
      } else {
        scopeBadge.textContent = 'Lưu cục bộ trình duyệt';
        scopeBadge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700';
      }
    }
    document.getElementById('brandingReadOnlyNote')?.classList.toggle('hidden', !readOnly);
    ['cfgRegionName', 'cfgShopName', 'cfgBrandCode', 'cfgSubtitle', 'saveBrandingBtn'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = readOnly;
    });

    setVal('cfgSupabaseUrl', cfg.supabaseUrl);
    setVal('cfgSupabaseKey', window.AppStore.getSupabaseKey(cfg));
    setVal('cfgRemoteRuleUrl', cfg.remoteRuleCsvUrl);
    setVal('cfgRemoteInvUrl', cfg.remoteInventoryUrl);
    setVal('cfgAdminPin', cfg.adminPin || cfg.defaultAdminPin || '1234');
    const chk = document.getElementById('cfgRequirePin');
    if (chk) chk.checked = Boolean(cfg.requirePinForAdmin);
    const authAllChk = document.getElementById('cfgRequireAuthAll');
    if (authAllChk) authAllChk.checked = cfg.requireAuthForAllRoutes !== false;
    setVal('cfgGeminiApiKey', window.AppStore.getGeminiApiKey());
    setVal('cfgGeminiModel', cfg.geminiModel || 'gemini-4-hydrogen');
    setVal('cfgGeminiProxyUrl', cfg.geminiProxyUrl || '');
  }

  function renderTargetGaugeSection() {
    if (window.TargetGauge && typeof window.TargetGauge.render === 'function') {
      window.TargetGauge.render(window.AppStore.state.data, lastCommissionLedger || computeActiveCommissionLedger());
    }
  }
  window.renderTargetGaugeSection = renderTargetGaugeSection;

  function renderDashboard() {
    if (!window.AppStore.state.data) return;
    const month = document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);
    window.AppStore.applyTargets(month);
    recalculateActuals();
    updateHeaderAndBadges();
    populateStaffSelect();
    computeActiveCommissionLedger();
    renderHeroCards();
    renderTargetGaugeSection();
    renderCategoryGrid();
    renderMomComparison();
    renderCharts();
    renderAlertsAndInsights();
    renderStaffAndProducts();
    renderInventoryPanel();
    populateTransactionFilters();
    renderTransactionsTable();
    renderManagementEditors();
    renderWorkspaceBar();
    if (typeof window.renderTechKpiTab === 'function') {
      window.renderTechKpiTab();
    }
    if (window.AdminLock) window.AdminLock.updateBadgeUI();
    if (window.SupabaseAuth) window.SupabaseAuth.updateAuthUI();
    if (window.GeminiCopilot) window.GeminiCopilot.updateContextBadge();
    if (window.lucide) window.lucide.createIcons();
  }
  window.renderDashboard = renderDashboard;

  function handleSalesUpload(file, src) {
    if (!file) return;
    if (!ensureAdminAccess(`Upload file ${src === 'CENTER' ? 'Center SO' : 'GCSM SO'}`)) {
      return;
    }
    const statusEl = document.getElementById(src === 'CENTER' ? 'mgCenterStatus' : 'mgGcsmStatus');
    if (statusEl) statusEl.textContent = `Đang đọc ${file.name}…`;

    const rd = new FileReader();
    rd.onerror = () => showToast('Không đọc được file Excel. Hãy kiểm tra định dạng .xlsx.', 'error');
    rd.onload = (e) => {
      try {
        const { sheetName, records } = window.RuleEngine.parseSalesWorkbook(e.target.result, src);
        const data = window.AppStore.state.data;
        const key = src === 'CENTER' ? 'centerRecords' : 'gcsmRecords';
        const metaKey = src === 'CENTER' ? 'centerFileName' : 'gcsmFileName';
        const oldRecords = data[key];
        const oldMeta = { ...data.meta };

        data[key] = records;
        data.meta[metaKey] = file.name;
        data.meta.fileName = [data.meta.centerFileName, data.meta.gcsmFileName].filter(Boolean).join(' + ') || file.name;
        data.meta.uploadedAt = `Cập nhật ${new Date().toLocaleString('vi-VN')}`;

        if (!window.AppStore.persistData({ source: 'local' })) {
          data[key] = oldRecords;
          data.meta = oldMeta;
          throw new Error('Bộ nhớ trình duyệt không đủ dung lượng để lưu file này.');
        }

        if (statusEl) statusEl.textContent = `${records.length} dòng (${sheetName})`;
        const latest = [...(data.centerRecords || []), ...(data.gcsmRecords || [])]
          .map((r) => String(r.date || r.time || '').slice(0, 10))
          .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
          .sort();
        const dailyInput = document.getElementById('mgDailyDate');
        if (latest.length && dailyInput) dailyInput.value = latest[latest.length - 1];

        renderDashboard();
        showToast(`Đã cập nhật ${src === 'CENTER' ? 'Center SO' : 'GCSM SO'}: ${records.length} dòng từ "${sheetName}".`);
      } catch (err) {
        console.error(err);
        if (statusEl) statusEl.textContent = 'Lỗi đọc file';
        showToast(err.message || 'Lỗi đọc file Excel.', 'error');
      }
    };
    rd.readAsArrayBuffer(file);
  }

  function exportZaloReport() {
    const data = window.AppStore.state.data;
    const cats = data.categories || [];
    const total = cats.find((c) => c.key === 'TOTAL') || { actual: 0, target: 0 };
    const center = filterRecords('CENTER', true);
    const gcsm = filterRecords('GCSM', true);
    const centerRev = center.reduce((s, r) => s + getCenterRevenue(r), 0);
    const gcsmRev = gcsm.reduce((s, r) => s + getGcsmRevenue(r), 0);

    const tracked = cats.filter((x) => x.key !== 'TOTAL' && Number(x.target) > 0);
    const good = tracked.filter((x) => x.actual >= x.target).sort((a, b) => b.actual / b.target - a.actual / a.target);
    const improve = tracked.filter((x) => x.actual < x.target).sort((a, b) => a.actual / a.target - b.actual / b.target);
    const fmtLines = (arr) =>
      arr.length ? arr.map((x) => `• ${x.name}: ${fmtNumber(x.actual)} / ${fmtNumber(x.target)} điểm (${fmtPercent(x.actual / x.target)})`) : ['• Không có hạng mục nào'];

    const branding = window.AppStore.getActiveBranding();
    const report = [
      `📊 BÁO CÁO KPI — ${branding.shopName || 'STORE DASHBOARD'}`,
      `🎯 1. TỔNG QUAN ĐIỂM & TARGET`,
      `• Tổng điểm: ${fmtNumber(total.actual)} / ${fmtNumber(total.target)} điểm` + (total.target > 0 ? ` (đạt ${fmtPercent(total.actual / total.target)})` : ''),
      '',
      `💰 2. DOANH THU & GIAO DỊCH`,
      `• Doanh thu bán lẻ: ${fmtCurrency(centerRev + gcsmRev)}`,
      `• Tổng giao dịch: ${center.length + gcsm.length} (Center SO: ${center.length} | GCSM SO: ${gcsm.length})`,
      '',
      `🌟 3. HẠNG MỤC ĐẠT TARGET`,
      ...fmtLines(good),
      '',
      `🛠️ 4. HẠNG MỤC CẦN ĐẨY MẠNH`,
      ...fmtLines(improve)
    ].join('\n');

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(report)
        .then(() => showToast('Đã sao chép báo cáo Zalo vào Clipboard!'))
        .catch(() => window.prompt('Nhấn Ctrl+C để sao chép báo cáo:', report));
    } else {
      window.prompt('Nhấn Ctrl+C để sao chép báo cáo:', report);
    }
  }

  function exportDailyExcel() {
    const date = document.getElementById('mgDailyDate')?.value;
    if (!date) {
      showToast('Vui lòng chọn ngày cần xuất báo cáo.', 'error');
      return;
    }
    const ledger = computeActiveCommissionLedger();
    const center = filterRecords('CENTER', true).filter((r) => String(r.date || r.time || '').slice(0, 10) === date);
    const gcsm = filterRecords('GCSM', true).filter((r) => String(r.date || r.time || '').slice(0, 10) === date);
    if (!center.length && !gcsm.length) {
      showToast(`Không có giao dịch hợp lệ trong ngày ${date}.`, 'error');
      return;
    }

    const mapOrderRow = (r, srcLabel) => {
      const e = getOrderCommissionEntry(r, srcLabel);
      return {
        Nguon: srcLabel === 'CENTER' ? 'Center SO' : 'GCSM SO',
        Ngay: r.date,
        Thoi_gian: r.time,
        Ma_don: r.order_no,
        San_pham: r.product || r.model,
        Nhom_hang: r.type || r.category,
        Nguoi_chinh: e ? e.primaryStaff : resolveStaff(srcLabel === 'CENTER' ? r.kpi_staff || r.creator : r.creator),
        KTV_phoi_hop: e?.isCoSell ? e.coTech : '',
        So_luong: Number(r.qty) || 0,
        Doanh_thu: srcLabel === 'CENTER' ? getCenterRevenue(r) : getGcsmRevenue(r),
        Diem: e ? e.points : Number(r.points) || 0,
        Diem_30K: e ? e.inTargetPts : 0,
        Diem_40K: e ? e.overTargetPts : 0,
        Hoa_hong: e ? e.totalCommission : 0,
        HH_Chinh_VND: e ? e.primaryCommission : 0,
        HH_KTV_VND: e ? e.techCommission : 0,
        Quy_tac: e ? e.ruleLabel : '',
        Trang_thai: r.status
      };
    };

    const centerRows = center.map((r) => mapOrderRow(r, 'CENTER'));
    const gcsmRows = gcsm.map((r) => mapOrderRow(r, 'GCSM'));

    const staffMap = new Map();
    const addDailyStaff = (name, src, rev, qty, pts, comm, countOrder) => {
      const k = window.RuleEngine.normStaff(name);
      if (!k) return;
      const x = staffMap.get(k) || {
        Nhan_vien: name,
        Center_SO_Diem: 0,
        GCSM_SO_Diem: 0,
        Tong_diem: 0,
        Tong_doanh_thu: 0,
        Hoa_hong_VND: 0,
        So_luong: 0,
        So_giao_dich: 0
      };
      if (src === 'Center SO') x.Center_SO_Diem += pts;
      else x.GCSM_SO_Diem += pts;
      x.Tong_diem += pts;
      x.Tong_doanh_thu += rev;
      x.Hoa_hong_VND += comm;
      x.So_luong += qty;
      if (countOrder) x.So_giao_dich++;
      staffMap.set(k, x);
    };

    [...centerRows, ...gcsmRows].forEach((r) => {
      addDailyStaff(r.Nguoi_chinh, r.Nguon, r.Doanh_thu, r.So_luong, r.Diem, r.HH_Chinh_VND, true);
      if (r.KTV_phoi_hop) {
        addDailyStaff(r.KTV_phoi_hop, r.Nguon, 0, 0, 0, r.HH_KTV_VND, true);
      }
    });

    const sum = (rows, key) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);
    const summary = [
      { Ngay: date, Nguon: 'Center SO', So_giao_dich: centerRows.length, So_luong: sum(centerRows, 'So_luong'), Doanh_thu: sum(centerRows, 'Doanh_thu'), Tong_diem: sum(centerRows, 'Diem'), Hoa_hong_VND: sum(centerRows, 'Hoa_hong') },
      { Ngay: date, Nguon: 'GCSM SO', So_giao_dich: gcsmRows.length, So_luong: sum(gcsmRows, 'So_luong'), Doanh_thu: sum(gcsmRows, 'Doanh_thu'), Tong_diem: sum(gcsmRows, 'Diem'), Hoa_hong_VND: sum(gcsmRows, 'Hoa_hong') },
      {
        Ngay: date,
        Nguon: 'TỔNG CỘNG',
        So_giao_dich: centerRows.length + gcsmRows.length,
        So_luong: sum(centerRows, 'So_luong') + sum(gcsmRows, 'So_luong'),
        Doanh_thu: sum(centerRows, 'Doanh_thu') + sum(gcsmRows, 'Doanh_thu'),
        Tong_diem: sum(centerRows, 'Diem') + sum(gcsmRows, 'Diem'),
        Hoa_hong_VND: sum(centerRows, 'Hoa_hong') + sum(gcsmRows, 'Hoa_hong')
      }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Tong quan');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(centerRows), 'Center SO');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gcsmRows), 'GCSM SO');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Array.from(staffMap.values()).sort((a, b) => b.Hoa_hong_VND - a.Hoa_hong_VND || b.Tong_diem - a.Tong_diem)), 'Nhan vien');
    XLSX.writeFile(wb, `Bao_Cao_Ngay_${date}.xlsx`);
    showToast(`Đã xuất file Excel báo cáo ngày ${date}.`);
  }

  function exportCommissionExcel() {
    const ledger = computeActiveCommissionLedger();
    if (!ledger || !(ledger.filteredEntries || []).length) {
      showToast('Không có giao dịch nào trong kỳ đang lọc để xuất hoa hồng.', 'error');
      return;
    }

    const staffRows = (ledger.staffList || []).map((x, i) => ({
      Hang: i + 1,
      Nhan_vien: x.name,
      Vai_tro: window.CommissionEngine.ROLE_META[x.role]?.short || x.role,
      Center_SO_Diem_KPI: x.kpiCenterPoints,
      GCSM_SO_Diem_KPI: x.kpiGcsmPoints,
      Tong_diem_KPI: x.kpiTotalPoints,
      Target_diem_thang: x.effectiveTarget || 0,
      Luy_ke_HH_thang_diem: x.monthlyPoints,
      Ty_le_hoan_thanh: x.effectiveTarget > 0 ? `${(x.completionRate * 100).toFixed(1)}%` : '-',
      Diem_tinh_HH_trong_ky: x.pointsOwned,
      Diem_30K: x.inTargetPts,
      Diem_40K: x.overTargetPts,
      Don_doc_lap: x.soloOrders,
      Don_PH_Chinh_60: x.coSellPrimaryOrders,
      Don_PH_KTV_40: x.coSellTechOrders,
      Ho_tro_CH_khac: x.crossStoreOrders,
      HH_Doc_lap_VND: x.soloCommission,
      HH_PH_Chinh_60_VND: x.coSellPrimaryCommission,
      HH_PH_KTV_40_VND: x.coSellTechCommission,
      Tong_hoa_hong_VND: x.totalCommission,
      Doanh_thu_VND: x.revenue
    }));

    const chronoEntries = [...(ledger.filteredEntries || [])].sort((a, b) => (a.tsMs - b.tsMs) || (a.seq - b.seq));
    const orderRows = chronoEntries.map((it, idx) => ({
      STT_Thoi_gian: idx + 1,
      Thoi_gian_hoan_tat: it.time,
      Nguon: it.source === 'CENTER' ? 'Center SO' : 'GCSM SO',
      Ma_don: it.order_no,
      San_pham: it.product,
      Nhom_hang: it.type || '-',
      So_luong: it.qty,
      Doanh_thu_VND: it.revenue,
      Nguoi_ban_chinh: it.primaryStaff,
      Vai_tro: window.CommissionEngine.ROLE_META[it.primaryRole]?.short || it.primaryRole,
      KTV_phoi_hop: it.isCoSell ? it.coTech : '',
      Ho_tro_CH_khac: it.isCrossStore ? 'Có' : 'Không',
      Trang_thai: it.eligible ? 'Tính hoa hồng' : 'Loại trừ / 0đ',
      Luy_ke_truoc: it.cumBefore,
      Luy_ke_sau: it.cumAfter,
      Target_ap_dung: it.targetUsed || 0,
      Diem_KPI: it.rawPoints,
      Diem_tinh_HH: it.points,
      Diem_30K: it.inTargetPts,
      Diem_40K: it.overTargetPts,
      Tong_HH_don_VND: it.totalCommission,
      HH_Chinh_60_or_100_VND: it.primaryCommission,
      HH_KTV_40_VND: it.techCommission,
      Quy_tac_ap_dung: it.ruleLabel || it.eligReason
    }));

    const configRows = [
      { Thong_so: 'Cơ cấu cửa hàng', Gia_tri: ledger.policy.storeHasCx ? 'Có CX (CHT cố định 30K/đ)' : 'Không có CX (CHT tính 30K/40K theo Target CH)' },
      { Thong_so: 'Đơn giá trong Target (≤100%)', Gia_tri: `${fmtCurrency(ledger.policy.rateInTarget)}/điểm` },
      { Thong_so: 'Đơn giá vượt Target (>100%)', Gia_tri: `${fmtCurrency(ledger.policy.rateOverTarget)}/điểm` },
      { Thong_so: 'Tỷ lệ chia phối hợp CX/CHT + KTV', Gia_tri: '60% Chính / 40% KTV' },
      { Thong_so: 'Phạm vi GCSM SO', Gia_tri: `${ledger.policy.includeGcsmMdcl ? 'Có tính MDCL (Miếng dán có phí)' : 'Không tính MDCL'} • ${ledger.policy.includeGcsmEligible ? 'Có tính OPPO Care & Sạc dự phòng' : 'Không tính OPPO Care/SDP'} (Ốp lưng/VT HM: 0đ)` },
      { Thong_so: 'Target tổng điểm cửa hàng', Gia_tri: `${ledger.storeTarget} điểm (Lũy kế: ${ledger.storeCumPoints} điểm)` }
    ];

    const stamp = new Date().toISOString().slice(0, 10);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(staffRows), 'Tong hop Nhan vien');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(orderRows), 'Chi tiet Don Theo Thu Tu');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(configRows), 'Cau hinh Chinh sach');
    XLSX.writeFile(wb, `Bao_Cao_Hoa_Hong_${stamp}.xlsx`);
    showToast(`Đã xuất file Bao_Cao_Hoa_Hong_${stamp}.xlsx (${staffRows.length} nhân sự, ${orderRows.length} đơn theo thời gian).`);
  }

  function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function setupEvents() {
    // Tabs (điều hướng qua SupabaseAuth Protected Route Guard & đồng bộ Hope UI Sidebar)
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tabId = btn.getAttribute('data-tab');
        if (window.SupabaseAuth) {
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
      });
    });

    // Global date & staff filters + Quick Date Presets
    const clearPresetStyles = () => {
      document.querySelectorAll('.date-preset-btn').forEach((b) => {
        b.classList.remove('active');
      });
    };
    ['dashFrom', 'dashTo', 'dashStaff'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        if (id !== 'dashStaff') clearPresetStyles();
        renderDashboard();
      });
    });
    document.getElementById('dashClearFilters')?.addEventListener('click', () => {
      clearPresetStyles();
      ['dashFrom', 'dashTo'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      const st = document.getElementById('dashStaff');
      if (st) st.value = 'ALL';
      renderDashboard();
    });

    document.querySelectorAll('.date-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-date-preset');
        const fromEl = document.getElementById('dashFrom');
        const toEl = document.getElementById('dashTo');
        if (!fromEl || !toEl) return;

        const data = window.AppStore.state.data;
        const allDates = [...(data?.centerRecords || []), ...(data?.gcsmRecords || [])]
          .map((r) => String(r.date || r.time || '').slice(0, 10))
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
          .sort();
        const latestIso = allDates.length ? allDates[allDates.length - 1] : new Date().toISOString().slice(0, 10);

        if (preset === 'all') {
          fromEl.value = '';
          toEl.value = '';
        } else if (preset === 'today') {
          fromEl.value = latestIso;
          toEl.value = latestIso;
        } else if (preset === '7d') {
          const dt = new Date(latestIso + 'T00:00:00');
          dt.setDate(dt.getDate() - 6);
          const y = dt.getFullYear();
          const m = String(dt.getMonth() + 1).padStart(2, '0');
          const d = String(dt.getDate()).padStart(2, '0');
          fromEl.value = `${y}-${m}-${d}`;
          toEl.value = latestIso;
        } else if (preset === 'month') {
          fromEl.value = `${latestIso.slice(0, 7)}-01`;
          toEl.value = latestIso;
        }
        document.querySelectorAll('.date-preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderDashboard();
      });
    });

    // Dynamic Overview Trend Hub Controls & Staff Trend Metric Toggle
    document.querySelectorAll('.trend-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        overviewTrendView = btn.getAttribute('data-trend-view') || 'pace';
        document.querySelectorAll('.trend-view-btn').forEach((b) => {
          const active = b.getAttribute('data-trend-view') === overviewTrendView;
          b.className = active
            ? 'trend-view-btn px-2.5 py-1.5 rounded-lg bg-white text-slate-900 shadow-sm'
            : 'trend-view-btn px-2.5 py-1.5 rounded-lg text-slate-600';
        });
        renderDynamicTrendHub();
      });
    });
    document.querySelectorAll('.trend-metric-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        overviewTrendMetric = btn.getAttribute('data-trend-metric') || 'points';
        document.querySelectorAll('.trend-metric-btn').forEach((b) => {
          const active = b.getAttribute('data-trend-metric') === overviewTrendMetric;
          b.className = active
            ? 'trend-metric-btn px-2.5 py-1.5 rounded-lg bg-white text-emerald-700 shadow-sm'
            : 'trend-metric-btn px-2.5 py-1.5 rounded-lg text-slate-600';
        });
        renderDynamicTrendHub();
      });
    });
    document.querySelectorAll('.staff-metric-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        staffTrendMetric = btn.getAttribute('data-staff-metric') || 'points';
        document.querySelectorAll('.staff-metric-btn').forEach((b) => {
          const active = b.getAttribute('data-staff-metric') === staffTrendMetric;
          b.className = active
            ? 'staff-metric-btn px-2.5 py-1.5 rounded-lg bg-white text-[#046A38] shadow-sm'
            : 'staff-metric-btn px-2.5 py-1.5 rounded-lg text-slate-600';
        });
        renderStaffTrendChart();
      });
    });
    document.querySelectorAll('.staff-style-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        staffTrendStyle = btn.getAttribute('data-staff-style') === 'cumulative' ? 'cumulative' : 'stacked';
        renderStaffTrendChart();
      });
    });

    // Transaction filters & interactive co-selling / cross-store controls
    document.getElementById('txSourceFilter')?.addEventListener('change', renderTransactionsTable);
    document.getElementById('txTypeFilter')?.addEventListener('change', renderTransactionsTable);
    document.getElementById('txCommFilter')?.addEventListener('change', renderTransactionsTable);
    document.getElementById('txSearchInput')?.addEventListener('input', renderTransactionsTable);
    document.getElementById('txTableBody')?.addEventListener('change', (e) => {
      const target = e.target;
      const orderKey =
        target.getAttribute('data-tx-mode') ||
        target.getAttribute('data-tx-cotech') ||
        target.getAttribute('data-tx-cross');
      if (!orderKey || !window.CommissionEngine) return;
      if (!ensureAdminAccess('Cập nhật phối hợp hoa hồng đơn hàng')) {
        renderTransactionsTable();
        return;
      }

      const policy = window.CommissionEngine.getPolicy(window.AppStore.state.data);
      const prev = policy.orderOverrides[orderKey] || { mode: 'AUTO', coTech: '', crossStore: false };

      if (target.hasAttribute('data-tx-mode')) {
        prev.mode = target.value;
        if (prev.mode === 'SOLO') prev.coTech = '';
      } else if (target.hasAttribute('data-tx-cotech')) {
        prev.coTech = target.value;
        prev.mode = prev.coTech ? 'COSELL' : 'AUTO';
      } else if (target.hasAttribute('data-tx-cross')) {
        prev.crossStore = target.checked;
      }

      if (prev.mode === 'AUTO' && !prev.coTech && !prev.crossStore) {
        delete policy.orderOverrides[orderKey];
      } else {
        policy.orderOverrides[orderKey] = prev;
      }

      window.CommissionEngine.savePolicy(policy, true);
      renderDashboard();
      showToast('Đã cập nhật trạng thái hoa hồng đơn hàng và tính lại toàn bảng.');
    });

    // Upload Center SO & GCSM SO (tháng hiện tại & tháng trước T-1)
    document.getElementById('mgCenterFile')?.addEventListener('change', (e) => {
      if (e.target.files[0]) handleSalesUpload(e.target.files[0], 'CENTER');
      e.target.value = '';
    });
    document.getElementById('mgGcsmFile')?.addEventListener('change', (e) => {
      if (e.target.files[0]) handleSalesUpload(e.target.files[0], 'GCSM');
      e.target.value = '';
    });
    document.getElementById('mgPrevCenterFile')?.addEventListener('change', (e) => {
      if (e.target.files[0]) handlePrevSalesUpload(e.target.files[0], 'CENTER');
      e.target.value = '';
    });
    document.getElementById('mgPrevGcsmFile')?.addEventListener('change', (e) => {
      if (e.target.files[0]) handlePrevSalesUpload(e.target.files[0], 'GCSM');
      e.target.value = '';
    });
    document.getElementById('clearPrevMonthBtn')?.addEventListener('click', clearPrevMonthData);
    document.getElementById('mgClearPrevMonthBtn')?.addEventListener('click', clearPrevMonthData);
    document.getElementById('momCompareMode')?.addEventListener('change', renderMomComparison);
    document.querySelectorAll('.mom-metric-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        momMetricMode = btn.getAttribute('data-mom-metric') === 'qty' ? 'qty' : 'revenue';
        document.querySelectorAll('.mom-metric-btn').forEach((b) => {
          const active = b.getAttribute('data-mom-metric') === momMetricMode;
          b.className = active
            ? 'mom-metric-btn px-2.5 py-1 rounded-md bg-white text-emerald-700 shadow-sm'
            : 'mom-metric-btn px-2.5 py-1 rounded-md text-slate-600';
        });
        renderMomComparison();
      });
    });

    // Load Demo Data button
    document.getElementById('loadDemoBtn')?.addEventListener('click', () => {
      if (!ensureAdminAccess('Nạp dữ liệu Demo kiểm thử')) return;
      if (!window.confirm('Nạp dữ liệu Demo mẫu để kiểm thử giao diện? (Thao tác này không tự đẩy lên Supabase trừ khi bạn bấm lưu sau).')) return;
      window.AppStore.loadDemoData(false);
      renderDashboard();
      showToast('Đã nạp dữ liệu Demo kiểm thử.');
    });

    // Reset button (with confirmation + Auth/PIN check)
    document.getElementById('resetStorageBtn')?.addEventListener('click', () => {
      if (!ensureAdminAccess('Xóa dữ liệu về mặc định')) return;
      if (!window.confirm('Bạn có chắc chắn muốn xóa dữ liệu giao dịch đang lưu và khôi phục về trạng thái khởi tạo trống?')) return;
      window.AppStore.resetToDefault(true);
      renderDashboard();
      showToast('Đã đặt lại dữ liệu về trạng thái khởi tạo.');
    });

    // PIN Lock button (chế độ cục bộ)
    document.getElementById('adminLockToggleBtn')?.addEventListener('click', () => {
      if (!window.AdminLock) return;
      if (!window.AdminLock.isPinRequired()) {
        if (window.SupabaseAuth) window.SupabaseAuth.navigateTo('management');
        else document.querySelector('[data-tab="management"]')?.click();
        showToast('Hãy bật "Bảo vệ bằng mã PIN" trong tab Quản Lý Dữ Liệu.', 'info');
        return;
      }
      if (window.AdminLock.isUnlocked()) {
        window.AdminLock.lockNow();
        showToast('Đã khóa quyền quản trị.');
      } else {
        window.AdminLock.ensureUnlocked('Mở khóa quản trị');
      }
    });

    // Workspace & Personal Target Mode switchers
    document.getElementById('workspaceSelect')?.addEventListener('change', async (e) => {
      const wsId = e.target.value;
      if (window.StoreSync?.switchWorkspace) {
        await window.StoreSync.switchWorkspace(wsId);
      }
    });

    document.getElementById('targetModeSelect')?.addEventListener('change', (e) => {
      window.AppStore.setTargetMode(e.target.value);
      renderDashboard();
      showToast(
        e.target.value === 'personal'
          ? 'Đang đối chiếu KPI theo Target riêng của tài khoản.'
          : 'Đang đối chiếu KPI theo Target chung cửa hàng.',
        'info'
      );
    });

    // Targets (hỗ trợ cả Target riêng từng tài khoản trong user_targets lẫn Target chung cửa hàng)
    document.getElementById('mgTargetMonth')?.addEventListener('change', () => {
      renderDashboard();
      renderAdminMembersTable(false);
    });
    document.getElementById('mgTargetOwner')?.addEventListener('change', () => {
      renderTargetEditorInputs();
    });
    document.getElementById('mgSaveTargets')?.addEventListener('click', async () => {
      const m = document.getElementById('mgTargetMonth').value || new Date().toISOString().slice(0, 7);
      const ownerVal = document.getElementById('mgTargetOwner')?.value || 'SHARED';
      const values = {};
      document.querySelectorAll('[data-mg-target]').forEach((input) => {
        values[input.dataset.mgTarget] = Math.max(0, Number(input.value) || 0);
      });

      if (ownerVal.startsWith('USER:') && window.SupabaseAuth?.isConfigured()) {
        const uid = ownerVal.slice(5);
        const auth = window.SupabaseAuth.getState();
        const allowed =
          uid === auth.user?.id
            ? auth.canWritePersonal
            : window.SupabaseAuth.requireSystemAdmin('Chỉnh sửa Target riêng của thành viên khác');
        if (!allowed) {
          if (uid === auth.user?.id) showToast('Tài khoản của bạn không có quyền chỉnh sửa Target.', 'error');
          return;
        }
        const res = await window.StoreSync.saveUserTarget(uid, m, values);
        if (!res.ok) {
          showToast('Không lưu được Target riêng lên Supabase: ' + res.error, 'error');
          return;
        }
        if (!targetEditorCache[uid]) targetEditorCache[uid] = {};
        targetEditorCache[uid][m] = values;
        if (uid === auth.user?.id) {
          window.AppStore.setTargetMode('personal');
        }
        renderDashboard();
        await renderAdminMembersTable(false);
        showToast(`Đã lưu Target tháng ${m} riêng cho tài khoản đã chọn.`);
        return;
      }

      if (window.SupabaseAuth?.isConfigured()) {
        if (!window.SupabaseAuth.requireSystemAdmin('Lưu Target chung toàn cửa hàng')) return;
      } else if (!ensureAdminAccess('Lưu Target tháng')) {
        return;
      }

      if (window.AppStore.saveMonthTargets(m, values)) {
        renderDashboard();
        showToast(`Đã lưu Target chung tháng ${m}.`);
      } else {
        showToast('Không thể lưu Target vào trình duyệt.', 'error');
      }
    });

    document.getElementById('mgResetTargets')?.addEventListener('click', async () => {
      const m = document.getElementById('mgTargetMonth').value || new Date().toISOString().slice(0, 7);
      const ownerVal = document.getElementById('mgTargetOwner')?.value || 'SHARED';

      if (ownerVal.startsWith('USER:') && window.SupabaseAuth?.isConfigured()) {
        const uid = ownerVal.slice(5);
        const auth = window.SupabaseAuth.getState();
        const allowed =
          uid === auth.user?.id
            ? auth.canWritePersonal
            : window.SupabaseAuth.requireSystemAdmin('Khôi phục Target riêng của thành viên khác');
        if (!allowed) return;
        const res = await window.StoreSync.deleteUserTarget(uid, m);
        if (!res.ok) {
          showToast('Lỗi khôi phục Target riêng: ' + res.error, 'error');
          return;
        }
        if (targetEditorCache[uid]) delete targetEditorCache[uid][m];
        renderDashboard();
        await renderAdminMembersTable(false);
        showToast(`Đã khôi phục Target tháng ${m} của tài khoản về mặc định.`);
        return;
      }

      if (window.SupabaseAuth?.isConfigured()) {
        if (!window.SupabaseAuth.requireSystemAdmin('Khôi phục Target chung gốc')) return;
      } else if (!ensureAdminAccess('Khôi phục Target gốc')) {
        return;
      }

      window.AppStore.resetMonthTargets(m);
      renderDashboard();
      showToast(`Đã khôi phục Target chung gốc cho tháng ${m}.`);
    });

    // Admin Member Role Management
    document.getElementById('refreshMembersBtn')?.addEventListener('click', async () => {
      await renderAdminMembersTable(true);
      populateTargetOwnerSelect();
      renderWorkspaceBar();
      showToast('Đã cập nhật danh sách tài khoản & phân quyền.', 'info');
    });

    let pendingDeleteMember = null;

    function openDeleteMemberModal(member) {
      const modal = document.getElementById('deleteMemberModal');
      if (!modal || !member) return;
      pendingDeleteMember = member;
      const roleMeta = window.SupabaseAuth?.ROLE_META?.[member.role];
      const nameEl = document.getElementById('deleteMemberNameText');
      const emailEl = document.getElementById('deleteMemberEmailText');
      const roleEl = document.getElementById('deleteMemberRoleText');
      const errEl = document.getElementById('deleteMemberErrorBox');
      const sqlBox = document.getElementById('deleteMemberSqlBox');
      const confirmBtn = document.getElementById('deleteMemberConfirmBtn');

      if (nameEl) nameEl.textContent = member.display_name || 'Chưa đặt tên';
      if (emailEl) emailEl.textContent = member.email || '—';
      if (roleEl) roleEl.textContent = roleMeta ? `${roleMeta.label} (${member.role})` : member.role || '—';
      if (errEl) {
        errEl.textContent = '';
        errEl.classList.add('hidden');
      }
      if (sqlBox) sqlBox.classList.add('hidden');
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = '<i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Xóa vĩnh viễn tài khoản';
      }
      modal.classList.remove('hidden');
      if (window.lucide) window.lucide.createIcons();
    }

    function closeDeleteMemberModal() {
      pendingDeleteMember = null;
      document.getElementById('deleteMemberModal')?.classList.add('hidden');
    }

    document.getElementById('deleteMemberCloseBtn')?.addEventListener('click', closeDeleteMemberModal);
    document.getElementById('deleteMemberCancelBtn')?.addEventListener('click', closeDeleteMemberModal);
    document.getElementById('deleteMemberModal')?.addEventListener('click', (e) => {
      if (e.target?.id === 'deleteMemberModal') closeDeleteMemberModal();
    });

    document.getElementById('copyDeleteMemberSqlBtn')?.addEventListener('click', () => {
      const sql = window.StoreSync?.getDeleteAccountMigrationSql ? window.StoreSync.getDeleteAccountMigrationSql() : '';
      if (!sql) return;
      navigator.clipboard?.writeText(sql)
        .then(() => showToast('Đã sao chép SQL kích hoạt xóa tài khoản! Dán vào Supabase SQL Editor và Run.'))
        .catch(() => window.prompt('Nhấn Ctrl+C để sao chép SQL kích hoạt:', sql));
    });

    document.getElementById('deleteMemberConfirmBtn')?.addEventListener('click', async () => {
      if (!pendingDeleteMember) return;
      if (!window.SupabaseAuth?.requireSystemAdmin('Xóa tài khoản thành viên')) return;

      const uid = pendingDeleteMember.user_id;
      const deletedLabel = pendingDeleteMember.display_name || pendingDeleteMember.email || uid;
      const confirmBtn = document.getElementById('deleteMemberConfirmBtn');
      const errEl = document.getElementById('deleteMemberErrorBox');
      const sqlBox = document.getElementById('deleteMemberSqlBox');

      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Đang xóa tài khoản…';
      }
      if (errEl) errEl.classList.add('hidden');

      const res = await window.SupabaseAuth.deleteMember(uid);
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = '<i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Xóa vĩnh viễn tài khoản';
        if (window.lucide) window.lucide.createIcons();
      }

      if (!res.ok) {
        if (errEl) {
          errEl.textContent = res.error || 'Không thể xóa tài khoản.';
          errEl.classList.remove('hidden');
        }
        if (res.needsSqlSetup && sqlBox) {
          sqlBox.classList.remove('hidden');
        }
        showToast(res.error || 'Không thể xóa tài khoản.', 'error');
        return;
      }

      closeDeleteMemberModal();
      delete targetEditorCache[uid];
      delete memberMonthTargetsCache[uid];

      const curWsId = window.AppStore.state.workspaceId;
      if (curWsId === `user:${uid}` && window.StoreSync?.switchWorkspace) {
        const sharedId = window.AppStore.getConfig().supabaseRowId || 'main';
        await window.StoreSync.switchWorkspace(sharedId);
      }

      const ownerSel = document.getElementById('mgTargetOwner');
      if (ownerSel && ownerSel.value === `USER:${uid}`) {
        ownerSel.value = 'SHARED';
      }

      await renderAdminMembersTable(false);
      populateTargetOwnerSelect();
      await renderTargetEditorInputs();
      renderWorkspaceBar();
      showToast(`Đã xóa vĩnh viễn tài khoản ${deletedLabel}.`);
    });

    document.getElementById('membersTableBody')?.addEventListener('click', async (e) => {
      const saveBtn = e.target.closest('[data-save-member]');
      if (saveBtn) {
        if (!window.SupabaseAuth?.requireSystemAdmin('Cập nhật phân quyền tài khoản')) return;
        const uid = saveBtn.getAttribute('data-save-member');
        const nameInput = document.querySelector(`[data-member-name="${uid}"]`);
        const roleSelect = document.querySelector(`[data-member-role="${uid}"]`);
        const displayName = nameInput?.value.trim() || '';
        const role = roleSelect?.value || 'staff';
        saveBtn.disabled = true;
        const res = await window.SupabaseAuth.updateMember(uid, { role, display_name: displayName });
        saveBtn.disabled = false;
        if (!res.ok) {
          showToast(res.error || 'Không thể cập nhật phân quyền.', 'error');
          return;
        }
        await renderAdminMembersTable(false);
        populateTargetOwnerSelect();
        renderWorkspaceBar();
        showToast(`Đã cập nhật quyền (${role.toUpperCase()}) cho ${displayName || 'tài khoản'}.`);
        return;
      }

      const editTargetBtn = e.target.closest('[data-edit-member-target]');
      if (editTargetBtn) {
        const uid = editTargetBtn.getAttribute('data-edit-member-target');
        const ownerSel = document.getElementById('mgTargetOwner');
        if (ownerSel) {
          const val = `USER:${uid}`;
          if (Array.from(ownerSel.options).some((o) => o.value === val)) {
            ownerSel.value = val;
          }
          await renderTargetEditorInputs();
          ownerSel.scrollIntoView({ behavior: 'smooth', block: 'center' });
          showToast('Đã mở khung chỉnh sửa Target riêng của thành viên đã chọn.', 'info');
        }
        return;
      }

      const deleteBtn = e.target.closest('[data-delete-member]');
      if (deleteBtn) {
        if (!window.SupabaseAuth?.requireSystemAdmin('Xóa tài khoản thành viên')) return;
        const uid = deleteBtn.getAttribute('data-delete-member');
        const auth = window.SupabaseAuth?.getState ? window.SupabaseAuth.getState() : {};
        if (uid === auth.user?.id) {
          showToast('Không thể tự xóa tài khoản Admin đang đăng nhập.', 'error');
          return;
        }
        const member = (auth.members || []).find((m) => m.user_id === uid);
        if (!member) {
          showToast('Không tìm thấy thông tin tài khoản để xóa. Hãy tải lại danh sách.', 'error');
          return;
        }
        openDeleteMemberModal(member);
      }
    });

    // Reports, Staff Commission Breakdown & AI quick triggers
    document.getElementById('mgExportExcel')?.addEventListener('click', exportZaloReport);
    document.getElementById('mgExportDaily')?.addEventListener('click', exportDailyExcel);
    document.getElementById('overviewExportCommissionBtn')?.addEventListener('click', exportCommissionExcel);
    document.getElementById('overviewGoCommissionRulesBtn')?.addEventListener('click', () => {
      if (window.SupabaseAuth) window.SupabaseAuth.navigateTo('management');
      else window.activateOppoTab?.('management');
      setTimeout(() => {
        document.getElementById('commissionRulesCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    });

    document.getElementById('mgStaffBody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-commission-staff]');
      if (!btn) return;
      const key = btn.getAttribute('data-commission-staff');
      selectedCommissionStaffKey = selectedCommissionStaffKey === key ? null : key;
      renderStaffAndProducts();
      if (selectedCommissionStaffKey) {
        document.getElementById('staffCommissionDetailPanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });

    document.getElementById('staffCommissionDetailPanel')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-commission-detail]')) {
        selectedCommissionStaffKey = null;
        renderStaffAndProducts();
      }
    });

    // Points-Based Commission Policy Editor (30K / 40K, Roles, 60/40 Split)
    const saveCommissionPolicyFromDom = (toastMessage) => {
      if (!window.CommissionEngine) return false;
      if (!ensureAdminAccess('Cập nhật chính sách hoa hồng điểm')) {
        renderCommissionPolicyEditor();
        return false;
      }
      const policy = window.CommissionEngine.getPolicy(window.AppStore.state.data);
      const hasCxEl = document.getElementById('commStoreHasCxSelect');
      const gcsmMdclChk = document.getElementById('commIncludeGcsmMdclChk');
      const gcsmChk = document.getElementById('commIncludeGcsmChk');
      const targetOvEl = document.getElementById('commStoreTargetOverrideInput');

      if (hasCxEl) policy.storeHasCx = hasCxEl.value !== 'false';
      if (gcsmMdclChk) policy.includeGcsmMdcl = Boolean(gcsmMdclChk.checked);
      if (gcsmChk) policy.includeGcsmEligible = Boolean(gcsmChk.checked);
      if (targetOvEl) policy.storeTargetOverride = Math.max(0, Number(targetOvEl.value) || 0);

      document.querySelectorAll('[data-comm-staff-row]').forEach((row) => {
        const key = row.getAttribute('data-comm-staff-row');
        const name = row.getAttribute('data-comm-name') || key;
        const role = row.querySelector('[data-comm-role]')?.value || 'CX';
        const rawTarget = Number(row.querySelector('[data-comm-target]')?.value) || 0;
        policy.staffProfiles[key] = {
          name,
          role,
          personalTarget: role === 'CX' ? Math.max(0, rawTarget) : 0
        };
      });

      window.CommissionEngine.savePolicy(policy, true);
      renderDashboard();
      if (toastMessage) showToast(toastMessage);
      return true;
    };

    document.getElementById('commStoreHasCxSelect')?.addEventListener('change', () => {
      saveCommissionPolicyFromDom('Đã cập nhật cơ cấu CX tại cửa hàng và tính lại hoa hồng.');
    });

    document.getElementById('commIncludeGcsmChk')?.addEventListener('change', () => {
      saveCommissionPolicyFromDom('Đã cập nhật phạm vi OPPO Care & Sạc dự phòng trên GCSM SO.');
    });

    document.getElementById('commIncludeGcsmMdclChk')?.addEventListener('change', () => {
      saveCommissionPolicyFromDom('Đã cập nhật tính hoa hồng cho MDCL (Miếng dán có phí) trên GCSM SO.');
    });

    document.getElementById('commStoreTargetOverrideInput')?.addEventListener('change', () => {
      saveCommissionPolicyFromDom('Đã cập nhật Target cửa hàng và tính lại hoa hồng.');
    });

    document.getElementById('saveCommissionPolicyBtn')?.addEventListener('click', () => {
      saveCommissionPolicyFromDom('Đã lưu cấu hình chức danh, Target nhân viên và tính lại hoa hồng.');
    });

    document.getElementById('addCommissionStaffForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!window.CommissionEngine) return;
      if (!ensureAdminAccess('Thêm nhân sự vào chính sách hoa hồng')) return;
      const name = window.CommissionEngine.resolveStaff(document.getElementById('newCommStaffName')?.value);
      const role = document.getElementById('newCommStaffRole')?.value || 'CX';
      const target = role === 'CX' ? Math.max(0, Number(document.getElementById('newCommStaffTarget')?.value) || 0) : 0;
      if (!name || name === 'Chưa xác định') return;

      const policy = window.CommissionEngine.getPolicy(window.AppStore.state.data);
      const key = window.CommissionEngine.normStaff(name);
      policy.staffProfiles[key] = { name, role, personalTarget: target };
      window.CommissionEngine.savePolicy(policy, true);
      const nameEl = document.getElementById('newCommStaffName');
      const targetEl = document.getElementById('newCommStaffTarget');
      if (nameEl) nameEl.value = '';
      if (targetEl) targetEl.value = '';
      renderDashboard();
      showToast(`Đã lưu nhân sự "${name}" (${role}${role === 'CX' && target > 0 ? ` • Target ${target}đ` : ''}).`);
    });

    document.getElementById('commissionStaffConfigBody')?.addEventListener('change', (e) => {
      const roleSel = e.target.closest('[data-comm-role]');
      if (!roleSel) return;
      const row = roleSel.closest('[data-comm-staff-row]');
      const input = row?.querySelector('[data-comm-target]');
      const storeHasCx = document.getElementById('commStoreHasCxSelect')?.value !== 'false';
      const role = roleSel.value;
      if (input) {
        const disabled = role !== 'CX';
        input.disabled = disabled;
        if (disabled) input.value = '';
        input.placeholder =
          role === 'CHT'
            ? storeHasCx
              ? '30K cố định'
              : 'Dùng Target CH'
            : role === 'KTV'
            ? 'Không giao Target'
            : role === 'CX_PROBATION'
            ? 'Thử việc 30K'
            : 'Nhập Target CX...';
      }
    });

    document.getElementById('commissionStaffConfigBody')?.addEventListener('click', (e) => {
      const remBtn = e.target.closest('[data-comm-remove]');
      if (!remBtn || !window.CommissionEngine) return;
      if (!ensureAdminAccess('Đặt lại thông tin nhân sự')) return;
      const key = remBtn.getAttribute('data-comm-remove');
      const policy = window.CommissionEngine.getPolicy(window.AppStore.state.data);
      delete policy.staffProfiles[key];
      window.CommissionEngine.savePolicy(policy, true);
      renderDashboard();
      showToast('Đã đặt lại cấu hình mặc định cho nhân sự.');
    });

    document.getElementById('syncStaffTargetsFromAccountsBtn')?.addEventListener('click', async () => {
      if (!window.CommissionEngine) return;
      if (!ensureAdminAccess('Đồng bộ Target từ tài khoản')) return;
      const auth = window.SupabaseAuth?.getState ? window.SupabaseAuth.getState() : { configured: false, members: [] };
      const month = document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);
      if (auth.configured && auth.isAdmin && window.StoreSync?.loadAllMemberTargets) {
        memberMonthTargetsCache = await window.StoreSync.loadAllMemberTargets(month);
      }
      const policy = window.CommissionEngine.getPolicy(window.AppStore.state.data);
      let synced = 0;
      (auth.members || []).forEach((m) => {
        const cleanName = window.CommissionEngine.resolveStaff(m.display_name || '');
        if (!cleanName || cleanName === 'Chưa xác định') return;
        const key = window.CommissionEngine.normStaff(cleanName);
        const t =
          m.user_id === window.AppStore.state.personalTargetUserId
            ? window.AppStore.state.personalTargets?.[month]?.TOTAL
            : memberMonthTargetsCache?.[m.user_id]?.TOTAL;
        if (t !== undefined && Number(t) > 0) {
          const existing = policy.staffProfiles[key] || { name: cleanName, role: 'CX', personalTarget: 0 };
          if (existing.role === 'CX') {
            policy.staffProfiles[key] = { ...existing, name: existing.name || cleanName, personalTarget: Number(t) };
            synced++;
          }
        }
      });
      if (!synced) {
        showToast('Chưa tìm thấy Target riêng của tài khoản CX nào khớp tên trong tháng đang chọn.', 'info');
        return;
      }
      window.CommissionEngine.savePolicy(policy, true);
      renderDashboard();
      showToast(`Đã đồng bộ Target điểm tháng ${month} cho ${synced} CX từ tài khoản.`);
    });

    document.getElementById('resetCommissionPolicyBtn')?.addEventListener('click', () => {
      if (!window.CommissionEngine) return;
      if (!ensureAdminAccess('Khôi phục chính sách hoa hồng mặc định')) return;
      if (!window.confirm('Khôi phục cấu hình vai trò, Target nhân sự và phân chia đơn về mặc định ban đầu?')) return;
      window.CommissionEngine.savePolicy(window.CommissionEngine.DEFAULT_POLICY, true);
      renderDashboard();
      showToast('Đã khôi phục cấu hình chính sách hoa hồng mặc định.');
    });
    document.getElementById('aiOverviewAnalyzeBtn')?.addEventListener('click', () => {
      window.GeminiCopilot?.openDrawer(
        'Dựa trên dữ liệu thực tế đang lọc, hãy phân tích ngắn gọn tiến độ KPI, 3 điểm nghẽn lớn nhất và đề xuất hành động cụ thể cho hôm nay.'
      );
    });
    document.getElementById('aiZaloReportBtn')?.addEventListener('click', () => {
      window.GeminiCopilot?.openDrawer(
        'Soạn 1 tin nhắn báo cáo cuối ngày thật gọn gàng, chuyên nghiệp và tạo động lực bằng tiếng Việt để gửi trực tiếp lên nhóm Zalo cửa hàng.'
      );
    });

    // Rule Editor & CSV Upload/Export
    document.getElementById('ruleSearchInput')?.addEventListener('input', renderRuleTable);
    document.getElementById('addRuleForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!ensureAdminAccess('Thêm/cập nhật quy tắc điểm')) return;
      const model = document.getElementById('newRuleModel').value.trim();
      const points = Number(document.getElementById('newRulePoints').value) || 0;
      const type = document.getElementById('newRuleType').value.trim().toUpperCase();
      if (!model) return;
      const list = window.RuleEngine.getAllRules().filter(
        (r) => window.RuleEngine.normKey(r.model) !== window.RuleEngine.normKey(model)
      );
      list.unshift({ model, points, type });
      window.RuleEngine.setRules(list);
      window.RuleEngine.applyRulesToData(window.AppStore.state.data, true);
      document.getElementById('newRuleModel').value = '';
      renderDashboard();
      showToast(`Đã lưu quy tắc cho "${model}" (${points} điểm) và tính lại đơn hàng.`);
    });

    document.getElementById('ruleTableBody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-rule]');
      if (!btn) return;
      if (!ensureAdminAccess('Xóa quy tắc điểm')) return;
      const model = btn.getAttribute('data-delete-rule');
      const next = window.RuleEngine.getAllRules().filter((r) => r.model !== model);
      window.RuleEngine.setRules(next);
      renderRuleTable();
      showToast(`Đã xóa quy tắc "${model}".`);
    });

    document.getElementById('ruleCsvUpload')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!ensureAdminAccess('Upload file Rule.csv')) return;
      const rd = new FileReader();
      rd.onload = (ev) => {
        try {
          const list = window.RuleEngine.parseRuleCsvText(ev.target.result);
          window.RuleEngine.applyRulesToData(window.AppStore.state.data, true);
          renderDashboard();
          showToast(`Đã nạp ${list.length} quy tắc từ ${file.name} và cập nhật lại điểm.`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
      rd.readAsText(file, 'utf-8');
    });

    document.getElementById('ruleCsvDownload')?.addEventListener('click', () => {
      downloadTextFile('Rule.csv', window.RuleEngine.toCsvRuleText(), 'text/csv;charset=utf-8');
    });

    document.getElementById('ruleResetDefaultBtn')?.addEventListener('click', () => {
      if (!ensureAdminAccess('Khôi phục Rule.csv gốc')) return;
      const list = window.RuleEngine.resetRulesToDefault();
      window.RuleEngine.applyRulesToData(window.AppStore.state.data, true);
      renderDashboard();
      showToast(`Đã khôi phục ${list.length} quy tắc mặc định.`);
    });

    // Local Inventory Upload (Center Stock: hỗ trợ cả file chuẩn hóa lẫn Storage_*.csv thô)
    function expandRawStorageRows(rawRows) {
      const out = [];
      (rawRows || []).forEach((r) => {
        const clean = {};
        Object.keys(r || {}).forEach((k) => {
          clean[String(k || '').trim()] = r[k];
        });
        const rQty = window.RuleEngine.toNum(clean['Storage Retailer'] ?? clean['Retailer']);
        const dQty = window.RuleEngine.toNum(clean['Storage Demo'] ?? clean['Demo']);
        const hasRawCols = 'Storage Retailer' in clean || 'Storage Demo' in clean;
        if (!hasRawCols) return;
        const base = {
          'Tên sản phẩm': clean['Product'] || clean['Tên sản phẩm'] || clean['Product Details'] || clean['Model'] || '',
          'Mã hàng': clean['Model'] || clean['Mã hàng'] || '',
          'Màu': clean['Color'] || clean['Màu'] || '',
          'Hạng mục': clean['Category'] || clean['Hạng mục'] || ''
        };
        if (rQty > 0) out.push({ ...base, 'Tồn hiện tại': rQty, 'Loại': 'Retailer' });
        if (dQty > 0) out.push({ ...base, 'Tồn hiện tại': dQty, 'Loại': 'Demo' });
      });
      return out;
    }

    document.getElementById('invStockUpload')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!ensureAdminAccess('Upload tồn kho Center')) return;
      try {
        const rawRows = await window.RuleEngine.parseTabularFile(file);
        let rows = normalizeTabularRowKeys(rawRows, {
          'Tồn hiện tại': ['Tồn hiện tại', 'Ton hien tai', 'Tồn kho', 'Available Stock', 'Stock', 'Qty', 'Số lượng'],
          'Tên sản phẩm': ['Tên sản phẩm', 'Product', 'Product Details', 'Product Name', 'Model', 'Tên hàng'],
          'Loại': ['Loại', 'Type', 'Channel'],
          'Hạng mục': ['Hạng mục', 'Category', 'Nhóm hàng'],
          'Màu': ['Màu', 'Color'],
          'Imei': ['Imei', 'IMEI', 'Serial']
        });
        if (!rows.length || !('Tồn hiện tại' in rows[0])) {
          const expanded = expandRawStorageRows(rawRows);
          if (expanded.length) rows = expanded;
        }
        if (!rows.length || !('Tồn hiện tại' in rows[0])) {
          throw new Error('File tồn kho cần có cột "Tồn hiện tại" hoặc "Storage Retailer" / "Storage Demo".');
        }
        window.AppStore.saveInventory({ stock: rows, loadedAt: new Date().toISOString() });
        renderHeroCards();
        renderInventoryPanel();
        renderAlertsAndInsights();
        window.GeminiCopilot?.updateContextBadge();
        showToast(`Đã nạp ${fmtNumber(rows.length)} dòng tồn kho Center.`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Fetch Remote Inventory/Rule on user demand (never silently)
    document.getElementById('fetchRemoteBtn')?.addEventListener('click', async () => {
      if (!ensureAdminAccess('Tải dữ liệu từ GitHub Raw URL')) return;
      const cfg = window.AppStore.getConfig();
      let updated = 0;
      try {
        if (cfg.remoteRuleCsvUrl) {
          const r = await fetch(cfg.remoteRuleCsvUrl, { cache: 'no-store' });
          if (r.ok) {
            window.RuleEngine.parseRuleCsvText(await r.text());
            window.RuleEngine.applyRulesToData(window.AppStore.state.data, false);
            updated++;
          }
        }
        if (cfg.remoteInventoryUrl) {
          const r1 = await fetch(cfg.remoteInventoryUrl, { cache: 'no-store' });
          if (r1.ok) {
            const rawStock = window.RuleEngine.parseCsvRows(await r1.text());
            const expanded = expandRawStorageRows(rawStock);
            const stock = expanded.length ? expanded : rawStock;
            window.AppStore.saveInventory({ stock, loadedAt: new Date().toISOString() });
            updated++;
          }
        }
        if (!updated) {
          showToast('Chưa cấu hình URL GitHub nào hoặc không tải được dữ liệu.', 'info');
          return;
        }
        renderDashboard();
        showToast('Đã đồng bộ dữ liệu từ GitHub URL của bạn.');
      } catch (err) {
        showToast('Lỗi khi tải từ URL GitHub: ' + err.message, 'error');
      }
    });

    // Quick jump to Inventory section / Tab 5 upload
    function goToInventoryUpload() {
      if (window.SupabaseAuth?.navigateTo) {
        window.SupabaseAuth.navigateTo('management');
      } else {
        document.querySelector('[data-tab="management"]')?.click();
      }
      setTimeout(() => {
        document.getElementById('invUploadCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }

    document.getElementById('heroKpiCards')?.addEventListener('click', (e) => {
      const card = e.target.closest('[data-hero-action]');
      if (!card) return;
      const action = card.getAttribute('data-hero-action');
      if (action === 'scroll-inventory') {
        document.getElementById('overviewInventorySection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (action === 'upload-inventory') {
        goToInventoryUpload();
      }
    });

    document.getElementById('overviewGoInventoryUploadBtn')?.addEventListener('click', goToInventoryUpload);
    document.getElementById('mgInventoryPanel')?.addEventListener('click', (e) => {
      if (e.target.closest('#invEmptyGoMgmtBtn')) {
        goToInventoryUpload();
        return;
      }
      const catBtn = e.target.closest('.inv-cat-filter-btn');
      if (catBtn) {
        invModelCategoryFilter = catBtn.getAttribute('data-inv-cat') || 'ALL';
        document.querySelectorAll('.inv-cat-filter-btn').forEach((b) => {
          const active = b === catBtn;
          b.className = active
            ? 'inv-cat-filter-btn px-2.5 py-1 rounded-lg bg-white text-emerald-700 shadow-sm'
            : 'inv-cat-filter-btn px-2.5 py-1 rounded-lg text-slate-600';
        });
        renderInventoryModelsTable(computeInventoryStats(window.AppStore.state.inventory));
      }
    });
    document.getElementById('mgInventoryPanel')?.addEventListener('input', (e) => {
      if (e.target?.id === 'invModelSearchInput') {
        invModelSearchQuery = e.target.value || '';
        renderInventoryModelsTable(computeInventoryStats(window.AppStore.state.inventory));
      }
    });

    function normalizeTabularRowKeys(rawRows, aliasesMap) {
      return (rawRows || []).map((raw) => {
        const clean = {};
        Object.keys(raw || {}).forEach((k) => {
          clean[String(k || '').trim()] = raw[k];
        });
        Object.keys(aliasesMap).forEach((canonical) => {
          if (clean[canonical] !== undefined && clean[canonical] !== '') return;
          const lowerKeys = Object.keys(clean);
          const candidates = aliasesMap[canonical];
          for (let i = 0; i < candidates.length; i++) {
            const matchKey = lowerKeys.find((lk) => lk.toLowerCase() === candidates[i].toLowerCase());
            if (matchKey !== undefined) {
              clean[canonical] = clean[matchKey];
              break;
            }
          }
        });
        return clean;
      });
    }

    // Supabase Cloud Controls (Test / Push / Pull / Copy SQL)
    document.getElementById('copyPublicShareBtn')?.addEventListener('click', () => {
      const auth = window.SupabaseAuth?.getState ? window.SupabaseAuth.getState() : { isAuthenticated: false };
      const wsId = auth.isAuthenticated
        ? window.AppStore.state.workspaceId || 'main'
        : window.StoreSync?.getActivePublicRegionId?.() || 'main';
      const query = wsId && wsId !== 'main' ? `?region=${encodeURIComponent(wsId)}` : '';
      const url = `${window.location.origin}${window.location.pathname}${query}#overview`;
      navigator.clipboard?.writeText(url)
        .then(() => showToast('Đã sao chép link xem Dashboard trực tiếp theo khu vực (người nhận mở xem ngay không cần đăng nhập)!'))
        .catch(() => window.prompt('Nhấn Ctrl+C để sao chép link chia sẻ:', url));
    });

    document.getElementById('publicRegionSelect')?.addEventListener('change', async (e) => {
      const nextRegion = e.target.value || 'main';
      await window.StoreSync?.selectPublicRegion?.(nextRegion);
    });

    document.getElementById('publicRegionRefreshBtn')?.addEventListener('click', async () => {
      await window.StoreSync?.refreshPublicRegion?.(true);
    });

    document.getElementById('sbCopyPublicReadSqlBtn')?.addEventListener('click', () => {
      const sql = window.StoreSync?.getPublicReadMigrationSql ? window.StoreSync.getPublicReadMigrationSql() : '';
      if (!sql) return;
      navigator.clipboard?.writeText(sql)
        .then(() => showToast('Đã sao chép SQL mở quyền xem công khai cho khách (chạy 1 lần trong Supabase SQL Editor)!'))
        .catch(() => window.prompt('Nhấn Ctrl+C để sao chép SQL:', sql));
    });

    document.getElementById('sbCopySqlBtn')?.addEventListener('click', async () => {
      let sql = '';
      try {
        const resp = await fetch('supabase-setup.sql?v=20261229-1', { cache: 'no-store' });
        if (resp.ok) sql = await resp.text();
      } catch (e) { /* fallback below */ }
      if (!sql || !sql.trim()) {
        sql = window.StoreSync?.getSetupSql ? window.StoreSync.getSetupSql() : '';
      }
      if (!sql) return;
      navigator.clipboard?.writeText(sql)
        .then(() => showToast('Đã sao chép toàn bộ SQL thiết lập Supabase (bao gồm Mở xem công khai, Xóa tài khoản, Auth, RLS & Realtime)!'))
        .catch(() => window.prompt('Nhấn Ctrl+C để sao chép SQL:', sql));
    });

    document.getElementById('sbTestBtn')?.addEventListener('click', async () => {
      const out = document.getElementById('supabaseTestOutput');
      if (out) {
        out.textContent = 'Đang kiểm tra kết nối Supabase & quyền RLS…';
        out.className = 'rounded-xl px-3 py-2 text-xs bg-slate-100 text-slate-700';
        out.classList.remove('hidden');
      }
      const res = await window.StoreSync?.testConnection();
      if (out && res) {
        out.textContent = res.summary;
        out.className =
          'rounded-xl px-3 py-2 text-xs font-medium ' +
          (res.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200');
      }
    });

    document.getElementById('sbPullBtn')?.addEventListener('click', async () => {
      await window.StoreSync?.pullNow();
    });

    document.getElementById('sbPushBtn')?.addEventListener('click', async () => {
      await window.StoreSync?.pushNow();
    });

    // Per-Account Region & Store Branding (Tab 5 + Quick Modal on Banner)
    function bindRegionAutoSync(regionId, shopId) {
      const regionEl = document.getElementById(regionId);
      const shopEl = document.getElementById(shopId);
      if (!regionEl || !shopEl) return;
      regionEl.addEventListener('input', () => {
        const reg = regionEl.value.trim();
        const curShop = shopEl.value.trim();
        if (!curShop || /^OPPO\s+Experience\s*&\s*Service\s*Store\b/i.test(curShop)) {
          shopEl.value = reg ? `OPPO Experience & Service Store ${reg}` : 'OPPO Experience & Service Store';
        }
      });
    }
    bindRegionAutoSync('cfgRegionName', 'cfgShopName');
    bindRegionAutoSync('modalRegionName', 'modalShopName');

    async function handleSaveBranding(regionVal, shopVal, brandVal, subVal, triggerBtn) {
      const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { configured: false, isMember: true, isAdmin: true };
      const wsState = window.AppStore.state;

      if (auth.configured && !auth.isMember) {
        showToast('Tài khoản của bạn chưa được duyệt quyền sử dụng.', 'error');
        return false;
      }

      const isInspectingOther =
        auth.configured &&
        auth.isAdmin &&
        wsState.workspaceScope === 'personal' &&
        wsState.workspaceOwnerId &&
        wsState.workspaceOwnerId !== auth.user?.id;
      if (isInspectingOther) {
        showToast('Bạn đang giám sát không gian của nhân sự khác (Chỉ đọc). Hãy chuyển về không gian của bạn để sửa.', 'error');
        return false;
      }

      if (!auth.configured && window.AdminLock && !window.AdminLock.ensureUnlocked('Đổi tên khu vực & cửa hàng')) {
        return false;
      }

      const cleanRegion = String(regionVal || '').trim();
      const cleanShop =
        String(shopVal || '').trim() ||
        (cleanRegion ? `OPPO Experience & Service Store ${cleanRegion}` : 'OPPO Experience & Service Store Bạc Liêu');
      const cleanBrand = String(brandVal || '').trim() || 'VN001002';
      const cleanSub = String(subVal || '').trim() || 'Sales, KPI & Inventory Management Dashboard';

      const prevBtnText = triggerBtn ? triggerBtn.textContent : '';
      if (triggerBtn) {
        triggerBtn.disabled = true;
        triggerBtn.textContent = 'Đang lưu…';
      }

      try {
        // Nếu Staff đang đứng xem Dữ liệu chung (Chỉ đọc) -> tự động chuyển sang không gian riêng của mình rồi lưu
        if (auth.configured && auth.role === 'staff' && wsState.workspaceScope === 'shared' && window.StoreSync?.switchWorkspace) {
          await window.StoreSync.switchWorkspace(`user:${auth.user.id}`);
        }

        const curWs = window.AppStore.state;
        const isViewerPersonal = auth.configured && auth.role === 'viewer';
        const isOwnPersonal =
          auth.configured && curWs.workspaceScope === 'personal' && curWs.workspaceOwnerId === auth.user?.id;

        const saved = window.AppStore.saveWorkspaceBranding(
          {
            regionName: cleanRegion,
            shopName: cleanShop,
            brandCode: cleanBrand,
            subtitle: cleanSub
          },
          isViewerPersonal ? { persist: false, targetWorkspaceId: `user:${auth.user.id}` } : {}
        );

        let cloudNote = '';
        if (auth.configured) {
          if (isViewerPersonal || isOwnPersonal) {
            const authRes = await window.SupabaseAuth.updateRegionBranding(saved);
            if (!authRes.ok && authRes.error) {
              console.warn('updateRegionBranding warning:', authRes.error);
            }
          }
          if (!isViewerPersonal && window.StoreSync?.syncNowQuietly) {
            const syncRes = await window.StoreSync.syncNowQuietly();
            if (syncRes?.ok) {
              cloudNote = ' (đã đồng bộ Cloud)';
            } else if (syncRes?.conflict) {
              cloudNote = ' (đã lưu trên máy — bấm "Ghi đè" ở thanh cảnh báo để đẩy Cloud)';
            } else if (syncRes && !syncRes.skipped) {
              cloudNote = ' (đã lưu vào tài khoản của bạn)';
            }
          } else if (isViewerPersonal) {
            cloudNote = ' (đã lưu riêng theo tài khoản)';
          }
        }

        renderDashboard();
        showToast(`Đã cập nhật khu vực "${saved.regionName}"${cloudNote}.`);
        return true;
      } catch (err) {
        console.error('handleSaveBranding error:', err);
        showToast('Không thể lưu tên khu vực: ' + (err?.message || 'Lỗi không xác định'), 'error');
        return false;
      } finally {
        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.textContent = prevBtnText;
        }
      }
    }

    document.getElementById('saveBrandingBtn')?.addEventListener('click', (e) => {
      handleSaveBranding(
        document.getElementById('cfgRegionName')?.value,
        document.getElementById('cfgShopName')?.value,
        document.getElementById('cfgBrandCode')?.value,
        document.getElementById('cfgSubtitle')?.value,
        e.currentTarget
      );
    });

    document.getElementById('brandingSwitchPersonalBtn')?.addEventListener('click', async () => {
      const auth = window.SupabaseAuth?.getState();
      if (auth?.isAuthenticated && auth.user?.id && window.StoreSync?.switchWorkspace) {
        await window.StoreSync.switchWorkspace(`user:${auth.user.id}`);
        showToast('Đã chuyển sang không gian riêng của bạn để chỉnh sửa tên khu vực.');
      }
    });

    function openRegionModal() {
      const modal = document.getElementById('regionBrandingModal');
      if (!modal) return;
      const auth = window.SupabaseAuth ? window.SupabaseAuth.getState() : { configured: false, isMember: true, isAdmin: true };
      const wsState = window.AppStore.state;
      if (auth.configured && !auth.isMember) {
        showToast('Tài khoản đang chờ Admin duyệt quyền.', 'error');
        return;
      }
      const isInspectingOther =
        auth.configured &&
        auth.isAdmin &&
        wsState.workspaceScope === 'personal' &&
        wsState.workspaceOwnerId &&
        wsState.workspaceOwnerId !== auth.user?.id;
      if (isInspectingOther) {
        showToast('Bạn đang giám sát không gian của nhân sự khác (Chỉ đọc). Hãy chọn không gian của bạn để sửa.', 'error');
        return;
      }
      if (!auth.configured && window.AdminLock && !window.AdminLock.ensureUnlocked('Đổi tên khu vực & cửa hàng')) {
        return;
      }

      const branding = window.AppStore.getActiveBranding();
      const hintEl = document.getElementById('regionModalScopeHint');
      if (hintEl) {
        if (auth.configured && auth.role === 'staff' && wsState.workspaceScope === 'shared') {
          hintEl.textContent = `Sẽ tự chuyển & lưu cho không gian riêng của bạn (${auth.displayName || auth.user?.email})`;
        } else if (auth.configured && auth.role === 'viewer') {
          hintEl.textContent = `Lưu hiển thị khu vực riêng cho tài khoản (${auth.displayName || auth.user?.email})`;
        } else {
          hintEl.textContent = `Đang áp dụng cho: ${wsState.workspaceLabel || 'Không gian hiện tại'}`;
        }
      }
      const setM = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val || '';
      };
      setM('modalRegionName', branding.regionName);
      setM('modalShopName', branding.shopName);
      setM('modalBrandCode', branding.brandCode);
      setM('modalSubtitle', branding.subtitle);
      modal.classList.remove('hidden');
      if (window.lucide) window.lucide.createIcons();
      document.getElementById('modalRegionName')?.focus();
    }

    function closeRegionModal() {
      document.getElementById('regionBrandingModal')?.classList.add('hidden');
    }

    document.getElementById('editRegionBtn')?.addEventListener('click', openRegionModal);
    document.getElementById('modalCloseBrandingBtn')?.addEventListener('click', closeRegionModal);
    document.getElementById('modalCancelBrandingBtn')?.addEventListener('click', closeRegionModal);
    document.getElementById('regionBrandingModal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeRegionModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeRegionModal();
        closeDeleteMemberModal();
      }
    });
    document.getElementById('regionBrandingForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('modalSaveBrandingBtn');
      const ok = await handleSaveBranding(
        document.getElementById('modalRegionName')?.value,
        document.getElementById('modalShopName')?.value,
        document.getElementById('modalBrandCode')?.value,
        document.getElementById('modalSubtitle')?.value,
        btn
      );
      if (ok) closeRegionModal();
    });

    // Save Supabase & PIN System Configuration (chỉ Admin)
    document.getElementById('saveSettingsBtn')?.addEventListener('click', async () => {
      if (window.SupabaseAuth?.isConfigured()) {
        if (!window.SupabaseAuth.requireSystemAdmin('Lưu cài đặt hệ thống')) return;
      } else if (!ensureAdminAccess('Lưu cài đặt hệ thống')) {
        return;
      }
      const sbKey = document.getElementById('cfgSupabaseKey').value.trim();
      if (sbKey && window.SupabaseAuth?.isSecretKey(sbKey)) {
        showToast(
          'Từ chối lưu: Tuyệt đối KHÔNG dán Secret Key (sb_secret_... / service_role) trên trình duyệt! Hãy dùng Publishable Key (sb_publishable_...).',
          'error'
        );
        return;
      }

      window.AppStore.saveConfig({
        supabaseUrl: document.getElementById('cfgSupabaseUrl').value.trim(),
        supabasePublishableKey: sbKey,
        supabaseAnonKey: sbKey,
        requireAuthForAllRoutes: document.getElementById('cfgRequireAuthAll')?.checked !== false,
        remoteRuleCsvUrl: document.getElementById('cfgRemoteRuleUrl').value.trim(),
        remoteInventoryUrl: document.getElementById('cfgRemoteInvUrl').value.trim(),
        adminPin: document.getElementById('cfgAdminPin').value.trim() || '1234',
        requirePinForAdmin: document.getElementById('cfgRequirePin').checked
      });
      if (window.SupabaseAuth) await window.SupabaseAuth.reconnect();
      if (window.StoreSync) await window.StoreSync.reconnect();
      renderDashboard();
      showToast('Đã lưu cài đặt hệ thống, Supabase Auth & đồng bộ.');
    });

    // Gemini API Settings (cục bộ trình duyệt)
    document.getElementById('saveGeminiSettingsBtn')?.addEventListener('click', () => {
      const apiKey = document.getElementById('cfgGeminiApiKey')?.value.trim() || '';
      const model = document.getElementById('cfgGeminiModel')?.value || 'gemini-4-hydrogen';
      const proxyUrl = document.getElementById('cfgGeminiProxyUrl')?.value.trim() || '';
      window.AppStore.saveGeminiApiKey(apiKey, true);
      window.AppStore.saveConfig({ geminiModel: model, geminiProxyUrl: proxyUrl });
      window.GeminiCopilot?.syncQuickKeyBar();
      window.GeminiCopilot?.updateContextBadge();
      showToast('Đã lưu cấu hình Trợ lý AI Gemini (Key chỉ lưu cục bộ trình duyệt).');
    });

    document.getElementById('clearGeminiKeyBtn')?.addEventListener('click', () => {
      window.AppStore.saveGeminiApiKey('', true);
      const input = document.getElementById('cfgGeminiApiKey');
      if (input) input.value = '';
      window.GeminiCopilot?.syncQuickKeyBar();
      showToast('Đã xóa Gemini API Key khỏi trình duyệt này.', 'info');
    });

    document.getElementById('openAiFromSettingsBtn')?.addEventListener('click', () => {
      window.GeminiCopilot?.openDrawer();
    });

    // JSON Backup Export / Public Snapshot / Import
    document.getElementById('exportBackupBtn')?.addEventListener('click', () => {
      const json = window.AppStore.exportBackupJson();
      const day = new Date().toISOString().slice(0, 10);
      downloadTextFile(`store-dashboard-backup-${day}.json`, json, 'application/json;charset=utf-8');
      showToast('Đã tải xuống file sao lưu JSON.');
    });

    document.getElementById('exportPublicSnapshotBtn')?.addEventListener('click', () => {
      if (!ensureAdminAccess('Xuất bản chụp công khai cho trang web')) return;
      if (window.AppStore.state.workspaceScope !== 'shared') {
        showToast('Hãy chuyển Không gian dữ liệu về "Dữ liệu chung toàn cửa hàng" trước khi xuất bản công khai.', 'error');
        return;
      }
      try {
        const jsonText = window.AppStore.exportPublicSnapshotJson();
        downloadTextFile('public-snapshot.json', jsonText, 'application/json;charset=utf-8');
        showToast('Đã tải file public-snapshot.json — đưa file này vào thư mục data/ trên GitHub để cập nhật số liệu xem công khai.');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('importBackupFile')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!ensureAdminAccess('Khôi phục dữ liệu từ file JSON')) return;
      const rd = new FileReader();
      rd.onload = (ev) => {
        try {
          window.AppStore.importBackupJson(ev.target.result);
          renderDashboard();
          showToast('Đã khôi phục toàn bộ dữ liệu từ file sao lưu.');
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
      rd.readAsText(file, 'utf-8');
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    window.AppStore.initData();
    if (window.RuleEngine) {
      if (
        window.AppStore.state.storageSource === 'snapshot' &&
        Array.isArray(window.PUBLIC_SHOP_SNAPSHOT?.rules) &&
        window.PUBLIC_SHOP_SNAPSHOT.rules.length
      ) {
        window.RuleEngine.setRules(window.AppStore.clone(window.PUBLIC_SHOP_SNAPSHOT.rules), false);
      }
      const shouldPersistLocal = window.AppStore.state.storageSource === 'local';
      if (typeof window.RuleEngine.applyPendingRuleMigrations === 'function') {
        window.RuleEngine.applyPendingRuleMigrations(window.AppStore.state.data, shouldPersistLocal);
      }
      if (typeof window.RuleEngine.applyRulesToData === 'function') {
        window.RuleEngine.applyRulesToData(window.AppStore.state.data, shouldPersistLocal);
      }
    }
    const targetMonthEl = document.getElementById('mgTargetMonth');
    if (targetMonthEl) targetMonthEl.value = new Date().toISOString().slice(0, 7);

    const dailyDateEl = document.getElementById('mgDailyDate');
    if (dailyDateEl) dailyDateEl.value = new Date().toISOString().slice(0, 10);

    setupEvents();
    if (window.GeminiCopilot) {
      window.GeminiCopilot.mountUI();
    }
    if (window.SupabaseAuth) {
      window.SupabaseAuth.initRouter();
    }
    renderDashboard();
    if (window.SupabaseAuth) {
      await window.SupabaseAuth.reconnect();
    }
    if (window.StoreSync) {
      await window.StoreSync.reconnect();
    }
  });
})();
