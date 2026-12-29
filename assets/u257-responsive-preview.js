/* Lucian UX/UI Prompt #257 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#257 */
/* Drag-to-resize responsive preview using live OPPO Store Dashboard metrics */
(function () {
  function initU257() {
    const root = document.getElementById('u257ResponsivePreview');
    if (!root || root.dataset.u257Init === '1') return;
    root.dataset.u257Init = '1';

    const sg = root.querySelector('.u257-sg');
    const px = root.querySelector('.u257-px');
    const ru = root.querySelector('.u257-ru');
    const st = root.querySelector('.u257-st');
    const fr = root.querySelector('.u257-fr');
    const hd = root.querySelector('.u257-hd');

    const DV = [
      ['Desktop', 1280],
      ['Tablet', 768],
      ['Mobile', 390]
    ];
    const IC = [
      '<rect x="1.5" y="2.5" width="12" height="8" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 13.5h5M7.5 10.5v3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
      '<rect x="3" y="1.5" width="9" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6.5 11.5h2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
      '<rect x="4.5" y="1.5" width="6" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6.8 11.5h1.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'
    ];
    const MIN = 320;
    const MAX = 1440;
    const WMIN = 148;
    const BP = [
      [640, 'sm'],
      [768, 'md'],
      [1024, 'lg'],
      [1280, 'xl']
    ];

    function getMaxPx() {
      const stageW = st.clientWidth || 620;
      return Math.max(WMIN + 60, stageW - 22);
    }

    function toPx(val) {
      const maxPx = getMaxPx();
      return WMIN + ((val - MIN) / (MAX - MIN)) * (maxPx - WMIN);
    }

    function toVal(p) {
      const maxPx = getMaxPx();
      return MIN + ((p - WMIN) / (maxPx - WMIN)) * (MAX - MIN);
    }

    const B = DV.map((d, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'u257-dv';
      b.setAttribute('aria-label', d[0]);
      b.innerHTML = `<svg viewBox="0 0 15 15" aria-hidden="true">${IC[i]}</svg>`;
      b.addEventListener('click', () => set(d[1]));
      sg.appendChild(b);
      return b;
    });

    const R = BP.map((b) => {
      const t = document.createElement('i');
      t.textContent = b[1];
      ru.appendChild(t);
      return t;
    });

    function layoutRuler() {
      BP.forEach((b, i) => {
        R[i].style.left = `${Math.round(toPx(b[0]))}px`;
      });
    }

    let v = 1280;
    let zone = -1;

    function zoneOf(x) {
      let z = 0;
      BP.forEach((b, i) => {
        if (x >= b[0]) z = i + 1;
      });
      return z;
    }

    function syncLiveMetrics() {
      const data = window.AppStore?.state?.data;
      const branding = window.AppStore?.getActiveBranding ? window.AppStore.getActiveBranding() : null;
      const brandEl = root.querySelector('[data-u257-brand]');
      const titleEl = root.querySelector('[data-u257-title]');
      const kpiTotalEl = root.querySelector('[data-u257-total]');
      const kpiPhoneEl = root.querySelector('[data-u257-phone]');
      const kpiRevEl = root.querySelector('[data-u257-rev]');

      if (brandEl && branding?.regionName) {
        brandEl.textContent = `Store ${branding.regionName}`;
      }
      if (titleEl && branding?.storeName) {
        titleEl.textContent = branding.storeName;
      }
      if (data?.categories) {
        const tot = data.categories.find((c) => c.key === 'TOTAL');
        const ph = data.categories.find((c) => c.key === 'PHONE');
        if (kpiTotalEl && tot) kpiTotalEl.textContent = `${tot.actual || 0} / ${tot.target || 0} đ`;
        if (kpiPhoneEl && ph) kpiPhoneEl.textContent = `${ph.actual || 0} / ${ph.target || 0} đ`;
      }
      const heroRev = document.querySelector('#heroKpiCards .lucian-kpi-card:nth-child(3) .lucian-kpi-val')?.textContent?.trim();
      if (kpiRevEl && heroRev) kpiRevEl.textContent = heroRev;
    }

    function set(nv) {
      layoutRuler();
      v = Math.max(MIN, Math.min(MAX, Math.round(nv)));
      const p = toPx(v);
      fr.style.width = `${p}px`;
      hd.style.left = `${p}px`;
      px.textContent = `${v}px`;
      hd.setAttribute('aria-valuenow', String(v));
      B.forEach((b, i) => b.setAttribute('aria-pressed', String(DV[i][1] === v)));

      const z = zoneOf(v);
      if (zone >= 0 && z !== zone) {
        const t = R[Math.min(z, zone)];
        if (t) {
          t.classList.remove('is-flash');
          void t.offsetWidth;
          t.classList.add('is-flash');
        }
      }
      zone = z;
    }

    let drag = null;
    hd.addEventListener('pointerdown', (e) => {
      const r = st.getBoundingClientRect();
      drag = { k: (st.offsetWidth || r.width) / (r.width || 1), left: r.left };
      fr.classList.add('is-drag');
      hd.classList.add('is-drag');
      try {
        hd.setPointerCapture(e.pointerId);
      } catch (err) { /* ignore */ }
    });

    hd.addEventListener('pointermove', (e) => {
      if (!drag) return;
      set(toVal((e.clientX - drag.left) * drag.k));
    });

    function up() {
      drag = null;
      fr.classList.remove('is-drag');
      hd.classList.remove('is-drag');
    }

    hd.addEventListener('pointerup', up);
    hd.addEventListener('pointercancel', up);

    hd.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 40 : e.key === 'ArrowLeft' ? -40 : 0;
      if (d) {
        e.preventDefault();
        set(v + d);
      }
    });

    window.addEventListener('resize', () => set(v), { passive: true });
    document.addEventListener('click', (e) => {
      if (e.target?.closest?.('[data-sidebar-tab="management"], [data-tab="management"]')) {
        setTimeout(() => {
          syncLiveMetrics();
          set(v);
        }, 60);
      }
    });

    syncLiveMetrics();
    set(1280);
    window.U257ResponsivePreview = { refresh: () => { syncLiveMetrics(); set(v); } };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initU257);
  } else {
    initU257();
  }
})();
