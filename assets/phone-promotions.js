/* Tra cứu khuyến mãi Điện thoại / Tablet (cho phép tải file CSV tùy chỉnh hoặc dùng dữ liệu kèm theo) */
(() => {
  const root = document.getElementById('promotionPhoneT12App');
  if (!root) return;

  function parseCSV(input) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < input.length; i++) {
      const c = input[i];
      if (quoted) {
        if (c === '"' && input[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (c === '"') {
          quoted = false;
        } else {
          cell += c;
        }
      } else if (c === '"') {
        quoted = true;
      } else if (c === ',') {
        row.push(cell);
        cell = '';
      } else if (c === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else if (c !== '\r') {
        cell += c;
      }
    }
    if (cell.length || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  const number = (v) => {
    const s = String(v || '').replace(/[^0-9]/g, '');
    return s ? Number(s) : null;
  };
  const money = (v) => {
    const n = number(v);
    return n == null ? '—' : new Intl.NumberFormat('vi-VN').format(n) + ' ₫';
  };
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderPhoneModule(csvText) {
    if (!csvText) {
      root.innerHTML = '<div class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Chưa có dữ liệu khuyến mãi điện thoại.</div>';
      return;
    }

    const sourceRows = parseCSV(csvText).slice(2).filter((r) => (r[0] || '').trim());
    const tradeLabels = ['≤100k', '100k–1tr', '1–3tr', '3–6tr', '>6tr'];
    const subsidyLabels = ['Apple', 'Find Series', 'A Series', 'Reno Series'];

    const records = sourceRows.map((r) => ({
      model: (r[0] || '').trim(),
      rrp: r[1],
      discount: r[2],
      net: r[3],
      weekend: r[4],
      weekendNet: r[5],
      priceMismatch: !!(
        number(r[1]) &&
        number(r[2]) &&
        number(r[3]) &&
        number(r[1]) - number(r[2]) !== number(r[3])
      ),
      trade: tradeLabels.map((label, i) => ({ label, value: r[6 + i] })).filter((x) => x.value && x.value.trim()),
      subsidy: subsidyLabels.map((label, i) => ({ label, value: r[11 + i] })).filter((x) => x.value && x.value.trim()),
      careGift: r[15],
      careDiscount: r[16],
      gift: r[17],
      note1: r[18],
      note2: r[19],
      zero: r[20]
    }));

    root.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4" id="phonePromoStats"></div>
      <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm mb-4">
        <div class="flex flex-col lg:flex-row gap-3 lg:items-end lg:justify-between">
          <div class="flex flex-col sm:flex-row gap-3">
            <label class="text-xs font-semibold">Dòng sản phẩm
              <select id="phonePromoGroup" class="block mt-1 border rounded-lg px-3 py-2 text-sm font-normal">
                <option value="ALL">Tất cả dòng</option><option>Find</option><option>Reno</option><option>A</option><option>Tablet</option>
              </select>
            </label>
            <label class="text-xs font-semibold">Tìm model / ưu đãi
              <input id="phonePromoSearch" class="block mt-1 border rounded-lg px-3 py-2 text-sm font-normal w-full sm:w-64" placeholder="Ví dụ: Find X10, Trade-in…">
            </label>
            <label class="text-xs font-semibold">Lọc ưu đãi
              <select id="phonePromoFilter" class="block mt-1 border rounded-lg px-3 py-2 text-sm font-normal">
                <option value="ALL">Tất cả</option>
                <option value="TRADE">Có trợ giá Trade-in</option>
                <option value="CARE">Có ưu đãi OPPO Care</option>
                <option value="GIFT">Có quà tặng</option>
                <option value="WEEKEND">Có giảm thêm cuối tuần / đối tượng</option>
                <option value="ZERO">Trả góp 0%</option>
              </select>
            </label>
          </div>
          <label class="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition">
            <span>Cập nhật CSV Phone mới</span>
            <input id="phonePromoCsvUpload" type="file" accept=".csv" class="hidden" />
          </label>
        </div>
        <p class="text-xs text-slate-500 mt-3">Nguồn mặc định: data/SVS THÁNG 12_2026 _ PROMOTION - PHONE T12.csv. Bạn có thể nạp file CSV mới trực tiếp tại đây.</p>
      </div>
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-[1750px] w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-500 uppercase tracking-wide">
              <tr>
                <th class="p-3 sticky left-0 bg-slate-50">Model</th>
                <th class="p-3 text-right">Giá niêm yết</th>
                <th class="p-3 text-right">Giảm giá</th>
                <th class="p-3 text-right">Thực thu</th>
                <th class="p-3 text-right">Giảm thêm</th>
                <th class="p-3 text-right">Thực thu cuối tuần / GV-HSSV-TXCN</th>
                <th class="p-3">Trợ giá Trade-in theo giá máy cũ</th>
                <th class="p-3">Trợ giá thêm theo dòng máy cũ</th>
                <th class="p-3">OPPO Care / bảo hành</th>
                <th class="p-3">Quà tặng</th>
                <th class="p-3">Ghi chú / trạng thái</th>
                <th class="p-3 text-center">TG 0%</th>
              </tr>
            </thead>
            <tbody id="phonePromoRows" class="divide-y divide-slate-100"></tbody>
          </table>
        </div>
        <div id="phonePromoEmpty" class="hidden p-8 text-center text-sm text-slate-500">Không tìm thấy model phù hợp.</div>
      </div>`;

    const group = root.querySelector('#phonePromoGroup');
    const search = root.querySelector('#phonePromoSearch');
    const filter = root.querySelector('#phonePromoFilter');
    const uploadEl = root.querySelector('#phonePromoCsvUpload');

    function render() {
      const term = search.value.trim().toLocaleLowerCase('vi');
      const g = group.value;
      const f = filter.value;
      const list = records.filter((x) => {
        const blob = [x.model, x.gift, x.careGift, x.careDiscount, x.note1, x.note2].join(' ').toLocaleLowerCase('vi');
        const groupOk =
          g === 'ALL' ||
          (g === 'Tablet' ? /pad/i.test(x.model) : x.model.toLocaleLowerCase('vi').startsWith(g.toLowerCase()));
        const filterOk =
          f === 'ALL' ||
          (f === 'TRADE' && x.trade.length > 0) ||
          (f === 'CARE' && !!(x.careGift || x.careDiscount)) ||
          (f === 'GIFT' && !!x.gift) ||
          (f === 'WEEKEND' && !!x.weekend) ||
          (f === 'ZERO' && String(x.zero).trim().toLowerCase() === 'có');
        return groupOk && (!term || blob.includes(term)) && filterOk;
      });

      root.querySelector('#phonePromoRows').innerHTML = list
        .map((x) => {
          const trade = x.trade.map((t) => `<div><b>${esc(t.label)}:</b> ${money(t.value)}</div>`).join('') || '—';
          const subsidy = x.subsidy.map((t) => `<div><b>${esc(t.label)}:</b> ${money(t.value)}</div>`).join('') || '—';
          const care =
            [x.careGift, x.careDiscount ? 'Giảm OPPO Care: ' + x.careDiscount : '']
              .filter(Boolean)
              .map(esc)
              .join('<br>') || '—';
          const notes = [x.note1, x.note2].filter(Boolean).map(esc);
          const state = x.priceMismatch
            ? 'CẦN XÁC NHẬN GIÁ'
            : String(x.note1 || '').toLowerCase().includes('new') || String(x.note2 || '').toLowerCase().includes('new')
            ? 'NEW'
            : String(x.note1 || '').toLowerCase().includes('eol') || String(x.note2 || '').toLowerCase().includes('eol')
            ? 'EOL / CLEAR'
            : '';

          return (
            `<tr class="hover:bg-slate-50 align-top ${x.priceMismatch ? 'bg-amber-50' : ''}">` +
            `<td class="p-3 sticky left-0 ${x.priceMismatch ? 'bg-amber-50' : 'bg-white'}"><div class="font-semibold text-slate-900">${esc(x.model)}</div>${
              state
                ? `<span class="inline-flex mt-1 rounded-full px-2 py-0.5 ${
                    state === 'NEW' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }">${state}</span>`
                : ''
            }</td>` +
            `<td class="p-3 text-right whitespace-nowrap">${money(x.rrp)}</td>` +
            `<td class="p-3 text-right whitespace-nowrap">${money(x.discount)}</td>` +
            `<td class="p-3 text-right whitespace-nowrap font-semibold">${money(x.net)}</td>` +
            `<td class="p-3 text-right whitespace-nowrap">${money(x.weekend)}</td>` +
            `<td class="p-3 text-right whitespace-nowrap font-semibold">${money(x.weekendNet)}</td>` +
            `<td class="p-3 whitespace-nowrap">${trade}</td>` +
            `<td class="p-3 whitespace-nowrap">${subsidy}</td>` +
            `<td class="p-3 min-w-[230px] whitespace-pre-line">${care}</td>` +
            `<td class="p-3 min-w-[260px] whitespace-pre-line">${esc(x.gift || '—')}</td>` +
            `<td class="p-3 min-w-[180px] whitespace-pre-line">${notes.join('<br>') || '—'}</td>` +
            `<td class="p-3 text-center">${
              String(x.zero).trim().toLowerCase() === 'có' ? '<span class="text-emerald-700 font-semibold">Có</span>' : '—'
            }</td></tr>`
          );
        })
        .join('');

      root.querySelector('#phonePromoEmpty').classList.toggle('hidden', list.length > 0);
      root.querySelector('#phonePromoStats').innerHTML = [
        ['Model điện thoại / tablet', records.length, 'bg-slate-50 text-slate-800'],
        ['Có trợ giá Trade-in', records.filter((x) => x.trade.length).length, 'bg-emerald-50 text-emerald-800'],
        ['Giá cần xác nhận', records.filter((x) => x.priceMismatch).length, 'bg-amber-50 text-amber-800']
      ]
        .map(
          ([label, value, cls]) =>
            `<div class="rounded-xl border border-slate-200 p-4 ${cls}"><div class="text-xs opacity-75">${label}</div><div class="text-2xl font-extrabold mt-1">${value}</div></div>`
        )
        .join('');
    }

    [group, filter].forEach((el) => el.addEventListener('change', render));
    search.addEventListener('input', render);
    if (uploadEl) {
      uploadEl.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const rd = new FileReader();
        rd.onload = (ev) => {
          try {
            localStorage.setItem('my_oppo_phone_promo_csv', ev.target.result);
            renderPhoneModule(ev.target.result);
            if (typeof window.showToast === 'function') window.showToast(`Đã cập nhật bảng khuyến mãi Phone từ ${file.name}`);
          } catch (err) {
            if (typeof window.showToast === 'function') window.showToast('Không lưu được file khuyến mãi mới.', 'error');
          }
        };
        rd.readAsText(file, 'utf-8');
      });
    }
    render();
  }

  let initialCsv = '';
  try {
    initialCsv = localStorage.getItem('my_oppo_phone_promo_csv') || '';
  } catch (e) { /* ignore */ }
  renderPhoneModule(initialCsv || window.OPPO_PHONE_PROMOTION_CSV);

  const tabs = document.getElementById('promotionModeTabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-promo-mode]');
      if (!btn) return;
      const isPhone = btn.dataset.promoMode === 'phone';
      root.classList.toggle('hidden', !isPhone);
      const iotRoot = document.getElementById('promotionT12App');
      if (iotRoot) iotRoot.classList.toggle('hidden', isPhone);
      tabs.querySelectorAll('button').forEach((b) => {
        const active = b === btn;
        b.className =
          'px-4 py-2 rounded-lg text-sm font-semibold ' +
          (active ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-300 text-slate-700');
      });
    });
  }
})();
