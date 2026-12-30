/* Lucian UX/UI Prompt #341 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#341 */
/* Cursor-linked constellation mesh layered cleanly inside .hope-banner */
(function () {
  function initU341() {
    const root = document.getElementById('u341BannerMesh');
    const banner = root?.closest('.hope-banner');
    if (!root || !banner || root.dataset.u341Init === '1') return;
    root.dataset.u341Init = '1';

    const cv = root.querySelector('.u341-cv');
    const cx = cv.getContext('2d');
    const ct = root.querySelector('.u341-ct');
    if (!cx) return;

    const rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = banner.clientWidth || 1200;
    let H = banner.clientHeight || 220;
    const LINK = 95;
    const PL = 140;
    const MAX = 110;
    const BASE_COUNT = W < 640 ? 34 : 64;

    const P = [];
    let ptr = null;
    let vis = true;
    let raf = 0;
    let last = 0;

    function add(x, y, vx, vy, born) {
      P.push({ x, y, vx, vy, b: born || 0 });
      if (P.length > MAX) P.shift();
    }

    function resize() {
      const nextW = banner.clientWidth || 1200;
      const nextH = banner.clientHeight || 220;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = nextW;
      H = nextH;
      cv.width = Math.floor(W * dpr);
      cv.height = Math.floor(H * dpr);
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!P.length) {
        for (let i = 0; i < BASE_COUNT; i += 1) {
          add(Math.random() * W, Math.random() * H, (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22, 0);
        }
      } else {
        P.forEach((p) => {
          p.x = Math.max(0, Math.min(W, p.x));
          p.y = Math.max(0, Math.min(H, p.y));
        });
      }
      if (rm) draw(performance.now());
    }

    function draw(now) {
      cx.clearRect(0, 0, W, H);
      let links = 0;
      const isTet = document.documentElement.getAttribute('data-hope-season') === 'tet';

      for (let a = 0; a < P.length; a += 1) {
        for (let b = a + 1; b < P.length; b += 1) {
          const dx = P[a].x - P[b].x;
          const dy = P[a].y - P[b].y;
          if (Math.abs(dx) > LINK || Math.abs(dy) > LINK) continue;
          const d = Math.hypot(dx, dy);
          if (d > LINK) continue;
          links += 1;
          const alpha = ((1 - d / LINK) * 0.34).toFixed(2);
          cx.strokeStyle = isTet
            ? `rgba(254, 240, 138, ${alpha})`
            : `rgba(167, 243, 208, ${alpha})`;
          cx.lineWidth = 1;
          cx.beginPath();
          cx.moveTo(P[a].x, P[a].y);
          cx.lineTo(P[b].x, P[b].y);
          cx.stroke();
        }
      }

      if (ptr) {
        P.forEach((p) => {
          const d = Math.hypot(p.x - ptr.x, p.y - ptr.y);
          if (d > PL) return;
          links += 1;
          cx.strokeStyle = `rgba(255, 224, 130, ${((1 - d / PL) * 0.82).toFixed(2)})`;
          cx.lineWidth = 1.3;
          cx.beginPath();
          cx.moveTo(ptr.x, ptr.y);
          cx.lineTo(p.x, p.y);
          cx.stroke();
        });
        cx.fillStyle = '#FFE082';
        cx.beginPath();
        cx.arc(ptr.x, ptr.y, 3.5, 0, Math.PI * 2);
        cx.fill();
      }

      P.forEach((p) => {
        const age = (now - p.b) / 600;
        const r = p.b && age < 1 ? 1.6 + (1 - age) * 2.4 : 1.6;
        cx.fillStyle = isTet ? 'rgba(254, 249, 195, 0.88)' : 'rgba(236, 253, 245, 0.88)';
        cx.beginPath();
        cx.arc(p.x, p.y, r, 0, Math.PI * 2);
        cx.fill();
      });

      if (ct) ct.textContent = `${links} links`;
    }

    function frame(now) {
      raf = 0;
      if (!root.isConnected || !vis) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      P.forEach((p) => {
        if (ptr) {
          const dx = ptr.x - p.x;
          const dy = ptr.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < PL && d > 12) {
            p.vx += (dx / d) * 28 * dt;
            p.vy += (dy / d) * 28 * dt;
          }
        }
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > 30) {
          p.vx *= 1 - 1.5 * dt;
          p.vy *= 1 - 1.5 * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0 || p.x > W) {
          p.vx *= -1;
          p.x = Math.max(0, Math.min(W, p.x));
        }
        if (p.y < 0 || p.y > H) {
          p.vy *= -1;
          p.y = Math.max(0, Math.min(H, p.y));
        }
      });
      draw(now);
      raf = requestAnimationFrame(frame);
    }

    function run() {
      if (rm) {
        draw(performance.now());
        return;
      }
      if (!raf && vis) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => {
        vis = es[0].isIntersecting;
        if (vis) run();
      }).observe(banner);
    }

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => resize()).observe(banner);
    } else {
      window.addEventListener('resize', resize, { passive: true });
    }

    const loc = (e) => {
      const r = banner.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    banner.addEventListener('pointermove', (e) => {
      if (e.target?.closest?.('.u206')) {
        ptr = null;
        return;
      }
      ptr = loc(e);
      if (rm) draw(performance.now());
    }, { passive: true });

    banner.addEventListener('pointerleave', () => {
      ptr = null;
      if (rm) draw(performance.now());
    });

    banner.addEventListener('pointerdown', (e) => {
      if (e.target?.closest?.('button, a, input, select, .u206')) return;
      const q = loc(e);
      const now = performance.now();
      for (let k = 0; k < 9; k += 1) {
        const a = (k / 9) * Math.PI * 2 + Math.random() * 0.4;
        const s = 60 + Math.random() * 70;
        add(q.x, q.y, Math.cos(a) * s, Math.sin(a) * s, now);
      }
      if (rm) draw(now);
    });

    resize();
    run();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initU341);
  } else {
    initU341();
  }
})();
