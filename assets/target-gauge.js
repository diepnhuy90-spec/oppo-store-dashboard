/**
 * Biểu Đồ Mức Độ Hoàn Thành Target Shop & Từng Nhân Viên
 * - Hàng thẻ ngang (TH / KH / Đơn vị / Hoàn thành % / Tên Shop & Nhân viên) cuộn mượt & bấm chọn
 * - Khối phân bổ 3 mức (≥100% Xanh lam • 80–99% Vàng • <80% Đỏ san hô) chuyển đổi Nhóm hàng / Nhân viên
 * - Đồng hồ đo bán nguyệt SVG (0 → 120%) có kim xoay mượt theo đối tượng đang chọn
 */
(function () {
  let selectedCardId = 'SHOP';
  let tierMode = 'staff'; // 'staff' (% Target cá nhân) | 'category' (Cơ cấu tỷ trọng điểm bán)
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
    if (pct >= 100) return { text: 'text-[#046A38] dark:text-emerald-400', label: 'Vượt / Đạt chuẩn' };
    if (pct >= 80) return { text: 'text-amber-600 dark:text-amber-400', label: 'Cận đích' };
    return { text: 'text-rose-600 dark:text-rose-400', label: 'Cần đẩy mạnh' };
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
    const shopLabel = branding?.regionName ? `Store ${branding.regionName}` : 'Toàn Cửa Hàng';

    const rawStaffList = Array.isArray(ledger?.staffList) ? ledger.staffList : [];
    const totalShopComm = rawStaffList.reduce((sum, s) => sum + (Number(s.totalCommission) || 0), 0);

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
        pct: shopPct,
        commission: totalShopComm
      }
    ];

    const staffList = rawStaffList.filter((s) => {
      const role = s.role || 'CX';
      const staffKey = normStaffKey(s.key || s.name);
      // Bỏ hiển thị Store Leader (CHT / Diệp Như Ý) vì thẻ Target Shop đã đại diện cho chỉ tiêu của Leader
      if (role === 'CHT' || staffKey === 'diep nhu y') return false;
      return true;
    });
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
        pct,
        commission: Number(s.totalCommission) || 0
      });
    });

    return items;
  }

  function shortColLabel(name) {
    const clean = String(name || '').trim();
    if (/mdcl/i.test(clean)) return 'MDCL';
    if (/sạc dự phòng/i.test(clean)) return 'Sạc DP';
    if (/oppo care/i.test(clean)) return 'Care';
    if (/tai nghe/i.test(clean)) return 'Tai Nghe';
    if (/ốp lưng/i.test(clean)) return 'Ốp Lưng';
    const words = clean.split(/\s+/);
    if (words.length >= 2 && clean.length > 10) {
      return words.slice(-2).join(' ');
    }
    return clean.slice(0, 12);
  }

  function getRecentSalesForRow(data, row) {
    const out = [];
    const fromVal = document.getElementById('dashFrom')?.value || '';
    const toVal = document.getElementById('dashTo')?.value || '';
    const matchCatKey = row.catKey ? String(row.catKey).toUpperCase() : '';
    const matchStaffKey = row.staffKey ? normStaffKey(row.staffKey) : '';

    const checkRec = (r, src) => {
      if (!r) return;
      const pts = Number(r.points) || 0;
      const qty = Number(r.qty) || 0;
      if (pts <= 0 || qty <= 0) return;
      if (src === 'CENTER' && window.RuleEngine?.isCenterSales && !window.RuleEngine.isCenterSales(r)) return;
      const isoDate = String(r.date || r.time || '').slice(0, 10);
      if (fromVal && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && isoDate < fromVal) return;
      if (toVal && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && isoDate > toVal) return;

      const rawStaff = src === 'CENTER' ? (r.kpi_staff_1 || r.kpi_staff || r.creator || '') : (r.creator || r.kpi_staff || '');
      const staff = String(rawStaff).replace(/（[^）]*）|\([^)]*\)/g, '').trim() || 'Chưa rõ';
      if (matchStaffKey && normStaffKey(staff) !== matchStaffKey) return;

      if (matchCatKey) {
        const recCat = String(r.category || r.type || '').toUpperCase();
        const catNorm = window.RuleEngine?.mapCategoryKey ? window.RuleEngine.mapCategoryKey(r.type || r.category) : recCat;
        if (String(catNorm || recCat).toUpperCase() !== matchCatKey && !recCat.includes(matchCatKey)) return;
      }

      const product = String(r.product || r.model || '').trim();
      const timeStr = r.time || r.date || '';
      out.push({
        product,
        staff,
        points: pts,
        dateShort: formatShortDate(timeStr),
        ts: parseSaleTimestamp(timeStr)
      });
    };

    (data?.centerRecords || []).forEach((r) => checkRec(r, 'CENTER'));
    (data?.gcsmRecords || []).forEach((r) => checkRec(r, 'GCSM'));
    out.sort((a, b) => b.ts - a.ts);
    return out.slice(0, 3);
  }

  function renderTierPills(data, items) {
    const container = document.getElementById('tgTierPills');
    if (!container) return;

    const headingEl = document.getElementById('tgTierHeading');
    if (headingEl) {
      headingEl.textContent = tierMode === 'staff' ? 'Phân Bổ Mức Độ Hoàn Thành' : 'Cơ Cấu Điểm Bán Theo Nhóm Hàng';
    }

    const isShareMode = tierMode === 'category';
    const shopItem = items.find((i) => i.id === 'SHOP') || { actual: 0, target: 0, pct: 0 };
    let rows = [];
    let totalSharePts = 0;
    let maxCatActual = 0;

    if (tierMode === 'staff') {
      rows = items
        .filter((it) => it.id !== 'SHOP')
        .map((it) => ({
          id: it.id,
          fullName: it.name,
          label: it.name,
          pct: Math.max(0, Number(it.pct) || 0),
          actual: it.actual,
          target: it.target,
          qty: 0,
          clickable: true,
          staffKey: it.name,
          catKey: ''
        }));
    } else {
      const subCats = (data?.categories || []).filter((c) => c.key !== 'TOTAL');
      totalSharePts = subCats.reduce((s, c) => s + Math.max(0, Number(c.actual) || 0), 0);
      maxCatActual = subCats.reduce((m, c) => Math.max(m, Number(c.actual) || 0), 0);
      rows = subCats
        .map((c) => {
          const a = Math.max(0, Number(c.actual) || 0);
          const sharePct = totalSharePts > 0 ? (a / totalSharePts) * 100 : 0;
          return {
            id: `CAT:${c.key}`,
            fullName: c.name || c.key,
            label: c.name || c.key,
            pct: sharePct,
            actual: a,
            target: totalSharePts,
            qty: Number(c.qty) || 0,
            clickable: false,
            staffKey: '',
            catKey: c.key
          };
        })
        .sort((a, b) => b.actual - a.actual);
    }

    if (!rows.length) {
      container.innerHTML = '<div class="text-xs text-slate-500 text-center py-8">Chưa có dữ liệu hiển thị.</div>';
      return;
    }

    let pulseCls = '';
    let hdTitle = '';
    let hdSub = '';
    let hdPill = '';

    if (isShareMode) {
      const topRow = rows[0];
      const activeCats = rows.filter((r) => r.actual > 0).length;
      const topPct = topRow ? Math.round(topRow.pct * 10) / 10 : 0;
      pulseCls = totalSharePts > 0 ? '' : 'is-warn';
      hdTitle =
        totalSharePts > 0 && topRow
          ? `Nhóm dẫn đầu: ${topRow.label} (${topPct}% • ${fmtNum(topRow.actual)}đ)`
          : 'Chưa phát sinh điểm bán theo nhóm hàng';
      hdSub = `Tổng Store: ${fmtNum(shopItem.actual)} / ${fmtNum(shopItem.target)} điểm Target (${Math.round(shopItem.pct * 10) / 10}%) • ${activeCats}/${rows.length} nhóm có bán`;
      hdPill = `${rows.length} nhóm`;
    } else {
      const okCount = rows.filter((r) => r.pct >= 100).length;
      const midCount = rows.filter((r) => r.pct >= 80 && r.pct < 100).length;
      const lowCount = rows.filter((r) => r.pct < 80).length;
      pulseCls = lowCount === 0 ? '' : okCount + midCount > 0 ? 'is-warn' : 'is-danger';
      hdTitle =
        okCount === rows.length
          ? 'Tất cả nhân viên đều đạt ≥100%'
          : okCount + midCount > 0
          ? `${okCount} đạt chuẩn • ${midCount} cận đích • ${lowCount} cần đẩy`
          : `${lowCount}/${rows.length} nhân viên đang dưới 80%`;
      hdSub = `Tổng Store: ${fmtNum(shopItem.actual)} / ${fmtNum(shopItem.target)} điểm (${Math.round(shopItem.pct * 10) / 10}%)`;
      hdPill = `${rows.length} nhân viên`;
    }

    container.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'u238';
    root.innerHTML = `
      <div class="u238-hd">
        <span class="u238-pu ${pulseCls}" aria-hidden="true"></span>
        <div class="u238-hd-meta">
          <b>${esc(hdTitle)}</b>
          <small>${esc(hdSub)}</small>
        </div>
        <span class="u238-hd-pill">${esc(hdPill)}</span>
      </div>
      <div class="u238-vgrid"></div>
      <div class="u238-hx"><div></div></div>
    `;

    const grid = root.querySelector('.u238-vgrid');
    const hxWrap = root.querySelector('.u238-hx');
    const hxInner = root.querySelector('.u238-hx > div');
    const tt = document.createElement('div');
    tt.className = 'u238-tt';
    tt.setAttribute('role', 'tooltip');
    root.appendChild(tt);

    const rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const SEGMENTS = 20;
    let openRowId = null;
    const colEls = [];

    function renderDetailDrawer(row) {
      if (!row) {
        hxWrap.classList.remove('is-open');
        return;
      }
      const recentList = getRecentSalesForRow(data, row);
      const pctRound = Math.round(row.pct * 10) / 10;

      let summaryLine = '';
      if (isShareMode) {
        const dotColor = row.actual > 0 ? '#10B981' : '#F59E0B';
        summaryLine = `<p><i style="background:${dotColor}"></i><span>Đã bán ${fmtNum(row.actual)} điểm (${fmtNum(row.qty)} SP) • Đóng góp ${pctRound}% tổng điểm Store</span><small>${fmtNum(row.actual)}đ</small></p>`;
      } else {
        const diff = row.actual - row.target;
        const dotColor = row.pct >= 100 ? '#10B981' : row.pct >= 80 ? '#F59E0B' : '#E11D48';
        summaryLine = `<p><i style="background:${dotColor}"></i><span>Thực đạt ${fmtNum(row.actual)} / ${fmtNum(row.target)} điểm</span><small>${diff >= 0 ? `Vượt +${fmtNum(diff)}đ` : `Thiếu ${fmtNum(Math.abs(diff))}đ`}</small></p>`;
      }

      hxInner.innerHTML = `
        <div class="u238-hx-box">
          <div class="u238-hx-head">
            <span>${esc(row.fullName)} (${pctRound}%${isShareMode ? ' tỷ trọng' : ''})</span>
            <button type="button" class="u238-hx-close" aria-label="Đóng chi tiết">Đóng ✕</button>
          </div>
          ${summaryLine}
          ${recentList
            .map(
              (s) =>
                `<p><i style="background:#046A38"></i><span title="${esc(s.product)}">${esc(s.dateShort ? `${s.dateShort} · ` : '')}${esc(s.product)}</span><small>+${fmtNum(s.points)}đ</small></p>`
            )
            .join('')}
        </div>
      `;

      hxInner.querySelector('.u238-hx-close')?.addEventListener('click', () => {
        openRowId = null;
        colEls.forEach((c) => {
          c.col.classList.remove('is-open');
          c.btn.setAttribute('aria-expanded', 'false');
        });
        hxWrap.classList.remove('is-open');
      });
      hxWrap.classList.add('is-open');
    }

    rows.forEach((row, si) => {
      const col = document.createElement('div');
      col.className = 'u238-vcol';
      const pctRound = Math.round(row.pct * 10) / 10;
      const pctCls = isShareMode
        ? row.actual > 0
          ? 'is-ok'
          : 'is-warn'
        : row.pct >= 100
        ? 'is-ok'
        : row.pct >= 80
        ? 'is-warn'
        : 'is-err';
      const barTone = isShareMode
        ? row.actual > 0
          ? ''
          : 'w'
        : row.pct >= 100
        ? ''
        : row.pct >= 80
        ? 'w'
        : 'e';
      const fillRatio = isShareMode
        ? maxCatActual > 0
          ? row.actual / maxCatActual
          : 0
        : Math.min(100, row.pct) / 100;
      const filledCount =
        row.actual > 0
          ? Math.max(1, Math.min(SEGMENTS, Math.round(fillRatio * SEGMENTS)))
          : 0;
      const shortName = shortColLabel(row.label);
      const ptsBottomText = isShareMode ? `${fmtNum(row.actual)}đ` : `${fmtNum(row.actual)}/${fmtNum(row.target)}`;

      col.innerHTML = `
        <span class="u238-vpct ${pctCls}">${pctRound}%</span>
        <div class="u238-vbar" role="img" aria-label="${esc(row.fullName)} ${isShareMode ? `đóng góp ${pctRound}%` : `hoàn thành ${pctRound}%`}"></div>
        <button type="button" class="u238-vbtn" aria-expanded="false" title="${esc(row.fullName)}">
          <span>${esc(shortName)}</span>
        </button>
        <span class="u238-vpts">${ptsBottomText}</span>
      `;

      const bar = col.querySelector('.u238-vbar');
      const btn = col.querySelector('.u238-vbtn');
      const B = [];
      for (let d = 0; d < SEGMENTS; d++) {
        const seg = document.createElement('i');
        const isFilled = d < filledCount;
        if (isFilled) {
          if (barTone) seg.className = barTone;
        } else {
          seg.className = 'off';
        }
        seg.style.transitionDelay = `${(d * 0.02 + si * 0.045).toFixed(3)}s`;
        seg._filled = isFilled;
        seg._stepPct = Math.round(((d + 1) / SEGMENTS) * 100);
        bar.appendChild(seg);
        B.push(seg);
      }

      const showTip = (clientY) => {
        const r = bar.getBoundingClientRect();
        if (!r.height) return;
        // column-reverse: bottom is index 0, top is SEGMENTS - 1
        const fromBottom = r.bottom - clientY;
        const d = Math.max(0, Math.min(SEGMENTS - 1, Math.floor((fromBottom / r.height) * SEGMENTS)));
        const b = B[d];
        B.forEach((o) => o.classList.toggle('is-hl', o !== b));

        const statusTxt = isShareMode
          ? `Bán ${fmtNum(row.actual)}đ (${fmtNum(row.qty)} SP) · Đóng góp ${pctRound}% tổng điểm`
          : b._filled
          ? `Đã đạt mốc ${b._stepPct}% (${fmtNum(row.actual)}/${fmtNum(row.target)}đ)`
          : `Chưa đạt mốc ${b._stepPct}% (còn thiếu ${fmtNum(Math.max(0, row.target - row.actual))}đ)`;

        tt.innerHTML = `<b>${esc(row.fullName)} · ${pctRound}%</b><span>${esc(statusTxt)}</span>`;
        const rr = root.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        const rawLeft = br.left + br.width / 2 - rr.left;
        const clampedLeft = Math.max(96, Math.min(rr.width - 96, rawLeft));
        tt.style.left = `${clampedLeft}px`;
        tt.style.top = `${br.top - rr.top - 8}px`;
        tt.style.transform = 'translate(-50%, -100%)';
        tt.classList.add('is-on');
      };

      bar.addEventListener('pointermove', (e) => showTip(e.clientY));
      bar.addEventListener('pointerover', (e) => showTip(e.clientY));
      bar.addEventListener('pointerleave', () => {
        tt.classList.remove('is-on');
        B.forEach((o) => o.classList.remove('is-hl'));
      });

      const toggleCol = () => {
        const nextOpen = openRowId !== row.id;
        openRowId = nextOpen ? row.id : null;
        colEls.forEach((c) => {
          const isAct = c.id === openRowId;
          c.col.classList.toggle('is-open', isAct);
          c.btn.setAttribute('aria-expanded', String(isAct));
        });
        renderDetailDrawer(nextOpen ? row : null);

        if (row.clickable && row.id && selectedCardId !== row.id) {
          selectedCardId = row.id;
          const period = getPeriodInfo(data || window.AppStore?.state?.data);
          const nextItem = items.find((x) => x.id === selectedCardId);
          if (nextItem) {
            renderGaugeDetail(nextItem, period);
            renderRecentSales(data || window.AppStore?.state?.data, nextItem);
          }
          document.querySelectorAll('[data-tg-card]').forEach((cardEl) => {
            cardEl.classList.toggle('tg-kpi-card-active', cardEl.getAttribute('data-tg-card') === selectedCardId);
          });
        }
      };

      btn.addEventListener('click', toggleCol);
      bar.addEventListener('click', toggleCol);

      colEls.push({ id: row.id, col, btn });
      grid.appendChild(col);
    });

    container.appendChild(root);

    if (rm || !('IntersectionObserver' in window)) {
      root.classList.add('is-in');
    } else {
      const io = new IntersectionObserver((es) => {
        if (es[0].isIntersecting) {
          io.disconnect();
          requestAnimationFrame(() => root.classList.add('is-in'));
        }
      });
      io.observe(root);
    }
  }

  function formatRoleDisplay(role) {
    if (role === 'SHOP') return 'SHOP';
    if (role === 'CHT') return 'Store Leader';
    if (role === 'CX_PROBATION') return 'Thử việc';
    return role || 'CX';
  }

  function renderGaugeDetail(item, period) {
    const gaugeWrap = document.getElementById('tgGaugeSvgWrap');
    const subjectEl = document.getElementById('tgGaugeSubject');
    const periodEl = document.getElementById('tgGaugePeriod');
    const elapsedEl = document.getElementById('tgGaugeElapsed');
    const scoreEl = document.getElementById('tgGaugeScore');
    if (!gaugeWrap) return;

    if (subjectEl) {
      const roleLabel = formatRoleDisplay(item.role);
      const roleBadge = item.role === 'SHOP'
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#e8f5ee] text-[#046A38] border border-[#046A38]/25">STORE</span>'
        : item.role === 'CHT'
          ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">${esc(roleLabel)}</span>`
          : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-700">${esc(roleLabel)}</span>`;
      subjectEl.innerHTML = `<span class="font-extrabold text-[#046A38] dark:text-emerald-200">${esc(item.name)}</span> ${roleBadge}`;
    }
    if (periodEl) {
      periodEl.innerHTML = `Từ <b class="text-[#046A38] dark:text-emerald-200">${esc(period.fromText)}</b> Đến <b class="text-[#046A38] dark:text-emerald-200">${esc(period.toText)}</b>`;
    }
    if (elapsedEl) {
      elapsedEl.textContent = period.daysText;
    }
    if (scoreEl) {
      const diff = item.actual - item.target;
      const diffHtml = diff >= 0
        ? `<span class="text-[#046A38] dark:text-emerald-400 font-bold">(Vượt +${fmtNum(diff)}đ)</span>`
        : `<span class="text-rose-600 dark:text-rose-400 font-bold">(Còn thiếu ${fmtNum(Math.abs(diff))}đ)</span>`;
      scoreEl.innerHTML = `<b class="text-[#046A38] dark:text-white">${fmtNum(item.actual)}</b> / <span class="font-semibold text-[#008B56] dark:text-slate-200">${fmtNum(item.target)} điểm${esc(item.targetNote)}</span> ${diffHtml}`;
    }

    gaugeWrap.innerHTML = buildGaugeSvg(item.pct);
  }

  function parseSaleTimestamp(raw) {
    const s = String(raw || '').trim();
    if (!s) return 0;
    const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (iso) {
      return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] || 0), +(iso[5] || 0), +(iso[6] || 0));
    }
    const vn = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (vn) {
      return Date.UTC(+vn[3], +vn[2] - 1, +vn[1], +(vn[4] || 0), +(vn[5] || 0), +(vn[6] || 0));
    }
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : 0;
  }

  function normStaffKey(v) {
    const clean = String(v || '').replace(/（[^）]*）|\([^)]*\)/g, ' ').trim();
    if (window.RuleEngine?.normStaff) return window.RuleEngine.normStaff(clean);
    return clean
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function formatShortDate(raw) {
    const s = String(raw || '').trim();
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}/${iso[2]}`;
    const vn = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (vn) return `${String(vn[1]).padStart(2, '0')}/${String(vn[2]).padStart(2, '0')}`;
    return '';
  }

  function renderRecentSales(data, activeItem) {
    const listEl = document.getElementById('tgRecentSalesList');
    const scopeEl = document.getElementById('tgRecentSalesScope');
    if (!listEl) return;

    const fromVal = document.getElementById('dashFrom')?.value || '';
    const toVal = document.getElementById('dashTo')?.value || '';
    const staffFilterKey = activeItem && activeItem.id !== 'SHOP' ? normStaffKey(activeItem.name) : '';

    if (scopeEl) {
      scopeEl.textContent = staffFilterKey ? activeItem.name : (activeItem?.name || 'Toàn shop');
    }

    const sales = [];
    let seq = 0;

    const pushIfValid = (r, src) => {
      seq += 1;
      if (!r) return;
      const qty = Number(r.qty);
      if (!Number.isFinite(qty) || qty <= 0) return;
      const product = String(r.product || r.model || '').trim();
      if (!product || /túi giấy|tui giay/i.test(product)) return;
      if (src === 'CENTER' && window.RuleEngine?.isCenterSales && !window.RuleEngine.isCenterSales(r)) {
        return;
      }
      const isoDate = String(r.date || r.time || '').slice(0, 10);
      if (fromVal && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && isoDate < fromVal) return;
      if (toVal && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && isoDate > toVal) return;

      const rawStaff = src === 'CENTER'
        ? (r.kpi_staff_1 || r.kpi_staff || r.creator || '')
        : (r.creator || r.kpi_staff || '');
      const staff = String(rawStaff).replace(/（[^）]*）|\([^)]*\)/g, '').trim() || 'Chưa rõ';
      if (staffFilterKey && normStaffKey(staff) !== staffFilterKey) return;

      const pts = Number(r.points) || 0;
      if (pts <= 0) return;
      const timeStr = r.time || r.date || '';
      sales.push({
        product,
        staff,
        points: pts,
        qty,
        dateShort: formatShortDate(timeStr),
        ts: parseSaleTimestamp(timeStr),
        seq
      });
    };

    (data?.centerRecords || []).forEach((r) => pushIfValid(r, 'CENTER'));
    (data?.gcsmRecords || []).forEach((r) => pushIfValid(r, 'GCSM'));

    sales.sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : b.seq - a.seq));
    const top10 = sales.slice(0, 10);

    if (!top10.length) {
      listEl.innerHTML = '<div class="py-8 text-center text-xs font-normal text-slate-500">Chưa có giao dịch bán hàng trong khoảng lọc.</div>';
      return;
    }

    listEl.innerHTML = top10
      .map((s, idx) => {
        const ptsBadge = s.points > 0
          ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-normal bg-[#e8f5ee] text-slate-900 border border-[#046A38]/25 tabular-nums shrink-0">+${fmtNum(s.points)} đ</span>`
          : `<span class="px-2 py-0.5 rounded-full text-[11px] font-normal bg-slate-100 text-slate-700 tabular-nums shrink-0">0 đ</span>`;
        const qtyTag = s.qty > 1 ? `<span class="text-[11px] font-normal text-slate-700 ml-1">×${fmtNum(s.qty)}</span>` : '';
        return `
          <div class="py-1.5 flex items-center justify-between gap-2.5">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-4 h-4 rounded-full bg-slate-100 text-slate-700 text-[10px] font-normal inline-flex items-center justify-center shrink-0">${idx + 1}</span>
              <div class="min-w-0">
                <div class="text-[12.5px] font-normal text-slate-900 dark:text-slate-100 truncate" title="${esc(s.product)}">${esc(s.product)}${qtyTag}</div>
                <div class="text-[11px] font-normal text-slate-600 dark:text-slate-400 truncate">${esc(s.staff)}${s.dateShort ? ` • ${esc(s.dateShort)}` : ''}</div>
              </div>
            </div>
            ${ptsBadge}
          </div>
        `;
      })
      .join('');
  }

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
    const k = normStaffKey(name).replace(/\s+/g, ' ').trim();
    const hit = CX_AVATARS.find((p) => k.includes(p.match) || p.match.includes(k));
    return hit ? `${hit.avatar}?v=20270101-8` : '';
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'CX';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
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

    track.className = 'flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory';
    track.innerHTML = items
      .map((it, idx) => {
        const active = it.id === selectedCardId;
        const st = statusTierColor(it.pct);
        const pctRound = Math.round(it.pct * 10) / 10;
        const pctText = `${pctRound}%`;
        const ringColor = it.pct >= 100 ? '#10B981' : it.pct >= 80 ? '#F59E0B' : '#E11D48';
        const pctBadgeCls = it.pct >= 100 ? 'is-pct-ok' : it.pct >= 80 ? 'is-pct-warn' : 'is-pct-low';
        const avatarUrl = it.role === 'SHOP' ? '' : findCxAvatar(it.name);

        let avatarHtml = '';
        if (it.role === 'SHOP') {
          avatarHtml = `
            <div class="w-12 h-12 rounded-full flex items-center justify-center shrink-0 shadow-sm p-1.5" style="background:linear-gradient(135deg,#024B27,#008B56);box-shadow:0 0 0 2.5px ${ringColor}">
              <img src="assets/brand-logo.png?v=20261211-1" alt="Store" class="w-full h-full object-contain rounded-full bg-white p-0.5" />
            </div>
          `;
        } else if (avatarUrl) {
          avatarHtml = `
            <div class="w-12 h-12 rounded-full overflow-hidden shrink-0 shadow-sm bg-slate-100 dark:bg-slate-800" style="box-shadow:0 0 0 2.5px ${ringColor}">
              <img src="${avatarUrl}" alt="${esc(it.name)}" class="w-full h-full object-cover object-top" loading="lazy" />
            </div>
          `;
        } else {
          avatarHtml = `
            <div class="w-12 h-12 rounded-full flex items-center justify-center shrink-0 text-white font-extrabold text-sm shadow-sm" style="background:linear-gradient(135deg,#046A38,#008B56);box-shadow:0 0 0 2.5px ${ringColor}">
              ${esc(getInitials(it.name))}
            </div>
          `;
        }

        const radioGroupName = `u443_card_${idx}`;
        const targetTitle = it.role === 'SHOP' ? 'Target cửa hàng' : 'Target cá nhân';
        const targetVal = `${fmtNum(it.actual)} / ${fmtNum(it.target)}đ${it.targetNote ? it.targetNote : ''}`;
        const commTitle = it.role === 'SHOP' ? 'Tổng hoa hồng' : 'Hoa hồng';
        const commVal = `${Math.round(Number(it.commission) || 0).toLocaleString('vi-VN')} ₫`;

        return `
          <div role="button" tabindex="0" data-tg-card="${esc(it.id)}"
            style="flex:0 0 264px;"
            class="tg-kpi-card text-left transition-all duration-200 flex flex-col p-3.5 ${active ? 'tg-kpi-card-active' : ''}">
            <div class="flex items-center gap-3 mb-3">
              ${avatarHtml}
              <div class="min-w-0 flex-1">
                <div class="font-extrabold text-[#046A38] dark:text-emerald-200 text-sm truncate leading-tight" title="${esc(it.name)}">${esc(it.name)}</div>
                <div class="text-[11px] font-semibold text-[#008B56] dark:text-emerald-400/90 mt-0.5 truncate">${esc(it.subtitle)}</div>
              </div>
            </div>

            <div class="u443">
              <div class="u443-ls" role="radiogroup" aria-label="Thông số ${esc(it.name)}">
                <i class="u443-ring" aria-hidden="true"></i>
                <label class="u443-c is-sel">
                  <input type="radio" name="${radioGroupName}" value="target" checked />
                  <span class="u443-mk is-target" aria-hidden="true">KPI</span>
                  <span class="u443-txt">
                    <span class="u443-lbl">${targetTitle}</span>
                    <span class="u443-val" title="${esc(targetVal)}">${esc(targetVal)}</span>
                  </span>
                  <span class="u443-rd" aria-hidden="true"></span>
                </label>
                <label class="u443-c">
                  <input type="radio" name="${radioGroupName}" value="pct" />
                  <span class="u443-mk ${pctBadgeCls}" aria-hidden="true">%</span>
                  <span class="u443-txt">
                    <span class="u443-lbl">Mức độ hoàn thành</span>
                    <span class="u443-val ${st.text}">${pctText}</span>
                  </span>
                  <span class="u443-rd" aria-hidden="true"></span>
                </label>${
                  it.role === 'SHOP'
                    ? ''
                    : `
                <label class="u443-c">
                  <input type="radio" name="${radioGroupName}" value="comm" />
                  <span class="u443-mk is-comm" aria-hidden="true">₫</span>
                  <span class="u443-txt">
                    <span class="u443-lbl">Hoa hồng</span>
                    <span class="u443-val is-comm">${commVal}</span>
                  </span>
                  <span class="u443-rd" aria-hidden="true"></span>
                </label>`
                }
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const selectCard = (cardId) => {
      if (!cardId || selectedCardId === cardId) return;
      selectedCardId = cardId;
      track.querySelectorAll('[data-tg-card]').forEach((el) => {
        el.classList.toggle('tg-kpi-card-active', el.getAttribute('data-tg-card') === selectedCardId);
      });
      const nextItem = items.find((it) => it.id === selectedCardId) || items[0];
      if (nextItem) {
        renderGaugeDetail(nextItem, period);
        renderRecentSales(data || window.AppStore?.state?.data, nextItem);
      }
    };

    track.querySelectorAll('[data-tg-card]').forEach((cardEl) => {
      const cardId = cardEl.getAttribute('data-tg-card') || 'SHOP';
      cardEl.addEventListener('click', () => selectCard(cardId));
      cardEl.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === cardEl) {
          e.preventDefault();
          selectCard(cardId);
        }
      });

      const u443Root = cardEl.querySelector('.u443');
      const ringEl = u443Root?.querySelector('.u443-ring');
      const rowEls = Array.from(u443Root?.querySelectorAll('.u443-c') || []);
      const radioEls = Array.from(u443Root?.querySelectorAll('.u443-c input') || []);

      const syncRing = () => {
        radioEls.forEach((r, i) => {
          const isChecked = r.checked;
          rowEls[i].classList.toggle('is-sel', isChecked);
          if (isChecked && ringEl) {
            ringEl.style.setProperty('--y', `${rowEls[i].offsetTop}px`);
            ringEl.style.setProperty('--h', `${rowEls[i].offsetHeight}px`);
          }
        });
      };

      radioEls.forEach((r) => {
        r.addEventListener('change', () => {
          syncRing();
          selectCard(cardId);
        });
      });

      requestAnimationFrame(syncRing);
    });

    renderTierPills(data || window.AppStore?.state?.data, items);

    const activeItem = items.find((it) => it.id === selectedCardId) || items[0];
    if (activeItem) renderGaugeDetail(activeItem, period);
    renderRecentSales(data || window.AppStore?.state?.data, activeItem);

    document.querySelectorAll('[data-tg-tier-mode]').forEach((btn) => {
      const isAct = btn.getAttribute('data-tg-tier-mode') === tierMode;
      btn.className = isAct
        ? 'px-2.5 py-1 rounded-md text-xs font-bold bg-white dark:bg-slate-700 text-[#046A38] dark:text-emerald-300 shadow-sm transition'
        : 'px-2.5 py-1 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 transition';
    });

    bindEventsOnce();
    if (window.lucide) window.lucide.createIcons();
  }

  function bindEventsOnce() {
    if (eventsBound) return;
    eventsBound = true;

    const track = document.getElementById('targetCarouselTrack');

    document.getElementById('tgScrollPrev')?.addEventListener('click', () => {
      track?.scrollBy({ left: -276, behavior: 'smooth' });
    });
    document.getElementById('tgScrollNext')?.addEventListener('click', () => {
      track?.scrollBy({ left: 276, behavior: 'smooth' });
    });

    document.querySelectorAll('[data-tg-tier-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tierMode = btn.getAttribute('data-tg-tier-mode') === 'staff' ? 'staff' : 'category';
        if (typeof window.renderTargetGaugeSection === 'function') {
          window.renderTargetGaugeSection();
        }
      });
    });

    document.getElementById('tgTierPills')?.addEventListener('click', (e) => {
      const col = e.target.closest('[data-tg-col-card]');
      if (!col) return;
      selectedCardId = col.getAttribute('data-tg-col-card') || 'SHOP';
      if (typeof window.renderTargetGaugeSection === 'function') {
        window.renderTargetGaugeSection();
      }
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
