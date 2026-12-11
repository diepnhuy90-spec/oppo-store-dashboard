/**
 * Giao diện Tab "KPI Kỹ thuật & TAT" (Hope UI + Chart.js + Dark/Christmas compat).
 * Cho phép kéo/chọn file tổng hợp KPI...Send.xlsx hoặc từng file xuất thô từ GCSM (TAT, Repair, CR, SO, TAT-KS, TLCĐ, Service Volume),
 * tự động tính toán, soi phiếu lỗi (quên tag CLK/KKC, rớt 1.05h, rớt GKM, thiếu TLCĐ), mô phỏng What-if & TCNLKT,
 * và đồng bộ an toàn qua AppStore + Supabase Cloud.
 */
(function () {
  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtNum = (n, d = 2) =>
    Number.isFinite(Number(n)) ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: d }).format(Number(n)) : '—';
  const fmtPct = (r, d = 2) =>
    r === null || r === undefined || !Number.isFinite(Number(r)) ? '—' : `${(Number(r) * 100).toFixed(d)}%`;

  const MEKONG_CODES = new Set([
    'VN001001', // An Giang
    'VN001002', // Bạc Liêu
    'VN001009', // Cà Mau
    'VN001010', // Cần Thơ
    'VN001013', // Đồng Tháp
    'VN001023', // Kiên Giang
    'VN001025', // Long An
    'VN001030', // Sóc Trăng
    'VN001034', // Tiền Giang
    'VN001035', // Trà Vinh
    'VN001038', // Vĩnh Long
    'VN001051' // SRC Cần Thơ
  ]);

  let techChart = null;
  let activeAuditTab = 'missing_tag'; // 'missing_tag' | 'tat_fails' | 'ks_outliers' | 'tlcd_fails' | 'leaderboard'
  let leaderboardScope = 'dbscl'; // 'dbscl' | 'all'
  let techScope = 'sc'; // 'sc' | 'all'
  let mounted = false;

  function translateReason(text) {
    const t = String(text || '').trim();
    if (!t) return '—';
    return t
      .replace(/用户未提供密码/g, 'Khách chưa cung cấp mật khẩu (用户未提供密码)')
      .replace(/手机USB功能异常/g, 'Lỗi cổng USB điện thoại (手机USB功能异常)')
      .replace(/诊断工具异常/g, 'Lỗi tool chẩn đoán (诊断工具异常)')
      .replace(/手机版本还不支持/g, 'Model/phiên bản chưa hỗ trợ tool (手机版本还不支持)');
  }

  function ensureTechKpiRootState() {
    const data = window.AppStore?.state?.data;
    if (!data) return null;
    if (!data.techKpi || typeof data.techKpi !== 'object') {
      data.techKpi = {
        selectedMonth: new Date().toISOString().slice(0, 7),
        months: {}
      };
    }
    if (!data.techKpi.months || typeof data.techKpi.months !== 'object') {
      data.techKpi.months = {};
    }
    return data.techKpi;
  }

  function getSelectedMonth() {
    const root = ensureTechKpiRootState();
    const inputEl = document.getElementById('tkMonthInput');
    const val = inputEl?.value || root?.selectedMonth || new Date().toISOString().slice(0, 7);
    if (root) root.selectedMonth = val;
    if (inputEl && !inputEl.value) inputEl.value = val;
    return val;
  }

  function getDefaultScCode() {
    const code = window.AppStore?.getActiveBranding?.()?.brandCode || 'VN001002';
    return /^VN\d{6}$/i.test(code) ? code.toUpperCase() : 'VN001002';
  }

  function getActiveBucket() {
    const root = ensureTechKpiRootState();
    const ym = getSelectedMonth();
    return root?.months?.[ym] || null;
  }

  function canModifyTechKpi() {
    const wsState = window.AppStore?.state;
    if (!wsState || wsState.workspaceReadOnly) return false;
    if (!window.SupabaseAuth || !window.SupabaseAuth.isConfigured()) return true;
    const auth = window.SupabaseAuth.getState();
    if (wsState.workspaceScope === 'shared') return Boolean(auth.isAdmin);
    return Boolean(auth.canWritePersonal && wsState.workspaceOwnerId === auth.user?.id);
  }

  function persistTechKpi(showErr = true) {
    if (!window.AppStore) return false;
    if (!canModifyTechKpi()) {
      if (showErr) window.showToast?.('Không gian hiện tại đang ở chế độ Chỉ đọc.', 'error');
      return false;
    }
    const ok = window.AppStore.persistData({ source: 'local', sync: true });
    if (!ok && showErr) {
      window.showToast?.('Dữ liệu quá lớn cho bộ nhớ trình duyệt. Hãy xóa bớt tháng cũ.', 'error');
    }
    return ok;
  }

  function getTechKpiSnapshotSummary() {
    const bucket = getActiveBucket();
    if (!bucket || !window.TechKpiEngine) return null;
    const report = window.TechKpiEngine.computeReport(bucket, { scCode: bucket.scCode });
    if (!report || !report.hasData) return null;
    return {
      month: getSelectedMonth(),
      scCode: report.scCode,
      scName: report.scName,
      volTotal: report.productivity.volTotal,
      realVol: report.productivity.realVol,
      prodNew: report.productivity.prodNew,
      hrScUsed: report.productivity.hrScUsed,
      squidFinal: fmtPct(report.squidActual.squidFinal),
      tatGcsm: fmtPct(report.squidActual.tatGcsmRate),
      tatKs: fmtPct(report.squidActual.tatKsTotalRate),
      nps: fmtPct(report.nps.rate),
      tcnlkt: `${report.tcnlkt.score} (${report.tcnlkt.level})`,
      missingTagCount: report.missingTagCandidates.length,
      tlcdPre: report.tlcd.preRate !== null ? fmtPct(report.tlcd.preRate, 1) : '—',
      tlcdPost: fmtPct(report.tlcd.postRate)
    };
  }
  window.getTechKpiContextSummary = getTechKpiSnapshotSummary;

  function renderLoadingOverlay(show, label = 'Đang xử lý file Excel...') {
    const el = document.getElementById('tkLoadingStrip');
    const txt = document.getElementById('tkLoadingText');
    if (!el) return;
    if (txt) txt.textContent = label;
    el.classList.toggle('hidden', !show);
  }

  function populateMonthAndScControls(bucket) {
    const root = ensureTechKpiRootState();
    const savedKeys = Object.keys(root?.months || {}).sort().reverse();
    const curMonth = getSelectedMonth();

    const quickSelect = document.getElementById('tkSavedMonthsSelect');
    if (quickSelect) {
      const opts = ['<option value="">— Tháng đã lưu —</option>'];
      savedKeys.forEach((k) => {
        const b = root.months[k];
        opts.push(`<option value="${esc(k)}" ${k === curMonth ? 'selected' : ''}>${esc(k)} (${esc(b?.scCode || 'VN001002')})</option>`);
      });
      quickSelect.innerHTML = opts.join('');
    }

    const scSelect = document.getElementById('tkScSelect');
    if (scSelect) {
      const scOptions = new Map();
      const defSc = getDefaultScCode();
      scOptions.set(defSc, window.AppStore?.getActiveBranding?.()?.shopName || `OPPO SC ${defSc}`);
      if (bucket?.scCode) {
        const matchName = bucket.kpiSc?.rows?.find((r) => r.scCode === bucket.scCode)?.scName || `OPPO SC ${bucket.scCode}`;
        scOptions.set(bucket.scCode, matchName);
      }
      (bucket?.kpiSc?.rows || []).forEach((r) => scOptions.set(r.scCode, `${r.scCode} — ${r.scName}`));
      const activeSc = bucket?.scCode || defSc;
      scSelect.innerHTML = Array.from(scOptions.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([code, label]) => {
          const text = label.startsWith(code) ? label : `${code} — ${label}`;
          return `<option value="${esc(code)}" ${code === activeSc ? 'selected' : ''}>${esc(text)}</option>`;
        })
        .join('');
    }
  }

  function renderSourceChecklist(bucket) {
    const container = document.getElementById('tkSourceChecklist');
    if (!container) return;
    const s = bucket?.sources || {};
    const items = [
      { key: 'kpiSc', label: 'KPI-SC (Tổng hợp SC)', icon: 'award' },
      { key: 'kpiKt', label: 'KPI-KT (Nhân sự KTV)', icon: 'users' },
      { key: 'tcnlkt', label: 'TCNLKT (Xanh/Đỏ)', icon: 'shield-check' },
      { key: 'serviceVolume', label: 'Service Volume', icon: 'bar-chart-2' },
      { key: 'tat', label: 'TAT / Repair (AS 1H)', icon: 'wrench' },
      { key: 'cr', label: 'CR (Dán / CSKH)', icon: 'sparkles' },
      { key: 'so', label: 'SO (Bán kèm)', icon: 'shopping-bag' },
      { key: 'tatKs', label: 'TAT-KS & NPS (Khảo sát)', icon: 'message-circle' },
      { key: 'tlcd', label: 'TLCĐ (Chẩn đoán)', icon: 'stethoscope' }
    ];

    container.innerHTML = items
      .map((it) => {
        const info = s[it.key];
        const ok = Boolean(info && info.count >= 0);
        let badgeTxt = 'Chờ nạp';
        if (ok) {
          if (it.key === 'kpiSc' && info.synthesized) badgeTxt = `Tự tính (${info.count} SC)`;
          else if (it.key === 'kpiKt' && info.synthesized) badgeTxt = `Tự tính (${info.count}/${info.totalAll || info.count} KTV)`;
          else if (it.key === 'tlcd' && info.fromRepair) badgeTxt = `Từ Repair (${info.count})`;
          else if (it.key === 'tat' && s.repair?.count) badgeTxt = `${info.count} + ${s.repair.count} Rep`;
          else badgeTxt = `${info.count} dòng`;
        }
        return `
          <div class="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            ok ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800' : 'border-slate-200 bg-slate-50/70 text-slate-500'
          }">
            <span class="inline-flex items-center gap-1.5 font-semibold truncate">
              <i data-lucide="${it.icon}" class="w-3.5 h-3.5 shrink-0"></i>
              <span class="truncate">${it.label}</span>
            </span>
            <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
              ok ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
            }">${badgeTxt}</span>
          </div>`;
      })
      .join('');

    const fileMetaEl = document.getElementById('tkLastFilesText');
    if (fileMetaEl) {
      fileMetaEl.textContent = bucket?.lastFiles?.length
        ? `File gần nhất: ${bucket.lastFiles.join(' + ')}${bucket.updatedAt ? ' • ' + new Date(bucket.updatedAt).toLocaleString('vi-VN') : ''}`
        : 'Chưa nạp file KPI Kỹ thuật cho tháng này';
    }
  }

  function renderKpiCards(report, bucket) {
    const grid = document.getElementById('tkHeroCards');
    if (!grid) return;
    if (!report || !report.hasData) {
      grid.innerHTML = `
        <div class="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
          <div class="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <i data-lucide="file-spreadsheet" class="w-6 h-6"></i>
          </div>
          <h3 class="text-base font-extrabold text-slate-900">Chưa có dữ liệu KPI Kỹ thuật cho tháng ${esc(getSelectedMonth())}</h3>
          <p class="text-xs text-slate-500 max-w-xl mx-auto leading-relaxed">
            Kéo thả hoặc chọn file tổng hợp <code>2026-KPI ... Send.xlsx</code> HOẶC chọn cùng lúc các file xuất thô từ GCSM (<code>TAT / Repair</code>, <code>CR</code>, <code>SO</code>, <code>TAT-KS</code>, <code>TLCĐ</code>, <code>Service Volume</code>) vào khung bên trên để web tự động tính toán toàn bộ số liệu và bắt lỗi thiếu tag <code>CLK/KKC</code>.
          </p>
          <div class="flex flex-wrap justify-center gap-2 pt-1">
            <button type="button" id="tkEmptyDemoBtn" class="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3.5 py-2 text-xs font-bold transition">
              <i data-lucide="flask-conical" class="w-3.5 h-3.5"></i> Xem thử mẫu thực tế Bạc Liêu T11/2026
            </button>
          </div>
        </div>`;
      document.getElementById('tkEmptyDemoBtn')?.addEventListener('click', loadDemoMonth);
      return;
    }

    const p = report.productivity;
    const sq = report.squidActual;
    const nps = report.nps;
    const tcn = report.tcnlkt;
    const tl = report.tlcd;
    const nat = report.national;

    const hrChanged = p.hrScUsed !== p.baseHrSc;
    const ksBonusBadge = sq.ksBonus > 0
      ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">+2% TAT-KS</span>'
      : '<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">+0% TAT-KS (&lt;96%)</span>';
    const gcsmBonusBadge = sq.gcsmBonus > 0
      ? `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">+${(sq.gcsmBonus * 100).toFixed(0)}% GCSM</span>`
      : '<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">+0% GCSM</span>';

    const tcnColor =
      tcn.level === 'Xanh'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : tcn.level === 'Vàng'
        ? 'bg-amber-100 text-amber-800 border-amber-200'
        : 'bg-rose-100 text-rose-700 border-rose-200';

    const preLow = tl.preRate !== null && tl.preRate < 0.9;
    const postLow = tl.postRate !== null && tl.postRate < 0.9;

    grid.innerHTML = `
      <!-- Card 1: Productivity -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-2.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Năng suất mới / SC</div>
            <div class="text-2xl font-extrabold text-slate-900 mt-0.5">${fmtNum(p.prodNew, 2)}</div>
          </div>
          ${
            p.rankNonSrc
              ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${p.rankNonSrc <= 15 ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-50 text-blue-700'}">Hạng #${p.rankNonSrc}/${p.totalNonSrc}</span>`
              : '<span class="p-2 rounded-xl bg-blue-50 text-blue-600"><i data-lucide="gauge" class="w-4 h-4"></i></span>'
          }
        </div>
        <div class="text-xs text-slate-600 space-y-1">
          <div>Quy đổi NM: <b class="text-slate-900">${fmtNum(p.realVol, 1)}</b> • Tổng: <b>${fmtNum(p.volTotal, 0)}</b></div>
          <div class="text-[11px] text-slate-500">Gập*2: ${p.findFold2} • SC*1: ${p.repairRegular} • DV*0.5: ${fmtNum(p.extraRegular, 1)}</div>
          ${nat ? `<div class="text-[11px] text-slate-500">TB VN: <b>${fmtNum(nat.prodNew, 2)}</b> • Tỷ lệ dán: <b class="text-emerald-700">${fmtPct(p.filmRate, 1)}</b></div>` : `<div class="text-[11px] text-slate-500">Tỷ lệ miếng dán: <b>${fmtPct(p.filmRate, 1)}</b> • Cancel: <b>${fmtPct(p.cancelRate, 2)}</b></div>`}
        </div>
        <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
          <span class="text-slate-500 font-medium">Chia theo Hr-SC:</span>
          <div class="inline-flex items-center gap-1">
            <input id="tkHrScInput" type="number" min="1" max="30" step="1" value="${esc(p.hrScUsed)}" class="w-12 border border-slate-300 rounded-lg px-1.5 py-0.5 text-center font-bold text-xs" title="Thử chỉnh số lượng nhân sự thực tế để xem công suất thật" />
            ${hrChanged ? `<button type="button" id="tkHrResetBtn" class="text-[10px] text-blue-600 hover:underline font-semibold">Gốc (${p.baseHrSc})</button>` : ''}
          </div>
        </div>
      </div>

      <!-- Card 2: Squid Game Final -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-2.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Squid Game Final TAT</div>
            <div class="text-2xl font-extrabold ${sq.squidFinal >= 0.96 ? 'text-emerald-700' : 'text-amber-600'} mt-0.5">${fmtPct(sq.squidFinal)}</div>
          </div>
          <span class="p-2 rounded-xl bg-emerald-50 text-emerald-600"><i data-lucide="trophy" class="w-4 h-4"></i></span>
        </div>
        <div class="flex flex-wrap gap-1.5">${ksBonusBadge}${gcsmBonusBadge}</div>
        <div class="text-[11px] text-slate-500 space-y-1">
          <div>TAT-KS: <b class="text-slate-800">${fmtPct(sq.tatKsTotalRate)}</b> (Sàn thưởng: 96%)</div>
          <div>TAT-GCSM: <b class="text-slate-800">${fmtPct(sq.tatGcsmRate)}</b> ${nat ? `• TB VN: <b>${fmtPct(nat.squidFinal)}</b>` : ''}</div>
          ${
            sq.tatKsTotalRate >= 0.96 && sq.tatKsTotalDen > 0 && sq.tatKsTotalNum / sq.tatKsTotalDen < 0.97
              ? '<div class="text-amber-700 font-semibold">Lưu ý: TAT-KS đang rất sát ngưỡng 96%!</div>'
              : ''
          }
        </div>
      </div>

      <!-- Card 3: TAT-GCSM Breakdown -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-2.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">TAT-GCSM Tổng thể</div>
            <div class="text-2xl font-extrabold text-slate-900 mt-0.5">${fmtPct(sq.tatGcsmRate)}</div>
          </div>
          <span class="p-2 rounded-xl bg-indigo-50 text-indigo-600"><i data-lucide="clock-3" class="w-4 h-4"></i></span>
        </div>
        <div class="space-y-1 text-xs text-slate-600">
          <div class="flex justify-between"><span>AS 1H (Sửa chữa):</span><b class="${sq.asRate < 0.92 ? 'text-amber-700' : 'text-slate-900'}">${sq.asPass}/${sq.asTotal} (${fmtPct(sq.asRate, 1)})</b></div>
          <div class="flex justify-between"><span>CR 1H (Dán/CSKH):</span><b>${sq.crPass}/${sq.crTotal} (${fmtPct(sq.crRate, 1)})</b></div>
          <div class="flex justify-between"><span>SO 1H (Bán kèm):</span><b>${sq.soPass}/${sq.soTotal} (${fmtPct(sq.soRate, 1)})</b></div>
        </div>
        ${
          report.missingTagCandidates.length
            ? `<div class="pt-1.5 border-t border-slate-100 text-[11px] font-semibold text-amber-700">⚠ Có ${report.missingTagCandidates.length} ca AS nghi quên gắn tag CLK/KKC!</div>`
            : `<div class="pt-1.5 border-t border-slate-100 text-[11px] text-slate-400">Tổng KL tính KPI: ${sq.gcsmTotalDen} phiếu</div>`
        }
      </div>

      <!-- Card 4: TAT-KS & NPS -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-2.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Khảo sát NPS &amp; TAT-KS</div>
            <div class="text-2xl font-extrabold text-slate-900 mt-0.5">${fmtPct(nps.rate)}</div>
          </div>
          <span class="p-2 rounded-xl bg-violet-50 text-violet-600"><i data-lucide="smile" class="w-4 h-4"></i></span>
        </div>
        <div class="space-y-1 text-xs text-slate-600">
          <div class="flex justify-between"><span>Promoter / Detractor:</span><b>${nps.promoter}/${nps.total} • <span class="${nps.detractor > 0 ? 'text-rose-600' : 'text-emerald-700'}">${nps.detractor} chê</span></b></div>
          <div class="flex justify-between"><span>KS 1H (≥96%):</span><b>${sq.tatKs1hPass}/${sq.tatKs1hTotal} (${fmtPct(sq.tatKs1hRate, 1)})</b></div>
          <div class="flex justify-between"><span>KS 5D-8D (≥99%):</span><b>${sq.tatKs5dPass}/${sq.tatKs5dTotal} (${fmtPct(sq.tatKs5dRate, 1)})</b></div>
        </div>
        <div class="pt-1.5 border-t border-slate-100 text-[11px] ${sq.needKs1hFor96 > 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'}">
          ${sq.needKs1hFor96 > 0 ? `Cần thêm ${sq.needKs1hFor96} phiếu KS 1H Đạt để về 96%` : 'KS tổng hợp đạt chuẩn thưởng'}
        </div>
      </div>

      <!-- Card 5: TCNLKT & TLCD -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between gap-2.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">TCNLKT &amp; Chẩn đoán</div>
            <div class="flex items-center gap-2 mt-0.5">
              <span class="text-2xl font-extrabold text-slate-900">${tcn.score}đ</span>
              <span class="px-2 py-0.5 rounded-full text-xs font-extrabold border ${tcnColor}">${esc(tcn.level)}</span>
            </div>
          </div>
          <span class="p-2 rounded-xl bg-amber-50 text-amber-600"><i data-lucide="stethoscope" class="w-4 h-4"></i></span>
        </div>
        <div class="space-y-1 text-xs text-slate-600">
          <div class="flex justify-between"><span>TLCĐ Trước sửa:</span><b class="${preLow ? 'text-amber-700' : 'text-slate-900'}">${tl.preRate !== null ? `${tl.preDone}/${tl.preReq} (${fmtPct(tl.preRate, 1)})` : '—'}</b></div>
          <div class="flex justify-between"><span>TLCĐ Sau sửa (≥90%):</span><b class="${postLow ? 'text-rose-600' : 'text-emerald-700'}">${tl.postRate !== null ? `${tl.postDone}/${tl.postReq} (${fmtPct(tl.postRate, 2)})` : '—'}</b></div>
          <div class="flex justify-between"><span>Hư hỏng KT / Cancel:</span><b>${p.techDmgCount} ca / ${fmtPct(p.cancelRate, 2)}</b></div>
        </div>
        <div class="pt-1.5 border-t border-slate-100 text-[11px] ${tcn.level === 'Đỏ' ? 'text-rose-600 font-semibold truncate' : 'text-slate-500 truncate'}" title="${esc(tcn.note || tcn.risks.join('; '))}">
          ${esc(tcn.note || tcn.risks[0] || 'SST, Month Exam & GKM đạt chuẩn Xanh')}
        </div>
      </div>`;

    document.getElementById('tkHrScInput')?.addEventListener('change', (e) => {
      const val = Math.max(1, Math.min(30, Number(e.target.value) || 1));
      if (!bucket.hrOverride) bucket.hrOverride = {};
      bucket.hrOverride.hrSc = val;
      bucket.hrOverride.hrTech = val;
      if (canModifyTechKpi()) persistTechKpi(false);
      renderTechKpiTab();
    });
    document.getElementById('tkHrResetBtn')?.addEventListener('click', () => {
      if (bucket.hrOverride) {
        bucket.hrOverride.hrSc = null;
        bucket.hrOverride.hrTech = null;
      }
      if (canModifyTechKpi()) persistTechKpi(false);
      renderTechKpiTab();
    });
  }

  function renderChartsAndSimulator(report, bucket) {
    const panel = document.getElementById('tkMiddleSection');
    if (!panel) return;
    if (!report || !report.hasData) {
      panel.classList.add('hidden');
      if (techChart) {
        techChart.destroy();
        techChart = null;
      }
      return;
    }
    panel.classList.remove('hidden');

    const sq = report.squidActual;
    const wi = report.squidWhatIf;
    const tl = report.tlcd;
    const nps = report.nps;
    const tcn = report.tcnlkt;

    // Render Chart.js horizontal/vertical benchmark bars
    const canvas = document.getElementById('tkRatesChart');
    if (canvas && typeof window.Chart !== 'undefined') {
      if (techChart) techChart.destroy();
      const isDark = window.HopeUI?.isDark?.();
      const gridColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
      const tickColor = isDark ? '#cbd5e1' : '#475569';

      const labels = ['AS 1H', 'CR 1H', 'SO 1H', 'TAT-GCSM', 'TAT-KS', 'Squid Final', 'NPS', 'TLCĐ Trước', 'TLCĐ Sau'];
      const vals = [
        Number((sq.asRate * 100).toFixed(2)),
        Number((sq.crRate * 100).toFixed(2)),
        Number((sq.soRate * 100).toFixed(2)),
        Number((sq.tatGcsmRate * 100).toFixed(2)),
        Number((sq.tatKsTotalRate * 100).toFixed(2)),
        Number((sq.squidFinal * 100).toFixed(2)),
        Number((nps.rate * 100).toFixed(2)),
        tl.preRate !== null ? Number((tl.preRate * 100).toFixed(2)) : 0,
        tl.postRate !== null ? Number((tl.postRate * 100).toFixed(2)) : 0
      ];
      const colors = vals.map((v, idx) => {
        if (idx === 7 && tl.preRate === null) return 'rgba(148,163,184,0.35)';
        if (v >= 96) return '#10b981';
        if (v >= 90) return '#3b82f6';
        return '#f59e0b';
      });

      techChart = new window.Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Tỷ lệ đạt (%)',
              data: vals,
              backgroundColor: colors,
              borderRadius: 8,
              barPercentage: 0.62
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.parsed.y}%`
              }
            }
          },
          scales: {
            y: {
              min: 0,
              max: 100,
              grid: { color: gridColor },
              ticks: { color: tickColor, callback: (v) => `${v}%` }
            },
            x: {
              grid: { display: false },
              ticks: { color: tickColor, font: { size: 11, weight: '600' } }
            }
          }
        }
      });
    }

    // Update TCNLKT calculator inputs & status box
    const sstEl = document.getElementById('tkInputSst');
    const examEl = document.getElementById('tkInputExam');
    const gkmEl = document.getElementById('tkInputGkm');
    const noteEl = document.getElementById('tkInputTcnNote');

    if (sstEl && document.activeElement !== sstEl) sstEl.value = bucket?.manualTcnlkt?.sst ?? tcn.sst;
    if (examEl && document.activeElement !== examEl) examEl.value = bucket?.manualTcnlkt?.exam ?? tcn.exam;
    if (gkmEl && document.activeElement !== gkmEl) gkmEl.value = bucket?.manualTcnlkt?.gkm ?? Number((tcn.gkmPct || 0).toFixed(1));
    if (noteEl && document.activeElement !== noteEl) noteEl.value = bucket?.manualTcnlkt?.note ?? tcn.note ?? '';

    renderTcnlktPreviewBox();

    // Update What-If CLK/KKC box
    const whatIfEl = document.getElementById('tkWhatIfBox');
    if (whatIfEl) {
      const missCount = report.missingTagCandidates.length;
      if (missCount > 0) {
        whatIfEl.innerHTML = `
          <div class="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1.5 text-xs">
            <div class="flex items-center justify-between gap-2 font-bold text-amber-900">
              <span>Giả lập nếu gắn chuẩn tag CLK / KKC cho ${missCount} ca:</span>
              <span class="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px]">AS 1H: ${fmtPct(sq.asRate)} → ${fmtPct(wi.asRate)}</span>
            </div>
            <div class="text-[11px] text-amber-800">
              • TAT-GCSM tăng từ <b>${fmtPct(sq.tatGcsmRate)}</b> lên <b>${fmtPct(wi.tatGcsmRate)}</b> • Squid Game Final: <b>${fmtPct(sq.squidFinal)}</b> → <b>${fmtPct(wi.squidFinal)}</b>.
            </div>
          </div>`;
      } else {
        whatIfEl.innerHTML = `
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800 flex items-center gap-2">
            <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0"></i>
            <span>Không phát hiện ca AS quá giờ nào có ghi chú chờ LK / KKC bị thiếu tag chuẩn.</span>
          </div>`;
      }
    }
  }

  function renderTcnlktPreviewBox() {
    const box = document.getElementById('tkTcnlktResultBox');
    if (!box || !window.TechKpiEngine) return;
    const sst = Number(document.getElementById('tkInputSst')?.value ?? 100);
    const exam = Number(document.getElementById('tkInputExam')?.value ?? 92);
    const gkm = Number(document.getElementById('tkInputGkm')?.value ?? 100);
    const ev = window.TechKpiEngine.evaluateTcnlkt({ sst, exam, gkm });

    const pillCls =
      ev.level === 'Xanh'
        ? 'bg-emerald-600 text-white'
        : ev.level === 'Vàng'
        ? 'bg-amber-500 text-white'
        : 'bg-rose-600 text-white';

    box.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <div class="text-xs text-slate-600">
          SST (40%): <b>${ev.sstPts}đ</b> • Exam (40%): <b>${ev.examPts}đ</b> • GKM (20%): <b>${ev.gkmPts}đ</b>
        </div>
        <span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold ${pillCls}">${ev.score} điểm • ${ev.level}</span>
      </div>
      ${
        ev.risks.length
          ? `<div class="mt-1.5 text-[11px] font-semibold ${ev.level === 'Đỏ' ? 'text-rose-600' : 'text-amber-700'}">${esc(ev.risks.join(' • '))}</div>`
          : '<div class="mt-1.5 text-[11px] font-semibold text-emerald-700">Đạt chuẩn Xanh TCNLKT (100/100 khi giữ đủ GKM ≥95% &amp; Exam ≥92).</div>'
      }`;
  }

  function renderTechniciansTable(report) {
    const tbody = document.getElementById('tkTechTableBody');
    const wrap = document.getElementById('tkTechSection');
    if (!tbody || !wrap) return;
    if (!report || !report.hasData) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');

    const scTechList = report.technicians || [];
    const allTechList = report.allTechnicians || scTechList;
    const scopeWrap = document.getElementById('tkTechScopeWrap');
    if (scopeWrap) {
      if (allTechList.length > scTechList.length) {
        scopeWrap.innerHTML = `
          <div class="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
            <button type="button" id="tkTechScBtn" class="px-2.5 py-1 rounded-md font-semibold ${techScope === 'sc' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">${esc(report.scCode)} (${scTechList.length})</button>
            <button type="button" id="tkTechAllBtn" class="px-2.5 py-1 rounded-md font-semibold ${techScope === 'all' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">Toàn bộ KPI-KT (${allTechList.length})</button>
          </div>`;
        document.getElementById('tkTechScBtn')?.addEventListener('click', () => {
          techScope = 'sc';
          renderTechniciansTable(report);
        });
        document.getElementById('tkTechAllBtn')?.addEventListener('click', () => {
          techScope = 'all';
          renderTechniciansTable(report);
        });
      } else {
        scopeWrap.innerHTML = '';
      }
    }

    const list = techScope === 'all' && allTechList.length ? allTechList.slice(0, 200) : scTechList;
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="py-5 text-center text-xs text-slate-400">Chưa có dữ liệu nhân sự KTV chi tiết.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map((t) => {
        const displayName = t.isRollupBlank ? 'Tổng hợp phiếu SO/CR chưa gán mã KTV' : t.staffName || t.staffCode || 'Chưa xác định';
        const rankBadge = t.rankNonSrc
          ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">#${t.rankNonSrc}/${t.totalNonSrc}</span>`
          : t.rankAll
          ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">#${t.rankAll}/${t.totalAll}</span>`
          : '';
        const foldTotal = (t.findFold2 || 0) + (t.soFindN || 0);
        const extraTotal = (t.extraRegular || 0) + (t.soRegular || 0);
        const isOtherSc = techScope === 'all' && t.scCode && t.scCode !== report.scCode;
        const tcnBadge = t.tcnlktScore != null
          ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
              t.tcnlktLevel === 'Xanh'
                ? 'bg-emerald-100 text-emerald-800'
                : t.tcnlktLevel === 'Vàng'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-rose-100 text-rose-700'
            }">${t.tcnlktScore} ${esc(t.tcnlktLevel)}</span>`
          : '<span class="text-slate-400">—</span>';

        return `
          <tr class="${isOtherSc ? 'hover:bg-slate-50' : t.scCode === report.scCode && techScope === 'all' ? 'bg-emerald-50/50 hover:bg-emerald-50/80' : 'hover:bg-slate-50'} border-b border-slate-100">
            <td class="py-2.5 px-3">
              <div class="font-bold text-slate-800 text-xs">${esc(displayName)}</div>
              <div class="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                ${techScope === 'all' && t.scCode ? `<span class="font-semibold text-slate-500">${esc(t.scCode)}</span>` : ''}
                ${t.staffCode ? `<code>${esc(t.staffCode)}</code>` : ''}
                ${rankBadge}
              </div>
            </td>
            <td class="py-2.5 px-3 text-right font-extrabold text-emerald-700">${fmtNum(t.realVol, 1)}</td>
            <td class="py-2.5 px-3 text-right text-xs text-slate-600" title="SV Find N: ${t.findFold2 || 0} | SO Find N*2: ${t.soFindN || 0}">${fmtNum(foldTotal, 1)}</td>
            <td class="py-2.5 px-3 text-right text-xs text-slate-700 font-semibold">${fmtNum(t.repairRegular || 0, 0)}</td>
            <td class="py-2.5 px-3 text-right text-xs text-slate-600" title="DV cộng thêm: ${fmtNum(t.extraRegular || 0, 1)} | SO thường*0.5: ${fmtNum(t.soRegular || 0, 1)}">${fmtNum(extraTotal, 1)}</td>
            <td class="py-2.5 px-3 text-right text-xs">${t.asTotal ? `${t.asPass}/${t.asTotal} (${fmtPct(t.asRate, 1)})` : '—'}</td>
            <td class="py-2.5 px-3 text-right text-xs">${t.crTotal ? `${t.crPass}/${t.crTotal} (${fmtPct(t.crRate, 0)})` : '—'}</td>
            <td class="py-2.5 px-3 text-right text-xs">${t.ks1hTotal ? `${t.ks1hPass}/${t.ks1hTotal}` : '—'} / ${t.ks5dTotal ? `${t.ks5dPass}/${t.ks5dTotal}` : '—'}</td>
            <td class="py-2.5 px-3 text-right font-bold text-slate-900">${fmtPct(t.squidFinal)}</td>
            <td class="py-2.5 px-3 text-center">${tcnBadge}</td>
          </tr>`;
      })
      .join('');
  }

  function renderAuditPanel(report) {
    const wrap = document.getElementById('tkAuditSection');
    const body = document.getElementById('tkAuditBody');
    if (!wrap || !body) return;
    if (!report || !report.hasData) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');

    const counts = {
      missing_tag: report.missingTagCandidates.length,
      tat_fails: report.tatFails.length,
      ks_outliers: report.ksOutliers.length,
      tlcd_fails: report.tlcd.fails.length,
      leaderboard: report.leaderboard.length
    };

    document.querySelectorAll('.tk-audit-tab-btn').forEach((btn) => {
      const k = btn.getAttribute('data-audit-tab');
      const active = k === activeAuditTab;
      btn.className = active
        ? 'tk-audit-tab-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow-sm'
        : 'tk-audit-tab-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100';
      const badge = btn.querySelector('.tk-audit-count');
      if (badge) badge.textContent = String(counts[k] ?? 0);
    });

    if (activeAuditTab === 'missing_tag' || activeAuditTab === 'tat_fails') {
      const rows = activeAuditTab === 'missing_tag' ? report.missingTagCandidates : report.tatFails;
      if (!rows.length) {
        body.innerHTML = `<div class="p-6 text-center text-xs text-slate-400">${activeAuditTab === 'missing_tag' ? 'Không phát hiện phiếu AS rớt TAT 1H nào nghi quên tag CLK/KKC.' : 'Không có phiếu AS / CR / SO nào rớt TAT 1H.'}</div>`;
        return;
      }
      body.innerHTML = `
        <div class="overflow-x-auto">
          <table class="min-w-full text-xs">
            <thead class="bg-slate-50 text-slate-600">
              <tr>
                <th class="py-2 px-3 text-left">Loại</th>
                <th class="py-2 px-3 text-left">Mã phiếu</th>
                <th class="py-2 px-3 text-left">Model / Sản phẩm</th>
                <th class="py-2 px-3 text-left">Nhân sự</th>
                <th class="py-2 px-3 text-right">Thời gian</th>
                <th class="py-2 px-3 text-left">Ghi chú (Remark) &amp; Chẩn đoán</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${rows
                .map(
                  (f) => `
                <tr class="${f.suspectMissingTag ? 'bg-amber-50/70' : 'hover:bg-slate-50'}">
                  <td class="py-2 px-3 font-bold">${esc(f.kind)}</td>
                  <td class="py-2 px-3 font-mono text-[11px] font-semibold text-slate-800">${esc(f.orderNo)}</td>
                  <td class="py-2 px-3">${esc(f.model)}</td>
                  <td class="py-2 px-3">${esc(f.staff)}</td>
                  <td class="py-2 px-3 text-right whitespace-nowrap">
                    <span class="font-bold text-rose-600">${fmtNum(f.hours, 2)}h</span>
                    <span class="block text-[10px] text-slate-400">Vượt +${f.overMinutes}p (ngưỡng ${f.limit}h)</span>
                  </td>
                  <td class="py-2 px-3 max-w-md">
                    <div class="text-slate-700">${esc(f.remark || '(Trống)')}</div>
                    ${
                      f.suspectMissingTag
                        ? '<span class="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">Gợi ý: Thêm mã CLK / KKC in hoa để được hệ thống loại trừ!</span>'
                        : f.overMinutes <= 10
                        ? '<span class="inline-block mt-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">Lố nhẹ sát ngưỡng — lưu ý khóa phiếu đúng hạn</span>'
                        : ''
                    }
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`;
    } else if (activeAuditTab === 'ks_outliers') {
      const rows = report.ksOutliers;
      if (!rows.length) {
        body.innerHTML = '<div class="p-6 text-center text-xs text-slate-400">Tất cả phiếu khảo sát TAT-KS &amp; NPS đều đạt 9–10 điểm và đúng hạn.</div>';
        return;
      }
      body.innerHTML = `
        <div class="overflow-x-auto">
          <table class="min-w-full text-xs">
            <thead class="bg-slate-50 text-slate-600">
              <tr>
                <th class="py-2 px-3 text-left">Mã phiếu</th>
                <th class="py-2 px-3 text-left">Model</th>
                <th class="py-2 px-3 text-center">Điểm NPS</th>
                <th class="py-2 px-3 text-center">Loại NPS</th>
                <th class="py-2 px-3 text-left">Trạng thái TAT-KS</th>
                <th class="py-2 px-3 text-left">Ý kiến khách hàng / Remark</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${rows
                .map(
                  (r) => `
                <tr class="hover:bg-slate-50">
                  <td class="py-2 px-3 font-mono text-[11px] font-semibold">${esc(r.orderId)}</td>
                  <td class="py-2 px-3">${esc(r.model)}</td>
                  <td class="py-2 px-3 text-center font-extrabold ${r.score <= 6 ? 'text-rose-600' : r.score <= 8 ? 'text-amber-700' : 'text-emerald-700'}">${r.score ?? '—'}</td>
                  <td class="py-2 px-3 text-center">${r.isNpsTicket ? (r.score <= 6 ? '<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">Detractor</span>' : r.score <= 8 ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">Passive</span>' : 'Promoter') : '<span class="text-slate-400">SO (Không tính NPS)</span>'}</td>
                  <td class="py-2 px-3">${r.is1hFail ? `<span class="text-rose-600 font-bold">Rớt 1H (${esc(r.eval1h)})</span>` : r.is5dFail ? `<span class="text-rose-600 font-bold">Rớt 5D-8D (${esc(r.eval5d)})</span>` : '<span class="text-emerald-700">Đạt TAT-KS</span>'}</td>
                  <td class="py-2 px-3 max-w-md text-slate-700">${esc(r.feedback || r.remark || '—')}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`;
    } else if (activeAuditTab === 'tlcd_fails') {
      const rows = report.tlcd.fails;
      if (!rows.length) {
        body.innerHTML = '<div class="p-6 text-center text-xs text-slate-400">Không có ca nào bị thiếu chẩn đoán TLCĐ.</div>';
        return;
      }
      body.innerHTML = `
        <div class="overflow-x-auto">
          <table class="min-w-full text-xs">
            <thead class="bg-slate-50 text-slate-600">
              <tr>
                <th class="py-2 px-3 text-left">Giai đoạn</th>
                <th class="py-2 px-3 text-left">Mã phiếu</th>
                <th class="py-2 px-3 text-left">Model</th>
                <th class="py-2 px-3 text-left">Kỹ thuật</th>
                <th class="py-2 px-3 text-left">Lỗi máy</th>
                <th class="py-2 px-3 text-left">Nguyên nhân chưa test</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${rows
                .map(
                  (f) => `
                <tr class="hover:bg-slate-50">
                  <td class="py-2 px-3 font-bold ${f.stage.includes('Trước') ? 'text-amber-700' : 'text-slate-700'}">${esc(f.stage)}</td>
                  <td class="py-2 px-3 font-mono text-[11px]">${esc(f.orderNo)}</td>
                  <td class="py-2 px-3">${esc(f.model)}</td>
                  <td class="py-2 px-3">${esc(f.staff)}</td>
                  <td class="py-2 px-3">${esc(f.fault || '—')}</td>
                  <td class="py-2 px-3 text-rose-700 font-medium">${esc(translateReason(f.reason))}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`;
    } else if (activeAuditTab === 'leaderboard') {
      const allRows = report.leaderboard || [];
      if (!allRows.length) {
        body.innerHTML = '<div class="p-6 text-center text-xs text-slate-400">Nạp file tổng hợp <code>KPI...Send.xlsx</code> để xem bảng xếp hạng toàn quốc &amp; cụm ĐBSCL.</div>';
        return;
      }
      const rows = leaderboardScope === 'dbscl' ? allRows.filter((r) => MEKONG_CODES.has(r.scCode) || r.scCode === report.scCode) : allRows;
      body.innerHTML = `
        <div class="p-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="font-semibold text-slate-600">Bảng KPI-SC (${rows.length} trung tâm):${rows.some((x) => x.hrEstimated) ? ' <span class="text-amber-700 font-normal">(Hr* ước tính từ KTV sửa chữa nếu thiếu sheet Hr)</span>' : ''}</span>
          <div class="inline-flex rounded-lg bg-slate-100 p-0.5">
            <button type="button" id="tkLbDbsclBtn" class="px-2.5 py-1 rounded-md font-semibold ${leaderboardScope === 'dbscl' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">Cụm ĐBSCL</button>
            <button type="button" id="tkLbAllBtn" class="px-2.5 py-1 rounded-md font-semibold ${leaderboardScope === 'all' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}">Toàn quốc (${allRows.length})</button>
          </div>
        </div>
        <div class="overflow-x-auto max-h-[420px]">
          <table class="min-w-full text-xs">
            <thead class="bg-slate-50 text-slate-600 sticky top-0">
              <tr>
                <th class="py-2 px-3 text-center">Hạng</th>
                <th class="py-2 px-3 text-left">SC</th>
                <th class="py-2 px-3 text-right">Hr</th>
                <th class="py-2 px-3 text-right">Năng suất mới</th>
                <th class="py-2 px-3 text-right">Quy đổi NM</th>
                <th class="py-2 px-3 text-right">Vol Tổng</th>
                <th class="py-2 px-3 text-right">Tỷ lệ MD</th>
                <th class="py-2 px-3 text-right">Cancel</th>
                <th class="py-2 px-3 text-right">TAT-GCSM</th>
                <th class="py-2 px-3 text-right">TAT-KS</th>
                <th class="py-2 px-3 text-right">Squid Final</th>
                <th class="py-2 px-3 text-right">NPS</th>
                <th class="py-2 px-3 text-center">TCNLKT</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${rows
                .map((r) => {
                  const isCur = r.scCode === report.scCode;
                  const tcnBadge = r.tcnlkt
                    ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold ${r.tcnlkt.level === 'Xanh' ? 'bg-emerald-100 text-emerald-800' : r.tcnlkt.level === 'Vàng' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700'}">${r.tcnlkt.score} ${esc(r.tcnlkt.level)}</span>`
                    : '—';
                  return `
                    <tr class="${isCur ? 'bg-emerald-50/70 font-semibold' : 'hover:bg-slate-50'}">
                      <td class="py-2 px-3 text-center font-bold">#${r.rankCalc || r.rank}</td>
                      <td class="py-2 px-3"><code>${esc(r.scCode)}</code> ${esc(r.scName)}${isCur ? ' <span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px]">Đang xem</span>' : ''}</td>
                      <td class="py-2 px-3 text-right">${r.hrSc}${r.hrEstimated ? '*' : ''}</td>
                      <td class="py-2 px-3 text-right font-extrabold text-emerald-700">${fmtNum(r.prodNew, 2)}</td>
                      <td class="py-2 px-3 text-right">${fmtNum(r.realVol, 1)}</td>
                      <td class="py-2 px-3 text-right">${fmtNum(r.volTotal, 0)}</td>
                      <td class="py-2 px-3 text-right">${fmtPct(r.filmRate, 1)}</td>
                      <td class="py-2 px-3 text-right">${fmtPct(r.cancelRate, 2)}</td>
                      <td class="py-2 px-3 text-right">${fmtPct(r.tatGcsmRate, 1)}</td>
                      <td class="py-2 px-3 text-right">${fmtPct(r.tatKsTotalRate, 1)}</td>
                      <td class="py-2 px-3 text-right font-bold">${fmtPct(r.squidFinal)}</td>
                      <td class="py-2 px-3 text-right">${fmtPct(r.npsRate)}</td>
                      <td class="py-2 px-3 text-center">${tcnBadge}</td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`;

      document.getElementById('tkLbDbsclBtn')?.addEventListener('click', () => {
        leaderboardScope = 'dbscl';
        renderAuditPanel(report);
      });
      document.getElementById('tkLbAllBtn')?.addEventListener('click', () => {
        leaderboardScope = 'all';
        renderAuditPanel(report);
      });
    }
  }

  function renderTechKpiTab() {
    if (!window.AppStore?.state?.data || !window.TechKpiEngine) return;
    const bucket = getActiveBucket();
    populateMonthAndScControls(bucket);
    renderSourceChecklist(bucket);

    const sc = document.getElementById('tkScSelect')?.value || bucket?.scCode || getDefaultScCode();
    const report = bucket ? window.TechKpiEngine.computeReport(bucket, { scCode: sc }) : null;

    const modeBadge = document.getElementById('tkModeBadge');
    if (modeBadge) {
      modeBadge.textContent = report?.hasData ? report.modeLabel : 'Chưa nạp dữ liệu tháng này';
    }

    renderKpiCards(report, bucket);
    renderChartsAndSimulator(report, bucket);
    renderTechniciansTable(report);
    renderAuditPanel(report);
    if (window.lucide) window.lucide.createIcons();
  }
  window.renderTechKpiTab = renderTechKpiTab;

  async function processUploadedFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => /\.(xlsx|xlsm|xlsb|xls|csv|ods)$/i.test(f.name || ''));
    if (!files.length) {
      window.showToast?.('Hãy chọn file bảng tính hợp lệ (.xlsx, .xlsm, .xlsb, .xls, .csv).', 'error');
      return;
    }
    if (!canModifyTechKpi()) {
      window.showToast?.('Không gian này đang ở chế độ Chỉ đọc hoặc bạn chưa có quyền chỉnh sửa.', 'error');
      return;
    }

    renderLoadingOverlay(true, `Đang đọc ${files.map((f) => f.name).join(', ')}...`);
    await new Promise((resolve) => setTimeout(resolve, 40));

    try {
      const targetSc = document.getElementById('tkScSelect')?.value || getDefaultScCode();
      const root = ensureTechKpiRootState();
      const prevMonth = getSelectedMonth();
      const isFullSend = files.some((f) => /send|kpi/i.test(f.name));

      const incoming = await window.TechKpiEngine.ingestFiles(files, {
        scCode: targetSc
      });

      const targetMonth = incoming.detectedMonth || prevMonth;
      const monthInput = document.getElementById('tkMonthInput');
      if (monthInput) monthInput.value = targetMonth;
      root.selectedMonth = targetMonth;

      // Choose scCode prioritizing configured SC if present in availableScs
      let chosenSc = targetSc;
      if (incoming.availableScs.length && !incoming.availableScs.some((x) => x.scCode === chosenSc)) {
        chosenSc = incoming.availableScs[0].scCode;
      }

      // If switching from Send.xlsx, Demo, or a full 8-sheet workbook, replace cleanly
      const existing = isFullSend || root.months[targetMonth]?.isDemo || Boolean(incoming.kpiSc && incoming.kpiKt) ? null : root.months[targetMonth];
      root.months[targetMonth] = window.TechKpiEngine.buildCompactBucket(existing, incoming, chosenSc);

      persistTechKpi(true);
      renderTechKpiTab();
      window.showToast?.(
        `Đã tính xong KPI Kỹ thuật tháng ${targetMonth} cho ${chosenSc} (${Array.from(incoming.detectedTypes).join(', ')}).`
      );
    } catch (err) {
      console.error('Tech KPI ingest error:', err);
      window.showToast?.(err.message || 'Không đọc được file KPI Kỹ thuật.', 'error');
    } finally {
      renderLoadingOverlay(false);
    }
  }

  function loadDemoMonth() {
    if (!window.TechKpiEngine) return;
    if (!canModifyTechKpi()) {
      window.showToast?.('Không gian này ở chế độ Chỉ đọc.', 'error');
      return;
    }
    const root = ensureTechKpiRootState();
    const ym = '2026-11';
    const sc = getDefaultScCode();
    root.selectedMonth = ym;
    const monthInput = document.getElementById('tkMonthInput');
    if (monthInput) monthInput.value = ym;
    root.months[ym] = window.TechKpiEngine.buildDemoBucket(sc);
    persistTechKpi(false);
    renderTechKpiTab();
    window.showToast?.('Đã nạp dữ liệu mẫu kiểm thử Bạc Liêu T11/2026.');
  }

  function setupTechKpiEvents() {
    if (mounted) return;
    mounted = true;

    const dropzone = document.getElementById('tkDropzone');
    const fileInput = document.getElementById('tkFilesInput');

    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) processUploadedFiles(e.target.files);
      e.target.value = '';
    });

    if (dropzone) {
      ['dragenter', 'dragover'].forEach((ev) => {
        dropzone.addEventListener(ev, (e) => {
          e.preventDefault();
          dropzone.classList.add('border-emerald-500', 'bg-emerald-50/70');
        });
      });
      ['dragleave', 'drop'].forEach((ev) => {
        dropzone.addEventListener(ev, (e) => {
          e.preventDefault();
          dropzone.classList.remove('border-emerald-500', 'bg-emerald-50/70');
        });
      });
      dropzone.addEventListener('drop', (e) => {
        if (e.dataTransfer?.files?.length) processUploadedFiles(e.dataTransfer.files);
      });
    }

    document.getElementById('tkMonthInput')?.addEventListener('change', (e) => {
      const root = ensureTechKpiRootState();
      if (root && e.target.value) root.selectedMonth = e.target.value;
      renderTechKpiTab();
    });

    document.getElementById('tkSavedMonthsSelect')?.addEventListener('change', (e) => {
      const ym = e.target.value;
      if (!ym) return;
      const root = ensureTechKpiRootState();
      if (root) root.selectedMonth = ym;
      const monthInput = document.getElementById('tkMonthInput');
      if (monthInput) monthInput.value = ym;
      renderTechKpiTab();
    });

    document.getElementById('tkScSelect')?.addEventListener('change', (e) => {
      const bucket = getActiveBucket();
      if (bucket) {
        bucket.scCode = e.target.value.toUpperCase();
        if (canModifyTechKpi()) persistTechKpi(false);
      }
      renderTechKpiTab();
    });

    document.getElementById('tkLoadDemoBtn')?.addEventListener('click', loadDemoMonth);

    document.getElementById('tkSyncFromSalesGcsmBtn')?.addEventListener('click', () => {
      if (!canModifyTechKpi()) {
        window.showToast?.('Không gian hiện tại ở chế độ Chỉ đọc.', 'error');
        return;
      }
      const gcsm = window.AppStore?.state?.data?.gcsmRecords || [];
      if (!gcsm.length) {
        window.showToast?.('Chưa có giao dịch GCSM SO nào ở tab Bán hàng.', 'error');
        return;
      }
      try {
        const root = ensureTechKpiRootState();
        const ym = getSelectedMonth();
        const sc = document.getElementById('tkScSelect')?.value || getDefaultScCode();
        root.months[ym] = window.TechKpiEngine.buildFromAppGcsmRecords(gcsm, root.months[ym], sc);
        persistTechKpi(true);
        renderTechKpiTab();
        window.showToast?.(`Đã đồng bộ phiếu SO tháng ${ym} từ dữ liệu GCSM SO hiện tại.`);
      } catch (err) {
        window.showToast?.(err.message || 'Không đồng bộ được từ GCSM SO.', 'error');
      }
    });

    document.getElementById('tkExportExcelBtn')?.addEventListener('click', () => {
      const bucket = getActiveBucket();
      if (!bucket) {
        window.showToast?.('Chưa có dữ liệu KPI Kỹ thuật để xuất.', 'error');
        return;
      }
      const sc = document.getElementById('tkScSelect')?.value || bucket.scCode;
      const report = window.TechKpiEngine.computeReport(bucket, { scCode: sc });
      if (!report?.hasData) {
        window.showToast?.('Chưa có số liệu hợp lệ để xuất Excel.', 'error');
        return;
      }
      const fileName = window.TechKpiEngine.exportReportToExcel(report, getSelectedMonth());
      window.showToast?.(`Đã xuất file ${fileName}`);
    });

    document.getElementById('tkClearMonthBtn')?.addEventListener('click', () => {
      if (!canModifyTechKpi()) {
        window.showToast?.('Không gian này ở chế độ Chỉ đọc.', 'error');
        return;
      }
      const ym = getSelectedMonth();
      const root = ensureTechKpiRootState();
      if (!root?.months?.[ym]) {
        window.showToast?.(`Tháng ${ym} chưa có dữ liệu để xóa.`, 'info');
        return;
      }
      if (!window.confirm(`Xóa toàn bộ dữ liệu KPI Kỹ thuật của tháng ${ym}?`)) return;
      delete root.months[ym];
      persistTechKpi(false);
      renderTechKpiTab();
      window.showToast?.(`Đã xóa dữ liệu KPI Kỹ thuật tháng ${ym}.`, 'info');
    });

    // TCNLKT live inputs & save button
    ['tkInputSst', 'tkInputExam', 'tkInputGkm'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', renderTcnlktPreviewBox);
    });

    document.getElementById('tkSaveTcnlktBtn')?.addEventListener('click', () => {
      if (!canModifyTechKpi()) {
        window.showToast?.('Không gian này ở chế độ Chỉ đọc.', 'error');
        return;
      }
      const bucket = getActiveBucket();
      if (!bucket) {
        window.showToast?.('Hãy nạp ít nhất 1 file dữ liệu hoặc xem mẫu trước khi lưu TCNLKT.', 'error');
        return;
      }
      bucket.manualTcnlkt = {
        sst: Number(document.getElementById('tkInputSst')?.value ?? 100),
        exam: Number(document.getElementById('tkInputExam')?.value ?? 92),
        gkm: Number(document.getElementById('tkInputGkm')?.value ?? 100),
        note: String(document.getElementById('tkInputTcnNote')?.value || '').trim(),
        userEdited: true
      };
      // Sync into tcnlkt.scList if loaded so computeReport picks updated score immediately
      if (bucket.tcnlkt?.scList) {
        const idx = bucket.tcnlkt.scList.findIndex((x) => x.scCode === bucket.scCode);
        const ev = window.TechKpiEngine.evaluateTcnlkt(bucket.manualTcnlkt);
        if (idx >= 0) {
          bucket.tcnlkt.scList[idx] = { ...bucket.tcnlkt.scList[idx], ...ev, sst: ev.sst, exam: ev.exam, gkmPct: ev.gkmPct };
        }
      }
      persistTechKpi(true);
      renderTechKpiTab();
      window.showToast?.('Đã lưu điểm TCNLKT và đồng bộ.');
    });

    // Audit sub-tab switching
    document.querySelectorAll('.tk-audit-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeAuditTab = btn.getAttribute('data-audit-tab') || 'missing_tag';
        const bucket = getActiveBucket();
        const sc = document.getElementById('tkScSelect')?.value || bucket?.scCode || getDefaultScCode();
        const report = bucket ? window.TechKpiEngine.computeReport(bucket, { scCode: sc }) : null;
        if (report) renderAuditPanel(report);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupTechKpiEvents();
    renderTechKpiTab();
  });
})();
