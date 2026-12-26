/**
 * Biểu Đồ Mức Độ Hoàn Thành Target Shop & Từng Nhân Viên
 * - Hàng thẻ ngang (TH / KH / Đơn vị / Hoàn thành % / Tên Shop & Nhân viên) cuộn mượt & bấm chọn
 * - Khối phân bổ 3 mức (≥100% Xanh lam • 80–99% Vàng • <80% Đỏ san hô) chuyển đổi Nhóm hàng / Nhân viên
 * - Đồng hồ đo bán nguyệt SVG (0 → 120%) có kim xoay mượt theo đối tượng đang chọn
 */
(function () {
  let selectedCardId = 'SHOP';
  let tierMode = 'category'; // 'category' | 'staff'
  let eventsBound = false;

  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmtNum = (n) => {
    const val = Number(n) || 0;
    return Number.isInteger(val)
      ? val.toLocaleString('vi-VN')
      : val.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  };

  function formatDateVn(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '—';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }

  function getPeriodInfo(data) {
    const fromVal = document.getElementById('dashFrom')?.value || '';
    const toVal = document.getElementById('dashTo')?.value || '';
    const monthVal = document.getElementById('mgTargetMonth')?.value || new Date().toISOString().slice(0, 7);

    let startIso = fromVal;
    let endIso = toVal;

    if (!startIso || !endIso) {
      const dates = [
        ...(data?.centerRecords || []).map((r) => String(r.date || r.time || '').slice(0, 10)),
        ...(data?.gcsmRecords || []).map((r) => String(r.date || r.time || '').slice(0, 10))
      ]
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();

      if (!startIso) {
        startIso = dates.length ? `${dates[dates.length - 1].slice(0, 7)}-01` : `${monthVal}-01`;
      }
      if (!endIso) {
        endIso = dates.length ? dates[dates.length - 1] : new Date().toISOString().slice(0, 10);
      }
    }

    const startMs = Date.parse(`${startIso}T00:00:00Z`);
    const endMs = Date.parse(`${endIso}T00:00:00Z`);
    let days = 1;
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      days = Math.floor((endMs - startMs) / 86400000) + 1;
    }

    const [yy, mm] = endIso.slice(0, 7).split('-').map(Number);
    const totalMonthDays = yy && mm ? new Date(yy, mm, 0).getDate() : 30;

    return {
      fromText: formatDateVn(startIso),
      toText: formatDateVn(endIso),
      daysText: `${days} ngày / ${totalMonthDays} ngày`
    };
  }

  function statusTierColor(pct) {
    if (pct >= 100) return { text: 'text-sky-600 dark:text-sky-400', label: 'Vượt / Đạt chuẩn' };
    if (pct >= 80) return { text: 'text-amber-500 dark:text-amber-400', label: 'Cận đích' };
    return { text: 'text-rose-500 dark:text-rose-400', label: 'Cần đẩy mạnh' };
  }

  function buildGaugeSvg(pctRaw) {
    const pct = Math.max(0, Number(pctRaw) || 0);
    const clamped = Math.min(120, pct);
    // Góc bán nguyệt từ -110deg (0%) đến +110deg (120%), tâm (160, 148), bán kính 108
    const cx = 160;
    const cy = 148;
    const r = 104;
    const startDeg = -110;
    const totalSweep = 220; // 0 -> 120%

    const degToRad = (deg) => ((deg - 90) * Math.PI) / 180;
    const polar = (deg, radius) => {
      const rad = degToRad(deg);
      return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
    };
    const arcPath = (valStart, valEnd, radius) => {
      const a1 = startDeg + (valStart / 120) * totalSweep;
      const a2 = startDeg + (valEnd / 120) * totalSweep;
      const p1 = polar(a1, radius);
      const p2 = polar(a2, radius);
      const largeArc = a2 - a1 > 180 ? 1 : 0;
      return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    };

    const needleDeg = startDeg + (clamped / 120) * totalSweep;
    const ticks = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
    const tickLabels = ticks
      .map((val) => {
        const a = startDeg + (val / 120) * totalSweep;
        const p = polar(a, r + 26);
        return `<text x="${p.x.toFixed(1)}" y="${(p.y + 3).toFixed(1)}" text-anchor="middle" class="tg-gauge-tick">${val}</text>`;
      })
      .join('');

    const pctDisplay = pct >= 100 || Number.isInteger(Math.round(pct * 10) / 10)
      ? `${Math.round(pct * 10) / 10}%`
      : `${pct.toFixed(1)}%`;

    return `
      <svg viewBox="0 0 320 206" class="w-full max-w-[330px] h-auto mx-auto select-none" role="img" aria-label="Biểu đồ đồng hồ hoàn thành ${pctDisplay}">
        <!-- Background Track -->
        <path d="${arcPath(0, 120, r)}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="26" stroke-linecap="butt" />
        <!-- Zone 1: 0 - 80% (Coral Red) -->
        <path d="${arcPath(0, 80, r)}" fill="none" stroke="#f87171" stroke-width="26" stroke-linecap="butt" />
        <!-- Zone 2: 80 - 100% (Amber Yellow) -->
        <path d="${arcPath(80, 100, r)}" fill="none" stroke="#fbbf24" stroke-width="26" stroke-linecap="butt" />
        <!-- Zone 3: 100 - 120% (Sky Cyan) -->
        <path d="${arcPath(100, 120, r)}" fill="none" stroke="#38bdf8" stroke-width="26" stroke-linecap="butt" />

        <!-- Tick Numbers 0..120 -->
        ${tickLabels}

        <!-- Animated Needle pointing into outer band -->
        <g class="tg-gauge-needle" style="transform: rotate(${needleDeg.toFixed(2)}deg); transform-origin: ${cx}px ${cy}px;">
          <polygon points="${cx - 4.5},${cy - r + 15} ${cx + 4.5},${cy - r + 15} ${cx},${cy - r - 11}" fill="#ffffff" stroke="#94a3b8" stroke-width="1.3" />
        </g>

        <!-- Center Percentage -->
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" class="tg-gauge-pct">${pctDisplay}</text>
        <text x="${cx}" y="${cy + 25}" text-anchor="middle" class="tg-gauge-sub">Mức độ thực hiện</text>
      </svg>
    `;
  }

  function buildCardsModel(data, ledger) {
    const cats = data?.categories || [];
    const totalCat = cats.find((c) => c.key === 'TOTAL') || { actual: 0, target: 0 };
    const shopActual = Number(totalCat.actual) || 0;
    const shopTarget = Number(totalCat.target) || 0;
    const shopPct = shopTarget > 0 ? (shopActual / shopTarget) * 100 : shopActual > 0 ? 100 : 0;

    const branding = window.AppStore?.getActiveBranding ? window.AppStore.getActiveBranding() : null;
    const shopLabel = branding?.regionName ? `Shop ${branding.regionName}` : 'Toàn Cửa Hàng';

    const items = [
      {
        id: 'SHOP',
        name: shopLabel,
        role: 'SHOP',
        subtitle: 'Tổng điểm KPI tất cả nhóm hàng của cửa hàng',
        actual: shopActual,
        target: shopTarget,
        targetNote: '',
        unit: 'Điểm',
        pct: shopPct
      }
    ];

    const staffList = Array.isArray(ledger?.staffList) ? ledger.staffList : [];
    const cxCount = staffList.filter((s) => (s.role || 'CX') === 'CX').length || 1;
    const fallbackCxTarget = shopTarget > 0 ? Math.round(shopTarget / cxCount) : 0;

    staffList.forEach((s) => {
      const actual = Number(s.kpiTotalPoints ?? s.pointsOwned ?? 0) || 0;
      const personalT = Number(s.personalTarget) || 0;
      const role = s.role || 'CX';
      let target = personalT;
      let targetNote = '';
      if (target <= 0) {
        if (role === 'CX' && fallbackCxTarget > 0) {
          target = fallbackCxTarget;
          targetNote = ' (tạm chia)';
        } else {
          target = shopTarget;
          targetNote = ' (CH)';
        }
      }
      const pct = target > 0 ? (actual / target) * 100 : actual > 0 ? 100 : 0;
      items.push({
        id: `STAFF:${s.key || s.name}`,
        name: s.name || 'Nhân viên',
        role,
        subtitle: `${s.name} • ${role}${targetNote ? ' • Target tạm tính' : ' • Target cá nhân'}`,
        actual,
        target,
        targetNote,
        unit: 'Điểm',
        pct
      });
    });

    return items;
  }

  function renderTierPills(data, items) {
    const container = document.getElementById('tgTierPills');
    if (!container) return;

    let high = 0;
    let mid = 0;
    let low = 0;
    let unitLabel = 'chỉ tiêu';

    if (tierMode === 'staff') {
      const staffItems = items.filter((it) => it.id !== 'SHOP');
      unitLabel = 'nhân sự';
      staffItems.forEach((it) => {
        if (it.pct >= 100) high++;
        else if (it.pct >= 80) mid++;
        else low++;
      });
    } else {
      const subCats = (data?.categories || []).filter((c) => c.key !== 'TOTAL');
      unitLabel = 'nhóm hàng';
      subCats.forEach((c) => {
        const t = Number(c.target) || 0;
        const a = Number(c.actual) || 0;
        const p = t > 0 ? (a / t) * 100 : a > 0 ? 100 : 0;
        if (p >= 100) high++;
        else if (p >= 80) mid++;
        else low++;
      });
    }

    container.innerHTML = `
      <div class="tg-tier-pill tg-tier-high">
        <span class="font-medium">Hoàn thành <b>100% trở lên</b></span>
        <span class="tg-tier-count">${high} ${unitLabel}</span>
      </div>
      <div class="tg-tier-pill tg-tier-mid">
        <span class="font-medium">Hoàn thành <b>80% - 99%</b></span>
        <span class="tg-tier-count">${mid} ${unitLabel}</span>
      </div>
      <div class="tg-tier-pill tg-tier-low">
        <span class="font-medium">Hoàn thành <b>dưới 80%</b></span>
        <span class="tg-tier-count">${low} ${unitLabel}</span>
      </div>
    `;
  }

  function renderGaugeDetail(item, period) {
    const gaugeWrap = document.getElementById('tgGaugeSvgWrap');
    const subjectEl = document.getElementById('tgGaugeSubject');
    const periodEl = document.getElementById('tgGaugePeriod');
    const elapsedEl = document.getElementById('tgGaugeElapsed');
    const scoreEl = document.getElementById('tgGaugeScore');
    if (!gaugeWrap) return;

    if (subjectEl) {
      const roleBadge = item.role === 'SHOP'
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">SHOP</span>'
        : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-700">${esc(item.role)}</span>`;
      subjectEl.innerHTML = `<span class="font-extrabold text-slate-900 dark:text-slate-100">${esc(item.name)}</span> ${roleBadge}`;
    }
    if (periodEl) {
      periodEl.innerHTML = `Từ <b class="text-slate-800 dark:text-slate-100">${esc(period.fromText)}</b> Đến <b class="text-slate-800 dark:text-slate-100">${esc(period.toText)}</b>`;
    }
    if (elapsedEl) {
      elapsedEl.textContent = period.daysText;
    }
    if (scoreEl) {
      const diff = item.actual - item.target;
      const diffHtml = diff >= 0
        ? `<span class="text-sky-600 font-bold">(Vượt +${fmtNum(diff)}đ)</span>`
        : `<span class="text-rose-500 font-semibold">(Còn thiếu ${fmtNum(Math.abs(diff))}đ)</span>`;
      scoreEl.innerHTML = `<b class="text-slate-900 dark:text-slate-100">${fmtNum(item.actual)}</b> / ${fmtNum(item.target)} điểm${esc(item.targetNote)} ${diffHtml}`;
    }

    gaugeWrap.innerHTML = buildGaugeSvg(item.pct);
  }

  function render(data, ledger) {
    const section = document.getElementById('targetGaugeSection');
    const track = document.getElementById('targetCarouselTrack');
    if (!section || !track) return;

    const items = buildCardsModel(data || window.AppStore?.state?.data, ledger);
    if (!items.some((it) => it.id === selectedCardId)) {
      selectedCardId = 'SHOP';
    }

    const period = getPeriodInfo(data || window.AppStore?.state?.data);

    track.innerHTML = items
      .map((it) => {
        const active = it.id === selectedCardId;
        const st = statusTierColor(it.pct);
        const pctText = `${Math.round(it.pct * 10) / 10}%`;
        return `
          <button type="button" data-tg-card="${esc(it.id)}" class="tg-kpi-card ${active ? 'tg-kpi-card-active' : ''}">
            <div class="flex items-center justify-between text-xs mb-1">
              <span class="text-slate-400 font-semibold">TH</span>
              <span class="text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">${fmtNum(it.actual)}</span>
            </div>
            <div class="flex items-center justify-between text-xs mb-1">
              <span class="text-slate-300 dark:text-slate-500 font-semibold">KH</span>
              <span class="text-xs font-bold text-slate-400 tabular-nums">${fmtNum(it.target)}${esc(it.targetNote)}</span>
            </div>
            <div class="flex items-center justify-between text-[11px] mb-2">
              <span class="text-slate-400">Đơn vị:</span>
              <span class="font-semibold text-slate-700 dark:text-slate-200">${esc(it.unit)}</span>
            </div>
            <div class="text-center text-xs font-extrabold ${st.text} py-1 border-y border-slate-100 dark:border-slate-700/60 mb-2 tabular-nums">
              Hoàn thành ${pctText}
            </div>
            <div class="text-left">
              <div class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate" title="${esc(it.name)}">${esc(it.name)}</div>
              <div class="text-[10px] text-slate-400 truncate mt-0.5">${it.role === 'SHOP' ? 'Chỉ tiêu toàn cửa hàng' : `Vai trò ${esc(it.role)}`}</div>
            </div>
          </button>
        `;
      })
      .join('');

    renderTierPills(data || window.AppStore?.state?.data, items);

    const activeItem = items.find((it) => it.id === selectedCardId) || items[0];
    if (activeItem) renderGaugeDetail(activeItem, period);

    document.querySelectorAll('[data-tg-tier-mode]').forEach((btn) => {
      const isAct = btn.getAttribute('data-tg-tier-mode') === tierMode;
      btn.className = isAct
        ? 'px-2.5 py-1 rounded-md text-[11px] font-bold bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm transition'
        : 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 transition';
    });

    bindEventsOnce();
    if (window.lucide) window.lucide.createIcons();
  }

  function bindEventsOnce() {
    if (eventsBound) return;
    eventsBound = true;

    const track = document.getElementById('targetCarouselTrack');
    track?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tg-card]');
      if (!btn) return;
      selectedCardId = btn.getAttribute('data-tg-card') || 'SHOP';
      if (typeof window.renderTargetGaugeSection === 'function') {
        window.renderTargetGaugeSection();
      }
    });

    document.getElementById('tgScrollPrev')?.addEventListener('click', () => {
      track?.scrollBy({ left: -240, behavior: 'smooth' });
    });
    document.getElementById('tgScrollNext')?.addEventListener('click', () => {
      track?.scrollBy({ left: 240, behavior: 'smooth' });
    });

    document.querySelectorAll('[data-tg-tier-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tierMode = btn.getAttribute('data-tg-tier-mode') === 'staff' ? 'staff' : 'category';
        if (typeof window.renderTargetGaugeSection === 'function') {
          window.renderTargetGaugeSection();
        }
      });
    });
  }

  window.TargetGauge = {
    render,
    select: (id) => {
      selectedCardId = id || 'SHOP';
      if (typeof window.renderTargetGaugeSection === 'function') window.renderTargetGaugeSection();
    }
  };
})();
