/**
 * Lucian UX/UI Motion & Micro-Interactions Layer (Dependency-Free HTML/CSS/JS)
 * - Smooth ease-out KPI number counter (tabular-nums, respects prefers-reduced-motion, anti-flicker cache)
 * - Cursor-tracking radial spotlight glow on KPI cards
 * - Staggered card entrance & crisp tab transition polish
 */
(function () {
  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const lastValueByIndex = new Map();
  let kpiObserver = null;

  function parseLeadingNumber(text) {
    const raw = String(text || '').trim();
    // Khớp số đầu chuỗi: VD "137 / 417", "246.068.000 ₫", "342 SP", "95,5%"
    const m = raw.match(/^([\d.,]+)(.*)$/);
    if (!m) return null;
    const numStr = m[1];
    const suffix = m[2] || '';
    const usesDotThousands = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(numStr);
    const hasDecimalComma = numStr.includes(',') && !numStr.includes('.');
    let value = NaN;
    let decimals = 0;

    if (usesDotThousands) {
      const parts = numStr.split(',');
      decimals = parts[1] ? parts[1].length : 0;
      value = parseFloat(parts[0].replace(/\./g, '') + (parts[1] ? '.' + parts[1] : ''));
    } else if (hasDecimalComma) {
      const parts = numStr.split(',');
      decimals = parts[1] ? parts[1].length : 0;
      value = parseFloat(parts[0] + '.' + parts[1]);
    } else {
      const parts = numStr.split('.');
      decimals = parts[1] ? parts[1].length : 0;
      value = parseFloat(numStr.replace(/,/g, ''));
    }

    if (!Number.isFinite(value)) return null;
    return { value, suffix, usesDotThousands, hasDecimalComma, decimals };
  }

  function formatAnimated(val, spec) {
    const rounded = spec.decimals > 0 ? val.toFixed(spec.decimals) : String(Math.round(val));
    if (spec.usesDotThousands) {
      const [intPart, decPart] = rounded.split('.');
      const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return decPart ? `${formattedInt},${decPart}${spec.suffix}` : `${formattedInt}${spec.suffix}`;
    }
    if (spec.hasDecimalComma) {
      return `${rounded.replace('.', ',')}${spec.suffix}`;
    }
    return `${rounded}${spec.suffix}`;
  }

  function animateValueEl(el, idx) {
    if (!el || prefersReducedMotion()) return;
    const targetText = (el.textContent || '').trim();
    if (!targetText) return;
    if (lastValueByIndex.get(idx) === targetText) return;

    const spec = parseLeadingNumber(targetText);
    lastValueByIndex.set(idx, targetText);
    if (!spec || spec.value <= 0) return;

    const duration = 560;
    const startTime = performance.now();
    const fromVal = 0;

    const step = (now) => {
      if (!document.contains(el)) return;
      const t = Math.min(1, (now - startTime) / duration);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = fromVal + (spec.value - fromVal) * eased;
      el.textContent = t >= 1 ? targetText : formatAnimated(cur, spec);
      if (t < 1) {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  }

  function enhanceKpiGrid() {
    const grid = document.getElementById('heroKpiCards');
    if (!grid) return;
    const cards = grid.querySelectorAll('.lucian-kpi-card');
    cards.forEach((card, idx) => {
      card.style.setProperty('--lucian-stagger', `${idx * 45}ms`);
      const valEl = card.querySelector('.lucian-kpi-val');
      if (valEl) animateValueEl(valEl, idx);
    });
  }

  function setupSpotlight() {
    if (prefersReducedMotion()) return;
    document.addEventListener(
      'pointermove',
      (e) => {
        const card = e.target?.closest?.('.lucian-kpi-card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--lx', `${Math.round(e.clientX - rect.left)}px`);
        card.style.setProperty('--ly', `${Math.round(e.clientY - rect.top)}px`);
      },
      { passive: true }
    );
  }

  function init() {
    setupSpotlight();
    const grid = document.getElementById('heroKpiCards');
    if (grid && typeof MutationObserver !== 'undefined') {
      enhanceKpiGrid();
      kpiObserver = new MutationObserver(() => {
        enhanceKpiGrid();
      });
      kpiObserver.observe(grid, { childList: true });
    }
  }

  window.LucianUX = { enhanceKpiGrid };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
