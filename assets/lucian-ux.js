/**
 * Lucian UX/UI Motion & Micro-Interactions Layer (v2 — OPPO Green Craft)
 * Inspired by lucianlabs.dev/en/uxui-prompt — dependency-free, 60fps GPU transforms,
 * light/dark aware, and strictly respects prefers-reduced-motion.
 *
 * Effects included:
 * 1. Smooth ease-out KPI & Speedometer Gauge percentage counter (tabular-nums)
 * 2. Cursor-tracking OPPO Green spotlight glow across KPI, Target, Sparkline & Promo cards
 * 3. Tactile pointerdown ripple burst on buttons & interactive cards
 * 4. IntersectionObserver scroll-reveal for dashboard sections (triggers once)
 * 5. Staggered cascade entrance for 5 Recent Sales rows & Target cards
 */
(function () {
  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const lastValueByKey = new Map();

  function parseLeadingNumber(text) {
    const raw = String(text || '').trim();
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

  function animateValueEl(el, cacheKey, duration = 560) {
    if (!el || prefersReducedMotion()) return;
    const targetText = (el.textContent || '').trim();
    if (!targetText) return;
    if (lastValueByKey.get(cacheKey) === targetText) return;

    const spec = parseLeadingNumber(targetText);
    lastValueByKey.set(cacheKey, targetText);
    if (!spec || spec.value <= 0) return;

    const startTime = performance.now();
    const step = (now) => {
      if (!document.contains(el)) return;
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = t >= 1 ? targetText : formatAnimated(spec.value * eased, spec);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function enhanceKpiGrid() {
    const grid = document.getElementById('heroKpiCards');
    if (!grid) return;
    const cards = grid.querySelectorAll('.lucian-kpi-card');
    cards.forEach((card, idx) => {
      card.style.setProperty('--lucian-stagger', `${idx * 55}ms`);
      const valEl = card.querySelector('.lucian-kpi-val');
      if (valEl) animateValueEl(valEl, `hero:${idx}`, 600);
    });
  }

  function enhanceGaugeAndRecent() {
    if (prefersReducedMotion()) return;
    // Animate SVG speedometer percentage in sync with needle sweep
    const pctEl = document.querySelector('#tgGaugeSvgWrap .tg-gauge-pct');
    if (pctEl) {
      animateValueEl(pctEl, 'gauge:pct', 620);
    }
    // Stagger 5 Recent Sales rows
    const rows = document.querySelectorAll('#tgRecentSalesList > div');
    rows.forEach((row, idx) => {
      row.classList.add('lucian-feed-row');
      row.style.setProperty('--lucian-stagger', `${idx * 45}ms`);
    });
    // Stagger column bars entrance
    const bars = document.querySelectorAll('#tgTierPills .tg-col-bar');
    bars.forEach((bar, idx) => {
      bar.style.setProperty('--lucian-stagger', `${idx * 35}ms`);
    });
  }

  const SPOTLIGHT_SELECTOR =
    '.lucian-kpi-card, .tg-kpi-card, #tgRecentSalesCard, #sparklineTrendRow > div, #phonePromoContent .rounded-2xl, #promoContent .rounded-2xl';

  function setupSpotlight() {
    if (prefersReducedMotion()) return;
    document.addEventListener(
      'pointermove',
      (e) => {
        const card = e.target?.closest?.(SPOTLIGHT_SELECTOR);
        if (!card) return;
        card.classList.add('lucian-spotlight');
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--lx', `${Math.round(e.clientX - rect.left)}px`);
        card.style.setProperty('--ly', `${Math.round(e.clientY - rect.top)}px`);
      },
      { passive: true }
    );
  }

  function setupTactileRipple() {
    if (prefersReducedMotion()) return;
    document.addEventListener('pointerdown', (e) => {
      const target = e.target?.closest?.('button, .tab-btn, .tg-kpi-card, [data-open-calc], [data-promo-mode]');
      if (!target || target.disabled) return;
      const rect = target.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 20) return;

      const style = window.getComputedStyle(target);
      if (style.position === 'static') {
        target.style.position = 'relative';
      }
      if (style.overflow === 'visible') {
        target.style.overflow = 'hidden';
      }

      const ripple = document.createElement('span');
      ripple.className = 'lucian-ripple';
      const size = Math.max(rect.width, rect.height) * 1.15;
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      target.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    });
  }

  function setupScrollReveal() {
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;
    const targets = document.querySelectorAll(
      '#targetGaugeSection, #sparklineTrendRow, #overviewTrendSection, #categoryProgressGrid, #momComparisonSection'
    );
    if (!targets.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('lucian-revealed');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.06, rootMargin: '0px 0px -24px 0px' }
    );

    targets.forEach((el) => {
      el.classList.add('lucian-reveal');
      io.observe(el);
    });
  }

  function init() {
    setupSpotlight();
    setupTactileRipple();
    setupScrollReveal();

    const grid = document.getElementById('heroKpiCards');
    if (grid && typeof MutationObserver !== 'undefined') {
      enhanceKpiGrid();
      new MutationObserver(() => enhanceKpiGrid()).observe(grid, { childList: true });
    }

    const gaugeWrap = document.getElementById('tgGaugeSvgWrap');
    const recentList = document.getElementById('tgRecentSalesList');
    if (typeof MutationObserver !== 'undefined') {
      enhanceGaugeAndRecent();
      if (gaugeWrap) {
        new MutationObserver(() => enhanceGaugeAndRecent()).observe(gaugeWrap, { childList: true });
      }
      if (recentList) {
        new MutationObserver(() => enhanceGaugeAndRecent()).observe(recentList, { childList: true });
      }
    }
  }

  window.LucianUX = { enhanceKpiGrid, enhanceGaugeAndRecent };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
