/* Tra cứu khuyến mãi IoT & Phụ kiện (không phụ thuộc link repo bên ngoài) */
(() => {
  const root = document.getElementById('promotionT12App');
  const dataset = window.OPPO_PROMOTION_DATA;
  if (!root || !dataset || !Array.isArray(dataset.records)) return;

  const records = dataset.records;
  const money = (n) =>
    n == null ? '—' : new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cats = [...new Set(records.map((x) => x.group))];

  root.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5" id="promoStats"></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm mb-4">
      <div class="flex flex-col lg:flex-row gap-3 lg:items-end lg:justify-between">
        <div class="flex flex-col sm:flex-row gap-3">
          <label class="text-xs font-semibold">Nhóm sản phẩm
            <select id="promoGroup" class="block mt-1 border rounded-lg px-3 py-2 text-sm font-normal">
              <option value="ALL">Tất cả nhóm</option>
              ${cats.map((x) => `<option>${esc(x)}</option>`).join('')}
            </select>
          </label>
          <label class="text-xs font-semibold">Tìm model / ưu đãi
            <input id="promoSearch" class="block mt-1 border rounded-lg px-3 py-2 text-sm font-normal w-full sm:w-64" placeholder="Nhập tên sản phẩm…">
          </label>
          <label class="text-xs font-semibold">Lọc
            <select id="promoFilter" class="block mt-1 border rounded-lg px-3 py-2 text-sm font-normal">
              <option value="ALL">Tất cả</option>
              <option value="BUNDLE">Có ưu đãi mua kèm</option>
              <option value="GIFT">Có quà tặng</option>
              <option value="REVIEW">Cần xác nhận</option>
              <option value="DISCOUNT">Có giá giảm</option>
            </select>
          </label>
        </div>
        <a class="text-sm font-semibold text-emerald-700 underline" href="data/SVS%20TH%C3%81NG%2012_2026%20_%20PROMOTION%20-%20IOT%20T12.csv" download>Tải file CSV IoT gốc ↗</a>
      </div>
      <p class="text-xs text-slate-500 mt-3">Nguồn: ${esc(dataset.sourceFile)} • Kỳ ${esc(dataset.month)}.</p>
    </div>
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div class="overflow-x-auto">
        <table class="min-w-[1100px] w-full text-left text-xs">
          <thead class="bg-slate-50 text-slate-500 uppercase tracking-wide">
            <tr>
              <th class="p-3">Nhóm / Model</th>
              <th class="p-3 text-right">Giá bán lẻ</th>
              <th class="p-3 text-right">Giảm trực tiếp</th>
              <th class="p-3 text-right">Giá sau KM</th>
              <th class="p-3">Ưu đãi mua kèm</th>
              <th class="p-3">Quà tặng</th>
              <th class="p-3">Trả góp</th>
              <th class="p-3">Kiểm tra</th>
            </tr>
          </thead>
          <tbody id="promoRows" class="divide-y divide-slate-100"></tbody>
        </table>
      </div>
      <div id="promoEmpty" class="hidden p-8 text-center text-sm text-slate-500">Không tìm thấy sản phẩm theo bộ lọc.</div>
    </div>`;

  const groupEl = root.querySelector('#promoGroup');
  const searchEl = root.querySelector('#promoSearch');
  const filterEl = root.querySelector('#promoFilter');

  function render() {
    const term = searchEl.value.trim().toLocaleLowerCase('vi');
    const group = groupEl.value;
    const filter = filterEl.value;
    const list = records.filter((x) => {
      const blob = [x.model, x.group, x.bundle, x.gift].join(' ').toLocaleLowerCase('vi');
      return (
        (group === 'ALL' || x.group === group) &&
        (!term || blob.includes(term)) &&
        (filter === 'ALL' ||
          (filter === 'BUNDLE' && !!x.bundle) ||
          (filter === 'GIFT' && !!x.gift) ||
          (filter === 'REVIEW' && !!x.reviewReason) ||
          (filter === 'DISCOUNT' && ((x.discount || 0) > 0 || (x.retail != null && x.promo != null && x.promo < x.retail))))
      );
    });

    root.querySelector('#promoRows').innerHTML = list
      .map((x) => {
        const bundle = x.bundle ? esc(x.bundle) : '<span class="text-slate-400">—</span>';
        const gift = x.gift ? esc(x.gift) : '<span class="text-slate-400">—</span>';
        const flag = x.reviewReason
          ? `<span class="inline-flex rounded-full bg-amber-100 text-amber-800 px-2 py-1 font-semibold">${esc(x.reviewReason)}</span>`
          : '<span class="text-emerald-700">Theo file nguồn</span>';
        return `<tr class="hover:bg-slate-50 align-top">
          <td class="p-3"><div class="text-slate-500">${esc(x.group)}</div><div class="font-semibold text-slate-900 mt-1">${esc(x.model)}</div></td>
          <td class="p-3 text-right whitespace-nowrap">${money(x.retail)}</td>
          <td class="p-3 text-right whitespace-nowrap">${money(x.discount)}</td>
          <td class="p-3 text-right whitespace-nowrap font-semibold">${money(x.promo)}</td>
          <td class="p-3 max-w-[260px] whitespace-pre-line">${bundle}</td>
          <td class="p-3 max-w-[280px] whitespace-pre-line">${gift}</td>
          <td class="p-3">${x.installment ? esc(x.installment) : '—'}</td>
          <td class="p-3 min-w-[190px]">${flag}</td>
        </tr>`;
      })
      .join('');

    root.querySelector('#promoEmpty').classList.toggle('hidden', list.length > 0);
    root.querySelector('#promoStats').innerHTML = [
      ['Sản phẩm trong file', records.length, 'bg-slate-50 text-slate-800'],
      ['Có ưu đãi mua kèm', records.filter((x) => x.bundle).length, 'bg-emerald-50 text-emerald-800'],
      ['Cần xác nhận', records.filter((x) => x.reviewReason).length, 'bg-amber-50 text-amber-800']
    ]
      .map(
        ([label, value, cls]) =>
          `<div class="rounded-xl border border-slate-200 p-4 ${cls}"><div class="text-xs opacity-75">${label}</div><div class="text-2xl font-extrabold mt-1">${value}</div></div>`
      )
      .join('');
  }

  [groupEl, filterEl].forEach((el) => el.addEventListener('change', render));
  searchEl.addEventListener('input', render);
  render();
})();
