/* Tra cứu nhanh & Máy tính giá CTKM Điện thoại / Tablet Tháng 01/2027 & Tết 2027 (OPPO Green UI) */
(() => {
  const root = document.getElementById('promotionPhoneT12App');
  if (!root) return;

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmtVnd = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return '—';
    return new Intl.NumberFormat('vi-VN').format(Math.round(num)) + ' ₫';
  };

  const fmtShort = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return '—';
    if (num >= 1000000) {
      const m = num / 1000000;
      return `${Number.isInteger(m) ? m : m.toFixed(2).replace(/\.?0+$/, '')}tr`;
    }
    return `${Math.round(num / 1000)}k`;
  };

  const normText = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const STORAGE_KEY = 'oppo_promo_phone_t01_2027_v1';

  function loadDataset() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.records) && parsed.records.length) return parsed;
      }
    } catch (e) { /* ignore */ }
    return window.OPPO_PHONE_PROMOTION_T12 || { records: [], tradeLabels: [], subsidyLabels: [] };
  }

  function getDefaultPriceTier() {
    const now = new Date();
    // Từ 15/01/2027 trở đi tự động ưu tiên hiển thị Giá Tết ③
    if (now.getFullYear() === 2027 && now.getMonth() === 0 && now.getDate() >= 15) return 'tet';
    if (now.getFullYear() === 2027 && now.getMonth() === 1 && now.getDate() <= 5) return 'tet';
    return 'weekday';
  }

  let dataset = loadDataset();
  let state = {
    series: 'ALL',
    quickFilter: 'ALL',
    search: '',
    viewMode: 'cards', // 'cards' | 'table'
    calcModelIdx: null,
    calcOpt: 'cash', // 'cash' | 'voucher'
    calcTier: getDefaultPriceTier(), // 'weekday' | 'weekend' | 'tet'
    calcTradeIdx: -1,
    calcSubsidyIdx: -1
  };

  function copyQuote(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        if (typeof window.showToast === 'function') window.showToast('Đã copy báo giá để gửi Zalo cho khách!');
      }).catch(() => {});
    }
  }

  function computePricing(item, opts) {
    const optVoucher = opts.opt === 'voucher' && item.voucherOpt;
    const baseDiscount = optVoucher ? item.voucherOpt.cashDiscount : (item.discount || 0);
    const tier = opts.tier || 'weekday';
    const wkDiscount = (tier === 'weekend' || tier === 'tet') ? (item.weekend || 0) : 0;
    const tetDiscount = tier === 'tet' ? (item.tetBonus || 0) : 0;
    const tradeDiscount = opts.tradeIdx >= 0 && item.trade?.[opts.tradeIdx] ? item.trade[opts.tradeIdx] : 0;
    const subDiscount = opts.subsidyIdx >= 0 && item.subsidy?.[opts.subsidyIdx] ? item.subsidy[opts.subsidyIdx] : 0;
    const totalDiscount = baseDiscount + wkDiscount + tetDiscount + tradeDiscount + subDiscount;
    const finalPrice = Math.max(0, (item.rrp || 0) - totalDiscount);
    return { optVoucher, baseDiscount, wkDiscount, tetDiscount, tradeDiscount, subDiscount, totalDiscount, finalPrice, tier };
  }

  function buildQuoteText(item, opts) {
    const p = computePricing(item, opts);
    const tierTitle =
      p.tier === 'tet'
        ? 'Giá Tết 2027 (15/01 – 05/02)'
        : p.tier === 'weekend'
        ? 'Giá Cuối tuần / GV-HSSV-TXCN (đến 14/01)'
        : 'Giá Ngày thường (đến 14/01)';

    const lines = [
      `📱 BÁO GIÁ OPPO ${item.model} (CTKM T01/2027 • ${tierTitle})`,
      `• Giá niêm yết: ${fmtVnd(item.rrp)}`,
      p.optVoucher
        ? `• Ưu đãi: Giảm ${fmtVnd(item.voucherOpt.cashDiscount)} + ${item.voucherOpt.voucherText}`
        : `• Giảm trực tiếp: -${fmtVnd(item.discount)}`
    ];
    if (p.wkDiscount > 0) {
      lines.push(
        p.tier === 'tet'
          ? `• Ưu đãi cộng thêm (mức ②): -${fmtVnd(p.wkDiscount)}`
          : `• Giảm thêm Cuối tuần / GV-HSSV-TXCN: -${fmtVnd(p.wkDiscount)}`
      );
    }
    if (p.tetDiscount > 0) lines.push(`🧧 Lì xì Tết 2027: -${fmtVnd(p.tetDiscount)}`);
    if (p.tradeDiscount > 0) {
      lines.push(`• Trợ giá Thu cũ đổi mới (${dataset.tradeLabels[opts.tradeIdx]}): -${fmtVnd(p.tradeDiscount)}`);
    }
    if (p.subDiscount > 0) {
      lines.push(`• Trợ giá thêm máy cũ (${dataset.subsidyLabels[opts.subsidyIdx]}): -${fmtVnd(p.subDiscount)}`);
    }
    lines.push(`👉 GIÁ THỰC THU: ${fmtVnd(p.finalPrice)}`);
    if (item.careGift) lines.push(`🛡️ Bảo hành / OPPO Care: ${item.careGift.replace(/\n/g, ' ')}`);
    if (item.gift) lines.push(`🎁 Quà tặng: ${item.gift.replace(/\n/g, ' | ')}`);
    if (item.zero) lines.push(`💳 Hỗ trợ trả góp 0%`);
    return lines.join('\n');
  }

  function renderCalcModal() {
    let modal = document.getElementById('phonePromoCalcModal');
    if (state.calcModelIdx === null || !dataset.records[state.calcModelIdx]) {
      if (modal) modal.remove();
      return;
    }
    const item = dataset.records[state.calcModelIdx];
    const hasVoucher = !!item.voucherOpt;
    if (!hasVoucher) state.calcOpt = 'cash';

    const p = computePricing(item, {
      opt: state.calcOpt,
      tier: state.calcTier,
      tradeIdx: state.calcTradeIdx,
      subsidyIdx: state.calcSubsidyIdx
    });

    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'phonePromoCalcModal';
      modal.className = 'fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5';
      document.body.appendChild(modal);
    }

    const tradeButtons = (item.trade || []).length
      ? `<div class="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mt-2">
          <button type="button" data-calc-trade="-1" class="px-2 py-1.5 rounded-lg border text-xs font-bold transition ${state.calcTradeIdx === -1 ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">Không</button>
          ${item.trade
            .map((val, i) => {
              const active = state.calcTradeIdx === i;
              return `<button type="button" data-calc-trade="${i}" class="px-2 py-1.5 rounded-lg border text-center transition ${active ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">
                <div class="text-[10px] opacity-80">${esc(dataset.tradeLabels[i])}</div>
                <div class="text-xs font-extrabold">-${fmtShort(val)}</div>
              </button>`;
            })
            .join('')}
        </div>`
      : '<div class="text-xs text-slate-500 mt-1">Model này không áp dụng bảng trợ giá Trade-in.</div>';

    const hasSubsidy = (item.subsidy || []).some((v) => v > 0);
    const subsidyButtons = hasSubsidy
      ? `<div class="grid grid-cols-2 sm:grid-cols-5 gap-1.5 mt-2">
          <button type="button" data-calc-sub="-1" class="px-2 py-1.5 rounded-lg border text-xs font-bold transition ${state.calcSubsidyIdx === -1 ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">Không</button>
          ${item.subsidy
            .map((val, i) => {
              if (!val) return '';
              const active = state.calcSubsidyIdx === i;
              return `<button type="button" data-calc-sub="${i}" class="px-2 py-1.5 rounded-lg border text-center transition ${active ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">
                <div class="text-[10px] opacity-80">${esc(dataset.subsidyLabels[i])}</div>
                <div class="text-xs font-extrabold">-${fmtShort(val)}</div>
              </button>`;
            })
            .join('')}
        </div>
        <div class="text-[11px] text-amber-700 mt-1.5">* ${esc(dataset.subsidyNote || 'Trợ giá thêm theo dòng máy cũ')}</div>`
      : '';

    const tierCards = [
      {
        id: 'weekday',
        badge: '① Ngày thường',
        sub: 'T2–T5 (đến 14/01)',
        extra: 'Giá chuẩn',
        price: item.net
      },
      {
        id: 'weekend',
        badge: '② Cuối tuần / GV-HSSV',
        sub: 'T6–CN & GV/HSSV/TXCN (đến 14/01)',
        extra: item.weekend > 0 ? `Thêm -${fmtShort(item.weekend)}` : 'Không đổi',
        price: item.weekendNet
      },
      {
        id: 'tet',
        badge: '③ Giá Tết 2027 🧧',
        sub: 'Từ 15/01 – 05/02 (mọi ngày)',
        extra: item.tetBonus > 0 ? `Lì xì -${fmtShort(item.tetBonus)}` : 'Dùng giá ②',
        price: item.tetNet || item.weekendNet
      }
    ];

    modal.innerHTML = `
      <div class="bg-white rounded-2xl border border-[#046A38]/25 shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        <div class="sticky top-0 z-10 bg-gradient-to-r from-[#024B27] via-[#046A38] to-[#008B56] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-100">Máy Tính Giá Thực Thu &amp; Báo Khách Nhanh • T01/2027</div>
            <h3 class="text-lg font-extrabold mt-0.5">${esc(item.model)}</h3>
          </div>
          <button type="button" id="closePhoneCalcBtn" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center text-white font-bold text-lg">×</button>
        </div>

        <div class="p-5 space-y-4">
          <!-- Final Price Summary -->
          <div class="rounded-2xl ${state.calcTier === 'tet' ? 'bg-rose-50 border-rose-200' : 'bg-[#e8f5ee] border-[#046A38]/25'} border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div class="text-xs font-bold ${state.calcTier === 'tet' ? 'text-rose-700' : 'text-[#008B56]'}">
                ${state.calcTier === 'tet' ? '🧧 GIÁ THỰC THU TẾT 2027' : 'GIÁ THỰC THU KHÁCH TRẢ'}
              </div>
              <div class="text-2xl sm:text-3xl font-extrabold ${state.calcTier === 'tet' ? 'text-rose-700' : 'text-[#046A38]'} tabular-nums mt-0.5">${fmtVnd(p.finalPrice)}</div>
              <div class="text-xs font-semibold text-slate-700 mt-0.5">
                Niêm yết: <span class="line-through">${fmtVnd(item.rrp)}</span> • Tổng giảm: <b class="text-rose-600">-${fmtVnd(p.totalDiscount)}</b>
              </div>
            </div>
            <button type="button" id="copyPhoneQuoteBtn" class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#046A38] hover:bg-[#024B27] text-white px-4 py-2.5 text-xs font-extrabold shadow-sm transition shrink-0">
              📋 Copy báo giá Zalo
            </button>
          </div>

          <!-- 1. Giai đoạn áp dụng (① / ② / ③) -->
          <div class="space-y-1.5">
            <div class="text-xs font-extrabold text-[#046A38]">1. Chọn khung thời gian áp dụng:</div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              ${tierCards
                .map((t) => {
                  const active = state.calcTier === t.id;
                  const isTet = t.id === 'tet';
                  const activeCls = isTet
                    ? 'border-rose-600 bg-rose-50'
                    : 'border-[#046A38] bg-[#e8f5ee]';
                  return `<button type="button" data-calc-tier="${t.id}" class="text-left p-2.5 rounded-xl border-2 transition ${active ? activeCls : 'border-slate-200 hover:border-[#046A38]/40'}">
                    <div class="text-xs font-extrabold ${isTet ? 'text-rose-700' : 'text-[#046A38]'}">${t.badge}</div>
                    <div class="text-[10px] text-slate-500 mt-0.5">${t.sub}</div>
                    <div class="mt-1 flex items-center justify-between gap-1">
                      <span class="text-xs font-extrabold tabular-nums ${isTet ? 'text-rose-700' : 'text-[#046A38]'}">${fmtVnd(t.price)}</span>
                      <span class="text-[10px] font-bold ${isTet ? 'text-rose-600' : 'text-[#008B56]'}">${t.extra}</span>
                    </div>
                  </button>`;
                })
                .join('')}
            </div>
          </div>

          <!-- 2. Khuyến mãi chính: Giảm thẳng vs Voucher Watch 5 -->
          ${hasVoucher ? `
            <div class="space-y-1.5">
              <div class="text-xs font-extrabold text-[#046A38]">2. Khuyến mãi chính (Chọn 1 trong 2):</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button type="button" data-calc-opt="cash" class="text-left p-3 rounded-xl border-2 transition ${state.calcOpt === 'cash' ? 'border-[#046A38] bg-[#e8f5ee]' : 'border-slate-200 hover:border-[#046A38]/40'}">
                  <div class="text-xs font-bold text-[#008B56]">Chọn 1: Giảm giá thẳng</div>
                  <div class="text-sm font-extrabold text-[#046A38] mt-0.5">-${fmtVnd(item.discount)}</div>
                </button>
                <button type="button" data-calc-opt="voucher" class="text-left p-3 rounded-xl border-2 transition ${state.calcOpt === 'voucher' ? 'border-[#046A38] bg-[#e8f5ee]' : 'border-slate-200 hover:border-[#046A38]/40'}">
                  <div class="text-xs font-bold text-[#008B56]">Chọn 2: Giảm tiền + Voucher Watch 5</div>
                  <div class="text-sm font-extrabold text-[#046A38] mt-0.5">${item.voucherOpt.cashDiscount > 0 ? `-${fmtVnd(item.voucherOpt.cashDiscount)} + ` : ''}${esc(item.voucherOpt.voucherText)}</div>
                </button>
              </div>
            </div>
          ` : `
            <div class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-[#046A38]">
              Khuyến mãi mặc định: Giảm trực tiếp <b>-${fmtVnd(item.discount)}</b>
            </div>
          `}

          <!-- 3. Trade-in -->
          <div class="rounded-xl border border-slate-200 p-3.5">
            <div class="text-xs font-extrabold text-[#046A38]">3. Trợ giá Thu cũ đổi mới (Trade-in theo giá thu máy cũ):</div>
            ${tradeButtons}
            ${hasSubsidy ? `
              <div class="text-xs font-extrabold text-[#046A38] mt-3 pt-3 border-t border-slate-100">Trợ giá thêm theo dòng máy cũ:</div>
              ${subsidyButtons}
            ` : ''}
          </div>

          <!-- Care & Gifts -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div class="rounded-xl border border-[#046A38]/20 bg-[#f7faf8] p-3">
              <div class="font-extrabold text-[#046A38] mb-1">🛡️ Tặng &amp; Ưu đãi OPPO Care</div>
              <div class="text-[#046A38]/90 font-medium whitespace-pre-line">${esc(item.careGift || '—')}</div>
              ${item.careDiscount ? `<div class="mt-2 pt-2 border-t border-[#046A38]/15 text-[11px] font-bold text-[#008B56]">${esc(item.careDiscount)}</div>` : ''}
            </div>
            <div class="rounded-xl border border-[#046A38]/20 bg-[#f7faf8] p-3">
              <div class="font-extrabold text-[#046A38] mb-1">🎁 Quà tặng &amp; Trả góp</div>
              <div class="text-[#046A38]/90 font-medium whitespace-pre-line">${esc(item.gift || 'Không có quà tặng kèm')}</div>
              <div class="mt-2 pt-2 border-t border-[#046A38]/15 flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${item.zero ? 'bg-[#e8f5ee] text-[#046A38]' : 'bg-slate-100 text-slate-600'}">
                  ${item.zero ? '✓ Hỗ trợ trả góp 0%' : 'Không áp dụng / Để trống TG 0%'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    modal.querySelector('#closePhoneCalcBtn')?.addEventListener('click', () => {
      state.calcModelIdx = null;
      renderCalcModal();
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        state.calcModelIdx = null;
        renderCalcModal();
      }
    });
    modal.querySelectorAll('[data-calc-tier]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcTier = b.dataset.calcTier;
        renderCalcModal();
      })
    );
    modal.querySelectorAll('[data-calc-opt]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcOpt = b.dataset.calcOpt;
        renderCalcModal();
      })
    );
    modal.querySelectorAll('[data-calc-trade]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcTradeIdx = Number(b.dataset.calcTrade);
        renderCalcModal();
      })
    );
    modal.querySelectorAll('[data-calc-sub]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcSubsidyIdx = Number(b.dataset.calcSubsidy);
        renderCalcModal();
      })
    );
    modal.querySelector('#copyPhoneQuoteBtn')?.addEventListener('click', () => {
      copyQuote(
        buildQuoteText(item, {
          opt: state.calcOpt,
          tier: state.calcTier,
          tradeIdx: state.calcTradeIdx,
          subsidyIdx: state.calcSubsidyIdx
        })
      );
    });
  }

  function renderApp() {
    const records = dataset.records || [];
    const seriesList = ['ALL', 'Find', 'Reno', 'A', 'Tablet'];
    const quickFilters = [
      { id: 'ALL', label: 'Tất cả ưu đãi' },
      { id: 'NEW', label: 'Sản phẩm NEW' },
      { id: 'TET', label: 'Có Lì xì Tết 🧧' },
      { id: 'VOUCHER', label: 'Có Voucher Watch 5' },
      { id: 'TRADE', label: 'Có Trade-in' },
      { id: 'GIFT', label: 'Có Quà tặng' },
      { id: 'EOL', label: 'Clear tồn / EOL' }
    ];

    root.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4" id="phonePromoStats"></div>

      ${dataset.tetProgram ? `
        <div class="rounded-2xl bg-gradient-to-r from-rose-700 via-red-600 to-amber-600 text-white px-4 py-3 mb-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-2">
          <div class="text-xs sm:text-sm font-extrabold">🧧 ${esc(dataset.tetProgram)}</div>
          <div class="text-[11px] sm:text-xs text-amber-50/95 font-medium">${esc(dataset.pricingNote || '')}</div>
        </div>
      ` : ''}

      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm mb-4 space-y-3">
        <div class="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div class="relative flex-1 max-w-xl">
            <input id="phonePromoSearch" value="${esc(state.search)}" class="w-full border border-[#046A38]/30 focus:border-[#046A38] focus:ring-2 focus:ring-[#046A38]/15 rounded-xl pl-4 pr-10 py-2.5 text-sm font-medium text-[#046A38] placeholder:text-slate-400 outline-none" placeholder="Tìm nhanh model, quà tặng, OPPO Care... (vd: Find X10, Reno17, A7 Pro, Pad Mini)">
            ${state.search ? '<button type="button" id="phonePromoClearSearch" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#046A38] font-bold">✕</button>' : ''}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-xl bg-slate-100 p-1">
              <button type="button" data-phone-view="cards" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.viewMode === 'cards' ? 'bg-[#046A38] text-white shadow-sm' : 'text-slate-600 hover:text-[#046A38]'}">Dạng Thẻ</button>
              <button type="button" data-phone-view="table" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.viewMode === 'table' ? 'bg-[#046A38] text-white shadow-sm' : 'text-slate-600 hover:text-[#046A38]'}">Dạng Bảng</button>
            </div>
            <label class="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#046A38]/30 bg-[#e8f5ee] px-3 py-2 text-xs font-bold text-[#046A38] hover:bg-[#d7eee1] transition">
              <span>Nạp Excel CTKM mới</span>
              <input id="phonePromoExcelUpload" type="file" accept=".xlsx,.xls" class="hidden" />
            </label>
          </div>
        </div>

        <!-- Series Pills -->
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] font-bold text-[#008B56] mr-1">Dòng máy:</span>
          ${seriesList
            .map((s) => {
              const cnt = s === 'ALL' ? records.length : records.filter((r) => r.series === s).length;
              const act = state.series === s;
              const label = s === 'ALL' ? 'Tất cả' : s === 'A' ? 'A Series' : s;
              return `<button type="button" data-phone-series="${s}" class="px-3 py-1 rounded-full text-xs font-bold border transition ${act ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">${label} (${cnt})</button>`;
            })
            .join('')}
        </div>

        <!-- Quick Filter Pills -->
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] font-bold text-[#008B56] mr-1">Lọc nhanh:</span>
          ${quickFilters
            .map((f) => {
              const act = state.quickFilter === f.id;
              return `<button type="button" data-phone-filter="${f.id}" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${act ? 'bg-[#008B56] text-white border-[#008B56]' : 'bg-[#f7faf8] text-[#046A38] border-slate-200 hover:border-[#046A38]/40'}">${f.label}</button>`;
            })
            .join('')}
        </div>

        <div class="rounded-xl bg-[#f7faf8] border border-[#046A38]/15 px-3.5 py-2 text-[11px] font-semibold text-[#046A38] flex flex-wrap items-center justify-between gap-2">
          <span>🛡️ <b>Ưu đãi chung:</b> ${esc(dataset.careDiscountAll || '')}</span>
          <span class="text-[#008B56]">💡 Bấm <b>"Tính giá &amp; Trade-in"</b> để chọn Ngày thường / Cuối tuần / Giá Tết &amp; copy gửi Zalo.</span>
        </div>
      </div>

      <div id="phonePromoContent"></div>
    `;

    const statsEl = root.querySelector('#phonePromoStats');
    statsEl.innerHTML = [
      ['Model Phone / Tablet T01', records.length, 'bg-white border-slate-200'],
      ['Sản phẩm mới (NEW)', records.filter((x) => x.status === 'NEW').length, 'bg-white border-slate-200'],
      ['Có Lì xì Tết 2027 🧧', records.filter((x) => (x.tetBonus || 0) > 0).length, 'bg-white border-slate-200'],
      ['Hỗ trợ Thu cũ Trade-in', records.filter((x) => (x.trade || []).length > 0).length, 'bg-white border-slate-200']
    ]
      .map(
        ([label, val, cls]) =>
          `<div class="rounded-2xl border p-4 shadow-sm ${cls}"><div class="text-[11px] font-bold text-[#008B56] uppercase">${label}</div><div class="text-2xl font-extrabold text-[#046A38] mt-1 tabular-nums">${val}</div></div>`
      )
      .join('');

    renderList();

    root.querySelector('#phonePromoSearch')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      renderList();
    });
    root.querySelector('#phonePromoClearSearch')?.addEventListener('click', () => {
      state.search = '';
      renderApp();
    });
    root.querySelectorAll('[data-phone-series]').forEach((b) =>
      b.addEventListener('click', () => {
        state.series = b.dataset.phoneSeries;
        renderApp();
      })
    );
    root.querySelectorAll('[data-phone-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        state.quickFilter = b.dataset.phoneFilter;
        renderApp();
      })
    );
    root.querySelectorAll('[data-phone-view]').forEach((b) =>
      b.addEventListener('click', () => {
        state.viewMode = b.dataset.phoneView;
        renderApp();
      })
    );
    root.querySelector('#phonePromoExcelUpload')?.addEventListener('change', handleExcelUpload);
  }

  function getFilteredList() {
    const q = normText(state.search.trim());
    return (dataset.records || [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (state.series !== 'ALL' && item.series !== state.series) return false;
        if (state.quickFilter === 'NEW' && item.status !== 'NEW') return false;
        if (state.quickFilter === 'EOL' && item.status !== 'EOL') return false;
        if (state.quickFilter === 'TET' && !(item.tetBonus > 0)) return false;
        if (state.quickFilter === 'VOUCHER' && !item.voucherOpt) return false;
        if (state.quickFilter === 'TRADE' && !(item.trade || []).length) return false;
        if (state.quickFilter === 'GIFT' && !item.gift) return false;
        if (q) {
          const hay = normText([item.model, item.series, item.gift, item.careGift, item.note, item.voucherOpt?.raw].join(' '));
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }

  function renderList() {
    const container = root.querySelector('#phonePromoContent');
    if (!container) return;
    const filtered = getFilteredList();

    if (!filtered.length) {
      container.innerHTML = '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm font-semibold text-slate-500">Không tìm thấy model phù hợp với bộ lọc hiện tại.</div>';
      return;
    }

    if (state.viewMode === 'table') {
      container.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="overflow-x-auto">
            <table class="min-w-[1520px] w-full text-left text-xs">
              <thead class="bg-[#e8f5ee] text-[#046A38] uppercase tracking-wide font-extrabold">
                <tr>
                  <th class="p-3 sticky left-0 bg-[#e8f5ee]">Model</th>
                  <th class="p-3 text-right">Niêm yết</th>
                  <th class="p-3 text-right">① Ngày thường</th>
                  <th class="p-3 text-right">② Cuối tuần / GV</th>
                  <th class="p-3 text-right bg-rose-50 text-rose-700">③ Giá Tết (15/01+)</th>
                  <th class="p-3">Chọn 2 (Voucher Watch 5)</th>
                  <th class="p-3">Trade-in (tối đa)</th>
                  <th class="p-3">OPPO Care</th>
                  <th class="p-3">Quà tặng</th>
                  <th class="p-3 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${filtered
                  .map(({ item, idx }) => {
                    const maxTrade = (item.trade || []).length ? Math.max(...item.trade) : 0;
                    const maxSub = (item.subsidy || []).length ? Math.max(...item.subsidy) : 0;
                    return `<tr class="hover:bg-[#f7faf8] align-top ${item.status === 'EOL' ? 'bg-rose-50/35' : ''}">
                      <td class="p-3 sticky left-0 ${item.status === 'EOL' ? 'bg-rose-50/70' : 'bg-white'} font-extrabold text-[#046A38]">
                        <div>${esc(item.model)}</div>
                        ${item.status === 'NEW' ? '<span class="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] bg-[#046A38] text-white">NEW</span>' : ''}
                        ${item.status === 'EOL' ? '<span class="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] bg-rose-600 text-white">CLEAR TỒN</span>' : ''}
                      </td>
                      <td class="p-3 text-right whitespace-nowrap text-slate-500 line-through">${fmtVnd(item.rrp)}</td>
                      <td class="p-3 text-right whitespace-nowrap font-extrabold text-[#046A38]">
                        ${fmtVnd(item.net)}
                        <div class="text-[10px] font-bold text-rose-600">-${fmtShort(item.discount)}</div>
                      </td>
                      <td class="p-3 text-right whitespace-nowrap font-extrabold text-[#008B56]">
                        ${fmtVnd(item.weekendNet)}
                        <div class="text-[10px] font-bold text-amber-700">-${fmtShort(item.weekend)}</div>
                      </td>
                      <td class="p-3 text-right whitespace-nowrap font-extrabold text-rose-700 bg-rose-50/50">
                        ${fmtVnd(item.tetNet || item.weekendNet)}
                        ${item.tetBonus > 0 ? `<div class="text-[10px] font-bold text-rose-600">🧧 -${fmtShort(item.tetBonus)}</div>` : '<div class="text-[10px] text-slate-400">Như giá ②</div>'}
                      </td>
                      <td class="p-3 max-w-[190px] text-[#008B56] font-semibold">${item.voucherOpt ? esc(item.voucherOpt.raw) : '—'}</td>
                      <td class="p-3 whitespace-nowrap font-bold text-[#046A38]">${maxTrade ? `Đến ${fmtShort(maxTrade)}${maxSub ? ` (+${fmtShort(maxSub)})` : ''}` : '—'}</td>
                      <td class="p-3 max-w-[230px] whitespace-pre-line text-slate-700">${esc(item.careGift || '—')}</td>
                      <td class="p-3 max-w-[210px] whitespace-pre-line text-slate-700">${esc(item.gift || '—')}</td>
                      <td class="p-3 text-center whitespace-nowrap">
                        <button type="button" data-open-calc="${idx}" class="px-2.5 py-1.5 rounded-lg bg-[#046A38] hover:bg-[#024B27] text-white text-[11px] font-bold">Tính giá</button>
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
          ${filtered
            .map(({ item, idx }) => {
              const maxTrade = (item.trade || []).length ? Math.max(...item.trade) : 0;
              const maxSub = (item.subsidy || []).length ? Math.max(...item.subsidy) : 0;
              const statusBadge =
                item.status === 'NEW'
                  ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#046A38] text-white">NEW</span>'
                  : item.status === 'EOL'
                  ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white">CLEAR TỒN</span>'
                  : '';
              return `
                <div class="bg-white rounded-2xl border ${item.status === 'EOL' ? 'border-rose-200' : 'border-slate-200'} hover:border-[#046A38]/50 p-4 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#e8f5ee] text-[#046A38]">${esc(item.series)}</span>
                          ${statusBadge}
                          ${item.zero ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-700">TG 0%</span>' : ''}
                        </div>
                        <h4 class="text-[15px] font-extrabold text-[#046A38] mt-1.5">${esc(item.model)}</h4>
                      </div>
                      <div class="text-right shrink-0">
                        <div class="text-[11px] text-slate-400 line-through tabular-nums">${fmtVnd(item.rrp)}</div>
                        <div class="text-lg font-extrabold text-[#046A38] tabular-nums">${fmtVnd(item.net)}</div>
                        <div class="text-[11px] font-bold text-rose-600">① Giảm -${fmtShort(item.discount)}</div>
                      </div>
                    </div>

                    <!-- Highlight Boxes (② Cuối tuần & ③ Giá Tết) -->
                    <div class="mt-3 space-y-1.5 text-xs">
                      <div class="flex items-center justify-between rounded-xl bg-[#f7faf8] border border-[#046A38]/15 px-3 py-1.5">
                        <span class="font-semibold text-[#008B56]">② Cuối tuần / GV-HSSV (-${fmtShort(item.weekend)}):</span>
                        <span class="font-extrabold text-[#046A38] tabular-nums">${fmtVnd(item.weekendNet)}</span>
                      </div>

                      <div class="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5">
                        <span class="font-bold text-rose-700">③ Giá Tết 15/01+ ${item.tetBonus > 0 ? `(Lì xì -${fmtShort(item.tetBonus)})` : ''}:</span>
                        <span class="font-extrabold text-rose-700 tabular-nums">${fmtVnd(item.tetNet || item.weekendNet)}</span>
                      </div>

                      ${item.voucherOpt ? `
                        <div class="rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-1.5 text-[11px] font-bold text-amber-900">
                          🎫 <b>Hoặc chọn 2:</b> ${esc(item.voucherOpt.raw)}
                        </div>
                      ` : ''}

                      ${maxTrade ? `
                        <div class="flex items-center justify-between rounded-xl bg-[#e8f5ee]/70 px-3 py-1.5 text-[11px]">
                          <span class="font-bold text-[#046A38]">🔄 Trade-in trợ giá:</span>
                          <span class="font-extrabold text-[#046A38]">${fmtShort(item.trade[0])} – ${fmtShort(maxTrade)}${maxSub ? ` (+${fmtShort(maxSub)})` : ''}</span>
                        </div>
                      ` : ''}

                      ${item.careGift ? `
                        <div class="text-[11px] text-slate-700 pt-1 whitespace-pre-line">
                          <b class="text-[#046A38]">🛡️ OPPO Care:</b> ${esc(item.careGift)}
                        </div>
                      ` : ''}

                      ${item.gift ? `
                        <div class="text-[11px] text-slate-700 whitespace-pre-line">
                          <b class="text-[#046A38]">🎁 Quà tặng:</b> ${esc(item.gift)}
                        </div>
                      ` : ''}
                    </div>
                  </div>

                  <div class="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                    <button type="button" data-open-calc="${idx}" class="flex-1 rounded-xl bg-[#046A38] hover:bg-[#024B27] text-white py-2 px-3 text-xs font-extrabold transition">
                      🧮 Tính giá &amp; Trade-in
                    </button>
                    <button type="button" data-quick-copy="${idx}" class="rounded-xl border border-[#046A38]/30 bg-white hover:bg-[#e8f5ee] text-[#046A38] py-2 px-3 text-xs font-bold transition" title="Copy báo giá nhanh">
                      📋 Copy
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    container.querySelectorAll('[data-open-calc]').forEach((b) =>
      b.addEventListener('click', () => {
        state.calcModelIdx = Number(b.dataset.openCalc);
        state.calcOpt = 'cash';
        state.calcTier = getDefaultPriceTier();
        state.calcTradeIdx = -1;
        state.calcSubsidyIdx = -1;
        renderCalcModal();
      })
    );
    container.querySelectorAll('[data-quick-copy]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = dataset.records[Number(b.dataset.quickCopy)];
        if (item) copyQuote(buildQuoteText(item, { opt: 'cash', tier: getDefaultPriceTier(), tradeIdx: -1, subsidyIdx: -1 }));
      })
    );
  }

  function parseNumCell(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : 0;
    const s = String(v || '').replace(/[^0-9]/g, '');
    return s ? Number(s) : 0;
  }

  function handleExcelUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !window.XLSX) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb = window.XLSX.read(ev.target.result, { type: 'array' });
        const phoneSheetName = wb.SheetNames.find((n) => /phone\s*t\d+/i.test(n)) || wb.SheetNames.find((n) => /phone/i.test(n));
        if (phoneSheetName) {
          const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[phoneSheetName], { header: 1, defval: '' });
          const headerStr = String((rows[0] || []).join(' ')).toLowerCase();
          const hasTetCols = /gi[áa]\s*t[ếe]t|l[ìi]\s*x[ìi]/i.test(headerStr + ' ' + String((rows[1] || []).join(' ')).toLowerCase());
          const parsed = [];
          for (let i = 2; i < rows.length; i++) {
            const r = rows[i];
            const model = String(r[0] || '').trim();
            const rrp = parseNumCell(r[1]);
            if (!model || !rrp) continue;
            const discount = parseNumCell(r[2]);
            const vRaw = String(r[3] || '').trim();
            const net = parseNumCell(r[4]) || Math.max(0, rrp - discount);
            const weekend = parseNumCell(r[5]);
            const weekendNet = parseNumCell(r[6]) || Math.max(0, net - weekend);
            const off = hasTetCols ? 2 : 0;
            const tetBonus = hasTetCols ? parseNumCell(r[7]) : 0;
            const tetNet = hasTetCols ? (parseNumCell(r[8]) || Math.max(0, weekendNet - tetBonus)) : weekendNet;
            const trade = [7, 8, 9, 10, 11].map((c) => parseNumCell(r[c + off]));
            const subsidy = [12, 13, 14, 15].map((c) => parseNumCell(r[c + off]));
            const series = /pad/i.test(model) ? 'Tablet' : /^find/i.test(model) ? 'Find' : /^reno/i.test(model) ? 'Reno' : 'A';
            let voucherOpt = null;
            if (vRaw) {
              const m = vRaw.match(/^([\d.,]+)/);
              voucherOpt = { cashDiscount: m ? parseNumCell(m[1]) : 0, voucherText: vRaw.replace(/^[\d.,]+\s*\+?\s*/, ''), raw: vRaw };
            }
            const statusText = String(r[19 + off] || '') + ' ' + String(r[20 + off] || '');
            parsed.push({
              model,
              series,
              rrp,
              discount,
              voucherOpt,
              net,
              weekend,
              weekendNet,
              tetBonus,
              tetNet,
              trade: trade.some((v) => v > 0) ? trade : [],
              subsidy,
              careGift: String(r[16 + off] || '').trim(),
              careDiscount: String(r[17 + off] || '').trim() || dataset.careDiscountAll,
              gift: String(r[18 + off] || '').trim(),
              note: String(r[19 + off] || '').trim(),
              status: /new/i.test(statusText) ? 'NEW' : /eol|clear/i.test(statusText) ? 'EOL' : 'Normal',
              zero: /c[oó]/i.test(String(r[21 + off] || ''))
            });
          }
          if (parsed.length) {
            dataset = { ...dataset, records: parsed };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
            renderApp();
            if (typeof window.showToast === 'function') window.showToast(`Đã nạp ${parsed.length} model từ sheet "${phoneSheetName}"!`);
          }
        }
      } catch (err) {
        if (typeof window.showToast === 'function') window.showToast('Không đọc được file Excel CTKM.', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  renderApp();

  const tabs = document.getElementById('promotionModeTabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-promo-mode]');
      if (!btn) return;
      const mode = btn.dataset.promoMode;
      root.classList.toggle('hidden', mode !== 'phone');
      const iotRoot = document.getElementById('promotionT12App');
      if (iotRoot) iotRoot.classList.toggle('hidden', mode !== 'iot');
      const instRoot = document.getElementById('promotionInstallmentApp');
      if (instRoot) instRoot.classList.toggle('hidden', mode !== 'installment');
      tabs.querySelectorAll('button').forEach((b) => {
        const active = b === btn;
        b.className =
          'px-4 py-2 rounded-xl text-sm font-extrabold transition ' +
          (active ? 'bg-[#046A38] text-white shadow-sm' : 'bg-white border border-[#046A38]/25 text-[#046A38] hover:bg-[#e8f5ee]');
      });
    });
  }
})();
