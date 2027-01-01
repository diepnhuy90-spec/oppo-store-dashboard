/* Tra cứu nhanh CTKM IoT & Phụ kiện T12 (OPPO Green UI + Tự tính giá mua kèm) */
(() => {
  const root = document.getElementById('promotionT12App');
  const dataset = window.OPPO_PROMOTION_DATA;
  if (!root || !dataset || !Array.isArray(dataset.records)) return;

  const records = dataset.records;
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

  function computeBundlePrice(item) {
    if (!item.retail) return null;
    if (item.bundlePercent > 0) {
      return Math.round(item.retail * (1 - item.bundlePercent / 100));
    }
    if (item.bundleAmount > 0) {
      return Math.max(0, item.retail - item.bundleAmount);
    }
    return null;
  }

  function computeVoucherPrice(item) {
    if (!item.retail || !item.voucherTotalAmount) return null;
    return Math.max(0, item.retail - item.voucherTotalAmount);
  }

  function copyIotQuote(item) {
    const bundlePrice = computeBundlePrice(item);
    const voucherPrice = computeVoucherPrice(item);
    const lines = [
      `🎧 BÁO GIÁ ${item.model} (CTKM T01/2027)`,
      `• Giá niêm yết: ${fmtVnd(item.retail)}`,
      `• Giá bán lẻ sau KM: ${fmtVnd(item.promo || item.retail)}`
    ];
    if (bundlePrice != null) {
      lines.push(`• Giá mua kèm Phone / GV-HSSV-TXCN: ${fmtVnd(bundlePrice)} (${item.bundle.replace(/\n/g, ' ')})`);
    }
    if (voucherPrice != null) {
      lines.push(`• Giá dùng kèm Voucher Watch 5 (1.6tr): ${fmtVnd(voucherPrice)}`);
    }
    if (item.gift) lines.push(`🎁 Quà tặng: ${item.gift.replace(/\n/g, ' | ')}`);
    if (item.installment) lines.push(`💳 Hỗ trợ trả góp 0%`);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lines.join('\n')).then(() => {
        if (typeof window.showToast === 'function') window.showToast('Đã copy báo giá IoT gửi Zalo!');
      }).catch(() => {});
    }
  }

  let state = {
    group: 'ALL',
    filter: 'ALL',
    search: '',
    viewMode: 'cards'
  };

  const groups = ['ALL', ...new Set(records.map((x) => x.group))];

  function renderApp() {
    root.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4" id="promoStats"></div>

      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm mb-4 space-y-3">
        <div class="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div class="relative flex-1 max-w-xl">
            <input id="promoSearch" value="${esc(state.search)}" class="w-full border border-[#046A38]/30 focus:border-[#046A38] focus:ring-2 focus:ring-[#046A38]/15 rounded-xl pl-4 pr-10 py-2.5 text-sm font-medium text-[#046A38] placeholder:text-slate-400 outline-none" placeholder="Tìm nhanh tai nghe, đồng hồ, tablet, lens... (vd: Watch 5, Enco, Pad 5, Tele)">
            ${state.search ? '<button type="button" id="promoClearSearch" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#046A38] font-bold">✕</button>' : ''}
          </div>
          <div class="inline-flex rounded-xl bg-slate-100 p-1 self-start">
            <button type="button" data-iot-view="cards" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.viewMode === 'cards' ? 'bg-[#046A38] text-white shadow-sm' : 'text-slate-600 hover:text-[#046A38]'}">Dạng Thẻ</button>
            <button type="button" data-iot-view="table" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.viewMode === 'table' ? 'bg-[#046A38] text-white shadow-sm' : 'text-slate-600 hover:text-[#046A38]'}">Dạng Bảng</button>
          </div>
        </div>

        <!-- Group Pills -->
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] font-bold text-[#008B56] mr-1">Nhóm SP:</span>
          ${groups
            .map((g) => {
              const cnt = g === 'ALL' ? records.length : records.filter((r) => r.group === g).length;
              const act = state.group === g;
              return `<button type="button" data-iot-group="${esc(g)}" class="px-3 py-1 rounded-full text-xs font-bold border transition ${act ? 'bg-[#046A38] text-white border-[#046A38]' : 'bg-white text-[#046A38] border-[#046A38]/25 hover:bg-[#e8f5ee]'}">${g === 'ALL' ? 'Tất cả' : esc(g)} (${cnt})</button>`;
            })
            .join('')}
        </div>

        <!-- Quick Filters -->
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] font-bold text-[#008B56] mr-1">Lọc nhanh:</span>
          ${[
            ['ALL', 'Tất cả'],
            ['BUNDLE', 'Có giảm mua kèm / GV-HSSV'],
            ['GIFT', 'Có quà tặng'],
            ['DISCOUNT', 'Có giảm bán lẻ'],
            ['ZERO', 'Trả góp 0%']
          ]
            .map(([id, label]) => {
              const act = state.filter === id;
              return `<button type="button" data-iot-filter="${id}" class="px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${act ? 'bg-[#008B56] text-white border-[#008B56]' : 'bg-[#f7faf8] text-[#046A38] border-slate-200 hover:border-[#046A38]/40'}">${label}</button>`;
            })
            .join('')}
        </div>

        <div class="rounded-xl bg-[#f7faf8] border border-[#046A38]/15 px-3.5 py-2 text-[11px] font-semibold text-[#046A38] space-y-1">
          <div>📌 <b>Lưu ý mua kèm:</b> ${esc(dataset.bundleRuleNote || '')}</div>
          ${dataset.bubbleNote ? `<div class="text-[#008B56]">🫧 ${esc(dataset.bubbleNote)}</div>` : ''}
        </div>
      </div>

      <div id="promoContent"></div>
    `;

    root.querySelector('#promoStats').innerHTML = [
      ['Sản phẩm IoT & Phụ kiện', records.length],
      ['Có ưu đãi mua kèm', records.filter((x) => x.bundle).length],
      ['Có quà tặng kèm', records.filter((x) => x.gift).length],
      ['Hỗ trợ trả góp 0%', records.filter((x) => x.installment).length]
    ]
      .map(
        ([label, val]) =>
          `<div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div class="text-[11px] font-bold text-[#008B56] uppercase">${label}</div><div class="text-2xl font-extrabold text-[#046A38] mt-1 tabular-nums">${val}</div></div>`
      )
      .join('');

    renderList();

    root.querySelector('#promoSearch')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      renderList();
    });
    root.querySelector('#promoClearSearch')?.addEventListener('click', () => {
      state.search = '';
      renderApp();
    });
    root.querySelectorAll('[data-iot-group]').forEach((b) =>
      b.addEventListener('click', () => {
        state.group = b.dataset.iotGroup;
        renderApp();
      })
    );
    root.querySelectorAll('[data-iot-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        state.filter = b.dataset.iotFilter;
        renderApp();
      })
    );
    root.querySelectorAll('[data-iot-view]').forEach((b) =>
      b.addEventListener('click', () => {
        state.viewMode = b.dataset.iotView;
        renderApp();
      })
    );
  }

  function renderList() {
    const container = root.querySelector('#promoContent');
    if (!container) return;
    const q = normText(state.search.trim());
    const list = records
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (state.group !== 'ALL' && item.group !== state.group) return false;
        if (state.filter === 'BUNDLE' && !item.bundle) return false;
        if (state.filter === 'GIFT' && !item.gift) return false;
        if (state.filter === 'ZERO' && !item.installment) return false;
        if (state.filter === 'DISCOUNT' && !((item.discount || 0) > 0 || (item.promo && item.promo < item.retail))) return false;
        if (q) {
          const hay = normText([item.model, item.group, item.bundle, item.gift].join(' '));
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    if (!list.length) {
      container.innerHTML = '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm font-semibold text-slate-500">Không tìm thấy sản phẩm IoT / Phụ kiện phù hợp.</div>';
      return;
    }

    if (state.viewMode === 'table') {
      container.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div class="overflow-x-auto">
            <table class="min-w-[1120px] w-full text-left text-xs">
              <thead class="bg-[#e8f5ee] text-[#046A38] uppercase tracking-wide font-extrabold">
                <tr>
                  <th class="p-3">Nhóm / Model</th>
                  <th class="p-3 text-right">Giá niêm yết</th>
                  <th class="p-3 text-right">Giá bán lẻ KM</th>
                  <th class="p-3 text-right">Giá mua kèm / GV-HSSV</th>
                  <th class="p-3">Chi tiết ưu đãi mua kèm</th>
                  <th class="p-3">Quà tặng</th>
                  <th class="p-3 text-center">TG 0%</th>
                  <th class="p-3 text-center">Copy</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${list
                  .map(({ item, idx }) => {
                    const bPrice = computeBundlePrice(item);
                    const vPrice = computeVoucherPrice(item);
                    return `<tr class="hover:bg-[#f7faf8] align-top">
                      <td class="p-3">
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#e8f5ee] text-[#046A38]">${esc(item.group)}</span>
                        <div class="font-extrabold text-[#046A38] mt-1">${esc(item.model)}</div>
                      </td>
                      <td class="p-3 text-right whitespace-nowrap text-slate-500">${fmtVnd(item.retail)}</td>
                      <td class="p-3 text-right whitespace-nowrap font-extrabold text-[#046A38]">${fmtVnd(item.promo || item.retail)}</td>
                      <td class="p-3 text-right whitespace-nowrap font-extrabold text-[#008B56]">
                        ${bPrice != null ? fmtVnd(bPrice) : '—'}
                        ${vPrice != null ? `<div class="text-[10px] text-rose-600 font-bold">Voucher W5: ${fmtVnd(vPrice)}</div>` : ''}
                      </td>
                      <td class="p-3 max-w-[260px] whitespace-pre-line text-slate-700">${esc(item.bundle || '—')}</td>
                      <td class="p-3 max-w-[260px] whitespace-pre-line text-slate-700">${esc(item.gift || '—')}</td>
                      <td class="p-3 text-center font-bold text-[#046A38]">${item.installment ? 'Có' : '—'}</td>
                      <td class="p-3 text-center"><button type="button" data-iot-copy="${idx}" class="px-2.5 py-1 rounded-lg bg-[#e8f5ee] hover:bg-[#046A38] hover:text-white text-[#046A38] font-bold transition">📋</button></td>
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
              const bPrice = computeBundlePrice(item);
              const vPrice = computeVoucherPrice(item);
              const hasRetailDiscount = item.promo && item.promo < item.retail;
              const badgeHtml = item.badge
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${item.badge === 'HOT' ? 'bg-rose-600 text-white' : 'bg-[#046A38] text-white'}">${esc(item.badge)}</span>`
                : '';
              return `
                <div class="bg-white rounded-2xl border border-slate-200 hover:border-[#046A38]/50 p-4 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#e8f5ee] text-[#046A38]">${esc(item.group)}</span>
                          ${badgeHtml}
                          ${item.installment ? '<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-700">TG 0%</span>' : ''}
                        </div>
                        <h4 class="text-[15px] font-extrabold text-[#046A38] mt-1.5">${esc(item.model)}</h4>
                      </div>
                      <div class="text-right shrink-0">
                        ${hasRetailDiscount ? `<div class="text-[11px] text-slate-400 line-through tabular-nums">${fmtVnd(item.retail)}</div>` : '<div class="text-[10px] font-bold text-[#008B56]">Giá bán lẻ</div>'}
                        <div class="text-lg font-extrabold text-[#046A38] tabular-nums">${fmtVnd(item.promo || item.retail)}</div>
                      </div>
                    </div>

                    <div class="mt-3 space-y-1.5 text-xs">
                      ${bPrice != null ? `
                        <div class="rounded-xl bg-[#e8f5ee] border border-[#046A38]/20 px-3 py-2">
                          <div class="flex items-center justify-between gap-2">
                            <span class="font-bold text-[#008B56]">Mua kèm / GV-HSSV-TXCN:</span>
                            <span class="text-sm font-extrabold text-[#046A38] tabular-nums">${fmtVnd(bPrice)}</span>
                          </div>
                          <div class="text-[11px] text-[#046A38]/85 mt-0.5 whitespace-pre-line">${esc(item.bundle)}</div>
                        </div>
                      ` : ''}

                      ${vPrice != null ? `
                        <div class="flex items-center justify-between rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px]">
                          <span class="font-bold text-amber-900">🎫 Dùng kèm Voucher Watch 5 (1.6tr):</span>
                          <span class="text-sm font-extrabold text-rose-600 tabular-nums">${fmtVnd(vPrice)}</span>
                        </div>
                      ` : ''}

                      ${item.gift ? `
                        <div class="text-[11px] text-slate-700 pt-1 whitespace-pre-line">
                          <b class="text-[#046A38]">🎁 Quà tặng:</b> ${esc(item.gift)}
                        </div>
                      ` : ''}
                    </div>
                  </div>

                  <div class="pt-2.5 border-t border-slate-100 flex justify-end">
                    <button type="button" data-iot-copy="${idx}" class="w-full rounded-xl border border-[#046A38]/30 bg-white hover:bg-[#046A38] hover:text-white text-[#046A38] py-2 px-3 text-xs font-extrabold transition">
                      📋 Copy báo giá gửi Zalo
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    container.querySelectorAll('[data-iot-copy]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = records[Number(b.dataset.iotCopy)];
        if (item) copyIotQuote(item);
      })
    );
  }

  renderApp();
})();
