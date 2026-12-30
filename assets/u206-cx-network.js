/* Lucian UX/UI Prompt #206 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#206 */
/* Springy CX relationship network driven by live OPPO Store staff directory */
(function () {
  const ROLE_GROUPS = ['Store', 'CX', 'Leader', 'KTV'];
  const ROLE_COLORS = ['#ffffff', '#34d399', '#fbbf24', '#a5b4fc'];

  let root = null;
  let cv = null;
  let cx = null;
  let lg = null;
  let info = null;
  let raf = 0;
  let last = 0;
  let vis = true;
  let calm = 0;
  let sel = -1;
  let dragI = -1;
  let down = null;
  let lastSig = '';

  const W = 236;
  const H = 152;
  const CXY = [118, 76];

  let nodes = [];
  let edges = [];
  let deg = [];

  function shortName(full) {
    const clean = String(full || '').trim();
    if (!clean) return 'CX';
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) return parts.slice(-2).join(' ');
    return clean.slice(0, 12);
  }

  function roleGroupIndex(role) {
    if (role === 'CHT') return 2;
    if (role === 'KTV') return 3;
    return 1; // CX & CX_PROBATION
  }

  function buildGraphFromLedger(ledger) {
    const branding = window.AppStore?.getActiveBranding ? window.AppStore.getActiveBranding() : null;
    const storeShort = branding?.regionName ? branding.regionName : 'Store';
    const staffList = Array.isArray(ledger?.staffList) ? ledger.staffList : [];

    const nextNodes = [
      {
        label: storeShort,
        fullName: branding?.shopName || `Store ${storeShort}`,
        grp: 0,
        pts: ledger?.storeKpiTotalPoints || 0,
        r: 13
      }
    ];

    // Prefer CX staff first, then Leader / KTV (up to 10 nodes to keep network crisp)
    const sortedStaff = staffList
      .slice()
      .sort((a, b) => {
        const ra = (a.role || 'CX') === 'CX' ? 0 : 1;
        const rb = (b.role || 'CX') === 'CX' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        return (Number(b.kpiTotalPoints || b.pointsOwned || 0) || 0) - (Number(a.kpiTotalPoints || a.pointsOwned || 0) || 0);
      })
      .slice(0, 10);

    sortedStaff.forEach((s) => {
      const grp = roleGroupIndex(s.role || 'CX');
      nextNodes.push({
        label: shortName(s.name),
        fullName: s.name || 'Nhân viên',
        grp,
        pts: Number(s.kpiTotalPoints ?? s.pointsOwned ?? 0) || 0,
        r: 8.5
      });
    });

    if (nextNodes.length === 1) {
      nextNodes.push({ label: 'CX Team', fullName: 'Đội ngũ CX', grp: 1, pts: 0, r: 8.5 });
    }

    const sig = nextNodes.map((n) => `${n.label}:${n.grp}:${n.pts}`).join('|');
    if (sig === lastSig && nodes.length === nextNodes.length) return false;
    lastSig = sig;

    const totalSat = Math.max(1, nextNodes.length - 1);
    nodes = nextNodes.map((n, i) => {
      if (i === 0) {
        return { ...n, x: CXY[0], y: CXY[1], vx: 0, vy: 0 };
      }
      const angle = ((i - 1) / totalSat) * Math.PI * 2 - Math.PI / 2;
      const dist = 48;
      return {
        ...n,
        x: CXY[0] + Math.cos(angle) * dist,
        y: CXY[1] + Math.sin(angle) * dist * 0.72,
        vx: 0,
        vy: 0
      };
    });

    edges = [];
    for (let i = 1; i < nodes.length; i += 1) {
      edges.push([0, i]);
    }
    // Ring spring links between adjacent CX teammates so dragging shakes the whole network
    if (nodes.length >= 3) {
      for (let i = 1; i < nodes.length; i += 1) {
        const nextI = i === nodes.length - 1 ? 1 : i + 1;
        edges.push([i, nextI]);
      }
    }

    deg = nodes.map(() => 0);
    edges.forEach((e) => {
      deg[e[0]] += 1;
      deg[e[1]] += 1;
    });
    if (sel >= nodes.length) sel = -1;
    return true;
  }

  function nb(i, j) {
    return edges.some((e) => (e[0] === i && e[1] === j) || (e[1] === i && e[0] === j));
  }

  function step(dt) {
    for (let a = 0; a < nodes.length; a += 1) {
      for (let b = a + 1; b < nodes.length; b += 1) {
        const A = nodes[a];
        const B = nodes[b];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const d2 = Math.max(64, dx * dx + dy * dy);
        const d = Math.sqrt(d2);
        const f = 1450 / d2;
        A.vx -= (dx / d) * f * dt * 60;
        A.vy -= (dy / d) * f * dt * 60;
        B.vx += (dx / d) * f * dt * 60;
        B.vy += (dy / d) * f * dt * 60;
      }
    }

    edges.forEach((e) => {
      const A = nodes[e[0]];
      const B = nodes[e[1]];
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const rest = e[0] === 0 ? 52 : 58;
      const f = (d - rest) * 6;
      A.vx += (dx / d) * f * dt;
      A.vy += (dy / d) * f * dt;
      B.vx -= (dx / d) * f * dt;
      B.vy -= (dy / d) * f * dt;
    });

    nodes.forEach((p, i) => {
      const k = i === 0 ? 8 : 0.65;
      p.vx += (CXY[0] - p.x) * k * dt;
      p.vy += (CXY[1] - p.y) * k * dt;
      const damp = Math.exp(-3.2 * dt);
      p.vx *= damp;
      p.vy *= damp;
      if (i === dragI) {
        p.vx = 0;
        p.vy = 0;
        return;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.x = Math.max(p.r + 14, Math.min(W - p.r - 14, p.x));
      p.y = Math.max(p.r + 22, Math.min(H - p.r - 28, p.y));
    });
  }

  function draw() {
    if (!cx) return;
    cx.clearRect(0, 0, W, H);

    edges.forEach((e) => {
      const on = sel < 0 || e[0] === sel || e[1] === sel;
      const otherIdx = e[0] === sel ? e[1] : e[0];
      cx.strokeStyle = on && sel >= 0 ? ROLE_COLORS[nodes[otherIdx].grp] : '#ffffff';
      cx.globalAlpha = on ? (sel >= 0 ? 0.9 : 0.28) : 0.08;
      cx.lineWidth = on && sel >= 0 ? 2 : 1.25;
      cx.beginPath();
      cx.moveTo(nodes[e[0]].x, nodes[e[0]].y);
      cx.lineTo(nodes[e[1]].x, nodes[e[1]].y);
      cx.stroke();
    });

    cx.globalAlpha = 1;
    cx.textAlign = 'center';
    cx.font = '700 8.5px "Be Vietnam Pro", system-ui, sans-serif';

    nodes.forEach((p, i) => {
      const on = sel < 0 || i === sel || nb(i, sel);
      cx.globalAlpha = on ? 1 : 0.25;

      if (i === sel || i === dragI) {
        cx.fillStyle = ROLE_COLORS[p.grp];
        cx.globalAlpha = 0.26;
        cx.beginPath();
        cx.arc(p.x, p.y, p.r + 5, 0, Math.PI * 2);
        cx.fill();
        cx.globalAlpha = 1;
      }

      cx.fillStyle = ROLE_COLORS[p.grp];
      cx.beginPath();
      cx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      cx.fill();

      cx.fillStyle = 'rgba(255,255,255,0.35)';
      cx.beginPath();
      cx.arc(p.x - p.r * 0.28, p.y - p.r * 0.32, p.r * 0.34, 0, Math.PI * 2);
      cx.fill();

      if (i === 0) {
        cx.fillStyle = '#046A38';
        cx.font = '800 7.5px "Be Vietnam Pro", system-ui, sans-serif';
        cx.fillText('STORE', p.x, p.y + 2.6);
        cx.font = '700 8.5px "Be Vietnam Pro", system-ui, sans-serif';
      } else {
        cx.fillStyle = '#ffffff';
        cx.fillText(p.label, p.x, p.y + p.r + 9.5);
      }
    });
    cx.globalAlpha = 1;
  }

  function setInfo() {
    if (!info) return;
    if (sel < 0 || !nodes[sel]) {
      const cxCount = nodes.filter((n) => n.grp === 1).length;
      info.textContent = `Đội ngũ CX (${cxCount}) • Kéo hoặc chạm`;
    } else {
      const n = nodes[sel];
      info.textContent = `${n.label} · ${ROLE_GROUPS[n.grp]} · ${n.pts}đ`;
    }
  }

  function frame(now) {
    raf = 0;
    if (!root || !root.isConnected || !vis) return;
    const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
    last = now;
    step(dt);
    draw();
    let energy = 0;
    nodes.forEach((p) => {
      energy += Math.abs(p.vx) + Math.abs(p.vy);
    });
    calm = energy < 5 && dragI < 0 ? calm + 1 : 0;
    if (calm < 40) raf = requestAnimationFrame(frame);
  }

  function run() {
    const rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (rm) {
      for (let k = 0; k < 220; k += 1) step(0.033);
      draw();
      return;
    }
    calm = 0;
    if (!raf && vis) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function ensureMounted(host) {
    if (root && host.contains(root)) return;
    host.innerHTML = `
      <div class="u206">
        <canvas class="u206-cv" role="img" tabindex="0" aria-label="Mạng lưới đội ngũ CX cửa hàng"></canvas>
        <div class="u206-lg" aria-hidden="true"></div>
        <div class="u206-in" aria-live="polite"></div>
      </div>
    `;
    root = host.querySelector('.u206');
    cv = root.querySelector('.u206-cv');
    cx = cv.getContext('2d');
    lg = root.querySelector('.u206-lg');
    info = root.querySelector('.u206-in');

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    cx.scale(dpr, dpr);

    lg.innerHTML = ROLE_GROUPS.slice(1)
      .map((g, i) => `<span><i style="background:${ROLE_COLORS[i + 1]}"></i>${g}</span>`)
      .join('');

    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es) => {
        vis = es[0].isIntersecting;
        if (vis) run();
      }).observe(root);
    }

    const loc = (e) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) * W) / (r.width || W), ((e.clientY - r.top) * H) / (r.height || H)];
    };

    const near = (p) => {
      let best = -1;
      let bd = 24 * 24;
      nodes.forEach((n, i) => {
        const dx = n.x - p[0];
        const dy = n.y - p[1];
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      return best;
    };

    cv.addEventListener('pointerdown', (e) => {
      const p = loc(e);
      const i = near(p);
      down = { p, i, moved: false };
      if (i >= 0) {
        dragI = i;
        root.classList.add('is-drag');
        try {
          cv.setPointerCapture(e.pointerId);
        } catch (err) { /* ignore */ }
        run();
      }
    });

    cv.addEventListener('pointermove', (e) => {
      if (!down) return;
      const p = loc(e);
      if (Math.abs(p[0] - down.p[0]) + Math.abs(p[1] - down.p[1]) > 5) down.moved = true;
      if (dragI >= 0 && nodes[dragI]) {
        nodes[dragI].x = Math.max(14, Math.min(W - 14, p[0]));
        nodes[dragI].y = Math.max(22, Math.min(H - 28, p[1]));
        run();
      }
    });

    const up = () => {
      if (!down) return;
      if (!down.moved) {
        sel = down.i === sel ? -1 : down.i;
        setInfo();
      }
      down = null;
      dragI = -1;
      root.classList.remove('is-drag');
      run();
    };

    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    cv.addEventListener('keydown', (e) => {
      if (!nodes.length) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') sel = (sel + 1) % nodes.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') sel = (sel + nodes.length - 1) % nodes.length;
      else if (e.key === 'Escape') sel = -1;
      else return;
      e.preventDefault();
      setInfo();
      draw();
    });
  }

  function render(ledger) {
    const host = document.getElementById('u206CxNetworkHost');
    if (!host) return;
    ensureMounted(host);
    const changed = buildGraphFromLedger(ledger);
    setInfo();
    if (changed || !raf) run();
  }

  window.U206CxNetwork = { render };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => render(null));
  } else {
    render(null);
  }
})();
