/**
 * Bộ xử lý chuẩn hóa chuỗi, quy tắc tính điểm (Rule.csv),
 * và đọc file Excel/CSV cho Center SO, GCSM SO, Tồn kho.
 */
(function () {
  const DEFAULT_RULES = [
    ['Find N6', 9, 'PHONE'], ['Find X9 Ultra', 9, 'PHONE'],
    ['Find X9s 12GB+256GB', 7, 'PHONE'], ['Find X9s 12GB+512GB', 7, 'PHONE'],
    ['Find X9 16GB+512GB', 7, 'PHONE'], ['Find X9 12+256', 8, 'PHONE'],
    ['Reno16 Pro 5G 12GB+256GB', 7, 'PHONE'], ['Reno16 5G 8GB+256GB', 6, 'PHONE'],
    ['Reno16 F 5G 8GB+256GB', 6, 'PHONE'], ['Reno16 F 5G 8GB+128GB', 6, 'PHONE'],
    ['Reno15 F 5G 12GB+256GB', 5, 'PHONE'], ['Reno15 Pro 5G 12GB+256GB', 8, 'PHONE'],
    ['Reno15 5G 12GB+256GB', 8, 'PHONE'], ['Reno15 5G 8GB+256GB', 8, 'PHONE'],
    ['A7 Pro 5G 8GB+256GB', 6, 'PHONE'], ['A7 Pro 5G 8GB+128GB', 6, 'PHONE'],
    ['A7 Pro 5G 6GB+256GB', 6, 'PHONE'], ['A6 Pro 5G 12GB+256GB', 3, 'PHONE'],
    ['A6 Pro 5G 8GB+256GB', 3, 'PHONE'], ['A6 8GB+128GB', 3, 'PHONE'],
    ['A6 Pro 8GB+256GB', 3, 'PHONE'], ['A6t Pro 8GB+128GB', 3, 'PHONE'],
    ['A6 Pro 8GB+128GB', 2, 'PHONE'], ['A6x 6GB+256GB', 2, 'PHONE'],
    ['A6x 4GB+128GB', 2, 'PHONE'], ['A6x 4GB+64GB', 2, 'PHONE'],
    ['A6c 4GB+128GB', 2, 'PHONE'], ['A6c 4GB+64GB', 2, 'PHONE'],
    ['A5i 4GB+64GB', 2, 'PHONE'], ['A6t 6GB+256GB', 2, 'PHONE'],
    ['A6t 4GB+128GB', 2, 'PHONE'], ['A6t 4GB+64GB', 2, 'PHONE'],
    ['Enco Buds 2', 2, 'TAI NGHE'], ['Enco Buds 2 Pro', 2, 'TAI NGHE'],
    ['Enco Buds3 Pro', 2, 'TAI NGHE'], ['Enco Buds3', 2, 'TAI NGHE'],
    ['Enco Air 3', 2, 'TAI NGHE'], ['Enco Air 2 Pro', 2, 'TAI NGHE'],
    ['Enco Air 4', 3, 'TAI NGHE'], ['Enco Air 4 Pro', 3, 'TAI NGHE'],
    ['Enco Air5', 3, 'TAI NGHE'], ['Enco Air5s', 3, 'TAI NGHE'],
    ['Enco Air 5 Pro', 3, 'TAI NGHE'], ['Enco X3S', 5, 'TAI NGHE'],
    ['Enco Clip2', 5, 'TAI NGHE'], ['Pad Neo 6GB', 2, 'PAD'],
    ['Pad Neo 8GB', 2, 'PAD'], ['Pad SE Wifi (4-128)', 4, 'PAD'],
    ['Pad SE Wifi (4-128) Mate', 4, 'PAD'], ['Pad SE LTE (4-128)', 4, 'PAD'],
    ['Pad SE LTE (8-256) Mate', 4, 'PAD'], ['Pad 3', 7, 'PAD'],
    ['Pad 5', 8, 'PAD'], ['OPPO Watch X2', 8, 'WATCH'],
    ['OPPO Watch X2 Mini', 8, 'WATCH'], ['OPPO Watch S (OWWE262)', 8, 'WATCH'],
    ['OPPO Watch X3', 9, 'WATCH'], ['OPPO Bubble', 8, 'PHỤ KIỆN'],
    ['Miếng dán có phí', 1, 'MDCL'], ['Sạc dự phòng', 2, 'SẠC DỰ PHÒNG'],
    ['Ốp Lưng', 3, 'ỐP LƯNG'], ['Oppo Care', 4, 'OPPO CARE'],
    ['Ống kính Tele OPPO Hasselblad Earth Explorer Kit', 5, 'PHỤ KIỆN'],
    ['Find X10 Pro Max 16GB+512GB', 9, 'PHONE'],
    ['Find X10 Pro Max in Titanium Grey Hasselblad Teleconverter Kit', 5, 'PHỤ KIỆN'],
    ['Find X10 12GB+256GB', 8, 'PHONE']
  ];

  const normKey = (v) =>
    String(v ?? '')
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const normStaff = (v) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\([^)]*\)/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const toNum = (v) => {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return 0;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const parsed = parseFloat(String(v).replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const toText = (v) => (v == null ? '' : String(v).trim());

  function parseCsvRows(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const parseLine = (line) => {
      const out = [];
      let val = '';
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          if (quoted && line[i + 1] === '"') {
            val += '"';
            i++;
          } else {
            quoted = !quoted;
          }
        } else if (c === ',' && !quoted) {
          out.push(val);
          val = '';
        } else {
          val += c;
        }
      }
      out.push(val);
      return out;
    };
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    if (!nonEmpty.length) return [];
    const headers = parseLine(nonEmpty[0]).map((h) => toText(h));
    return nonEmpty.slice(1).map((line) => {
      const cells = parseLine(line);
      const row = {};
      headers.forEach((h, i) => {
        if (h) row[h] = cells[i] ?? '';
      });
      return row;
    });
  }

  let ruleMap = new Map();

  function buildRuleMap(list) {
    const next = new Map();
    list.forEach((item) => {
      const model = toText(item.model);
      if (!model) return;
      next.set(normKey(model), {
        model,
        points: toNum(item.points),
        type: toText(item.type).toUpperCase()
      });
    });
    ruleMap = next;
  }

  function initRules() {
    const saved = window.AppStore
      ? window.AppStore.loadRulesLocal
        ? window.AppStore.loadRulesLocal()
        : window.AppStore.loadJson(window.AppStore.KEYS.RULES, null)
      : null;
    if (Array.isArray(saved) && saved.length) {
      buildRuleMap(saved);
    } else {
      buildRuleMap(DEFAULT_RULES.map(([model, points, type]) => ({ model, points, type })));
    }
  }

  function getAllRules() {
    return Array.from(ruleMap.values());
  }

  function setRules(list, sync = true) {
    buildRuleMap(list);
    if (window.AppStore) {
      if (window.AppStore.saveRulesLocal) {
        window.AppStore.saveRulesLocal(getAllRules());
      } else {
        window.AppStore.saveJson(window.AppStore.KEYS.RULES, getAllRules());
      }
      if (sync && window.StoreSync) {
        window.StoreSync.queueSave();
      }
    }
  }

  function resetRulesToDefault(sync = true) {
    const list = DEFAULT_RULES.map(([model, points, type]) => ({ model, points, type }));
    setRules(list, sync);
    return list;
  }

  function ruleFor(model) {
    return ruleMap.get(normKey(model)) || null;
  }

  function centerRuleModel(product) {
    const p = toText(product);
    const n = p.toLowerCase();
    if (!p || n.includes('túi giấy')) return '';
    if (n.includes('ốp lưng')) return 'Ốp Lưng';
    if (n.includes('sạc dự phòng')) return 'Sạc dự phòng';
    if (n.includes('cường lực')) return 'Miếng dán có phí';
    return p;
  }

  function gcsmDashboardGroup(ruleType) {
    const k = normKey(ruleType);
    if (k === 'mieng dan co phi') return 'MDCL';
    if (k === 'sac du phong') return 'SẠC DỰ PHÒNG';
    if (k === 'oppo care') return 'OPPO CARE';
    return '';
  }

  function gcsmRuleType(r) {
    const status = normKey(r.status);
    const amount = toNum(r.receivable);
    const sales = normKey(r.sales_type);
    const level = normKey(r.level3);
    const completed = status === 'completed';
    const salesPackage = sales === 'sales package fulfillment';
    if (!completed || !(amount > 0 || (amount === 0 && salesPackage))) return '';
    if (amount > 0 && sales === 'warranty service') return 'Oppo Care';
    if (amount === 0 && salesPackage) return 'Miếng dán có phí';
    if (level === 'paid film' || level === 'protective film') return 'Miếng dán có phí';
    if (level === 'power bank') return 'Sạc dự phòng';
    const raw = toText(r.raw_type || r.type);
    return ruleFor(raw) ? raw : '';
  }

  // Kiểm tra đơn Center SO hợp lệ (đã sửa lỗi bị ghi đè hàm ở bản cũ)
  function isEffectiveCenter(r) {
    const s = normKey(r?.status || '');
    return s.includes('hieu luc') && !/(^| )(khong|het|vo|cho|chua|huy|pending|expired|invalid|not)( |$)/.test(s);
  }

  function isCenterSales(r) {
    const type = normKey(r?.export_type || '');
    return isEffectiveCenter(r) && (!type || type.includes('ban'));
  }

  function isEligibleGcsm(r) {
    return normKey(r?.status || '') === 'completed';
  }

  function applyRulesToData(data, persist = false) {
    if (!data) return;
    const applyCenterList = (rows) => {
      (rows || []).forEach((r) => {
        const model = centerRuleModel(r.product);
        const rule = ruleFor(model);
        if (rule) {
          r.model = rule.model;
          r.type = rule.type || r.type;
          r.points = Number(rule.points) || 0;
        }
      });
    };
    const applyGcsmList = (rows) => {
      (rows || []).forEach((r) => {
        const ruleType = gcsmRuleType(r);
        r.ruleType = ruleType;
        const rule = ruleFor(ruleType);
        r.points = rule ? Number(rule.points) || 0 : 0;
        if (rule) {
          r.model = rule.model;
          r.type = gcsmDashboardGroup(ruleType) || rule.type || r.type;
        }
      });
    };
    applyCenterList(data.centerRecords);
    applyGcsmList(data.gcsmRecords);
    applyCenterList(data.prevCenterRecords);
    applyGcsmList(data.prevGcsmRecords);
    if (persist && window.AppStore) {
      window.AppStore.persistData();
    }
  }

  function parseRuleCsvText(text) {
    const rows = parseCsvRows(text);
    const parsed = [];
    rows.forEach((row) => {
      const keys = Object.keys(row);
      const model = toText(getField(row, keys, ['Model', 'Tên sản phẩm', 'Product']));
      if (!model) return;
      const points = toNum(getField(row, keys, ['Điểm tổng kết', 'Điểm', 'Points']));
      const type = toText(getField(row, keys, ['Type', 'Nhóm', 'Category'])).toUpperCase();
      parsed.push({ model, points, type });
    });
    if (!parsed.length) {
      throw new Error('Không đọc được quy tắc nào từ file Rule.csv.');
    }
    setRules(parsed);
    return parsed;
  }

  function toCsvRuleText() {
    const header = 'Model,Điểm tổng kết,Type';
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = getAllRules().map((r) => `${esc(r.model)},${r.points},${esc(r.type)}`);
    return [header, ...lines].join('\r\n');
  }

  function getField(row, headers, aliases) {
    const normalized = headers.map(normKey);
    for (const alias of aliases) {
      const a = normKey(alias);
      const idx = normalized.findIndex((h) => h === a || h.includes(a));
      if (idx >= 0) {
        const key = headers[idx];
        if (row[key] !== undefined && row[key] !== null && toText(row[key]) !== '') {
          return row[key];
        }
      }
    }
    return null;
  }

  function findHeader(sheet, src) {
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, blankrows: false });
    const sets =
      src === 'CENTER'
        ? [
            ['don hang chi tiet', 'don hang tong', 'order details'],
            ['ngay xuat ban', 'ngay ban', 'sales date'],
            ['nguoi len don', 'created by', 'seller']
          ]
        : [
            ['sales order no', 'sales order number', 'so ban hang'],
            ['created by', 'nguoi tao', 'seller'],
            ['sales product name', 'product name', 'ten san pham']
          ];
    let best = null;
    let bestScore = 0;
    for (let i = 0; i < Math.min(grid.length, 25); i++) {
      const headers = (grid[i] || []).map(normKey);
      const score = sets.reduce(
        (n, aliases) => n + (headers.some((h) => aliases.some((a) => h === a || h.includes(a))) ? 1 : 0),
        0
      );
      if (score > bestScore) {
        bestScore = score;
        best = { row: i, headers: grid[i] || [] };
      }
      if (score === sets.length) return best;
    }
    return bestScore >= 2 ? best : null;
  }

  function extractOrderNo(row, headers, src) {
    const aliases =
      src === 'CENTER'
        ? [
            'Đơn hàng chi tiết', 'Đơn hàng tổng', 'Mã đơn hàng', 'Mã đơn',
            'Số đơn hàng', 'Số đơn', 'Mã giao dịch', 'Order No', 'Order number', 'Order ID'
          ]
        : [
            'Sales order No.', 'Sales order number', 'Sales order No', 'SO number',
            'Order ID', 'Order Code', 'Mã đơn hàng', 'Mã đơn', 'Số đơn hàng'
          ];
    const map = new Map();
    for (const h of headers) {
      const k = normKey(h);
      if (k && row[h] !== undefined && row[h] !== null && toText(row[h]) !== '') {
        map.set(k, row[h]);
      }
    }
    for (const alias of aliases) {
      const val = map.get(normKey(alias));
      if (val !== undefined && toText(val) !== '') return val;
    }
    return null;
  }

  function parseDateValue(v) {
    if (v instanceof Date && !isNaN(v)) {
      const d = new Date(v.getTime() - v.getTimezoneOffset() * 60000);
      return d.toISOString().slice(0, 16).replace('T', ' ');
    }
    if (typeof v === 'number' && v > 20000 && v < 80000 && window.XLSX?.SSF) {
      const d = XLSX.SSF.parse_date_code(v);
      if (d) {
        return (
          String(d.y) + '-' +
          String(d.m).padStart(2, '0') + '-' +
          String(d.d).padStart(2, '0') + ' ' +
          String(d.H || 0).padStart(2, '0') + ':' +
          String(d.M || 0).padStart(2, '0')
        );
      }
    }
    const s = toText(v);
    if (!s) return '';
    const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(.*)$/);
    if (m) {
      return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}${m[4] ? ' ' + m[4].trim() : ''}`;
    }
    return s.slice(0, 19);
  }

  function parseSalesWorkbook(arrayBuffer, src) {
    const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array', cellDates: true });
    const token = src === 'CENTER' ? 'center' : 'gcsm';
    let candidates = wb.SheetNames.filter((n) => normKey(n).includes(token));
    candidates = [...candidates, ...wb.SheetNames.filter((n) => !candidates.includes(n))];

    let sheetName = null;
    let header = null;
    for (const n of candidates) {
      const h = findHeader(wb.Sheets[n], src);
      if (h) {
        sheetName = n;
        header = h;
        break;
      }
    }
    if (!sheetName) {
      throw new Error(
        `Không nhận diện được hàng tiêu đề cho ${src === 'CENTER' ? 'Center SO' : 'GCSM SO'}. Kiểm tra lại tên cột mã đơn, ngày, nhân viên, sản phẩm.`
      );
    }

    const headers = header.headers.map((v) => toText(v));
    const rawRows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
      header: 1,
      range: header.row + 1,
      defval: null,
      blankrows: false,
      cellDates: true
    });

    const rows = rawRows.map((cells) => {
      const row = {};
      headers.forEach((h, i) => {
        if (h) row[h] = cells[i] ?? null;
      });
      return row;
    });

    const records = [];
    if (src === 'CENTER') {
      for (const row of rows) {
        const order = extractOrderNo(row, headers, 'CENTER');
        if (!order) continue;
        const product = toText(getField(row, headers, ['Tên sản phẩm', 'Product name']));
        const itemCode = toText(getField(row, headers, ['Mã hàng', 'Mã hàng theo màu', 'Product code']));
        if (!product && !itemCode) continue; // Bỏ dòng tổng hợp đơn tránh trùng doanh thu

        const date = parseDateValue(getField(row, headers, ['Ngày xuất bán', 'Ngày bán', 'Sales date', 'Ngày']));
        const creator = toText(getField(row, headers, ['Người lên đơn', 'Created by', 'Người bán']));
        const kpi = toText(getField(row, headers, ['Name KPI 1', 'KPI staff', 'Nhân viên KPI']));
        const ruleModel = centerRuleModel(product);
        const rule = ruleFor(ruleModel);

        records.push({
          order_no: toText(getField(row, headers, ['Đơn hàng tổng', 'Order No', 'Order number'])) || toText(order),
          shop: toText(getField(row, headers, ['Tên Brandshop', 'Brandshop'])),
          date: date.slice(0, 10),
          time: date,
          category: toText(getField(row, headers, ['Danh mục', 'Category'])),
          product,
          qty: toNum(getField(row, headers, ['Số lượng', 'Quantity'])),
          retail_revenue: toNum(getField(row, headers, ['Doanh thu bán lẻ', 'Retail revenue'])),
          receivable: toNum(getField(row, headers, ['Phải thu khách hàng', 'Receivable'])),
          creator,
          kpi_staff: kpi || creator,
          export_type: toText(getField(row, headers, ['Loại xuất', 'Export type'])),
          status: toText(getField(row, headers, ['Trạng thái', 'Status'])),
          model: ruleModel || product,
          type: rule?.type || toText(getField(row, headers, ['Danh mục', 'Category', 'Type', 'Nhóm hàng'])).toUpperCase(),
          points: rule ? Number(rule.points) || 0 : toNum(getField(row, headers, ['Điểm', 'Points']))
        });
      }
      if (!records.length) {
        throw new Error(`Sheet "${sheetName}" không có dòng giao dịch Center SO hợp lệ.`);
      }
      if (!records.some(isEffectiveCenter)) {
        throw new Error('File Center SO không có đơn trạng thái "Hiệu lực" nào được nhận diện.');
      }
    } else {
      for (const row of rows) {
        const order = extractOrderNo(row, headers, 'GCSM');
        if (!order) continue;
        const date = parseDateValue(getField(row, headers, ['Sales time', 'Created on', 'Ngày tạo', 'Ngày bán']));
        const creator = toText(getField(row, headers, ['Created by', 'Người tạo', 'Seller']))
          .split('（')[0]
          .split('(')[0]
          .trim();
        const product = toText(getField(row, headers, ['Sales Product Name', 'Product name']));
        const rawType = toText(getField(row, headers, ['Type', 'Product type']));
        const model = toText(getField(row, headers, ['Marketing model', 'Model'])) || product;
        const statusValue = toText(getField(row, headers, ['Order status', 'Status']));
        const receivable = toNum(
          getField(row, headers, [
            'Accounts receivable after individual exemptions and reductions',
            'Paid amount (receivable after deduction)',
            'Paid amount',
            'Receivable'
          ])
        );
        const salesType = toText(getField(row, headers, ['Sales type', 'Sales Type']));
        const level3 = toText(getField(row, headers, ['Level 3 material classification', 'Level 3 classification']));
        const ruleType = gcsmRuleType({ status: statusValue, receivable, sales_type: salesType, level3, raw_type: rawType });
        const rule = ruleFor(ruleType);
        const specialGroup = gcsmDashboardGroup(ruleType);

        records.push({
          order_no: toText(order),
          shop: toText(getField(row, headers, ['Name of service center', 'Service center'])),
          status: statusValue,
          creator,
          time: date,
          date: date.slice(0, 10),
          payment: toText(getField(row, headers, ['Payment method'])) || 'Khác',
          paid_amount: receivable,
          receivable,
          retail_price: toNum(getField(row, headers, ['Retail price', 'Price'])),
          product,
          qty: toNum(getField(row, headers, ['Quantity', 'Qty'])),
          model,
          ruleType,
          level3,
          sales_type: salesType,
          type: (specialGroup || rule?.type || rawType || 'PHỤ KIỆN / KHÁC').toUpperCase(),
          points: rule ? Number(rule.points) || 0 : 0
        });
      }
      if (!records.length) {
        throw new Error(`Sheet "${sheetName}" không có dòng giao dịch GCSM SO hợp lệ.`);
      }
    }

    return { sheetName, records };
  }

  function parseTabularFile(file) {
    return new Promise((resolve, reject) => {
      const name = (file.name || '').toLowerCase();
      if (name.endsWith('.csv')) {
        const rd = new FileReader();
        rd.onerror = () => reject(new Error('Không đọc được file CSV.'));
        rd.onload = (e) => {
          try {
            resolve(parseCsvRows(e.target.result));
          } catch (err) {
            reject(err);
          }
        };
        rd.readAsText(file, 'utf-8');
      } else {
        const rd = new FileReader();
        rd.onerror = () => reject(new Error('Không đọc được file Excel.'));
        rd.onload = (e) => {
          try {
            const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            resolve(XLSX.utils.sheet_to_json(ws, { defval: '' }));
          } catch (err) {
            reject(err);
          }
        };
        rd.readAsArrayBuffer(file);
      }
    });
  }

  initRules();

  window.RuleEngine = {
    normKey,
    normStaff,
    toNum,
    toText,
    parseCsvRows,
    getAllRules,
    setRules,
    resetRulesToDefault,
    ruleFor,
    centerRuleModel,
    isEffectiveCenter,
    isCenterSales,
    isEligibleGcsm,
    applyRulesToData,
    parseRuleCsvText,
    toCsvRuleText,
    parseSalesWorkbook,
    parseTabularFile
  };
})();
