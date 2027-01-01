/* All Khu Vực — Tổng Hợp Toàn Bộ Cửa Hàng & Nhân Viên (Chỉ dành cho Admin) */
(() => {
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmtNum = (n) => {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? v.toLocaleString('vi-VN') : v.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  };

  const fmtVnd = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' ₫';

  const fmtShortVnd = (n) => {
    const v = Number(n) || 0;
    if (v >= 1e9) return (v / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
    if (v >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + ' tr';
    if (v >= 1e3) return Math.round(v / 1e3) + 'k';
    return Math.round(v) + 'đ';
  };

  const normText = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const CX_AVATARS = [
    { match: 'dang thi thuy huynh', avatar: 'assets/cx-avatars/thuy-huynh.jpg' },
    { match: 'nguyen nhu ngoc', avatar: 'assets/cx-avatars/nhu-ngoc.jpg' },
    { match: 'nguyen thanh thuong', avatar: 'assets/cx-avatars/thanh-thuong.jpg' },
    { match: 'huynh gia hao', avatar: 'assets/cx-avatars/gia-hao.jpg' },
    { match: 'nguyen nhu khanh', avatar: 'assets/cx-avatars/nhu-khanh.jpg' },
    { match: 'trieu nguyen phuc khang', avatar: 'assets/cx-avatars/phuc-khang.jpg' },
    { match: 'le thi my ai', avatar: 'assets/cx-avatars/my-ai.jpg' }
  ];

  function findCxAvatar(name) {
    const k = normText(name);
    const hit = CX_AVATARS.find((p) => k.includes(p.match) || p.match.includes(k));
    return hit ? `${hit.avatar}?v=20270101-10` : '';
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'CX';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function classifyGroup(type, model) {
    const t = String(type || '').toUpperCase();
    const m = String(model || '').toUpperCase();
    if (t.includes('PHONE') || t.includes('ĐIỆN THOẠI') || /^(FIND|RENO|OPPO\s*A\d|A\d[A-Z\s])/.test(m)) return 'PHONE';
    if (
      t.includes('IOT') ||
      t.includes('TAI NGHE') ||
      t.includes('PAD') ||
      t.includes('WATCH') ||
      t.includes('SẠC DỰ PHÒNG') ||
      /(ENCO|BUDS|PAD|WATCH|BUBBLE|SDP|SẠC DỰ PHÒNG)/.test(m)
    ) {
      return 'IOT';
    }
    return 'OTHER';
  }

  function getCenterRev(r) {
    if (!r) return 0;
    const raw =
      r.customer_receivable ??
      r.customerReceivable ??
      r.receivable ??
      r.phai_thu ??
      r.revenue ??
      r.amount ??
      0;
    return Number(raw) || 0;
  }

  function getGcsmRev(r) {
    if ((Number(r?.points) || 0) <= 0) return 0;
    return Number(r?.retail_price ?? r?.revenue ?? r?.amount ?? 0) || 0;
  }

  function cleanStaffName(r, src) {
    const raw = src === 'CENTER' ? r.kpi_staff_1 || r.kpi_staff || r.creator || '' : r.creator || r.kpi_staff || '';
    return String(raw).replace(/（[^）]*）|\([^)]*\)/g, '').trim() || 'Chưa rõ';
  }

  function formatUpdatedTime(iso) {
    if (!iso) return 'Chưa rõ';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Chưa rõ';
    return d.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit'
    });
  }

  const ROLE_UI = {
    CX: { label: 'CX', cls: 'bg-[#e8f5ee] text-[#046A38] border-[#046A38]/25' },
    CHT: { label: 'Store Leader', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
    KTV: { label: 'Kỹ Thuật Viên', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
    CX_PROBATION: { label: 'CX Thử việc', cls: 'bg-amber-100 text-amber-800 border-amber-200' }
  };

  let state = {
    loading: false,
    loadedOnce: false,
    error: '',
    month: '',
    selectedShopId: 'ALL',
    selectedRole: 'ALL',
    search: '',
    shops: [],
    allStaff: [],
    rawByWsId: new Map()
  };

  function getDefaultMonth() {
    return document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);
  }

  function extractCleanRegionName(data, memberInfo, fallbackId) {
    const clean = (s) =>
      String(s || '')
        .replace(/OPPO\s+Experience\s*&?\s*Service\s+Store\s*/i, '')
        .replace(/Trung\s+t[âa]m\s+CSKH\s+OPPO\s*/i, '')
        .replace(/OPPO\s+Service\s+Store\s*/i, '')
        .replace(/OPPO\s+Store\s*/i, '')
        .replace(/^(Store|Shop|Khu\s*v[ựu]c)\s*[:\-–•]?\s*/i, '')
        .trim();

    const meta = data?.meta || {};
    const branding = data?.branding || {};

    const candidates = [
      meta.regionName,
      branding.regionName,
      meta.shopName,
      branding.shopName,
      memberInfo?.display_name
    ];
    for (const c of candidates) {
      const cleaned = clean(c);
      if (cleaned) return cleaned;
    }
    return String(memberInfo?.email || fallbackId || 'Chưa đặt tên').split('@')[0];
  }

  function computeWorkspaceMetrics(row, memberInfo, memberTargetsMap, monthKey) {
    const data = row?.data || {};
    const meta = data.meta || {};
    const branding = data.branding || {};
    const shortShop = extractCleanRegionName(data, memberInfo, row.id);
    const shopName = String(meta.shopName || branding.shopName || '').trim() || shortShop;

    const rawCenter = Array.isArray(data.centerRecords) ? data.centerRecords : [];
    const rawGcsm = Array.isArray(data.gcsmRecords) ? data.gcsmRecords : [];

    // Filter valid sales (exclude return imports & filter by month if monthKey set)
    const matchMonth = (r) => {
      if (!monthKey || monthKey === 'ALL') return true;
      const iso = String(r?.date || r?.time || '').slice(0, 7);
      return !iso || iso === monthKey;
    };

    const center = rawCenter.filter((r) => {
      if (!r || (Number(r.qty) || 0) <= 0) return false;
      if (window.RuleEngine?.isCenterSales && !window.RuleEngine.isCenterSales(r)) return false;
      return matchMonth(r);
    });
    const gcsm = rawGcsm.filter((r) => {
      if (!r || (Number(r.qty) || 0) <= 0) return false;
      return matchMonth(r);
    });

    // Resolve store target
    let storeTarget = 0;
    const tObj = memberTargetsMap || data.targets?.[monthKey] || row.targets?.[monthKey] || null;
    if (tObj && typeof tObj === 'object') {
      if (Number(tObj.TOTAL) > 0) {
        storeTarget = Number(tObj.TOTAL);
      } else {
        storeTarget = Object.entries(tObj).reduce((sum, [k, v]) => (k === 'TOTAL' ? sum : sum + (Number(v) || 0)), 0);
      }
    }
    if (storeTarget <= 0 && Array.isArray(data.categories)) {
      const totCat = data.categories.find((c) => c.key === 'TOTAL');
      storeTarget = Number(totCat?.target) || data.categories.reduce((s, c) => s + (c.key === 'TOTAL' ? 0 : Number(c.target) || 0), 0);
    }

    // Compute exact 30K/40K commission ledger for this workspace
    const commByNorm = new Map();
    let storeTotalCommission = 0;
    if (window.CommissionEngine && typeof window.CommissionEngine.computeCommissionLedger === 'function') {
      try {
        const ledger = window.CommissionEngine.computeCommissionLedger({
          data,
          centerRecords: center,
          gcsmRecords: gcsm,
          policy: data.meta?.commissionPolicy || data.commissionPolicy,
          defaultStoreTarget: storeTarget,
          activeMonth: monthKey && monthKey !== 'ALL' ? monthKey : getDefaultMonth()
        });
        (ledger?.staffList || []).forEach((ls) => {
          const k = normText(ls.name || ls.key || '');
          if (!k) return;
          commByNorm.set(k, ls);
          storeTotalCommission += Number(ls.totalCommission) || 0;
        });
      } catch (e) { /* fallback below */ }
    }

    // Staff roles & personal targets from workspace commission policy (staffProfiles)
    const policy = data.meta?.commissionPolicy || data.commissionPolicy || {};
    const staffProfiles = policy.staffProfiles || policy.staffConfigs || policy.staff || {};
    const cfgByNorm = new Map();
    Object.entries(staffProfiles).forEach(([k, v]) => {
      if (v && typeof v === 'object') {
        cfgByNorm.set(normText(v.name || k), v);
      }
    });

    let totalPts = 0;
    let totalRev = 0;
    let phoneQty = 0;
    let iotQty = 0;
    const staffMap = new Map();

    const acc = (rows, src) => {
      rows.forEach((r) => {
        const qty = Number(r.qty) || 0;
        const pts = Number(r.points) || 0;
        const rev = src === 'CENTER' ? getCenterRev(r) : getGcsmRev(r);
        const grp = classifyGroup(r.type || r.category, r.model || r.product);
        const name = cleanStaffName(r, src);
        const sk = normText(name);

        totalPts += pts;
        totalRev += rev;
        if (grp === 'PHONE') phoneQty += qty;
        else if (grp === 'IOT') iotQty += qty;

        const cfg = cfgByNorm.get(sk) || {};
        const ls = commByNorm.get(sk);
        const role = cfg.role || ls?.role || (/diep nhu y/i.test(sk) ? 'CHT' : 'CX');
        const pTarget = Number(cfg.personalTarget || cfg.target || ls?.personalTarget || 0) || 0;

        const cur = staffMap.get(sk) || {
          key: `${row.id}::${sk}`,
          staffKey: sk,
          wsId: row.id,
          shopName: shortShop,
          fullShopName: shopName,
          name,
          role,
          target: pTarget,
          points: 0,
          commission: ls ? Number(ls.totalCommission) || 0 : 0,
          revenue: 0,
          phoneQty: 0,
          iotQty: 0,
          orders: 0
        };
        cur.points += pts;
        cur.revenue += rev;
        if (grp === 'PHONE') cur.phoneQty += qty;
        else if (grp === 'IOT') cur.iotQty += qty;
        cur.orders += 1;
        staffMap.set(sk, cur);
      });
    };

    acc(center, 'CENTER');
    acc(gcsm, 'GCSM');

    const staffList = Array.from(staffMap.values()).sort((a, b) => b.points - a.points || b.revenue - a.revenue);
    const cxCount = staffList.filter((s) => s.role === 'CX').length || 1;
    staffList.forEach((s) => {
      const ls = commByNorm.get(normText(s.name));
      if (ls) {
        s.commission = Number(ls.totalCommission) || 0;
        if (Number(ls.kpiTotalPoints) > 0) s.points = Number(ls.kpiTotalPoints);
      } else if (s.commission === 0 && s.points > 0) {
        s.commission = Math.round(s.points * 30000);
      }
      if (s.target <= 0 && s.role === 'CX' && storeTarget > 0) {
        s.target = Math.round(storeTarget / cxCount);
        s.targetIsAuto = true;
      }
      s.pct = s.target > 0 ? (s.points / s.target) * 100 : s.points > 0 ? 100 : 0;
    });

    const pct = storeTarget > 0 ? (totalPts / storeTarget) * 100 : totalPts > 0 ? 100 : 0;

    return {
      wsId: row.id,
      ownerId: row.owner_id || '',
      shopName,
      shortShop,
      ownerName: memberInfo?.display_name || memberInfo?.email || '',
      updatedAt: row.updated_at || '',
      totalPts,
      storeTarget,
      pct,
      totalRev,
      totalCommission: storeTotalCommission || staffList.reduce((s, x) => s + (x.commission || 0), 0),
      phoneQty,
      iotQty,
      ordersCount: center.length + gcsm.length,
      staffList
    };
  }

  async function load(force = false) {
    const root = document.getElementById('allRegionsApp');
    if (!root) return;

    const authState = window.SupabaseAuth ? window.SupabaseAuth.getState() : { isAdmin: true, configured: false };
    if (authState.configured && !authState.isAdmin) {
      root.innerHTML =
        '<div class="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm font-semibold text-amber-900">🔒 Mục <b>All khu vực</b> chỉ dành riêng cho tài khoản <b>Admin</b>.</div>';
      return;
    }

    if (state.loading) return;
    if (!state.month) state.month = getDefaultMonth();
    if (state.loadedOnce && !force) {
      render();
      return;
    }

    state.loading = true;
    state.error = '';
    render();

    try {
      const client = window.SupabaseAuth?.getClient ? window.SupabaseAuth.getClient() : null;
      const cfg = window.AppStore?.getConfig ? window.AppStore.getConfig() : {};
      const table = cfg.supabaseTable || 'dashboard_state';

      if (!client) {
        // Offline / local fallback: show current local workspace only
        const localRow = {
          id: window.AppStore?.state?.workspaceId || 'local',
          data: window.AppStore?.state?.data || {},
          updated_at: new Date().toISOString()
        };
        const shop = computeWorkspaceMetrics(localRow, null, null, state.month);
        state.shops = [shop];
        state.allStaff = [...shop.staffList];
        state.loadedOnce = true;
        state.loading = false;
        render();
        return;
      }

      const [wsRes, memRes, tgtRes] = await Promise.all([
        client
          .from(table)
          .select('id,owner_id,scope,data,targets,updated_at')
          .like('id', 'user:%')
          .order('updated_at', { ascending: false }),
        client.from('store_members').select('user_id,email,display_name,role'),
        state.month && state.month !== 'ALL'
          ? client.from('user_targets').select('user_id,targets').eq('month_key', state.month)
          : Promise.resolve({ data: [] })
      ]);

      if (wsRes.error) throw new Error(wsRes.error.message || 'Không thể tải danh sách khu vực từ Supabase.');

      const memberById = new Map();
      (memRes.data || []).forEach((m) => memberById.set(m.user_id, m));

      const targetByUser = new Map();
      (tgtRes.data || []).forEach((t) => targetByUser.set(t.user_id, t.targets || {}));

      state.rawByWsId = new Map();
      const shops = (wsRes.data || [])
        .map((row) => {
          const uid = row.owner_id || String(row.id || '').replace(/^user:/, '');
          const mem = memberById.get(uid);
          const tgt = targetByUser.get(uid);
          state.rawByWsId.set(row.id, { row, memberInfo: mem, targetMap: tgt });
          return computeWorkspaceMetrics(row, mem, tgt, state.month);
        })
        .sort((a, b) => b.totalPts - a.totalPts || b.totalRev - a.totalRev);

      const allStaff = shops
        .flatMap((s) => s.staffList)
        .sort((a, b) => b.points - a.points || b.revenue - a.revenue);

      state.shops = shops;
      state.allStaff = allStaff;
      state.loadedOnce = true;
    } catch (err) {
      state.error = err?.message || 'Lỗi tải dữ liệu All khu vực.';
    } finally {
      state.loading = false;
      render();
    }
  }

  async function updateStaffRoleOnCloud(wsId, staffKey, staffName, newRole) {
    const entry = state.rawByWsId.get(wsId);
    if (!entry || !entry.row) return;
    const row = entry.row;
    const data = row.data || {};
    if (!data.meta) data.meta = {};
    if (!data.meta.commissionPolicy) data.meta.commissionPolicy = {};
    if (!data.meta.commissionPolicy.staffProfiles) data.meta.commissionPolicy.staffProfiles = {};

    const existing = data.meta.commissionPolicy.staffProfiles[staffKey] || {};
    data.meta.commissionPolicy.staffProfiles[staffKey] = {
      ...existing,
      name: existing.name || staffName,
      role: newRole
    };
    row.data = data;

    // Recompute immediately in UI
    const updatedShop = computeWorkspaceMetrics(row, entry.memberInfo, entry.targetMap, state.month);
    state.shops = state.shops
      .map((s) => (s.wsId === wsId ? updatedShop : s))
      .sort((a, b) => b.totalPts - a.totalPts || b.totalRev - a.totalRev);
    state.allStaff = state.shops
      .flatMap((s) => s.staffList)
      .sort((a, b) => b.points - a.points || b.revenue - a.revenue);
    render();

    // Persist to Supabase Cloud
    try {
      const client = window.SupabaseAuth?.getClient ? window.SupabaseAuth.getClient() : null;
      const cfg = window.AppStore?.getConfig ? window.AppStore.getConfig() : {};
      const table = cfg.supabaseTable || 'dashboard_state';
      if (client) {
        const { error } = await client
          .from(table)
          .update({ data, updated_at: new Date().toISOString() })
          .eq('id', wsId);
        if (error) throw error;
        const rLabel = ROLE_UI[newRole]?.label || newRole;
        if (typeof window.showToast === 'function') {
          window.showToast(`Đã lưu vai trò ${staffName} → ${rLabel} lên Cloud!`);
        }
      }
    } catch (err) {
      if (typeof window.showToast === 'function') {
        window.showToast(`Lỗi lưu vai trò: ${err?.message || 'Không xác định'}`, 'error');
      }
    }
  }

  function render() {
    const root = document.getElementById('allRegionsApp');
    if (!root) return;

    const totalShops = state.shops.length;
    const totalPts = state.shops.reduce((s, x) => s + x.totalPts, 0);
    const totalTarget = state.shops.reduce((s, x) => s + x.storeTarget, 0);
    const totalPct = totalTarget > 0 ? Math.round((totalPts / totalTarget) * 1000) / 10 : 0;
    const totalRev = state.shops.reduce((s, x) => s + x.totalRev, 0);
    const totalPhone = state.shops.reduce((s, x) => s + x.phoneQty, 0);
    const totalIot = state.shops.reduce((s, x) => s + x.iotQty, 0);
    const topShop = state.shops[0];
    const topStaff = state.allStaff[0];

    const q = normText(state.search);
    const filteredShops = state.shops.filter((s) => {
      if (!q) return true;
      return normText(s.shopName + ' ' + s.shortShop + ' ' + s.ownerName).includes(q);
    });

    const staffInShop = state.allStaff.filter((st) => state.selectedShopId === 'ALL' || st.wsId === state.selectedShopId);
    const filteredStaff = staffInShop.filter((st) => {
      if (state.selectedRole !== 'ALL' && st.role !== state.selectedRole) return false;
      if (q && !normText(st.name + ' ' + st.shopName + ' ' + (ROLE_UI[st.role]?.label || st.role)).includes(q)) return false;
      return true;
    });

    const roleCounts = {
      ALL: staffInShop.length,
      CX: staffInShop.filter((s) => s.role === 'CX').length,
      CHT: staffInShop.filter((s) => s.role === 'CHT').length,
      KTV: staffInShop.filter((s) => s.role === 'KTV').length
    };

    root.innerHTML = `
      <!-- Header Banner -->
      <div class="bg-gradient-to-r from-[#024B27] via-[#046A38] to-[#008B56] rounded-2xl p-5 sm:p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-extrabold uppercase tracking-wider">
            <span>👑 Admin Only • Toàn Hệ Thống</span>
          </div>
          <h2 class="text-xl sm:text-2xl font-extrabold mt-1.5">All Khu Vực — Tổng Hợp Cửa Hàng &amp; Nhân Sự</h2>
          <p class="text-xs sm:text-sm text-emerald-50/90 mt-1">Theo dõi đồng thời tiến độ Target, doanh thu, sản lượng Phone/IoT của tất cả các Shop và từng nhân viên trên toàn vùng.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <input id="allRegMonthInput" type="month" value="${esc(state.month === 'ALL' ? '' : state.month)}" class="rounded-xl bg-white text-[#046A38] px-3 py-2 text-xs font-extrabold border-0 outline-none shadow-sm" title="Lọc theo tháng" />
          <button id="allRegAllMonthBtn" type="button" class="px-3 py-2 rounded-xl text-xs font-extrabold transition ${state.month === 'ALL' ? 'bg-amber-400 text-amber-950' : 'bg-white/15 hover:bg-white/25 text-white border border-white/30'}">Tất cả tháng</button>
          <button id="allRegRefreshBtn" type="button" class="inline-flex items-center gap-1.5 rounded-xl bg-white text-[#046A38] hover:bg-emerald-50 px-3.5 py-2 text-xs font-extrabold shadow-sm transition">
            🔄 Làm mới
          </button>
        </div>
      </div>

      ${state.error ? `<div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">${esc(state.error)}</div>` : ''}

      ${state.loading ? `
        <div class="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2 shadow-sm">
          <div class="inline-block w-8 h-8 rounded-full border-4 border-[#046A38]/20 border-t-[#046A38] animate-spin"></div>
          <div class="text-sm font-bold text-[#046A38]">Đang tổng hợp dữ liệu tất cả các khu vực từ Cloud...</div>
        </div>
      ` : `
        <!-- 4 Executive All-Region KPI Cards -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div class="text-[11px] font-bold uppercase text-[#008B56]">Khu vực &amp; Nhân sự</div>
            <div class="text-2xl font-extrabold text-[#046A38] mt-1 tabular-nums">${totalShops} Shop • ${state.allStaff.length} NV</div>
            <div class="text-[11px] text-slate-500 mt-1">Đang hoạt động trên Cloud</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div class="text-[11px] font-bold uppercase text-[#008B56]">Tổng Điểm KPI Toàn Vùng</div>
            <div class="text-2xl font-extrabold text-[#046A38] mt-1 tabular-nums">${fmtNum(totalPts)} <span class="text-sm font-bold text-slate-400">/ ${fmtNum(totalTarget)}đ</span></div>
            <div class="text-[11px] font-bold ${totalPct >= 100 ? 'text-emerald-700' : totalPct >= 80 ? 'text-amber-700' : 'text-rose-600'} mt-1">Hoàn thành ${totalPct}% Target vùng</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div class="text-[11px] font-bold uppercase text-[#008B56]">Tổng Doanh Thu Toàn Vùng</div>
            <div class="text-2xl font-extrabold text-[#046A38] mt-1 tabular-nums">${fmtShortVnd(totalRev)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Phone: <b>${fmtNum(totalPhone)}</b> máy • IoT: <b>${fmtNum(totalIot)}</b> SP</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div class="text-[11px] font-bold uppercase text-[#008B56]">Dẫn Đầu Toàn Vùng 🏆</div>
            <div class="text-sm font-extrabold text-[#046A38] mt-1 truncate">${topShop ? esc(topShop.shortShop) : '—'} (${topShop ? fmtNum(topShop.totalPts) + 'đ' : '0đ'})</div>
            <div class="text-[11px] text-slate-600 mt-1 truncate">Top NV: <b>${topStaff ? esc(topStaff.name) : '—'}</b> (${topStaff ? fmtNum(topStaff.points) + 'đ' : '0đ'})</div>
          </div>
        </div>

        <!-- Search & Shop Filter Bar -->
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
          <input id="allRegSearchInput" type="search" value="${esc(state.search)}" placeholder="Tìm nhanh tên cửa hàng, khu vực hoặc tên nhân viên..." class="flex-1 max-w-md border border-[#046A38]/30 focus:border-[#046A38] rounded-xl px-3.5 py-2 text-xs font-medium outline-none" />
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[11px] font-bold text-[#008B56] mr-1">Lọc NV theo Shop:</span>
            <button type="button" data-allreg-shop="ALL" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${state.selectedShopId === 'ALL' ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">Tất cả (${state.allStaff.length})</button>
            ${state.shops
              .map(
                (s) =>
                  `<button type="button" data-allreg-shop="${esc(s.wsId)}" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${state.selectedShopId === s.wsId ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">${esc(s.shortShop)} (${s.staffList.length})</button>`
              )
              .join('')}
          </div>
        </div>

        <!-- Section 1: All Stores / Regions Cards -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-base font-extrabold text-[#046A38]">1. Danh Sách Các Cửa Hàng / Khu Vực (${filteredShops.length})</h3>
            <span class="text-xs text-slate-500">Bấm "Mở xem Shop" để nhảy thẳng vào báo cáo chi tiết của khu vực đó</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            ${
              filteredShops
                .map((s, idx) => {
                  const pctRound = Math.round(s.pct * 10) / 10;
                  const barW = Math.max(0, Math.min(100, Math.round(s.pct)));
                  const barColor = s.pct >= 100 ? '#046A38' : s.pct >= 80 ? '#D97706' : '#E11D48';
                  const pctCls = s.pct >= 100 ? 'text-emerald-700' : s.pct >= 80 ? 'text-amber-700' : 'text-rose-600';
                  return `
                    <div class="bg-white rounded-2xl border border-slate-200 hover:border-[#046A38]/50 p-4 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-3">
                      <div>
                        <div class="flex items-start justify-between gap-2">
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5">
                              <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-extrabold ${idx === 0 ? 'bg-amber-400 text-amber-950' : 'bg-[#e8f5ee] text-[#046A38]'}">${idx + 1}</span>
                              <h4 class="text-sm font-extrabold text-[#046A38] truncate" title="${esc(s.shopName)}">${esc(s.shortShop)}</h4>
                            </div>
                            <div class="text-[11px] text-slate-500 truncate mt-0.5">${esc(s.ownerName)} • ${s.staffList.length} nhân sự</div>
                          </div>
                          <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-100 ${pctCls} shrink-0 tabular-nums">${pctRound}%</span>
                        </div>

                        <div class="grid grid-cols-3 gap-2 rounded-xl bg-[#f7faf8] border border-[#046A38]/12 p-2.5 mt-3 text-center">
                          <div>
                            <div class="text-[10px] font-bold text-slate-500">Điểm KPI</div>
                            <div class="text-sm font-extrabold text-[#046A38] tabular-nums">${fmtNum(s.totalPts)}<span class="text-[10px] font-semibold text-slate-400">/${fmtNum(s.storeTarget)}</span></div>
                          </div>
                          <div>
                            <div class="text-[10px] font-bold text-slate-500">Doanh thu</div>
                            <div class="text-sm font-extrabold text-slate-900 tabular-nums">${fmtShortVnd(s.totalRev)}</div>
                          </div>
                          <div>
                            <div class="text-[10px] font-bold text-slate-500">Phone / IoT</div>
                            <div class="text-sm font-extrabold text-blue-700 tabular-nums">${fmtNum(s.phoneQty)} <span class="text-amber-600">/ ${fmtNum(s.iotQty)}</span></div>
                          </div>
                        </div>

                        <div class="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div class="h-full rounded-full transition-all duration-500" style="width:${barW}%;background:${barColor}"></div>
                        </div>
                      </div>

                      <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                        <span class="text-slate-400">Cập nhật: ${esc(formatUpdatedTime(s.updatedAt))}</span>
                        <div class="flex items-center gap-1.5">
                          <button type="button" data-allreg-shop="${esc(s.wsId)}" class="px-2.5 py-1 rounded-lg border border-[#046A38]/25 text-[#046A38] hover:bg-[#e8f5ee] font-bold transition">Xem NV</button>
                          <button type="button" data-open-workspace="${esc(s.wsId)}" class="px-2.5 py-1 rounded-lg bg-[#046A38] hover:bg-[#024B27] text-white font-bold transition">Mở xem Shop →</button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('') || '<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Chưa có cửa hàng nào phù hợp.</div>'
            }
          </div>
        </div>

        <!-- Section 2: All Staff Across All Regions -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 class="text-base font-extrabold text-[#046A38]">2. Tất Cả Nhân Viên Toàn Khu Vực (${filteredStaff.length})</h3>
              <p class="text-xs text-slate-500 mt-0.5">Xếp hạng theo điểm KPI • Admin có thể bấm trực tiếp vào nhãn vai trò trên mỗi thẻ để đổi vị trí (CX / Store Leader / KTV) và tự lưu lên Cloud.</p>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              ${[
                ['ALL', `Tất cả (${roleCounts.ALL})`],
                ['CX', `CX (${roleCounts.CX})`],
                ['CHT', `Store Leader (${roleCounts.CHT})`],
                ['KTV', `Kỹ Thuật Viên (${roleCounts.KTV})`]
              ]
                .map(
                  ([code, label]) =>
                    `<button type="button" data-allreg-role="${code}" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                      state.selectedRole === code
                        ? 'bg-[#046A38] text-white border-[#046A38]'
                        : 'bg-[#f7faf8] text-[#046A38] border-slate-200 hover:border-[#046A38]/40'
                    }">${label}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            ${
              filteredStaff
                .map((st, idx) => {
                  const pctRound = Math.round(st.pct * 10) / 10;
                  const barW = Math.max(0, Math.min(100, Math.round(st.pct)));
                  const ring = st.pct >= 100 ? '#10B981' : st.pct >= 80 ? '#F59E0B' : '#E11D48';
                  const pctCls = st.pct >= 100 ? 'text-emerald-700' : st.pct >= 80 ? 'text-amber-700' : 'text-rose-600';
                  const roleUi = ROLE_UI[st.role] || ROLE_UI.CX;
                  const avUrl = findCxAvatar(st.name);
                  const avHtml = avUrl
                    ? `<img src="${avUrl}" alt="${esc(st.name)}" loading="lazy" class="w-12 h-12 rounded-full object-cover object-top shrink-0 bg-white" style="box-shadow:0 0 0 3px ${ring}33, 0 0 0 1.5px ${ring}" />`
                    : `<div class="w-12 h-12 rounded-full flex items-center justify-center text-sm font-extrabold text-white shrink-0" style="background:linear-gradient(135deg,#046A38,#008B56);box-shadow:0 0 0 3px ${ring}33, 0 0 0 1.5px ${ring}">${esc(getInitials(st.name))}</div>`;

                  return `
                    <div class="rounded-2xl border border-slate-200 hover:border-[#046A38]/40 p-3.5 bg-white shadow-xs transition flex flex-col gap-2.5">
                      <div class="flex items-center gap-3">
                        <div class="relative shrink-0">
                          ${avHtml}
                          <span class="absolute -top-1 -left-1 w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center shadow ${idx < 3 ? 'bg-amber-400 text-amber-950' : 'bg-slate-800 text-white'}">${idx + 1}</span>
                        </div>
                        <div class="min-w-0 flex-1">
                          <div class="text-sm font-extrabold text-[#046A38] truncate" title="${esc(st.name)}">${esc(st.name)}</div>
                          <div class="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#e8f5ee] text-[#046A38]">${esc(st.shopName)}</span>
                            <select data-role-ws="${esc(st.wsId)}" data-role-sk="${esc(st.staffKey)}" data-role-name="${esc(st.name)}" title="Đổi vai trò nhân viên và lưu lên Cloud" class="cursor-pointer px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border outline-none ${roleUi.cls}">
                              <option value="CX" ${st.role === 'CX' ? 'selected' : ''}>CX</option>
                              <option value="CHT" ${st.role === 'CHT' ? 'selected' : ''}>Store Leader</option>
                              <option value="KTV" ${st.role === 'KTV' ? 'selected' : ''}>Kỹ Thuật Viên</option>
                              <option value="CX_PROBATION" ${st.role === 'CX_PROBATION' ? 'selected' : ''}>CX Thử việc</option>
                            </select>
                          </div>
                        </div>
                        <div class="text-right shrink-0">
                          <div class="text-base font-extrabold text-[#046A38] tabular-nums">${fmtNum(st.points)} điểm</div>
                          <div class="text-xs font-extrabold text-amber-700 tabular-nums mt-0.5">${fmtVnd(st.commission)}</div>
                        </div>
                      </div>

                      <div class="flex items-center justify-between text-[11px] text-slate-600 bg-[#f7faf8] rounded-lg px-2.5 py-1.5">
                        <span>Target: <b>${fmtNum(st.target)}đ</b> (<b class="${pctCls}">${pctRound}%</b>)</span>
                        <span>Phone: <b class="text-blue-700">${fmtNum(st.phoneQty)}</b> • IoT: <b class="text-amber-700">${fmtNum(st.iotQty)}</b></span>
                        <span class="font-bold text-slate-800">${fmtShortVnd(st.revenue)}</span>
                      </div>

                      <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div class="h-full rounded-full" style="width:${barW}%;background:${ring}"></div>
                      </div>
                    </div>
                  `;
                })
                .join('') || '<div class="col-span-full py-8 text-center text-xs text-slate-400">Chưa có nhân viên nào phù hợp bộ lọc.</div>'
            }
          </div>
        </div>
      `}
    `;

    root.querySelector('#allRegRefreshBtn')?.addEventListener('click', () => load(true));
    root.querySelector('#allRegMonthInput')?.addEventListener('change', (e) => {
      state.month = e.target.value || 'ALL';
      load(true);
    });
    root.querySelector('#allRegAllMonthBtn')?.addEventListener('click', () => {
      state.month = state.month === 'ALL' ? getDefaultMonth() : 'ALL';
      load(true);
    });
    root.querySelector('#allRegSearchInput')?.addEventListener('input', (e) => {
      state.search = e.target.value || '';
      render();
    });
    root.querySelectorAll('[data-allreg-shop]').forEach((b) =>
      b.addEventListener('click', () => {
        state.selectedShopId = b.dataset.allregShop || 'ALL';
        render();
      })
    );
    root.querySelectorAll('[data-allreg-role]').forEach((b) =>
      b.addEventListener('click', () => {
        state.selectedRole = b.dataset.allregRole || 'ALL';
        render();
      })
    );
    root.querySelectorAll('[data-role-ws]').forEach((sel) =>
      sel.addEventListener('change', () => {
        updateStaffRoleOnCloud(sel.dataset.roleWs, sel.dataset.roleSk, sel.dataset.roleName, sel.value);
      })
    );
    root.querySelectorAll('[data-open-workspace]').forEach((b) =>
      b.addEventListener('click', async () => {
        const wsId = b.dataset.openWorkspace;
        if (wsId && window.StoreSync?.switchWorkspace) {
          await window.StoreSync.switchWorkspace(wsId);
          window.activateOppoTab?.('overview');
        }
      })
    );
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-tab="all-regions"], [data-sidebar-tab="all-regions"]')) {
      setTimeout(() => load(false), 60);
    }
  });
  window.addEventListener('hashchange', () => {
    if (String(window.location.hash || '').toLowerCase().includes('all-regions')) {
      setTimeout(() => load(false), 80);
    }
  });
  if (String(window.location.hash || '').toLowerCase().includes('all-regions')) {
    setTimeout(() => load(false), 500);
  }

  window.AllRegionsHub = { load, render };
})();
