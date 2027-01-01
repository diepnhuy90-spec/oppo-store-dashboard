/* Tra cứu & Máy tính Trả góp 0% (Home Credit & HD Saison) — CTKM Tháng 01/2027 */
(() => {
  const root = document.getElementById('promotionInstallmentApp');
  if (!root) return;

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmtVnd = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return '—';
    return new Intl.NumberFormat('vi-VN').format(Math.round(num)) + ' ₫';
  };

  const normText = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const STORAGE_KEY = 'oppo_promo_installment_t01_2027_v1';

  function loadDataset() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.records) && parsed.records.length) return parsed;
      }
    } catch (e) { /* ignore */ }
    return window.OPPO_INSTALLMENT_T01 || { records: [], remarks: [] };
  }

  let dataset = loadDataset();
  let state = {
    series: 'ALL',
    filter: 'ALL',
    search: '',
    viewMode: 'cards', // 'cards' | 'table'
    calcIdx: null,
    calcPartner: 'hc', // 'hc' | 'hd'
    calcPlanIdx: 0,
    calcTerm: 6,
    calcCustomPrice: 0,
    calcCustomDownPct: null // null = dùng % mặc định của gói
  };

  function hasZeroDown(item) {
    return (item.hc || []).some((p) => p.down === 0);
  }

  function maxTermOf(item) {
    const all = [...(item.hc || []), ...(item.hd || [])].flatMap((p) => p.terms || []);
    return all.length ? Math.max(...all) : 0;
  }

  function formatPlanLine(p) {
    return `Trả trước ${p.down}% • ${p.terms.join('/')} tháng • 0%`;
  }

  function getActivePlans(item, partner) {
    return partner === 'hd' ? (item.hd || []) : (item.hc || []);
  }

  function copyInstallmentQuote(item, opts) {
    const partnerName = opts.partner === 'hd' ? 'HD Saison' : 'Home Credit';
    const price = opts.price || 0;
    const downAmt = Math.round((price * opts.downPct) / 100);
    const loanAmt = Math.max(0, price - downAmt);
    const monthly = opts.term > 0 ? Math.round(loanAmt / opts.term) : 0;

    const lines = [
      `💳 BÁO GIÁ TRẢ GÓP 0% — OPPO ${item.model} (T01/2027)`,
      `• Mã CPH: ${item.cph}`,
      `• Công ty tài chính: ${partnerName}`,
      `• Giá máy tính trả góp: ${fmtVnd(price)}`,
      `• Trả trước (${opts.downPct}%): ${fmtVnd(downAmt)}`,
      `• Khoản vay (0% lãi suất): ${fmtVnd(loanAmt)}`,
      `• Kỳ hạn: ${opts.term} tháng`,
      `👉 GÓP MỖI THÁNG: ~${fmtVnd(monthly)} / tháng`
    ];
    if (item.effectiveFrom) {
      lines.push(`📅 Lưu ý: Model áp dụng trả góp từ ${item.effectiveFrom}`);
    }
    if (opts.downPct === 0) {
      lines.push(`ℹ️ Gói trả trước 0%: Hồ sơ có thể được duyệt 0% hoặc duyệt trả trước 10%–30% tùy thẩm định.`);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lines.join('\n')).then(() => {
        if (typeof window.showToast === 'function') window.showToast('Đã copy lịch trả góp gửi Zalo cho khách!');
      }).catch(() => {});
    }
  }

  function openCalculator(idx) {
    const item = dataset.records[idx];
    if (!item) return;
    state.calcIdx = idx;
    state.calcPartner = (item.hc || []).length ? 'hc' : 'hd';
    state.calcPlanIdx = 0;
    const plans = getActivePlans(item, state.calcPartner);
    const firstPlan = plans[0] || { down: 30, terms: [6] };
    state.calcTerm = firstPlan.terms[firstPlan.terms.length - 1] || 6;
    state.calcCustomPrice = item.price || item.refPrice || 0;
    state.calcCustomDownPct = null;
    renderCalcModal();
  }

  function renderCalcModal() {
    let modal = document.getElementById('installmentCalcModal');
    if (state.calcIdx === null || !dataset.records[state.calcIdx]) {
      if (modal) modal.remove();
      return;
    }
    const item = dataset.records[state.calcIdx];
    const plans = getActivePlans(item, state.calcPartner);
    const activePlan = plans[state.calcPlanIdx] || plans[0] || { down: 30, terms: [6] };
    if (!activePlan.terms.includes(state.calcTerm)) {
      state.calcTerm = activePlan.terms[activePlan.terms.length - 1] || 6;
    }

    const downPct = state.calcCustomDownPct !== null ? state.calcCustomDownPct : activePlan.down;
    const price = Math.max(0, Number(state.calcCustomPrice) || 0);
    const downAmt = Math.round((price * downPct) / 100);
    const loanAmt = Math.max(0, price - downAmt);
    const monthly = state.calcTerm > 0 ? Math.round(loanAmt / state.calcTerm) : 0;

    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'installmentCalcModal';
      modal.className = 'fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5';
      document.body.appendChild(modal);
    }

    const downChoices = [0, 10, 20, 30, 40, 50].filter((d) => d >= activePlan.down);

    modal.innerHTML = `
      <div class="bg-white rounded-2xl border border-[#046A38]/25 shadow-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto">
        <div class="sticky top-0 z-10 bg-gradient-to-r from-[#024B27] via-[#046A38] to-[#008B56] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-100">Máy Tính Trả Góp 0% • Kênh INNO &amp; Service</div>
            <h3 class="text-lg font-extrabold mt-0.5">${esc(item.model)}</h3>
            <div class="text-[11px] text-emerald-100/90 font-mono">${esc(item.cph)}</div>
          </div>
          <button type="button" id="closeInstCalcBtn" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center text-white font-bold text-lg">×</button>
        </div>

        <div class="p-5 space-y-4">
          <!-- Monthly Payment Summary -->
          <div class="rounded-2xl bg-[#e8f5ee] border border-[#046A38]/25 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-[#008B56]">GÓP MỖI THÁNG (${state.calcTerm} THÁNG • LÃI SUẤT 0%)</div>
              <div class="text-2xl sm:text-3xl font-extrabold text-[#046A38] tabular-nums mt-0.5">${fmtVnd(monthly)}<span class="text-sm font-bold text-[#008B56]">/tháng</span></div>
              <div class="text-xs font-semibold text-slate-700 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>Trả trước (${downPct}%): <b class="text-[#046A38]">${fmtVnd(downAmt)}</b></span>
                <span>• Khoản vay: <b class="text-[#046A38]">${fmtVnd(loanAmt)}</b></span>
              </div>
            </div>
            <button type="button" id="copyInstQuoteBtn" class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#046A38] hover:bg-[#024B27] text-white px-4 py-2.5 text-xs font-extrabold shadow-sm transition shrink-0">
              📋 Copy gửi Zalo
            </button>
          </div>

          <!-- 1. Giá máy áp dụng -->
          <div class="rounded-xl border border-slate-200 p-3.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label for="instPriceInput" class="text-xs font-extrabold text-[#046A38]">1. Giá máy tính trả góp (có thể sửa theo giá sau KM):</label>
              ${!item.price && item.refPrice ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">TBU • Đang tạm lấy giá CTKM T1</span>' : ''}
            </div>
            <div class="flex items-center gap-2">
              <input id="instPriceInput" type="number" step="10000" min="0" value="${price}" class="flex-1 border border-[#046A38]/30 focus:border-[#046A38] rounded-xl px-3 py-2 text-sm font-extrabold text-[#046A38] tabular-nums outline-none" />
              ${item.price ? `<button type="button" id="instResetPriceBtn" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50">Giá niêm yết</button>` : ''}
            </div>
          </div>

          <!-- 2. Chọn Công ty tài chính -->
          <div class="space-y-1.5">
            <div class="text-xs font-extrabold text-[#046A38]">2. Chọn Công ty Tài chính:</div>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-inst-partner="hc" class="p-3 rounded-xl border-2 text-left transition ${state.calcPartner === 'hc' ? 'border-rose-600 bg-rose-50' : 'border-slate-200 hover:border-rose-300'}">
                <div class="text-xs font-extrabold text-rose-700">Home Credit</div>
                <div class="text-[11px] text-slate-600 mt-0.5">${(item.hc || []).map(formatPlanLine).join(' | ') || '—'}</div>
              </button>
              <button type="button" data-inst-partner="hd" class="p-3 rounded-xl border-2 text-left transition ${state.calcPartner === 'hd' ? 'border-amber-600 bg-amber-50' : 'border-slate-200 hover:border-amber-300'}">
                <div class="text-xs font-extrabold text-amber-800">HD Saison</div>
                <div class="text-[11px] text-slate-600 mt-0.5">${(item.hd || []).map(formatPlanLine).join(' | ') || '—'}</div>
              </button>
            </div>
          </div>

          <!-- 3. Chọn gói trả trước & kỳ hạn -->
          <div class="rounded-xl border border-slate-200 p-3.5 space-y-3">
            ${plans.length > 1 ? `
              <div>
                <div class="text-xs font-extrabold text-[#046A38] mb-1.5">3. Chọn gói ưu đãi (${state.calcPartner === 'hd' ? 'HD Saison' : 'Home Credit'}):</div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  ${plans
                    .map((p, i) => {
                      const act = state.calcPlanIdx === i;
                      return `<button type="button" data-inst-plan="${i}" class="p-2.5 rounded-xl border-2 text-left transition ${act ? 'border-[#046A38] bg-[#e8f5ee]' : 'border-slate-200 hover:border-[#046A38]/40'}">
                        <div class="text-xs font-extrabold text-[#046A38]">Gói trả trước từ ${p.down}%</div>
                        <div class="text-[11px] font-semibold text-[#008B56]">Kỳ hạn: ${p.terms.join(' / ')} tháng (0%)</div>
                      </button>`;
                    })
                    .join('')}
                </div>
              </div>
            ` : ''}

            <div>
              <div class="text-xs font-extrabold text-[#046A38] mb-1.5">Chọn kỳ hạn (tháng):</div>
              <div class="flex flex-wrap gap-1.5">
                ${activePlan.terms
                  .map((t) => {
                    const act = state.calcTerm === t;
                    return `<button type="button" data-inst-term="${t}" class="px-3.5 py-1.5 rounded-xl border text-xs font-extrabold transition ${act ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">${t} tháng</button>`;
                  })
                  .join('')}
              </div>
            </div>

            <div>
              <div class="text-xs font-extrabold text-[#046A38] mb-1.5">Mức trả trước (nếu khách muốn trả thêm hoặc duyệt 10%–30%):</div>
              <div class="flex flex-wrap gap-1.5">
                ${downChoices
                  .map((d) => {
                    const act = downPct === d;
                    return `<button type="button" data-inst-down="${d}" class="px-3 py-1.5 rounded-xl border text-xs font-extrabold transition ${act ? 'bg-[#008B56] text-white border-[#008B56]' : 'bg-[#f7faf8] text-[#046A38] border-slate-200 hover:border-[#046A38]/40'}">${d}%</button>`;
                  })
                  .join('')}
              </div>
            </div>
          </div>

          ${item.effectiveFrom ? `
            <div class="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-bold text-amber-900">
              📅 Lưu ý: Model <b>${esc(item.model)}</b> áp dụng trả góp từ <b>${esc(item.effectiveFrom)} – 31/01/2027</b>.
            </div>
          ` : ''}
        </div>
      </div>
    `;

    modal.querySelector('#closeInstCalcBtn')?.addEventListener('click', () => {
      state.calcIdx = null;
      renderCalcModal();
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        state.calcIdx = null;
        renderCalcModal();
      }
    });
    modal.querySelector('#instPriceInput')?.addEventListener('change', (e) => {
      state.calcCustomPrice = Math.max(0, Number(e.target.value) || 0);
      renderCalcModal();
    });
    modal.querySelector('#instResetPriceBtn')?.addEventListener('click', () => {
      state.calcCustomPrice = item.price || item.refPrice || 0;
      renderCalcModal();
    });
    modal.querySelectorAll('[data-inst-partner]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcPartner = b.dataset.instPartner;
        state.calcPlanIdx = 0;
        state.calcCustomDownPct = null;
        const np = getActivePlans(item, state.calcPartner)[0];
        if (np) state.calcTerm = np.terms[np.terms.length - 1];
        renderCalcModal();
      })
    );
    modal.querySelectorAll('[data-inst-plan]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcPlanIdx = Number(b.dataset.instPlan);
        state.calcCustomDownPct = null;
        const np = getActivePlans(item, state.calcPartner)[state.calcPlanIdx];
        if (np) state.calcTerm = np.terms[np.terms.length - 1];
        renderCalcModal();
      })
    );
    modal.querySelectorAll('[data-inst-term]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcTerm = Number(b.dataset.instTerm);
        renderCalcModal();
      })
    );
    modal.querySelectorAll('[data-inst-down]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcCustomDownPct = Number(b.dataset.instDown);
        renderCalcModal();
      })
    );
    modal.querySelector('#copyInstQuoteBtn')?.addEventListener('click', () => {
      copyInstallmentQuote(item, {
        partner: state.calcPartner,
        price,
        downPct,
        term: state.calcTerm
      });
    });
  }

  function renderApp() {
    const records = dataset.records || [];
    const seriesList = ['ALL', 'Find', 'Reno', 'A', 'Tablet', 'Watch & Audio'];
    const quickFilters = [
      { id: 'ALL', label: 'Tất cả' },
      { id: 'ZERO_DOWN', label: 'Trả trước 0% (Home Credit)' },
      { id: 'LONG_TERM', label: 'Kỳ hạn dài (10–18 tháng)' },
      { id: 'HD_6M', label: 'HD Saison 6 tháng' },
      { id: 'RENO17', label: 'Từ 09/01 (Reno17)' }
    ];

    root.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4" id="instStats"></div>

      <!-- Policy Remarks Banner -->
      <div class="rounded-2xl bg-[#f7faf8] border border-[#046A38]/20 p-4 mb-4 space-y-1.5 text-xs text-[#046A38]">
        <div class="font-extrabold text-sm flex flex-wrap items-center gap-2">
          <span>📌 Quy định chương trình trả góp 0% (${esc(dataset.period || '01/01/2027 – 31/01/2027')})</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white">Home Credit</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-white">HD Saison</span>
        </div>
        <ul class="list-disc pl-5 space-y-1 text-slate-700 font-medium">
          ${(dataset.remarks || []).map((r) => `<li>${esc(r)}</li>`).join('')}
        </ul>
      </div>

      <!-- Search & Filter Bar -->
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm mb-4 space-y-3">
        <div class="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div class="relative flex-1 max-w-xl">
            <input id="instSearch" value="${esc(state.search)}" class="w-full border border-[#046A38]/30 focus:border-[#046A38] focus:ring-2 focus:ring-[#046A38]/15 rounded-xl pl-4 pr-10 py-2.5 text-sm font-medium text-[#046A38] placeholder:text-slate-400 outline-none" placeholder="Tìm nhanh tên model hoặc mã CPH... (vd: Reno17, CPH2913, Pad 6 F, Watch 5)">
            ${state.search ? '<button type="button" id="instClearSearch" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#046A38] font-bold">✕</button>' : ''}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-xl bg-slate-100 p-1">
              <button type="button" data-inst-view="cards" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.viewMode === 'cards' ? 'bg-[#046A38] text-white shadow-sm' : 'text-slate-600 hover:text-[#046A38]'}">Dạng Thẻ</button>
              <button type="button" data-inst-view="table" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.viewMode === 'table' ? 'bg-[#046A38] text-white shadow-sm' : 'text-slate-600 hover:text-[#046A38]'}">Dạng Bảng</button>
            </div>
            <label class="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#046A38]/30 bg-[#e8f5ee] px-3 py-2 text-xs font-bold text-[#046A38] hover:bg-[#d7eee1] transition">
              <span>Nạp Excel Trả góp</span>
              <input id="instExcelUpload" type="file" accept=".xlsx,.xls" class="hidden" />
            </label>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] font-bold text-[#008B56] mr-1">Dòng SP:</span>
          ${seriesList
            .map((s) => {
              const cnt = s === 'ALL' ? records.length : records.filter((r) => r.series === s).length;
              const act = state.series === s;
              const label = s === 'ALL' ? 'Tất cả' : s === 'A' ? 'A Series' : s;
              return `<button type="button" data-inst-series="${esc(s)}" class="px-3 py-1 rounded-full text-xs font-bold border transition ${act ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">${label} (${cnt})</button>`;
            })
            .join('')}
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] font-bold text-[#008B56] mr-1">Lọc nhanh:</span>
          ${quickFilters
            .map((f) => {
              const act = state.filter === f.id;
              return `<button type="button" data-inst-filter="${f.id}" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${act ? 'bg-[#008B56] text-white border-[#008B56]' : 'bg-[#f7faf8] text-[#046A38] border-slate-200 hover:border-[#046A38]/40'}">${f.label}</button>`;
            })
            .join('')}
        </div>
      </div>

      <div id="instContent"></div>
    `;

    root.querySelector('#instStats').innerHTML = [
      ['Model áp dụng Trả góp 0%', records.length],
      ['Hỗ trợ Trả trước 0% (HC)', records.filter(hasZeroDown).length],
      ['Kỳ hạn 10 – 18 tháng', records.filter((x) => maxTermOf(x) >= 10).length],
      ['Đối tác triển khai SVC', 'HC & HD']
    ]
      .map(
        ([label, val]) =>
          `<div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div class="text-[11px] font-bold text-[#008B56] uppercase">${label}</div><div class="text-2xl font-extrabold text-[#046A38] mt-1 tabular-nums">${val}</div></div>`
      )
      .join('');

    renderList();

    root.querySelector('#instSearch')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      renderList();
    });
    root.querySelector('#instClearSearch')?.addEventListener('click', () => {
      state.search = '';
      renderApp();
    });
    root.querySelectorAll('[data-inst-series]').forEach((b) =>
      b.addEventListener('click', () => {
        state.series = b.dataset.instSeries;
        renderApp();
      })
    );
    root.querySelectorAll('[data-inst-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        state.filter = b.dataset.instFilter;
        renderApp();
      })
    );
    root.querySelectorAll('[data-inst-view]').forEach((b) =>
      b.addEventListener('click', () => {
        state.viewMode = b.dataset.instView;
        renderApp();
      })
    );
    root.querySelector('#instExcelUpload')?.addEventListener('change', handleExcelUpload);
  }

  function getFiltered() {
    const q = normText(state.search.trim());
    return (dataset.records || [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (state.series !== 'ALL' && item.series !== state.series) return false;
        if (state.filter === 'ZERO_DOWN' && !hasZeroDown(item)) return false;
        if (state.filter === 'LONG_TERM' && maxTermOf(item) < 10) return false;
        if (state.filter === 'HD_6M' && !(item.hd || []).some((p) => p.terms.includes(6))) return false;
        if (state.filter === 'RENO17' && !item.effectiveFrom) return false;
        if (q) {
          const hay = normText([item.model, item.cph, item.series, item.effectiveFrom].join(' '));
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }

  function renderList() {
    const container = root.querySelector('#instContent');
    if (!container) return;
    const list = getFiltered();

    if (!list.length) {
      container.innerHTML = '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm font-semibold text-slate-500">Không tìm thấy model phù hợp với bộ lọc trả góp hiện tại.</div>';
      return;
    }

    if (state.viewMode === 'table') {
      container.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="overflow-x-auto">
            <table class="min-w-[1040px] w-full text-left text-xs">
              <thead class="bg-[#e8f5ee] text-[#046A38] uppercase tracking-wide font-extrabold">
                <tr>
                  <th class="p-3">Model / Mã CPH</th>
                  <th class="p-3 text-right">Giá bán lẻ</th>
                  <th class="p-3">Home Credit (TT • Kỳ hạn • LS)</th>
                  <th class="p-3">HD Saison (TT • Kỳ hạn • LS)</th>
                  <th class="p-3 text-right">Góp từ / tháng</th>
                  <th class="p-3 text-center">Tính góp</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${list
                  .map(({ item, idx }) => {
                    const basePrice = item.price || item.refPrice || 0;
                    const maxT = maxTermOf(item);
                    const minMonthly = basePrice && maxT ? Math.round((basePrice * 0.7) / maxT) : 0;
                    return `<tr class="hover:bg-[#f7faf8] align-top">
                      <td class="p-3">
                        <div class="font-extrabold text-[#046A38] flex flex-wrap items-center gap-1.5">
                          <span>${esc(item.model)}</span>
                          ${item.badge ? `<span class="px-1.5 py-0.5 rounded-full text-[9px] bg-[#046A38] text-white">${esc(item.badge)}</span>` : ''}
                          ${item.effectiveFrom ? `<span class="px-1.5 py-0.5 rounded-full text-[9px] bg-amber-100 text-amber-800">Từ ${esc(item.effectiveFrom)}</span>` : ''}
                        </div>
                        <div class="text-[11px] font-mono text-slate-500 mt-0.5">${esc(item.cph)}</div>
                      </td>
                      <td class="p-3 text-right whitespace-nowrap font-extrabold text-[#046A38]">
                        ${item.price ? fmtVnd(item.price) : '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px]">TBU</span>'}
                      </td>
                      <td class="p-3 space-y-1">
                        ${(item.hc || []).map((p) => `<div class="inline-block mr-1 mb-1 px-2 py-0.5 rounded-md ${p.down === 0 ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'} font-bold text-[11px]">${formatPlanLine(p)}</div>`).join('')}
                      </td>
                      <td class="p-3">
                        ${(item.hd || []).map((p) => `<div class="inline-block px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-bold text-[11px]">${formatPlanLine(p)}</div>`).join('')}
                      </td>
                      <td class="p-3 text-right whitespace-nowrap font-extrabold text-[#008B56]">
                        ${minMonthly ? `~${fmtVnd(minMonthly)}` : '—'}
                      </td>
                      <td class="p-3 text-center whitespace-nowrap">
                        <button type="button" data-open-inst="${idx}" class="px-2.5 py-1.5 rounded-lg bg-[#046A38] hover:bg-[#024B27] text-white text-[11px] font-bold">Tính góp</button>
                      </td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } else {
      container.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          ${list
            .map(({ item, idx }) => {
              const basePrice = item.price || item.refPrice || 0;
              const maxT = maxTermOf(item);
              const zeroDown = hasZeroDown(item);
              const minMonthly = basePrice && maxT ? Math.round((basePrice * 0.7) / maxT) : 0;
              return `
                <div class="bg-white rounded-2xl border border-slate-200 hover:border-[#046A38]/50 p-4 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#e8f5ee] text-[#046A38]">${esc(item.series)}</span>
                          ${zeroDown ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-600 text-white">TT 0%</span>' : '<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-800">TT từ 30%</span>'}
                          ${item.badge ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#046A38] text-white">${esc(item.badge)}</span>` : ''}
                          ${item.effectiveFrom ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900">Từ ${esc(item.effectiveFrom)}</span>` : ''}
                        </div>
                        <h4 class="text-[15px] font-extrabold text-[#046A38] mt-1.5">${esc(item.model)}</h4>
                        <div class="text-[11px] font-mono text-slate-500">${esc(item.cph)}</div>
                      </div>
                      <div class="text-right shrink-0">
                        <div class="text-[10px] font-bold text-slate-400 uppercase">Giá bán lẻ</div>
                        <div class="text-base font-extrabold text-[#046A38] tabular-nums">
                          ${item.price ? fmtVnd(item.price) : '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs">TBU</span>'}
                        </div>
                        ${minMonthly ? `<div class="text-[11px] font-bold text-[#008B56]">Góp từ ~${fmtVnd(minMonthly)}/th</div>` : ''}
                      </div>
                    </div>

                    <div class="mt-3 space-y-2 text-xs">
                      <!-- Home Credit -->
                      <div class="rounded-xl bg-rose-50/70 border border-rose-200/80 p-2.5">
                        <div class="text-[11px] font-extrabold text-rose-700 mb-1">🏦 Home Credit (Lãi suất 0%)</div>
                        <div class="space-y-1">
                          ${(item.hc || [])
                            .map(
                              (p) =>
                                `<div class="flex items-center justify-between text-[11px] font-bold ${p.down === 0 ? 'text-emerald-800' : 'text-rose-900'}">
                                  <span>Trả trước ${p.down}%</span>
                                  <span class="px-2 py-0.5 rounded-full bg-white border border-rose-200">${p.terms.join(' / ')} tháng</span>
                                </div>`
                            )
                            .join('')}
                        </div>
                      </div>

                      <!-- HD Saison -->
                      <div class="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
                        <div class="text-[11px] font-extrabold text-amber-800 mb-1">🏛️ HD Saison (Lãi suất 0%)</div>
                        <div class="space-y-1">
                          ${(item.hd || [])
                            .map(
                              (p) =>
                                `<div class="flex items-center justify-between text-[11px] font-bold text-amber-900">
                                  <span>Trả trước ${p.down}%</span>
                                  <span class="px-2 py-0.5 rounded-full bg-white border border-amber-200">${p.terms.join(' / ')} tháng</span>
                                </div>`
                            )
                            .join('')}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div class="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                    <button type="button" data-open-inst="${idx}" class="flex-1 rounded-xl bg-[#046A38] hover:bg-[#024B27] text-white py-2 px-3 text-xs font-extrabold transition">
                      🧮 Tính tiền góp/tháng
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    container.querySelectorAll('[data-open-inst]').forEach((b) =>
      b.addEventListener('click', () => openCalculator(Number(b.dataset.openInst)))
    );
  }

  function parsePlanLines(raw) {
    return String(raw || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const m = line.match(/(\d+)\s*%\s*-\s*([\d\/]+)\s*th[áa]ng/i);
        if (!m) return null;
        return {
          down: Number(m[1]),
          terms: m[2].split('/').map((x) => Number(x)).filter((x) => x > 0)
        };
      })
      .filter(Boolean);
  }

  function handleExcelUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !window.XLSX) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb = window.XLSX.read(ev.target.result, { type: 'array' });
        const wsName = wb.SheetNames.find((n) => /tra.?gop|install/i.test(n)) || wb.SheetNames[0];
        const ws = wb.Sheets[wsName];
        const rows = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        const parsed = [];
        let lastHc = [];
        let lastHd = [];
        for (let i = 2; i < rows.length; i++) {
          const r = rows[i];
          const model = String(r[0] || '').trim();
          const cph = String(r[1] || '').trim();
          if (!model) continue;
          const rawPrice = String(r[2] || '').replace(/[^0-9]/g, '');
          const price = rawPrice ? Number(rawPrice) : null;
          const hcParsed = parsePlanLines(r[3]);
          const hdParsed = parsePlanLines(r[4]);
          if (hcParsed.length) lastHc = hcParsed;
          if (hdParsed.length) lastHd = hdParsed;
          const series = /pad/i.test(model)
            ? 'Tablet'
            : /watch|enco|buds/i.test(model)
            ? 'Watch & Audio'
            : /^find/i.test(model)
            ? 'Find'
            : /^reno/i.test(model)
            ? 'Reno'
            : 'A';
          parsed.push({
            model,
            cph,
            series,
            price,
            hc: lastHc,
            hd: lastHd,
            effectiveFrom: /reno\s*17/i.test(model) ? '09/01/2027' : ''
          });
        }
        if (parsed.length) {
          dataset = { ...dataset, records: parsed };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
          renderApp();
          if (typeof window.showToast === 'function') window.showToast(`Đã nạp ${parsed.length} model trả góp từ "${wsName}"!`);
        }
      } catch (err) {
        if (typeof window.showToast === 'function') window.showToast('Không đọc được file Excel Trả góp.', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  renderApp();
})();
