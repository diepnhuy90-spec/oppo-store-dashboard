/* Lucian UX/UI Prompt #400 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#400 */
(function () {
  function isPhoneCategory(type, model) {
    const t = String(type || '').toUpperCase();
    if (t.includes('PHONE') || t.includes('ĐIỆN THOẠI')) return true;
    const m = String(model || '').toUpperCase();
    return /^(FIND|RENO|OPPO\s*A\d|A\d[A-Z\s])/.test(m);
  }

  function isIotCategory(type, model) {
    const t = String(type || '').toUpperCase();
    if (
      t.includes('IOT') ||
      t.includes('TAI NGHE') ||
      t.includes('PAD') ||
      t.includes('WATCH') ||
      t.includes('SẠC DỰ PHÒNG') ||
      t.includes('EARPHONE') ||
      t.includes('TABLET') ||
      t.includes('WEARABLE')
    ) {
      return true;
    }
    const m = String(model || '').toUpperCase();
    return /(ENCO|BUDS|PAD|WATCH|BUBBLE|SDP|SẠC DỰ PHÒNG)/.test(m);
  }

  function extractDayOfMonth(rec) {
    const raw = String(rec?.date || rec?.time || '').trim();
    const m = raw.match(/^\d{4}-\d{2}-(\d{2})/);
    if (m) return Number(m[1]);
    const m2 = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (m2) return Number(m2[1]);
    return 0;
  }

  function fmtMetric(k, v) {
    const n = Number(v) || 0;
    if (k === 0) {
      if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'tr';
      if (n >= 1e3) return Math.round(n / 1e3) + 'k';
      return Math.round(n) + 'đ';
    }
    if (k === 1) return Math.round(n) + ' máy';
    if (k === 2) return Math.round(n) + ' SP';
    return (Number.isInteger(n) ? n : n.toFixed(1)) + ' đ';
  }

  function buildDailySeries(payload) {
    const curRows = [...(payload.curCenter || []), ...(payload.curGcsm || [])];
    const prevRows = [...(payload.prevCenter || []), ...(payload.prevGcsm || [])];

    let maxDay = 1;
    curRows.forEach((r) => {
      const d = extractDayOfMonth(r);
      if (d > maxDay) maxDay = d;
    });
    prevRows.forEach((r) => {
      const d = extractDayOfMonth(r);
      if (d > maxDay && payload.mode === 'fullMonth') maxDay = d;
    });
    const N = Math.max(7, Math.min(31, maxDay));

    const mkEmpty = () => [
      new Array(N).fill(0), // 0: Doanh thu
      new Array(N).fill(0), // 1: SL Phone
      new Array(N).fill(0), // 2: SL IoT
      new Array(N).fill(0)  // 3: Điểm KPI
    ];

    const CUR = mkEmpty();
    const PRV = mkEmpty();

    const fill = (rows, src, target) => {
      rows.forEach((r) => {
        const d = extractDayOfMonth(r);
        if (d < 1 || d > N) return;
        const idx = d - 1;
        const qty = Number(r.qty) || 0;
        const rev = src === 'CENTER' ? payload.getCenterRev(r) : payload.getGcsmRev(r);
        const pts = Number(r.points) || 0;
        const type = r.type || r.category || '';
        const model = r.model || r.product || '';

        target[0][idx] += rev;
        if (isPhoneCategory(type, model)) target[1][idx] += qty;
        else if (isIotCategory(type, model)) target[2][idx] += qty;
        target[3][idx] += pts;
      });
    };

    fill(payload.curCenter || [], 'CENTER', CUR);
    fill(payload.curGcsm || [], 'GCSM', CUR);
    fill(payload.prevCenter || [], 'CENTER', PRV);
    fill(payload.prevGcsm || [], 'GCSM', PRV);

    return { N, CUR, PRV };
  }

  let savedCmp = true;

  function render(hostId, payload) {
    const host = document.getElementById(hostId);
    if (!host) return;

    const { N, CUR, PRV } = buildDailySeries(payload);
    const hasPrev = (payload.prevCenter?.length || 0) + (payload.prevGcsm?.length || 0) > 0;
    let cmp = hasPrev ? savedCmp : false;
    let hov = -1;

    const totRev = CUR[0].reduce((a, b) => a + b, 0);
    const totPhone = CUR[1].reduce((a, b) => a + b, 0);
    const totIot = CUR[2].reduce((a, b) => a + b, 0);
    const totPts = CUR[3].reduce((a, b) => a + b, 0);

    const uid = 'u400' + Math.random().toString(36).slice(2, 7);
    const W = 400;
    const H = 390;
    const XL = 18;
    const XR = 384;
    const TOP = 12;
    const STEP = 86;
    const PH = 48;

    const NM = ['Doanh thu', 'SL Phone', 'SL IoT (Tai nghe / Pad / Watch)', 'Điểm KPI'];
    const COL = ['#046A38', '#2563EB', '#F59E0B', '#8B5CF6'];

    // Find peak revenue day and peak phone+iot day for dotted event flags
    let peakRevDay = -1;
    let peakRevVal = 0;
    let peakVolDay = -1;
    let peakVolVal = 0;
    for (let i = 0; i < N; i++) {
      if (CUR[0][i] > peakRevVal) {
        peakRevVal = CUR[0][i];
        peakRevDay = i;
      }
      const vol = CUR[1][i] + CUR[2][i];
      if (vol > peakVolVal) {
        peakVolVal = vol;
        peakVolDay = i;
      }
    }
    const EV = [];
    if (peakRevDay >= 0 && peakRevVal > 0) EV.push([peakRevDay, 'Đỉnh DT']);
    if (peakVolDay >= 0 && peakVolVal > 0 && peakVolDay !== peakRevDay) EV.push([peakVolDay, 'Đỉnh SL']);

    const RNG = CUR.map((s, k) => {
      const all = hasPrev ? s.concat(PRV[k]) : s;
      const mx = Math.max(1, ...all);
      return [0, mx * 1.15];
    });

    const X = (i) => (N <= 1 ? XL : XL + (i / (N - 1)) * (XR - XL));
    const Y = (k, v) => {
      const r = RNG[k];
      const t = TOP + k * STEP + 22;
      return t + PH - ((v - r[0]) / (r[1] - r[0])) * PH;
    };
    const linePath = (s, k) =>
      s.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(k, v).toFixed(1)).join(' ');

    const barW = Math.max(3, Math.min(8, ((XR - XL) / N) * 0.56));
    let h = '';

    EV.forEach((e) => {
      const ex = X(e[0]).toFixed(1);
      const ey2 = TOP + 3 * STEP + 22 + PH + 16;
      h += `<line class="u400-ev" x1="${ex}" y1="${TOP + 16}" x2="${ex}" y2="${ey2}"/>`;
      h += `<text class="u400-ef" x="${ex}" y="${ey2 + 12}" text-anchor="middle">⚑ ${e[1]}</text>`;
    });

    NM.forEach((n, k) => {
      const t = TOP + k * STEP;
      const base = Y(k, 0);
      h += `<text class="u400-nm" x="${XL}" y="${t + 10}">${n}</text>`;
      h += `<text class="u400-v" x="${XR}" y="${t + 12}"></text>`;
      h += `<text class="u400-dl" x="${XR - 64}" y="${t + 11}"></text>`;
      h += `<line x1="${XL}" x2="${XR}" y1="${base.toFixed(1)}" y2="${base.toFixed(1)}" stroke="currentColor" stroke-opacity=".1"/>`;

      // Ghost comparison layer (T-1)
      h += `<g class="u400-gh" style="opacity:${cmp ? 1 : 0}">`;
      if (k === 2) {
        h += PRV[k]
          .map((v, i) => {
            const bh = Math.max(0, base - Y(k, v));
            return `<rect x="${(X(i) - barW / 2).toFixed(1)}" y="${Y(k, v).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="2 2"/>`;
          })
          .join('');
      } else {
        h += `<path d="${linePath(PRV[k], k)}" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="3 3"/>`;
      }
      h += `</g>`;

      // Current month layer with left-to-right clip reveal
      h += `<g clip-path="url(#${uid}c)">`;
      if (k === 0) {
        h += `<path d="${linePath(CUR[k], k)} L${XR} ${base.toFixed(1)} L${XL} ${base.toFixed(1)} Z" fill="url(#${uid}g)"/>`;
      }
      if (k === 2) {
        h += CUR[k]
          .map((v, i) => {
            const bh = Math.max(0, base - Y(k, v));
            return `<rect x="${(X(i) - barW / 2).toFixed(1)}" y="${Y(k, v).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" fill="${COL[k]}" fill-opacity=".88"/>`;
          })
          .join('');
      } else {
        h += `<path d="${linePath(CUR[k], k)}" fill="none" stroke="${COL[k]}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      h += `</g><circle class="u400-dot" r="4.2" fill="${COL[k]}"/>`;
    });

    const bottomY = TOP + 3 * STEP + 22 + PH;
    h += `<line class="u400-xh" y1="${TOP + 14}" y2="${bottomY}"/>`;

    const tickDays = Array.from(new Set([0, Math.floor((N - 1) / 3), Math.floor(((N - 1) * 2) / 3), N - 1]));
    tickDays.forEach((i) => {
      h += `<text class="u400-tk" x="${X(i).toFixed(1)}" y="${bottomY + 14}">Ngày ${i + 1}</text>`;
    });

    host.innerHTML = `
      <div class="u400">
        <div class="u400-hd">
          <b>Đối Chiếu Nhịp Bán Theo Ngày (${N} ngày)</b>
          <button type="button" class="u400-sw" role="switch" aria-checked="${cmp ? 'true' : 'false'}" ${hasPrev ? '' : 'disabled style="opacity:.45;cursor:not-allowed"'}>
            <i></i>So sánh T-1
          </button>
        </div>
        <div class="u400-dt" aria-live="polite"></div>
        <div class="u400-stage">
          <svg class="u400-sv" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <defs>
              <linearGradient id="${uid}g" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#046A38" stop-opacity=".30"/>
                <stop offset="1" stop-color="#046A38" stop-opacity="0"/>
              </linearGradient>
              <clipPath id="${uid}c"><rect x="0" y="0" width="0" height="${H}"/></clipPath>
            </defs>
            <g class="u400-g">${h}</g>
          </svg>
          <div class="u400-ov" tabindex="0" role="img" aria-label="Biểu đồ đối chiếu 4 chỉ số theo ngày, rê chuột hoặc dùng phím mũi tên trái phải để xem từng ngày"></div>
        </div>
        <div class="u400-foot">
          <div class="u400-fcell"><span>Tổng Doanh thu</span><b style="color:#046A38">${fmtMetric(0, totRev)}</b></div>
          <div class="u400-fcell"><span>Tổng Phone</span><b style="color:#2563EB">${fmtMetric(1, totPhone)}</b></div>
          <div class="u400-fcell"><span>Tổng IoT</span><b style="color:#D97706">${fmtMetric(2, totIot)}</b></div>
          <div class="u400-fcell"><span>Tổng Điểm KPI</span><b style="color:#7C3AED">${fmtMetric(3, totPts)}</b></div>
        </div>
      </div>
    `;

    const root = host.querySelector('.u400');
    const g = root.querySelector('.u400-g');
    const ov = root.querySelector('.u400-ov');
    const dt = root.querySelector('.u400-dt');
    const sw = root.querySelector('.u400-sw');
    const cpr = root.querySelector(`#${uid}c rect`);
    const rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const VT = g.querySelectorAll('.u400-v');
    const DL = g.querySelectorAll('.u400-dl');
    const GH = g.querySelectorAll('.u400-gh');
    const DOT = g.querySelectorAll('.u400-dot');
    const XH = g.querySelector('.u400-xh');

    function show(i) {
      const d = i < 0 ? N - 1 : i;
      root.classList.toggle('is-hov', i >= 0);
      dt.textContent =
        i < 0
          ? `Ngày gần nhất (Ngày ${d + 1}) • Rê chuột lên biểu đồ để soi từng ngày`
          : `Ngày ${d + 1} ${cmp ? '• Đang đối chiếu cùng ngày T-1' : ''}`;
      XH.setAttribute('x1', X(d).toFixed(1));
      XH.setAttribute('x2', X(d).toFixed(1));

      NM.forEach((_, k) => {
        const curVal = CUR[k][d];
        const prevVal = PRV[k][d];
        VT[k].textContent = fmtMetric(k, curVal);
        DOT[k].setAttribute('cx', X(d).toFixed(1));
        DOT[k].setAttribute('cy', Y(k, curVal).toFixed(1));

        if (cmp && hasPrev) {
          if (prevVal > 0) {
            const p = ((curVal - prevVal) / prevVal) * 100;
            DL[k].textContent = (p >= 0 ? '+' : '') + p.toFixed(0) + '%';
            DL[k].setAttribute('fill', p >= 0 ? '#10B981' : '#F43F5E');
          } else if (curVal > 0) {
            DL[k].textContent = 'Mới';
            DL[k].setAttribute('fill', '#10B981');
          } else {
            DL[k].textContent = '0%';
            DL[k].setAttribute('fill', '#94A3B8');
          }
          DL[k].style.opacity = 1;
        } else {
          DL[k].style.opacity = 0;
        }
      });
    }

    function pick(e) {
      const r = ov.getBoundingClientRect();
      if (!r.width) return 0;
      const pct = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      return Math.max(0, Math.min(N - 1, Math.round(pct * (N - 1))));
    }

    ov.addEventListener('pointermove', (e) => {
      hov = pick(e);
      show(hov);
    });
    ov.addEventListener('pointerdown', (e) => {
      hov = pick(e);
      show(hov);
    });
    ov.addEventListener('pointerleave', () => {
      hov = -1;
      show(-1);
    });
    ov.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (e.key === 'Escape') {
        hov = -1;
        show(-1);
        return;
      }
      if (!d) return;
      e.preventDefault();
      hov = Math.max(0, Math.min(N - 1, (hov < 0 ? N - 1 : hov) + d));
      show(hov);
    });
    ov.addEventListener('blur', () => {
      hov = -1;
      show(-1);
    });

    sw.addEventListener('click', () => {
      if (!hasPrev) return;
      cmp = !cmp;
      savedCmp = cmp;
      sw.setAttribute('aria-checked', String(cmp));
      GH.forEach((el) => {
        el.style.opacity = cmp ? 1 : 0;
      });
      show(hov);
    });

    if (!rm && 'IntersectionObserver' in window) {
      let done = false;
      const io = new IntersectionObserver((es) => {
        if (!es[0].isIntersecting || done) return;
        done = true;
        io.disconnect();
        const t0 = performance.now();
        (function frame(now) {
          if (!root.isConnected) return;
          const k = Math.min(1, (now - t0) / 1000);
          const ease = 1 - Math.pow(1 - k, 3);
          cpr.setAttribute('width', (XL + (XR - XL + 8) * ease).toFixed(1));
          if (k < 1) requestAnimationFrame(frame);
        })(t0);
      });
      io.observe(root);
    } else {
      cpr.setAttribute('width', String(W));
    }

    show(-1);
  }

  window.U400MomMultiples = { render };
})();
