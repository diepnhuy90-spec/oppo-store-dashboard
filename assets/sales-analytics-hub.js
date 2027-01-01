/* Tab Phân Tích Bán Hàng Chuyên Sâu (Sales Analytics Hub — OPPO Green UI) */
(() => {
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmtNum = (n) => {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? v.toLocaleString('vi-VN') : v.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  };

  const fmtVnd = (n) => {
    const v = Math.round(Number(n) || 0);
    return v.toLocaleString('vi-VN') + ' ₫';
  };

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
      .toLowerCase();

  function classifyGroup(type, model) {
    const t = String(type || '').toUpperCase();
    const m = String(model || '').toUpperCase();
    if (t.includes('PHONE') || t.includes('ĐIỆN THOẠI') || /^(FIND|RENO|OPPO\s*A\d|A\d[A-Z\s])/.test(m)) return 'PHONE';
    if (t.includes('CARE') || t.includes('BẢO HIỂM') || t.includes('BHMR') || t.includes('WARRANTY') || t.includes('PROTECTION')) return 'CARE';
    if (t.includes('MDCL') || t.includes('MIẾNG DÁN') || m.includes('MDCL') || m.includes('KÍNH CƯỜNG LỰC')) return 'MDCL';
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

  function extractIsoDate(rec) {
    const raw = String(rec?.date || rec?.time || '').trim();
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }

  function cleanStaffName(rec, src) {
    const raw = src === 'CENTER' ? rec.kpi_staff_1 || rec.kpi_staff || rec.creator || '' : rec.creator || rec.kpi_staff || '';
    return String(raw).replace(/（[^）]*）|\([^)]*\)/g, '').trim() || 'Chưa rõ';
  }

  const CX_PROFILES = [
    { match: 'dang thi thuy huynh', avatar: 'assets/cx-avatars/thuy-huynh.jpg', store: 'Store Đồng Tháp', ring: '#10B981' },
    { match: 'nguyen nhu ngoc', avatar: 'assets/cx-avatars/nhu-ngoc.jpg', store: 'Store Bạc Liêu', ring: '#046A38' },
    { match: 'nguyen thanh thuong', avatar: 'assets/cx-avatars/thanh-thuong.jpg', store: 'Store Bạc Liêu', ring: '#F59E0B' },
    { match: 'huynh gia hao', avatar: 'assets/cx-avatars/gia-hao.jpg', store: 'CSKH Sóc Trăng', ring: '#3B82F6' },
    { match: 'nguyen nhu khanh', avatar: 'assets/cx-avatars/nhu-khanh.jpg', store: 'Store Cà Mau', ring: '#EC4899' },
    { match: 'trieu nguyen phuc khang', avatar: 'assets/cx-avatars/phuc-khang.jpg', store: 'Store Cà Mau', ring: '#8B5CF6' },
    { match: 'le thi my ai', avatar: 'assets/cx-avatars/my-ai.jpg', store: 'Store An Giang', ring: '#14B8A6' }
  ];

  function findCxProfile(name) {
    const n = normText(name).replace(/\s+/g, ' ').trim();
    return CX_PROFILES.find((p) => n.includes(p.match) || p.match.includes(n)) || null;
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'CX';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function buildSparklineSvg(values, strokeColor) {
    const w = 260;
    const h = 44;
    const padX = 4;
    const padY = 6;
    const arr = values.length >= 2 ? values : [0, values[0] || 0];
    const maxV = Math.max(1, ...arr);
    const pts = arr.map((v, i) => {
      const x = padX + (i / (arr.length - 1)) * (w - padX * 2);
      const y = h - padY - (v / maxV) * (h - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return `<svg viewBox="0 0 ${w} ${h}" class="w-full h-11 overflow-visible" preserveAspectRatio="none" aria-hidden="true">
      <polyline fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(' ')}" />
    </svg>`;
  }

  let state = {
    trendTab: 'daily', // 'daily' | 'staff'
    topCat: 'ALL',
    topSort: 'points', // 'points' | 'rev' | 'qty'
    topSearch: ''
  };
  let lastPayload = null;
  let bound = false;

  function bindOnce() {
    if (bound) return;
    bound = true;

    document.getElementById('salesTrendTabBar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sales-trend-tab]');
      if (!btn) return;
      state.trendTab = btn.dataset.salesTrendTab;
      syncTrendTabs();
    });

    document.getElementById('salesTopCatPills')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sales-top-cat]');
      if (!btn) return;
      state.topCat = btn.dataset.salesTopCat;
      if (lastPayload) renderTopProducts(lastPayload);
    });

    document.getElementById('salesTopSortBtns')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sales-top-sort]');
      if (!btn) return;
      state.topSort = btn.dataset.salesTopSort;
      if (lastPayload) renderTopProducts(lastPayload);
    });

    document.getElementById('salesTopSearchInput')?.addEventListener('input', (e) => {
      state.topSearch = e.target.value || '';
      if (lastPayload) renderTopProducts(lastPayload);
    });
  }

  function syncTrendTabs() {
    const isDaily = state.trendTab === 'daily';
    document.getElementById('salesDailyTrendPane')?.classList.toggle('hidden', !isDaily);
    document.getElementById('salesStaffTrendPane')?.classList.toggle('hidden', isDaily);
    document.getElementById('salesStaffMetricWrap')?.classList.toggle('hidden', isDaily);

    document.querySelectorAll('[data-sales-trend-tab]').forEach((b) => {
      const act = b.dataset.salesTrendTab === state.trendTab;
      b.className = act
        ? 'px-3 py-1.5 rounded-lg text-xs font-extrabold bg-[#046A38] text-white shadow-sm transition'
        : 'px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:text-[#046A38] transition';
    });
  }

  function buildAgg(payload) {
    const center = payload.centerRecords || [];
    const gcsm = payload.gcsmRecords || [];
    const getCenterRev = payload.getCenterRev || ((r) => Number(r.revenue) || 0);
    const getGcsmRev = payload.getGcsmRev || ((r) => Number(r.revenue) || 0);

    let totalRev = 0;
    let centerRev = 0;
    let gcsmRev = 0;
    let totalPts = 0;
    let phoneQty = 0;
    let phoneRev = 0;
    let iotQty = 0;
    let careQty = 0;
    let mdclQty = 0;
    const orderIds = new Set();

    const segments = [
      { id: 'flagship', label: 'Flagship (≥ 20tr)', color: '#046A38', qty: 0, rev: 0 },
      { id: 'upper', label: 'Cận cao cấp (12–20tr)', color: '#008B56', qty: 0, rev: 0 },
      { id: 'mid', label: 'Tầm trung (7–12tr)', color: '#2563EB', qty: 0, rev: 0 },
      { id: 'entry', label: 'Phổ thông (< 7tr)', color: '#F59E0B', qty: 0, rev: 0 }
    ];

    // Monday=0 .. Sunday=6
    const dowLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    const dowStats = dowLabels.map((label) => ({ label, rev: 0, pts: 0, qty: 0 }));

    const dayMap = new Map();
    const prodMap = new Map();
    const staffMap = new Map();

    const process = (rows, src) => {
      rows.forEach((r, idx) => {
        const qty = Number(r.qty) || 0;
        const rev = src === 'CENTER' ? getCenterRev(r) : getGcsmRev(r);
        const pts = Number(r.points) || 0;
        const name = String(src === 'CENTER' ? r.model || r.product : r.product || r.model || '').trim() || 'Chưa rõ';
        const rawType = r.type || r.category || 'Khác';
        const grp = classifyGroup(rawType, name);
        const iso = extractIsoDate(r);
        const staff = cleanStaffName(r, src);

        totalRev += rev;
        if (src === 'CENTER') centerRev += rev;
        else gcsmRev += rev;
        totalPts += pts;

        const oid = String(r.order_id || r.orderId || r.code || `${src}-${iso}-${idx}`);
        orderIds.add(oid);

        if (grp === 'PHONE' && qty > 0) {
          phoneQty += qty;
          phoneRev += rev;
          const unitPrice = qty > 0 ? rev / qty : 0;
          const seg =
            unitPrice >= 20e6 ? segments[0] : unitPrice >= 12e6 ? segments[1] : unitPrice >= 7e6 ? segments[2] : segments[3];
          seg.qty += qty;
          seg.rev += rev;
        } else if (grp === 'IOT' && qty > 0) {
          iotQty += qty;
        } else if (grp === 'CARE' && qty > 0) {
          careQty += qty;
        } else if (grp === 'MDCL' && qty > 0) {
          mdclQty += qty;
        }

        if (iso) {
          const dObj = new Date(`${iso}T00:00:00`);
          if (!Number.isNaN(dObj.getTime())) {
            const dowIdx = (dObj.getDay() + 6) % 7; // Mon=0..Sun=6
            dowStats[dowIdx].rev += rev;
            dowStats[dowIdx].pts += pts;
            dowStats[dowIdx].qty += qty;
          }
          const dCur = dayMap.get(iso) || { iso, rev: 0, pts: 0, qty: 0 };
          dCur.rev += rev;
          dCur.pts += pts;
          dCur.qty += qty;
          dayMap.set(iso, dCur);
        }

        const pCur = prodMap.get(name) || { name, type: rawType, grp, qty: 0, rev: 0, points: 0 };
        pCur.qty += qty;
        pCur.rev += rev;
        pCur.points += pts;
        prodMap.set(name, pCur);

        const sKey = staff.toUpperCase();
        const sCur = staffMap.get(sKey) || {
          name: staff,
          phoneQty: 0,
          phoneRev: 0,
          phonePts: 0,
          iotQty: 0,
          iotPts: 0,
          careQty: 0,
          carePts: 0,
          mdclOtherQty: 0,
          mdclOtherPts: 0,
          careMdclQty: 0,
          rev: 0,
          pts: 0,
          dailyPts: {}
        };
        if (grp === 'PHONE' && qty > 0) {
          sCur.phoneQty += qty;
          sCur.phoneRev += rev;
          sCur.phonePts += pts;
        } else if (grp === 'IOT' && qty > 0) {
          sCur.iotQty += qty;
          sCur.iotPts += pts;
        } else if (grp === 'CARE' && qty > 0) {
          sCur.careQty += qty;
          sCur.carePts += pts;
          sCur.careMdclQty += qty;
        } else {
          if (qty > 0) sCur.mdclOtherQty += qty;
          sCur.mdclOtherPts += pts;
          if (grp === 'MDCL' && qty > 0) sCur.careMdclQty += qty;
        }
        sCur.rev += rev;
        sCur.pts += pts;
        if (iso) sCur.dailyPts[iso] = (sCur.dailyPts[iso] || 0) + pts;
        staffMap.set(sKey, sCur);
      });
    };

    process(center, 'CENTER');
    process(gcsm, 'GCSM');

    let bestDay = null;
    dayMap.forEach((d) => {
      if (!bestDay || d.rev > bestDay.rev) bestDay = d;
    });

    const ordersCount = orderIds.size || 1;
    const aov = totalRev / ordersCount;
    const asp = phoneQty > 0 ? phoneRev / phoneQty : 0;
    const attachIot = phoneQty > 0 ? (iotQty / phoneQty) * 100 : 0;
    const attachCare = phoneQty > 0 ? (careQty / phoneQty) * 100 : 0;
    const attachMdcl = phoneQty > 0 ? (mdclQty / phoneQty) * 100 : 0;
    const attachCareMdcl = phoneQty > 0 ? ((careQty + mdclQty) / phoneQty) * 100 : 0;

    return {
      totalRev,
      centerRev,
      gcsmRev,
      totalPts,
      phoneQty,
      phoneRev,
      iotQty,
      careQty,
      mdclQty,
      ordersCount: orderIds.size,
      aov,
      asp,
      attachIot,
      attachCare,
      attachMdcl,
      attachCareMdcl,
      segments,
      dowStats,
      bestDay,
      allDates: Array.from(dayMap.keys()).sort(),
      products: Array.from(prodMap.values()),
      staffList: Array.from(staffMap.values()).sort((a, b) => b.pts - a.pts || b.rev - a.rev)
    };
  }

  function renderTopProducts(agg) {
    const pillsWrap = document.getElementById('salesTopCatPills');
    const sortWrap = document.getElementById('salesTopSortBtns');
    const tbody = document.getElementById('salesTopProductsBody');
    if (!tbody) return;

    const cats = [
      ['ALL', 'Tất cả'],
      ['PHONE', 'Phone'],
      ['IOT', 'IoT'],
      ['CARE', 'OPPO Care'],
      ['MDCL', 'MDCL'],
      ['OTHER', 'Khác']
    ];
    if (pillsWrap) {
      pillsWrap.innerHTML = cats
        .map(([id, label]) => {
          const cnt = id === 'ALL' ? agg.products.length : agg.products.filter((p) => p.grp === id).length;
          const act = state.topCat === id;
          return `<button type="button" data-sales-top-cat="${id}" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
            act
              ? 'bg-[#046A38] text-white border-[#046A38]'
              : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'
          }">${label} (${cnt})</button>`;
        })
        .join('');
    }
    if (sortWrap) {
      sortWrap.querySelectorAll('[data-sales-top-sort]').forEach((b) => {
        const act = b.dataset.salesTopSort === state.topSort;
        b.className = act
          ? 'px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#046A38] text-white shadow-sm transition'
          : 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-600 hover:text-[#046A38] transition';
      });
    }

    const q = normText(state.topSearch.trim());
    const filtered = agg.products
      .filter((p) => {
        if (state.topCat !== 'ALL' && p.grp !== state.topCat) return false;
        if (q && !normText(p.name + ' ' + p.type).includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (state.topSort === 'rev') return b.rev - a.rev || b.points - a.points;
        if (state.topSort === 'qty') return b.qty - a.qty || b.points - a.points;
        return b.points - a.points || b.rev - a.rev;
      })
      .slice(0, 12);

    const maxMetric = Math.max(
      1,
      ...filtered.map((p) => (state.topSort === 'rev' ? p.rev : state.topSort === 'qty' ? p.qty : p.points))
    );

    tbody.innerHTML =
      filtered
        .map((p, idx) => {
          const val = state.topSort === 'rev' ? p.rev : state.topSort === 'qty' ? p.qty : p.points;
          const barW = Math.max(4, Math.round((val / maxMetric) * 100));
          const avgPrice = p.qty > 0 ? p.rev / p.qty : 0;
          const rankCls =
            idx === 0
              ? 'bg-amber-400 text-amber-950'
              : idx === 1
              ? 'bg-slate-300 text-slate-800'
              : idx === 2
              ? 'bg-amber-700/80 text-white'
              : 'bg-slate-100 text-slate-500';
          return `
            <tr class="hover:bg-[#f7faf8]">
              <td class="py-2.5 pr-2">
                <span class="inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-extrabold ${rankCls}">${idx + 1}</span>
              </td>
              <td class="py-2.5 px-2">
                <div class="font-bold text-[#046A38]">${esc(p.name)}</div>
                <div class="mt-1 h-1.5 w-36 max-w-full rounded-full bg-slate-100 overflow-hidden">
                  <div class="h-full rounded-full bg-gradient-to-r from-[#046A38] to-[#10B981]" style="width:${barW}%"></div>
                </div>
              </td>
              <td class="py-2.5 px-2"><span class="px-2 py-0.5 rounded-md bg-[#e8f5ee] text-[#046A38] text-[10px] font-bold">${esc(p.type)}</span></td>
              <td class="py-2.5 px-2 text-right font-extrabold text-slate-800 tabular-nums">${fmtNum(p.qty)}</td>
              <td class="py-2.5 px-2 text-right text-slate-500 tabular-nums">${avgPrice > 0 ? fmtShortVnd(avgPrice) : '—'}</td>
              <td class="py-2.5 px-2 text-right font-bold text-slate-800 tabular-nums">${fmtVnd(p.rev)}</td>
              <td class="py-2.5 pl-2 text-right font-extrabold text-[#046A38] tabular-nums">${fmtNum(p.points)}đ</td>
            </tr>
          `;
        })
        .join('') || '<tr><td colspan="7" class="py-8 text-center text-slate-400">Không có sản phẩm phù hợp bộ lọc.</td></tr>';
  }

  function render(rawPayload) {
    bindOnce();
    const kpiHost = document.getElementById('salesHubKpis');
    if (!kpiHost) return;

    const agg = buildAgg(rawPayload);
    lastPayload = agg;

    // 1. 5 Executive KPI Cards
    const centerShare = agg.totalRev > 0 ? Math.round((agg.centerRev / agg.totalRev) * 100) : 0;
    const bestDayLabel = agg.bestDay
      ? agg.bestDay.iso.split('-').reverse().slice(0, 2).join('/')
      : '—';

    kpiHost.innerHTML = [
      {
        label: 'Doanh thu bán hàng',
        val: fmtShortVnd(agg.totalRev),
        sub: `Center ${centerShare}% • AOV ${fmtShortVnd(agg.aov)}/đơn`,
        tone: 'text-[#046A38]'
      },
      {
        label: 'Máy Phone & ASP',
        val: `${fmtNum(agg.phoneQty)} máy`,
        sub: `Giá TB (ASP): ${agg.asp > 0 ? fmtShortVnd(agg.asp) : '—'}/máy`,
        tone: 'text-blue-700'
      },
      {
        label: 'Bán kèm IoT / Phone',
        val: `${agg.attachIot.toFixed(0)}%`,
        sub: `${fmtNum(agg.iotQty)} SP IoT (Tai nghe/Pad/Watch)`,
        tone: agg.attachIot >= 30 ? 'text-[#046A38]' : 'text-amber-700'
      },
      {
        label: 'Bán kèm Care & MDCL',
        val: `${agg.attachCareMdcl.toFixed(0)}%`,
        sub: `Care: ${fmtNum(agg.careQty)} • MDCL: ${fmtNum(agg.mdclQty)}`,
        tone: agg.attachCareMdcl >= 50 ? 'text-[#046A38]' : 'text-amber-700'
      },
      {
        label: 'Ngày bán mạnh nhất',
        val: bestDayLabel,
        sub: agg.bestDay ? `${fmtShortVnd(agg.bestDay.rev)} • ${fmtNum(agg.bestDay.pts)}đ` : 'Chưa có dữ liệu',
        tone: 'text-rose-700'
      }
    ]
      .map(
        (c) => `
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-[#046A38]/40 transition">
        <div class="text-[11px] font-bold uppercase tracking-wide text-[#008B56]">${c.label}</div>
        <div class="text-xl sm:text-2xl font-extrabold ${c.tone} mt-1 tabular-nums">${c.val}</div>
        <div class="text-[11px] font-semibold text-slate-500 mt-1 truncate" title="${esc(c.sub)}">${esc(c.sub)}</div>
      </div>`
      )
      .join('');

    // 2. Price Segments + Day-of-Week Rhythm
    const segHost = document.getElementById('salesSegmentPanel');
    if (segHost) {
      const segHtml = agg.segments
        .map((s) => {
          const pct = agg.phoneQty > 0 ? Math.round((s.qty / agg.phoneQty) * 100) : 0;
          return `
            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold text-slate-700">${s.label}</span>
                <span class="font-extrabold text-[#046A38] tabular-nums">${fmtNum(s.qty)} máy (${pct}%) • ${fmtShortVnd(s.rev)}</span>
              </div>
              <div class="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%;background:${s.color}"></div>
              </div>
            </div>
          `;
        })
        .join('');

      const maxDowRev = Math.max(1, ...agg.dowStats.map((d) => d.rev));
      const bestDowIdx = agg.dowStats.reduce((bi, d, i, arr) => (d.rev > arr[bi].rev ? i : bi), 0);
      const dowHtml = agg.dowStats
        .map((d, i) => {
          const hPct = d.rev > 0 ? Math.max(10, Math.round((d.rev / maxDowRev) * 100)) : 4;
          const isPeak = i === bestDowIdx && d.rev > 0;
          return `
            <div class="flex flex-col items-center gap-1 flex-1 min-w-0">
              <span class="text-[10px] font-extrabold tabular-nums ${isPeak ? 'text-[#046A38]' : 'text-slate-500'}">${d.rev > 0 ? fmtShortVnd(d.rev) : '0'}</span>
              <div class="w-full h-24 rounded-lg bg-slate-100/80 flex items-end p-1">
                <div class="w-full rounded-md transition-all duration-500 ${isPeak ? 'bg-[#046A38]' : 'bg-[#008B56]/55'}" style="height:${hPct}%" title="${d.label}: ${fmtVnd(d.rev)} (${fmtNum(d.pts)}đ)"></div>
              </div>
              <span class="text-[11px] font-extrabold ${isPeak ? 'text-[#046A38]' : 'text-slate-600'}">${d.label}${isPeak ? ' ★' : ''}</span>
            </div>
          `;
        })
        .join('');

      segHost.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h4 class="text-xs font-extrabold uppercase tracking-wide text-[#046A38]">Phân Khúc Giá Phone Đã Bán</h4>
            <span class="text-[11px] font-bold text-[#008B56]">Tổng ${fmtNum(agg.phoneQty)} máy</span>
          </div>
          <div class="space-y-2.5">${segHtml}</div>
        </div>
        <div class="pt-4 mt-4 border-t border-slate-100 space-y-2.5">
          <div class="flex items-center justify-between">
            <h4 class="text-xs font-extrabold uppercase tracking-wide text-[#046A38]">Nhịp Doanh Thu Theo Thứ Trong Tuần</h4>
            <span class="text-[11px] font-bold text-[#008B56]">Mạnh nhất: ${agg.dowStats[bestDowIdx]?.label || '—'}</span>
          </div>
          <div class="flex items-end gap-2 pt-1">${dowHtml}</div>
        </div>
      `;
    }

    // 3. Attach Rate Mini Bars
    const attachHost = document.getElementById('salesAttachGauges');
    if (attachHost) {
      const bars = [
        { label: 'IoT / Phone', pct: agg.attachIot, detail: `${fmtNum(agg.iotQty)} SP`, color: '#2563EB' },
        { label: 'OPPO Care / Phone', pct: agg.attachCare, detail: `${fmtNum(agg.careQty)} gói`, color: '#046A38' },
        { label: 'MDCL / Phone', pct: agg.attachMdcl, detail: `${fmtNum(agg.mdclQty)} miếng`, color: '#F59E0B' }
      ];
      attachHost.innerHTML = bars
        .map(
          (b) => `
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-bold text-slate-700">${b.label}</span>
              <span class="font-extrabold text-[#046A38] tabular-nums">${b.pct.toFixed(0)}% <span class="text-slate-400 font-semibold">(${b.detail})</span></span>
            </div>
            <div class="h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div class="h-full rounded-full transition-all duration-500" style="width:${Math.min(100, Math.round(b.pct))}%;background:${b.color}"></div>
            </div>
          </div>`
        )
        .join('');
    }

    // 4. Top Products (Interactive)
    renderTopProducts(agg);

    // 5. CX Visual Performance Cards (Avatar + Sparkline + 4-Segment Mix Bar)
    const cxCardsHost = document.getElementById('salesCxCardsHost');
    if (cxCardsHost) {
      const ledgerStaff = rawPayload.ledgerStaff || [];
      const targetByStaff = new Map();
      ledgerStaff.forEach((ls) => {
        const k = normText(ls.name || '').replace(/\s+/g, ' ').trim();
        if (k && Number(ls.personalTarget) > 0) targetByStaff.set(k, Number(ls.personalTarget));
      });

      const dateAxis = agg.allDates.length ? agg.allDates.slice(-14) : [];
      const ringFallbacks = ['#10B981', '#F59E0B', '#F43F5E', '#3B82F6', '#8B5CF6'];

      cxCardsHost.innerHTML =
        agg.staffList
          .map((s, idx) => {
            const prof = findCxProfile(s.name);
            const ring = prof ? prof.ring : ringFallbacks[idx % ringFallbacks.length];
            const normName = normText(s.name).replace(/\s+/g, ' ').trim();
            const pTarget = targetByStaff.get(normName) || 0;
            const targetPct = pTarget > 0 ? Math.round((s.pts / pTarget) * 100) : null;
            const sAsp = s.phoneQty > 0 ? s.phoneRev / s.phoneQty : 0;
            const sAttach = s.phoneQty > 0 ? Math.round(((s.iotQty + s.careMdclQty) / s.phoneQty) * 100) : 0;

            const sparkVals = dateAxis.map((d) => Number(s.dailyPts[d]) || 0);
            const segs = [
              { label: 'Phone', pts: s.phonePts, color: '#26A69A', detail: `${fmtNum(s.phonePts)}đ (${fmtNum(s.phoneQty)} máy)` },
              { label: 'IoT', pts: s.iotPts, color: '#E87586', detail: `${fmtNum(s.iotPts)}đ (${fmtNum(s.iotQty)} SP)` },
              { label: 'OPPO Care', pts: s.carePts, color: '#F6A962', detail: `${fmtNum(s.carePts)}đ (${fmtNum(s.careQty)} gói)` },
              { label: 'MDCL/Khác', pts: s.mdclOtherPts, color: '#94A3B8', detail: `${fmtNum(s.mdclOtherPts)}đ (${fmtNum(s.mdclOtherQty)} SP)` }
            ];
            const segTotal = segs.reduce((sum, x) => sum + Math.max(0, x.pts), 0) || 1;
            const activeSegs = segs.filter((x) => x.pts > 0);
            const segBarHtml = activeSegs.length
              ? activeSegs
                  .map((x) => {
                    const pct = Math.max(10, Math.round((x.pts / segTotal) * 100));
                    return `<div style="flex:${pct} 1 0%;background:${x.color}" title="${x.label}: ${x.detail}" class="h-7 flex items-center justify-center text-[11px] font-extrabold text-white tabular-nums px-1 truncate">${fmtNum(x.pts)}</div>`;
                  })
                  .join('')
              : '<div class="w-full h-7 flex items-center justify-center bg-slate-100 text-[11px] font-semibold text-slate-400">Chưa có điểm</div>';

            const avatarHtml = prof
              ? `<img src="${prof.avatar}?v=20270101-7" alt="${esc(s.name)}" loading="lazy" class="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover object-top shadow-md bg-white" style="box-shadow:0 0 0 4px ${ring}33, 0 0 0 2px ${ring}" />`
              : `<div class="w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center text-xl font-extrabold text-white shadow-md" style="background:${ring}">${esc(getInitials(s.name))}</div>`;

            return `
              <div class="bg-white rounded-2xl border border-slate-200 hover:border-[#046A38]/40 p-4 sm:p-5 shadow-sm transition flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
                <!-- Left: Name & Circular Avatar -->
                <div class="flex flex-col items-center text-center w-full sm:w-40 shrink-0">
                  <div class="text-sm font-extrabold text-[#046A38] leading-snug mb-2">${esc(s.name)}</div>
                  ${avatarHtml}
                  ${prof ? `<span class="mt-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#e8f5ee] text-[#046A38]">${esc(prof.store)}</span>` : ''}
                </div>

                <!-- Right: Sparkline + Segmented Breakdown Bar -->
                <div class="flex-1 w-full min-w-0 space-y-3">
                  <!-- Top Row: Target % / Total KPI + Sparkline -->
                  <div>
                    <div class="flex items-baseline justify-between gap-2">
                      <span class="text-xs font-semibold text-slate-500">
                        ${targetPct !== null ? 'Tỷ lệ đạt Target &amp; Nhịp điểm bán' : 'Tổng điểm KPI &amp; Nhịp bán theo ngày'}
                      </span>
                      <div class="text-right">
                        <span class="text-lg font-extrabold text-slate-900 tabular-nums">
                          ${targetPct !== null ? `${targetPct}%` : `${fmtNum(s.pts)} đ`}
                        </span>
                        ${targetPct !== null ? `<span class="text-xs font-bold text-[#008B56] ml-1.5">(${fmtNum(s.pts)}/${fmtNum(pTarget)}đ)</span>` : ''}
                      </div>
                    </div>
                    <div class="mt-1">${buildSparklineSvg(sparkVals, '#149B9B')}</div>
                  </div>

                  <!-- Bottom Row: Revenue / ASP / Attach + 4-Color Stacked Bar -->
                  <div>
                    <div class="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
                      <span class="text-xs font-semibold text-slate-500">
                        Cơ cấu điểm bán • <b class="text-slate-700">${fmtNum(s.phoneQty)} máy</b>${sAsp > 0 ? ` (ASP ${fmtShortVnd(sAsp)})` : ''}${s.phoneQty > 0 ? ` • Kèm ${sAttach}%` : ''}
                      </span>
                      <span class="text-base font-extrabold text-slate-900 tabular-nums">${fmtShortVnd(s.rev)}</span>
                    </div>
                    <div class="flex w-full rounded-md overflow-hidden shadow-xs">${segBarHtml}</div>
                  </div>
                </div>
              </div>
            `;
          })
          .join('') || '<div class="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">Chưa có dữ liệu nhân sự trong kỳ lọc.</div>';
    }

    syncTrendTabs();
  }

  window.SalesAnalyticsHub = { render };
})();
