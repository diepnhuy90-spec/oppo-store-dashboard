/* Lucian UX/UI Prompt #047 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#047 */
/* Period segmented control driven by live OPPO Staff Commission Ledger */
(function () {
  const POINTS_COUNT = 14;
  let curIdx = 2; // Default: Tháng (Month)
  let shown = { v: 0, p: 0, pts: Array(POINTS_COUNT).fill(0.15) };
  let raf = 0;
  let currentData = [];
  let mounted = false;

  let rootEl = null;
  let segEl = null;
  let knobEl = null;
  let optEls = [];
  let numEl = null;
  let labEl = null;
  let subEl = null;
  let chgEl = null;
  let pctEl = null;
  let areaEl = null;
  let lineEl = null;
  let dotEl = null;
  let haloEl = null;

  const fmtVnd = (v) => `${Math.round(Number(v) || 0).toLocaleString('vi-VN')} ₫`;
  const fmtCompact = (v) => {
    const n = Math.round(Number(v) || 0);
    if (n <= 0) return '—';
    if (n >= 1000000) {
      const m = n / 1000000;
      return `${m >= 10 ? m.toFixed(1) : m.toFixed(2).replace(/\.?0+$/, '')}tr`;
    }
    return `${Math.round(n / 1000)}K`;
  };
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shortStaff = (name) => {
    const parts = String(name || '').trim().split(/\s+/);
    return parts.length >= 2 ? parts.slice(-2).join(' ') : name;
  };

  function entryCommissionForScope(e, staffKey) {
    if (!e || !e.eligible) return 0;
    if (!staffKey) return Number(e.totalCommission) || 0;
    let sum = 0;
    if (e.primaryKey === staffKey) sum += Number(e.primaryCommission) || 0;
    if (e.coTechKey === staffKey) sum += Number(e.techCommission ?? e.coTechCommission) || 0;
    return sum;
  }

  function entryPointsForScope(e, staffKey) {
    if (!e || !e.eligible) return 0;
    if (!staffKey) return Number(e.points) || 0;
    let sum = 0;
    if (e.primaryKey === staffKey) sum += Number(e.points) || 0;
    else if (e.coTechKey === staffKey) sum += Number(e.points) || 0;
    return sum;
  }

  function normalizeSeries(values) {
    if (!values.length) return Array(POINTS_COUNT).fill(0.12);
    // Resample to POINTS_COUNT evenly spaced points
    const resampled = [];
    for (let i = 0; i < POINTS_COUNT; i += 1) {
      const pos = values.length === 1 ? 0 : (i * (values.length - 1)) / (POINTS_COUNT - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(values.length - 1, Math.ceil(pos));
      const frac = pos - lo;
      resampled.push(values[lo] + (values[hi] - values[lo]) * frac);
    }
    const maxV = Math.max(...resampled, 1);
    const minV = Math.min(...resampled, 0);
    const span = maxV - minV || maxV || 1;
    return resampled.map((val) => 0.14 + ((val - minV) / span) * 0.78);
  }

  function buildPeriodData(ledger, staffKey) {
    const rawEntries = ledger?.allEntries || ledger?.filteredEntries || ledger?.windowEntries || ledger?.entries || [];
    const entries = rawEntries.filter((e) => e && e.eligible && entryCommissionForScope(e, staffKey) > 0);
    const staffObj = staffKey && ledger?.staffMap ? ledger.staffMap.get(staffKey) : null;
    const scopeName = staffObj ? staffObj.name : 'Toàn cửa hàng';

    const dated = entries
      .map((e) => ({
        date: String(e.date || e.time || '').slice(0, 10),
        comm: entryCommissionForScope(e, staffKey),
        pts: entryPointsForScope(e, staffKey)
      }))
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date))
      .sort((a, b) => a.date.localeCompare(b.date));

    const latestDate = dated.length ? dated[dated.length - 1].date : new Date().toISOString().slice(0, 10);
    const latestMs = Date.parse(`${latestDate}T00:00:00Z`) || Date.now();
    const latestMonth = latestDate.slice(0, 7);
    const dayAgoIso = (days) => new Date(latestMs - days * 86400000).toISOString().slice(0, 10);

    const sumRange = (fromIso, toIso) => {
      const filtered = dated.filter((x) => (!fromIso || x.date >= fromIso) && (!toIso || x.date <= toIso));
      const totalComm = filtered.reduce((s, x) => s + x.comm, 0);
      const totalPts = filtered.reduce((s, x) => s + x.pts, 0);
      return { filtered, totalComm, totalPts };
    };

    const dailyCurve = (list, cumulative = false) => {
      if (!list.length) return Array(POINTS_COUNT).fill(0.12);
      const byDay = new Map();
      list.forEach((x) => byDay.set(x.date, (byDay.get(x.date) || 0) + x.comm));
      const sortedVals = Array.from(byDay.keys()).sort().map((d) => byDay.get(d));
      if (cumulative) {
        let acc = 0;
        const cumVals = sortedVals.map((v) => {
          acc += v;
          return acc;
        });
        return normalizeSeries(cumVals);
      }
      return normalizeSeries(sortedVals);
    };

    // 0: Ngày (latest active day vs previous active day)
    const dayNow = sumRange(latestDate, latestDate);
    const prevDates = [...new Set(dated.map((x) => x.date).filter((d) => d < latestDate))].sort();
    const prevDate = prevDates.length ? prevDates[prevDates.length - 1] : '';
    const dayPrev = prevDate ? sumRange(prevDate, prevDate) : { totalComm: 0 };
    const dayDelta = dayPrev.totalComm > 0 ? ((dayNow.totalComm - dayPrev.totalComm) / dayPrev.totalComm) * 100 : (dayNow.totalComm > 0 ? 100 : 0);
    const dayOrderCurve = dayNow.filtered.length
      ? normalizeSeries(dayNow.filtered.reduce((arr, x) => { arr.push((arr[arr.length - 1] || 0) + x.comm); return arr; }, []))
      : Array(POINTS_COUNT).fill(0.12);

    // 1: 7 ngày (last 7 days vs prior 7 days)
    const w7From = dayAgoIso(6);
    const w7PrevFrom = dayAgoIso(13);
    const w7PrevTo = dayAgoIso(7);
    const wkNow = sumRange(w7From, latestDate);
    const wkPrev = sumRange(w7PrevFrom, w7PrevTo);
    const wkDelta = wkPrev.totalComm > 0 ? ((wkNow.totalComm - wkPrev.totalComm) / wkPrev.totalComm) * 100 : (wkNow.totalComm > 0 ? 100 : 0);

    // 2: Tháng (current month cumulative)
    const mFrom = `${latestMonth}-01`;
    const moNow = sumRange(mFrom, latestDate);
    const moAvgDaily = moNow.filtered.length ? moNow.totalComm / Math.max(1, new Set(moNow.filtered.map((x) => x.date)).size) : 0;
    const wkAvgDaily = wkNow.totalComm / 7;
    const moDelta = moAvgDaily > 0 ? ((wkAvgDaily - moAvgDaily) / moAvgDaily) * 100 : (moNow.totalComm > 0 ? 100 : 0);

    // 3: Tất cả (all entries cumulative)
    const allNow = sumRange('', '');
    const allPct30 = allNow.totalPts > 0 ? (allNow.totalComm / (allNow.totalPts * 30000) - 1) * 100 : 0;

    const fmtVnDate = (iso) => {
      const [y, m, d] = iso.split('-');
      return `${d}/${m}/${y}`;
    };

    return [
      {
        l: `Hoa hồng ngày gần nhất (${fmtVnDate(latestDate)}) • ${scopeName}`,
        v: dayNow.totalComm,
        p: Math.max(-99.9, Math.min(999, dayDelta)),
        sub: `${dayNow.totalPts} điểm tính HH • ${dayNow.filtered.length} đơn`,
        pts: dayOrderCurve
      },
      {
        l: `Hoa hồng 7 ngày gần nhất (${fmtVnDate(w7From)} – ${fmtVnDate(latestDate)}) • ${scopeName}`,
        v: wkNow.totalComm,
        p: Math.max(-99.9, Math.min(999, wkDelta)),
        sub: `${wkNow.totalPts} điểm tính HH • ${wkNow.filtered.length} đơn`,
        pts: dailyCurve(wkNow.filtered, false)
      },
      {
        l: `Hoa hồng tháng ${latestMonth.slice(5)}/${latestMonth.slice(0, 4)} (lũy kế) • ${scopeName}`,
        v: moNow.totalComm,
        p: Math.max(-99.9, Math.min(999, moDelta)),
        sub: `${moNow.totalPts} điểm tính HH • ${moNow.filtered.length} đơn`,
        pts: dailyCurve(moNow.filtered, true)
      },
      {
        l: `Tổng hoa hồng toàn bộ dữ liệu • ${scopeName}`,
        v: allNow.totalComm,
        p: Math.max(-99.9, Math.min(999, allPct30)),
        sub: `${allNow.totalPts} điểm tính HH • ${allNow.filtered.length} đơn`,
        pts: dailyCurve(allNow.filtered, true)
      }
    ];
  }

  function xy(pts) {
    return pts.map((v, i) => [
      (i * 600) / (pts.length - 1),
      118 - Math.max(0.06, Math.min(0.96, v)) * 96
    ]);
  }

  function buildPath(p) {
    let d = `M${p[0][0]},${p[0][1]}`;
    for (let i = 0; i < p.length - 1; i += 1) {
      const a = p[i - 1] || p[i];
      const b = p[i];
      const c = p[i + 1];
      const e = p[i + 2] || c;
      d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)},${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)},${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`;
    }
    return d;
  }

  function paint() {
    if (!lineEl || !areaEl) return;
    const p = xy(shown.pts);
    const d = buildPath(p);
    const last = p[p.length - 1];
    lineEl.setAttribute('d', d);
    areaEl.setAttribute('d', `${d}L600,128L0,128Z`);
    dotEl.setAttribute('cx', last[0]);
    dotEl.setAttribute('cy', last[1]);
    haloEl.setAttribute('cx', last[0]);
    haloEl.setAttribute('cy', last[1]);
    numEl.textContent = fmtVnd(shown.v);
    pctEl.textContent = `${Math.abs(shown.p).toFixed(1)}%`;
  }

  function tween(to) {
    cancelAnimationFrame(raf);
    const rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (rm) {
      shown = { v: to.v, p: to.p, pts: to.pts.slice() };
      paint();
      return;
    }
    const from = { v: shown.v, p: shown.p, pts: shown.pts.slice() };
    let t0 = 0;
    const dur = 750;
    function step(now) {
      if (!rootEl || !rootEl.isConnected) return;
      if (!t0) t0 = now;
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 4);
      shown.v = from.v + (to.v - from.v) * e;
      shown.p = from.p + (to.p - from.p) * e;
      shown.pts = from.pts.map((val, i) => val + (to.pts[i] - val) * e);
      paint();
      if (k < 1) raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
  }

  function placeKnob(dir) {
    const o = optEls[curIdx];
    if (!o || !segEl || !knobEl) return;
    segEl.classList.toggle('go-r', dir > 0);
    segEl.classList.toggle('go-l', dir < 0);
    knobEl.style.setProperty('--l', `${o.offsetLeft}px`);
    knobEl.style.setProperty('--r', `${Math.max(4, segEl.clientWidth - o.offsetLeft - o.offsetWidth)}px`);
  }

  function select(i, focus, force) {
    if (!currentData.length) return;
    if (i === curIdx && !force) return;
    const dir = force ? 0 : i > curIdx ? 1 : -1;
    curIdx = i;
    optEls.forEach((o, k) => {
      o.setAttribute('aria-checked', String(k === i));
      o.tabIndex = k === i ? 0 : -1;
    });
    if (focus) optEls[i].focus();
    placeKnob(dir);
    const d = currentData[i];
    labEl.textContent = d.l;
    subEl.textContent = d.sub;
    chgEl.classList.toggle('down', d.p < 0);
    chgEl.setAttribute('aria-label', `${d.p < 0 ? 'Giảm ' : 'Tăng '}${Math.abs(d.p).toFixed(1)}% so với kỳ trước`);
    tween(d);
  }

  function ensureMounted(host) {
    if (mounted && rootEl && host.contains(rootEl)) return;
    const gid = `u047-f-${Math.random().toString(36).slice(2, 7)}`;
    host.innerHTML = `
      <div class="u047-split">
        <div class="u047">
          <div class="u047-top">
            <div class="u047-seg" role="radiogroup" aria-label="Chu kỳ xem hoa hồng">
              <span class="u047-knob" aria-hidden="true"></span>
              <button class="u047-opt" type="button" role="radio" aria-checked="false">Ngày</button>
              <button class="u047-opt" type="button" role="radio" aria-checked="false">7 ngày</button>
              <button class="u047-opt" type="button" role="radio" aria-checked="true">Tháng</button>
              <button class="u047-opt" type="button" role="radio" aria-checked="false">Tất cả</button>
            </div>
            <span class="u047-sub"></span>
          </div>
          <div class="u047-meta">
            <div>
              <div class="u047-lab">Hoa hồng tháng (lũy kế)</div>
              <div class="u047-row" aria-live="polite">
                <span class="u047-num">0 ₫</span>
                <span class="u047-chg">
                  <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 7.5L6 4l3.5 3.5"/></svg>
                  <span>0.0%</span>
                </span>
              </div>
            </div>
          </div>
          <div class="u047-chart" aria-hidden="true">
            <svg viewBox="0 0 600 128" preserveAspectRatio="none">
              <defs>
                <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" style="stop-color:var(--ux-accent);stop-opacity:.28"/>
                  <stop offset="1" style="stop-color:var(--ux-accent);stop-opacity:0"/>
                </linearGradient>
              </defs>
              <g class="u047-grid">
                <line x1="0" x2="600" y1="34" y2="34"/>
                <line x1="0" x2="600" y1="74" y2="74"/>
              </g>
              <path class="u047-area" fill="url(#${gid})"/>
              <path class="u047-line"/>
              <circle class="u047-halo" r="9"/>
              <circle class="u047-dot" r="5"/>
            </svg>
          </div>
        </div>
        <div class="u047-hm" id="u047WeeklyHeatmap"></div>
      </div>
    `;

    rootEl = host.querySelector('.u047');
    segEl = rootEl.querySelector('.u047-seg');
    knobEl = rootEl.querySelector('.u047-knob');
    optEls = Array.from(rootEl.querySelectorAll('.u047-opt'));
    numEl = rootEl.querySelector('.u047-num');
    labEl = rootEl.querySelector('.u047-lab');
    subEl = rootEl.querySelector('.u047-sub');
    chgEl = rootEl.querySelector('.u047-chg');
    pctEl = chgEl.querySelector('span');
    areaEl = rootEl.querySelector('.u047-area');
    lineEl = rootEl.querySelector('.u047-line');
    dotEl = rootEl.querySelector('.u047-dot');
    haloEl = rootEl.querySelector('.u047-halo');

    optEls.forEach((o, i) => {
      o.addEventListener('click', () => select(i, false, false));
      o.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (d) {
          e.preventDefault();
          select((i + d + 4) % 4, true, false);
        }
      });
    });

    window.addEventListener('resize', () => placeKnob(0), { passive: true });
    mounted = true;
  }

  function renderWeeklyHeatmap(ledger, selectedStaffKey) {
    const box = document.getElementById('u047WeeklyHeatmap');
    if (!box || !ledger) return;

    const rawEntries = (ledger.allEntries || ledger.filteredEntries || ledger.windowEntries || []).filter(
      (e) => e && e.eligible && (Number(e.totalCommission) || 0) > 0
    );
    const activeMonth =
      ledger.month ||
      (rawEntries.length ? String(rawEntries[rawEntries.length - 1].date || '').slice(0, 7) : new Date().toISOString().slice(0, 7));

    const staffList = (ledger.staffList || []).filter((s) => (s.totalCommission || 0) > 0 || (s.pointsOwned || 0) > 0);
    const weekRanges = ['1–7', '8–14', '15–21', '22–28', '29–31'];
    const weekOfDay = (day) => Math.min(4, Math.floor((Math.max(1, day) - 1) / 7));

    const matrix = staffList.map((st) => {
      const weeks = [0, 1, 2, 3, 4].map(() => ({ comm: 0, pts: 0, orders: 0 }));
      rawEntries.forEach((e) => {
        const dStr = String(e.date || e.time || '').slice(0, 10);
        if (activeMonth && !dStr.startsWith(activeMonth)) return;
        const c = entryCommissionForScope(e, st.key);
        if (c <= 0) return;
        const dayNum = parseInt(dStr.slice(8, 10), 10) || 1;
        const wi = weekOfDay(dayNum);
        weeks[wi].comm += c;
        weeks[wi].pts += entryPointsForScope(e, st.key);
        weeks[wi].orders += 1;
      });
      return { staff: st, weeks };
    });

    const maxCell = Math.max(1, ...matrix.flatMap((r) => r.weeks.map((w) => w.comm)));
    const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark';

    const tileStyle = (val) => {
      if (val <= 0) return '';
      const ratio = Math.max(0.22, Math.min(1, val / maxCell));
      if (isDark) {
        const alpha = (0.24 + ratio * 0.56).toFixed(2);
        return `background: rgba(16, 185, 129, ${alpha}); color: #ecfdf5;`;
      }
      const alpha = (0.22 + ratio * 0.72).toFixed(2);
      const textCol = ratio > 0.45 ? '#ffffff' : '#024B27';
      return `background: rgba(4, 106, 56, ${alpha}); color: ${textCol};`;
    };

    const gridRows = matrix
      .map((row) => {
        const isSel = selectedStaffKey === row.staff.key;
        const cells = row.weeks
          .map((w, wi) => {
            if (w.comm <= 0) {
              return `<div class="u047-hm-cell is-empty" aria-label="${esc(row.staff.name)} Tuần ${wi + 1}: 0 đồng">—</div>`;
            }
            return `<button type="button" class="u047-hm-cell" style="${tileStyle(w.comm)}" data-hm-staff="${esc(row.staff.key)}" data-hm-name="${esc(row.staff.name)}" data-hm-week="Tuần ${wi + 1} (${weekRanges[wi]}/${activeMonth.slice(5)})" data-hm-comm="${w.comm}" data-hm-pts="${w.pts}" data-hm-orders="${w.orders}">${fmtCompact(w.comm)}</button>`;
          })
          .join('');
        return `
          <button type="button" class="u047-hm-row-label ${isSel ? 'underline' : ''}" data-hm-select="${esc(row.staff.key)}" title="${esc(row.staff.name)}">${esc(shortStaff(row.staff.name))}</button>
          ${cells}
        `;
      })
      .join('');

    box.innerHTML = `
      <div>
        <div class="u047-hm-head">
          <span class="u047-hm-title">Phân Bổ Hoa Hồng Theo Tuần</span>
          <span class="u047-hm-sub">Tháng ${esc(activeMonth.slice(5))}/${esc(activeMonth.slice(0, 4))}</span>
        </div>
        <div class="u047-hm-grid">
          <div class="u047-hm-col" style="text-align:left">Nhân sự</div>
          <div class="u047-hm-col">W1</div>
          <div class="u047-hm-col">W2</div>
          <div class="u047-hm-col">W3</div>
          <div class="u047-hm-col">W4</div>
          <div class="u047-hm-col">W5</div>
          ${gridRows || '<div style="grid-column:1/-1;text-align:center;padding:18px 0;font-size:11px;opacity:.7">Chưa có dữ liệu hoa hồng theo tuần.</div>'}
        </div>
      </div>
      <div class="u047-hm-foot">Hoa hồng thực nhận theo từng tuần (W1: 1–7 • W2: 8–14 • W3: 15–21 • W4: 22–28 • W5: 29–31)</div>
      <div class="u047-hm-tip" role="tooltip"></div>
    `;

    const tip = box.querySelector('.u047-hm-tip');
    box.querySelectorAll('.u047-hm-cell[data-hm-comm]').forEach((cell) => {
      const show = () => {
        const br = box.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        tip.innerHTML = `<b>${esc(cell.dataset.hmName)} • ${esc(cell.dataset.hmWeek)}</b><span>${fmtVnd(cell.dataset.hmComm)} (${esc(cell.dataset.hmPts)}đ • ${esc(cell.dataset.hmOrders)} đơn)</span>`;
        const left = Math.max(96, Math.min(br.width - 96, cr.left + cr.width / 2 - br.left));
        tip.style.left = `${left}px`;
        tip.style.top = `${cr.top - br.top - 8}px`;
        tip.style.transform = 'translate(-50%, -100%)';
        tip.classList.add('is-on');
      };
      cell.addEventListener('pointerenter', show);
      cell.addEventListener('focus', show);
      cell.addEventListener('pointerleave', () => tip.classList.remove('is-on'));
      cell.addEventListener('blur', () => tip.classList.remove('is-on'));
      cell.addEventListener('click', () => {
        const key = cell.dataset.hmStaff;
        const btn = document.querySelector(`#mgStaffBody [data-commission-staff="${key}"]`);
        if (btn) btn.click();
      });
    });

    box.querySelectorAll('[data-hm-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.hmSelect;
        const rowBtn = document.querySelector(`#mgStaffBody [data-commission-staff="${key}"]`);
        if (rowBtn) rowBtn.click();
      });
    });
  }

  function render(ledger, selectedStaffKey) {
    const host = document.getElementById('u047CommissionHost');
    if (!host || !ledger) return;
    ensureMounted(host);
    currentData = buildPeriodData(ledger, selectedStaffKey || '');
    renderWeeklyHeatmap(ledger, selectedStaffKey || '');
    requestAnimationFrame(() => {
      select(curIdx, false, true);
    });
  }

  window.U047CommissionPeriod = { render };
})();
