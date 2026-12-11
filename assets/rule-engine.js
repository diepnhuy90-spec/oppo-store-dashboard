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
    ['Miếng dán có phí', 1, 'MDCL'], ['Sạc dự phòng', 3, 'SẠC DỰ PHÒNG'],
    ['Ốp Lưng', 3, 'ỐP LƯNG'], ['Oppo Care', 4, 'OPPO CARE'],
    ['Ống kính Tele OPPO Hasselblad Earth Explorer Kit', 5, 'PHỤ KIỆN'],
    ['Find X10 Pro Max 16GB+512GB', 9, 'PHONE'],
    ['Find X10 Pro Max in Titanium Grey Hasselblad Teleconverter Kit', 5, 'PHỤ KIỆN'],
    ['Find X10 12GB+256GB', 8, 'PHONE']
  ];

  // Bảng mức thưởng hoa hồng mặc định (VNĐ/sản phẩm)
  const DEFAULT_COMMISSION_RULES = [
    ['Reno16 5G 8GB+256GB', 250000],
    ['Reno16 Pro 5G 12GB+256GB', 250000],
    ['Reno16 F 5G 8GB+128GB', 200000],
    ['Reno16 F 5G 8GB+256GB', 200000],
    ['A6c 4GB+64GB', 50000],
    ['A6c 4GB+128GB', 50000],
    ['Find X9s 12GB+256GB', 400000],
    ['Find X9 Ultra', 800000],
    ['Find X9s 12GB+512GB', 400000],
    ['Find N6', 1000000],
    ['A6t Pro 8GB+128GB', 120000],
    ['A6 8GB+128GB', 100000],
    ['A6x 6GB+256GB', 100000],
    ['A6x 4GB+128GB', 50000],
    ['A6x 4GB+64GB', 50000],
    ['A6t 6GB+256GB', 100000],
    ['A6t 4GB+128GB', 50000],
    ['A6t 4GB+64GB', 50000],
    ['Reno15 Pro 5G 12GB+512GB', 200000],
    ['Reno15 5G 8GB+256GB', 200000],
    ['Reno15 5G 12GB+256GB', 200000],
    ['Reno15 F 5G 8GB+256GB', 200000],
    ['Reno15 F 5G 12GB+256GB', 200000],
    ['Reno15 Pro 5G 12GB+256GB', 200000],
    ['Find X9 Pro 16GB+512GB', 400000],
    ['Find X9 16GB+512GB', 400000],
    ['Find X9 12GB+256GB', 400000],
    ['A6 Pro 8GB+128GB', 120000],
    ['A6 Pro 5G 12GB+256GB', 120000],
    ['A6 Pro 5G 8GB+256GB', 120000],
    ['A6 Pro 8GB+256GB', 120000],
    ['A5 8GB+128GB', 100000],
    ['A5i 4GB+64GB', 50000],
    ['Enco Air5s', 50000],
    ['Enco Air5', 50000],
    ['Màn hình OPPO Bubble', 100000],
    ['OPPO Enco Clip2 Open Earbuds', 150000],
    ['Ống kính Tele OPPO Hasselblad Earth Explorer Kit', 400000],
    ['OPPO Watch X3 Titan (OWWE261)', 300000],
    ['OPPO Watch S Trắng (OWWE262)', 200000],
    ['Enco Air5 Pro', 50000],
    ['OPPO Pad 5 Matte Display Edition', 300000],
    ['OPPO Watch S (OWWE262)', 200000],
    ['OPPO Pad SE Matte Display Edition', 200000],
    ['Enco X3s', 150000],
    ['Sạc dự phòng từ tính OPPO 22.5W', 50000],
    ['Enco Buds3', 50000],
    ['OPPO Watch X2 Mini (OWWE242)', 200000],
    ['OPPO Watch X2 (OWWE251)', 200000],
    ['OPPO Pad SE 4G', 200000],
    ['OPPO Pad SE Wifi', 200000],
    ['OPPO Pad SE Matte Display Edition Wifi', 200000],
    ['Enco Buds3 Pro', 50000],
    ['OPPO Pad 3 Phiên Bản Màn Hình Nhám', 300000],
    ['OPPO Pad 3 Pro', 300000],
    ['Enco Air 4', 50000],
    ['Enco Air4 Pro', 50000],
    ['OPPO Enco Buds2 Pro', 50000],
    ['OPPO Pad Neo 8GB', 200000],
    ['OPPO Pad Neo 6GB', 200000],
    ['Enco Air 3', 50000],
    ['Enco Buds 2', 50000],
    ['Enco Air 2 Pro (W33)', 50000],
    ['Adapter sạc SuperVOOC 80W', 40000],
    ['Củ sạc OPPO SUPPERVOOC 45W', 30000],
    ['Tai nghe Jack 3.5mm OPPO MH135', 10000],
    ['Tai nghe Type C - MH135-3', 10000],
    ['Tai nghe Jack 3.5mm OPPO MH151', 10000],
    ['Cáp Type C SuperVOOC 1m OPPO DL129', 10000],
    ['Miếng Dán Cường Lực (all model)', 20000],
    ['Ốp lưng (all model)', 40000],
    ['A7 Pro 5G 8GB+128GB', 150000],
    ['A7 Pro 5G 6GB+256GB', 150000],
    ['Find X10 12GB+512GB', 500000],
    ['Find X10 12GB+256GB', 500000],
    ['Find X10 Pro Max 16GB+512GB', 800000],
    ['Find X10 Pro Max Hasselblad Teleconverter Kit', 250000],
    ['Find X10 Hasselblad Teleconverter Kit', 250000],
    ['OPPO Pad Mini MDE (8GB+256GB)', 500000],
    ['Miếng dán có phí', 20000],
    ['Sạc dự phòng', 100000],
    ['Ốp Lưng', 40000],
    ['Oppo Care', 50000]
  ];

  const normKey = (v) =>
    String(v ?? '')
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  // Tách ranh giới chữ-số (VD: 'Buds2' -> 'buds 2', 'Air5s' -> 'air 5 s') để so khớp linh hoạt hơn
  const tokenizeRuleKey = (v) =>
    normKey(v)
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();

  const stripBrandPrefix = (k) => k.replace(/^oppo\s+/, '').trim();
  const compactTokens = (k) => k.replace(/\s+/g, '');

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
  let tokenRuleMap = new Map();
  let compactRuleMap = new Map();
  let strippedTokenRuleMap = new Map();
  let tokenRulesSorted = [];

  function buildRuleMap(list) {
    const next = new Map();
    const nextTok = new Map();
    const nextCompact = new Map();
    const nextStrippedTok = new Map();
    const sorted = [];

    list.forEach((item) => {
      const model = toText(item.model);
      if (!model) return;
      const entry = {
        model,
        points: toNum(item.points),
        type: toText(item.type).toUpperCase()
      };
      next.set(normKey(model), entry);

      const tok = tokenizeRuleKey(model);
      if (tok) {
        if (!nextTok.has(tok)) nextTok.set(tok, entry);
        const cmp = compactTokens(tok);
        if (cmp && !nextCompact.has(cmp)) nextCompact.set(cmp, entry);

        const stripped = stripBrandPrefix(tok);
        if (stripped && stripped !== tok && stripped.split(' ').length >= 2 && !nextStrippedTok.has(stripped)) {
          nextStrippedTok.set(stripped, entry);
        }
        if (tok.split(' ').length >= 2) {
          sorted.push({ tok, stripped, entry });
        }
      }
    });

    sorted.sort((a, b) => b.tok.length - a.tok.length);
    ruleMap = next;
    tokenRuleMap = nextTok;
    compactRuleMap = nextCompact;
    strippedTokenRuleMap = nextStrippedTok;
    tokenRulesSorted = sorted;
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
    const raw = normKey(model);
    if (!raw) return null;

    // 1. Khớp chính xác theo normKey
    const exact = ruleMap.get(raw);
    if (exact) return exact;

    // 2. Khớp theo token chuẩn hóa (xử lý 'Buds2 Pro' <-> 'Buds 2 Pro') & bỏ tiền tố 'OPPO ' của sản phẩm
    const tok = tokenizeRuleKey(model);
    const strippedTok = stripBrandPrefix(tok);
    if (tokenRuleMap.has(tok)) return tokenRuleMap.get(tok);
    if (strippedTok && tokenRuleMap.has(strippedTok)) return tokenRuleMap.get(strippedTok);

    // 3. Khớp gọn bỏ toàn bộ khoảng trắng (VD: 'Enco Air 5s' <-> 'Enco Air5s')
    const cmp = compactTokens(tok);
    const strippedCmp = compactTokens(strippedTok);
    if (compactRuleMap.has(cmp)) return compactRuleMap.get(cmp);
    if (strippedCmp && compactRuleMap.has(strippedCmp)) return compactRuleMap.get(strippedCmp);

    // 4. Khớp ngược nếu Rule có chữ 'OPPO ' phía trước nhưng sản phẩm không ghi (VD: 'Watch X2')
    if (strippedTok && strippedTokenRuleMap.has(strippedTok)) {
      return strippedTokenRuleMap.get(strippedTok);
    }

    // 5. Khớp tiền tố theo ranh giới từ cho tên có kèm màu/biến thể phía sau (VD: 'OPPO Enco Buds2 Pro Đen')
    for (let i = 0; i < tokenRulesSorted.length; i++) {
      const r = tokenRulesSorted[i];
      if (tok === r.tok || tok.startsWith(`${r.tok} `) || strippedTok === r.tok || strippedTok.startsWith(`${r.tok} `)) {
        return r.entry;
      }
      if (r.stripped && r.stripped.split(' ').length >= 2 && (strippedTok === r.stripped || strippedTok.startsWith(`${r.stripped} `))) {
        return r.entry;
      }
    }

    return null;
  }

  const RULE_MIGRATIONS = [
    {
      id: 'sac-du-phong-3pt-20261209',
      model: 'Sạc dự phòng',
      points: 3,
      type: 'SẠC DỰ PHÒNG'
    }
  ];

  function applyPendingRuleMigrations(data, persistLocal = false) {
    if (!data || typeof data !== 'object') return false;
    if (!data.meta || typeof data.meta !== 'object') data.meta = {};
    const applied = Array.isArray(data.meta.appliedRuleMigrations)
      ? [...data.meta.appliedRuleMigrations]
      : [];
    let migrated = false;
    let currentRules = null;

    RULE_MIGRATIONS.forEach((m) => {
      if (applied.includes(m.id)) return;
      if (!currentRules) currentRules = getAllRules().map((r) => ({ ...r }));
      const targetKey = normKey(m.model);
      const idx = currentRules.findIndex((r) => normKey(r.model) === targetKey);
      if (idx >= 0) {
        if (Number(currentRules[idx].points) !== m.points) {
          currentRules[idx] = {
            ...currentRules[idx],
            points: m.points,
            type: currentRules[idx].type || m.type
          };
        }
      } else {
        currentRules.push({ model: m.model, points: m.points, type: m.type });
      }
      applied.push(m.id);
      migrated = true;
    });

    if (!migrated) return false;
    data.meta.appliedRuleMigrations = applied;
    setRules(currentRules, false);
    if (persistLocal && window.AppStore && !window.AppStore.state.workspaceReadOnly) {
      window.AppStore.saveJson(
        window.AppStore.scopedKey(window.AppStore.KEYS.DATA),
        data
      );
    }
    return true;
  }

  const isPowerBankText = (v) => {
    const k = normKey(v);
    if (!k) return false;
    return (
      k.includes('sac du phong') ||
      k.includes('power bank') ||
      k.includes('powerbank') ||
      /(^| )sdp( |$)/.test(k)
    );
  };

  function centerRuleModel(product) {
    const p = toText(product);
    const n = p.toLowerCase();
    const k = normKey(p);
    if (!p || n.includes('túi giấy') || k.includes('tui giay')) return '';
    if (n.includes('ốp lưng') || k.includes('op lung')) return 'Ốp Lưng';
    if (isPowerBankText(p)) return 'Sạc dự phòng';
    if (n.includes('cường lực') || k.includes('cuong luc')) return 'Miếng dán có phí';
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
    if (
      level === 'power bank' ||
      level === 'powerbank' ||
      isPowerBankText(r.product) ||
      isPowerBankText(r.model) ||
      isPowerBankText(r.raw_type || r.type)
    ) {
      return 'Sạc dự phòng';
    }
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
    if (!data) return 0;
    let updatedCount = 0;
    const applyCenterList = (rows) => {
      (rows || []).forEach((r) => {
        const model = centerRuleModel(r.product);
        const rule = ruleFor(model);
        if (rule) {
          const mult = toNum(r.qty) > 0 ? toNum(r.qty) : 1;
          const nextPts = (Number(rule.points) || 0) * mult;
          const nextType = rule.type || r.type;
          if (r.model !== rule.model || r.type !== nextType || Number(r.points) !== nextPts) {
            r.model = rule.model;
            r.type = nextType;
            r.points = nextPts;
            updatedCount++;
          }
        }
      });
    };
    const applyGcsmList = (rows) => {
      (rows || []).forEach((r) => {
        const ruleType = gcsmRuleType(r);
        const rule = ruleFor(ruleType);
        const mult = toNum(r.qty) > 0 ? toNum(r.qty) : 1;
        const nextPts = rule ? (Number(rule.points) || 0) * mult : 0;
        const nextModel = rule ? rule.model : r.model;
        const nextType = rule ? gcsmDashboardGroup(ruleType) || rule.type || r.type : r.type;
        if (
          r.ruleType !== ruleType ||
          Number(r.points) !== nextPts ||
          r.model !== nextModel ||
          r.type !== nextType
        ) {
          r.ruleType = ruleType;
          r.points = nextPts;
          if (rule) {
            r.model = nextModel;
            r.type = nextType;
          }
          updatedCount++;
        }
      });
    };
    applyCenterList(data.centerRecords);
    applyGcsmList(data.gcsmRecords);
    applyCenterList(data.prevCenterRecords);
    applyGcsmList(data.prevGcsmRecords);
    if (persist && updatedCount > 0 && window.AppStore) {
      window.AppStore.persistData();
    }
    return updatedCount;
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
      const sheetPreview = (wb.SheetNames || []).slice(0, 3).join(', ');
      throw new Error(
        `Không nhận diện được hàng tiêu đề cho ${src === 'CENTER' ? 'Center SO' : 'GCSM SO'} (Sheet: ${sheetPreview}). Nếu đây là file KPI Kỹ thuật (Service Volume, TAT, CR, TAT-KS...), hãy nạp ở tab "KPI Kỹ thuật & TAT".`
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
        const qtyVal = toNum(getField(row, headers, ['Số lượng', 'Quantity']));
        const qtyMult = qtyVal > 0 ? qtyVal : 1;

        records.push({
          order_no: toText(getField(row, headers, ['Đơn hàng tổng', 'Order No', 'Order number'])) || toText(order),
          shop: toText(getField(row, headers, ['Tên Brandshop', 'Brandshop'])),
          date: date.slice(0, 10),
          time: date,
          category: toText(getField(row, headers, ['Danh mục', 'Category'])),
          product,
          qty: qtyVal,
          retail_revenue: toNum(getField(row, headers, ['Doanh thu bán lẻ', 'Retail revenue'])),
          receivable: toNum(getField(row, headers, ['Phải thu khách hàng', 'Receivable'])),
          creator,
          kpi_staff: kpi || creator,
          export_type: toText(getField(row, headers, ['Loại xuất', 'Export type'])),
          status: toText(getField(row, headers, ['Trạng thái', 'Status'])),
          model: rule?.model || ruleModel || product,
          type: rule?.type || toText(getField(row, headers, ['Danh mục', 'Category', 'Type', 'Nhóm hàng'])).toUpperCase(),
          points: rule ? (Number(rule.points) || 0) * qtyMult : toNum(getField(row, headers, ['Điểm', 'Points']))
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
        const createdOn = parseDateValue(getField(row, headers, ['Created on', 'Ngày tạo']));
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
        const ruleType = gcsmRuleType({
          status: statusValue,
          receivable,
          sales_type: salesType,
          level3,
          product,
          model,
          raw_type: rawType
        });
        const rule = ruleFor(ruleType);
        const specialGroup = gcsmDashboardGroup(ruleType);
        const gcsmQty = toNum(getField(row, headers, ['Quantity', 'Qty']));
        const gcsmMult = gcsmQty > 0 ? gcsmQty : 1;

        records.push({
          order_no: toText(order),
          shop: toText(getField(row, headers, ['Name of service center', 'Service center'])),
          status: statusValue,
          creator,
          created_on: createdOn,
          time: date,
          date: date.slice(0, 10),
          payment: toText(getField(row, headers, ['Payment method'])) || 'Khác',
          paid_amount: receivable,
          receivable,
          retail_price: toNum(getField(row, headers, ['Retail price', 'Price'])),
          product,
          qty: gcsmQty,
          model,
          ruleType,
          level3,
          sales_type: salesType,
          type: (specialGroup || rule?.type || rawType || 'PHỤ KIỆN / KHÁC').toUpperCase(),
          points: rule ? (Number(rule.points) || 0) * gcsmMult : 0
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

  // =========================================================================
  // COMMISSION ENGINE (Tính hoa hồng theo bảng mức thưởng VNĐ/sản phẩm)
  // =========================================================================
  const parseMoneyNum = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const s = String(v ?? '').replace(/[^\d.,-]/g, '').trim();
    if (!s) return 0;
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, '')) || 0;
    if (/^-?\d{1,3}(,\d{3})+$/.test(s)) return parseFloat(s.replace(/,/g, '')) || 0;
    return parseFloat(s.replace(/,/g, '')) || 0;
  };

  const preprocessCommText = (v) =>
    String(v ?? '')
      .replace(/supper\s*vooc/gi, 'supervooc')
      .replace(/(\d+)\s*gb\s*\+\s*(\d+)\s*(?:gb|tb)/gi, '$1+$2');

  const tokenizeCommKey = (v) => tokenizeRuleKey(preprocessCommText(v));
  const stripParensText = (v) => String(v ?? '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();

  const COMMISSION_ALIASES = {
    'oppo bubble': 'Màn hình OPPO Bubble',
    'man hinh oppo bubble': 'Màn hình OPPO Bubble',
    'enco clip 2': 'OPPO Enco Clip2 Open Earbuds',
    'oppo enco clip 2': 'OPPO Enco Clip2 Open Earbuds',
    'watch x 3': 'OPPO Watch X3 Titan (OWWE261)',
    'oppo watch x 3': 'OPPO Watch X3 Titan (OWWE261)',
    'watch x 2 mini': 'OPPO Watch X2 Mini (OWWE242)',
    'oppo watch x 2 mini': 'OPPO Watch X2 Mini (OWWE242)',
    'watch x 2': 'OPPO Watch X2 (OWWE251)',
    'oppo watch x 2': 'OPPO Watch X2 (OWWE251)',
    'watch s': 'OPPO Watch S (OWWE262)',
    'oppo watch s': 'OPPO Watch S (OWWE262)',
    'pad 3': 'OPPO Pad 3 Pro',
    'oppo pad 3': 'OPPO Pad 3 Pro',
    'pad 5': 'OPPO Pad 5 Matte Display Edition',
    'oppo pad 5': 'OPPO Pad 5 Matte Display Edition',
    'pad se wifi 4 128 mate': 'OPPO Pad SE Matte Display Edition Wifi',
    'pad se wifi 4 128': 'OPPO Pad SE Wifi',
    'pad se lte 4 128': 'OPPO Pad SE 4G',
    'pad se lte 8 256 mate': 'OPPO Pad SE Matte Display Edition',
    'pad mini': 'OPPO Pad Mini MDE (8GB+256GB)',
    'oppo pad mini': 'OPPO Pad Mini MDE (8GB+256GB)',
    'cuc sac supervooc 80 w': 'Adapter sạc SuperVOOC 80W',
    'adapter sac supervooc 80 w': 'Adapter sạc SuperVOOC 80W',
    'cu sac oppo supervooc 45 w': 'Củ sạc OPPO SUPPERVOOC 45W',
    'cuc sac supervooc 45 w': 'Củ sạc OPPO SUPPERVOOC 45W',
    'dl 129': 'Cáp Type C SuperVOOC 1m OPPO DL129',
    'mh 135 3': 'Tai nghe Type C - MH135-3',
    'mh 135': 'Tai nghe Jack 3.5mm OPPO MH135',
    'mh 151': 'Tai nghe Jack 3.5mm OPPO MH151',
    'mieng dan cuong luc': 'Miếng dán có phí',
    'op lung all model': 'Ốp Lưng',
    'find x 10 pro max in titanium grey hasselblad teleconverter kit': 'Find X10 Pro Max Hasselblad Teleconverter Kit'
  };

  let commMap = new Map();
  let commTokMap = new Map();
  let commCompactMap = new Map();
  let commNoParenMap = new Map();
  let commSorted = [];

  function buildCommissionMap(list) {
    const next = new Map();
    const nextTok = new Map();
    const nextCompact = new Map();
    const nextNoParen = new Map();
    const sorted = [];

    (list || []).forEach((item) => {
      const product = toText(item.product || item.model);
      if (!product) return;
      const entry = {
        product,
        reward: Math.max(0, parseMoneyNum(item.reward ?? item.amount))
      };
      next.set(normKey(product), entry);

      const tok = tokenizeCommKey(product);
      if (tok) {
        if (!nextTok.has(tok)) nextTok.set(tok, entry);
        const cmp = compactTokens(tok);
        if (cmp && !nextCompact.has(cmp)) nextCompact.set(cmp, entry);
        const stripped = stripBrandPrefix(tok);
        if (tok.split(' ').length >= 2) {
          sorted.push({ tok, stripped, entry });
        }
      }

      const np = tokenizeCommKey(stripParensText(product));
      if (np && np !== tok) {
        if (!nextNoParen.has(np)) nextNoParen.set(np, entry);
        const npCmp = compactTokens(np);
        if (npCmp && !nextCompact.has(npCmp)) nextCompact.set(npCmp, entry);
        if (np.split(' ').length >= 2) {
          sorted.push({ tok: np, stripped: stripBrandPrefix(np), entry });
        }
      }
    });

    sorted.sort((a, b) => b.tok.length - a.tok.length);
    commMap = next;
    commTokMap = nextTok;
    commCompactMap = nextCompact;
    commNoParenMap = nextNoParen;
    commSorted = sorted;
  }

  function initCommissionRules() {
    const saved = window.AppStore?.loadCommissionsLocal
      ? window.AppStore.loadCommissionsLocal()
      : window.AppStore
      ? window.AppStore.loadJson(window.AppStore.KEYS.COMMISSIONS, null)
      : null;
    if (Array.isArray(saved) && saved.length) {
      buildCommissionMap(saved);
    } else {
      buildCommissionMap(DEFAULT_COMMISSION_RULES.map(([product, reward]) => ({ product, reward })));
    }
  }

  function getAllCommissionRules() {
    return Array.from(commMap.values());
  }

  function setCommissionRules(list, sync = true) {
    buildCommissionMap(list);
    const snapshot = getAllCommissionRules();
    if (window.AppStore) {
      if (window.AppStore.saveCommissionsLocal) {
        window.AppStore.saveCommissionsLocal(snapshot);
      } else if (window.AppStore.KEYS?.COMMISSIONS) {
        window.AppStore.saveJson(window.AppStore.KEYS.COMMISSIONS, snapshot);
      }
      if (sync) {
        if (window.AppStore.state?.data) {
          if (!window.AppStore.state.data.meta || typeof window.AppStore.state.data.meta !== 'object') {
            window.AppStore.state.data.meta = {};
          }
          window.AppStore.state.data.meta.commissionRules = snapshot;
          window.AppStore.saveJson(window.AppStore.scopedKey(window.AppStore.KEYS.DATA), window.AppStore.state.data);
        }
        if (window.StoreSync) window.StoreSync.queueSave();
      }
    }
  }

  function resetCommissionRulesToDefault(sync = true) {
    const list = DEFAULT_COMMISSION_RULES.map(([product, reward]) => ({ product, reward }));
    buildCommissionMap(list);
    const snapshot = getAllCommissionRules();
    if (window.AppStore) {
      if (window.AppStore.saveCommissionsLocal) {
        window.AppStore.saveCommissionsLocal(snapshot);
      }
      if (sync && window.AppStore.state?.data?.meta) {
        delete window.AppStore.state.data.meta.commissionRules;
        window.AppStore.saveJson(window.AppStore.scopedKey(window.AppStore.KEYS.DATA), window.AppStore.state.data);
      }
      if (sync && window.StoreSync) window.StoreSync.queueSave();
    }
    return snapshot;
  }

  function lookupAliasEntry(tok, strippedTok) {
    for (const candidate of [tok, strippedTok]) {
      if (!candidate) continue;
      const targetName = COMMISSION_ALIASES[candidate];
      if (targetName) {
        const hit = commMap.get(normKey(targetName));
        if (hit) return hit;
      }
    }
    return null;
  }

  function commissionFor(label) {
    const raw = normKey(label);
    if (!raw) return null;

    const exact = commMap.get(raw);
    if (exact) return exact;

    const tok = tokenizeCommKey(label);
    const strippedTok = stripBrandPrefix(tok);
    const noParenTok = tokenizeCommKey(stripParensText(label));
    const strippedNoParen = stripBrandPrefix(noParenTok);

    for (const key of [tok, strippedTok, noParenTok, strippedNoParen]) {
      if (!key) continue;
      if (commTokMap.has(key)) return commTokMap.get(key);
      if (commNoParenMap.has(key)) return commNoParenMap.get(key);
      const cmp = compactTokens(key);
      if (cmp && commCompactMap.has(cmp)) return commCompactMap.get(cmp);
    }

    const aliasHit = lookupAliasEntry(noParenTok || tok, strippedNoParen || strippedTok);
    if (aliasHit) return aliasHit;

    // Khớp tiền tố dài nhất trước (đảm bảo rule chi tiết hơn luôn thắng rule chung)
    for (let i = 0; i < commSorted.length; i++) {
      const c = commSorted[i];
      if (
        tok === c.tok ||
        tok.startsWith(`${c.tok} `) ||
        noParenTok === c.tok ||
        noParenTok.startsWith(`${c.tok} `) ||
        strippedTok === c.tok ||
        strippedTok.startsWith(`${c.tok} `)
      ) {
        return c.entry;
      }
      if (
        c.stripped &&
        c.stripped.split(' ').length >= 2 &&
        (strippedTok === c.stripped ||
          strippedTok.startsWith(`${c.stripped} `) ||
          strippedNoParen === c.stripped ||
          strippedNoParen.startsWith(`${c.stripped} `))
      ) {
        return c.entry;
      }
    }

    for (const aliasKey of Object.keys(COMMISSION_ALIASES)) {
      if (tok.includes(aliasKey) || noParenTok.includes(aliasKey)) {
        const hit = commMap.get(normKey(COMMISSION_ALIASES[aliasKey]));
        if (hit) return hit;
      }
    }

    if (
      (tok.includes('protective case') || tok.includes('protective shell') || tok.includes('phone case')) &&
      !tok.includes('teleconverter')
    ) {
      const caseHit = commMap.get(normKey('Ốp lưng (all model)')) || commMap.get(normKey('Ốp Lưng'));
      if (caseHit) return caseHit;
    }

    return null;
  }

  function commissionForRecord(r, src) {
    const qtyVal = toNum(r?.qty);
    const qtyMult = qtyVal > 0 ? qtyVal : 1;

    if (src === 'CENTER') {
      if (!isCenterSales(r)) {
        return { eligible: false, reason: 'Không phải đơn xuất bán hiệu lực', unitCommission: 0, commissionTotal: 0, qty: qtyMult, matchedProduct: '' };
      }
      const pLower = toText(r.product).toLowerCase();
      if (!r.product || pLower.includes('túi giấy')) {
        return { eligible: false, reason: 'Túi giấy / không tính thưởng', unitCommission: 0, commissionTotal: 0, qty: qtyMult, matchedProduct: '' };
      }
      if (toNum(r.retail_revenue) <= 0 && toNum(r.receivable) <= 0) {
        return { eligible: false, reason: 'Hàng tặng / doanh thu 0đ', unitCommission: 0, commissionTotal: 0, qty: qtyMult, matchedProduct: '' };
      }

      const fallbackModel = centerRuleModel(r.product);
      const hit =
        commissionFor(r.product) ||
        (r.model ? commissionFor(r.model) : null) ||
        (fallbackModel ? commissionFor(fallbackModel) : null);

      const unitCommission = hit ? Number(hit.reward) || 0 : 0;
      return {
        eligible: true,
        reason: hit ? 'Khớp bảng thưởng' : 'Chưa có mức thưởng',
        unitCommission,
        commissionTotal: unitCommission * qtyMult,
        qty: qtyMult,
        matchedProduct: hit ? hit.product : ''
      };
    }

    // GCSM SO
    if (!isEligibleGcsm(r)) {
      return { eligible: false, reason: 'Chưa Completed', unitCommission: 0, commissionTotal: 0, qty: qtyMult, matchedProduct: '' };
    }
    const amount = toNum(r.receivable);
    const sales = normKey(r.sales_type);
    const level = normKey(r.level3);
    const salesPackage = sales === 'sales package fulfillment';
    if (!(amount > 0 || (amount === 0 && salesPackage))) {
      return { eligible: false, reason: 'Hàng tặng / miễn trừ 0đ', unitCommission: 0, commissionTotal: 0, qty: qtyMult, matchedProduct: '' };
    }

    let hit = null;
    if (amount > 0 && sales === 'warranty service') {
      hit = commissionFor('Oppo Care');
    } else if ((amount === 0 && salesPackage) || level === 'paid film' || level === 'protective film') {
      hit = commissionFor('Miếng dán có phí');
    } else {
      const ruleType = gcsmRuleType(r) || r.ruleType;
      hit =
        commissionFor(r.product) ||
        (r.model ? commissionFor(r.model) : null) ||
        (ruleType ? commissionFor(ruleType) : null);
    }

    const unitCommission = hit ? Number(hit.reward) || 0 : 0;
    return {
      eligible: true,
      reason: hit ? 'Khớp bảng thưởng' : 'Chưa có mức thưởng',
      unitCommission,
      commissionTotal: unitCommission * qtyMult,
      qty: qtyMult,
      matchedProduct: hit ? hit.product : ''
    };
  }

  function parseCommissionRows(rows) {
    const parsed = [];
    (rows || []).forEach((row) => {
      const keys = Object.keys(row || {});
      const product = toText(getField(row, keys, ['Sản phẩm', 'San pham', 'Model', 'Tên sản phẩm', 'Product']));
      if (!product) return;
      const rawReward = getField(row, keys, [
        'Mức thưởng (VNĐ/sản phẩm)',
        'Mức thưởng',
        'Hoa hồng',
        'Thưởng',
        'Muc thuong',
        'Hoa hong',
        'Commission',
        'Amount',
        'VNĐ'
      ]);
      const reward = Math.max(0, parseMoneyNum(rawReward));
      parsed.push({ product, reward });
    });
    if (!parsed.length) {
      throw new Error('Không đọc được dòng mức thưởng nào. Hãy dùng cột "Sản phẩm" và "Mức thưởng (VNĐ/sản phẩm)".');
    }
    setCommissionRules(parsed);
    return getAllCommissionRules();
  }

  function parseCommissionCsvText(text) {
    return parseCommissionRows(parseCsvRows(text));
  }

  function toCsvCommissionText() {
    const header = 'Sản phẩm,Mức thưởng (VNĐ/sản phẩm)';
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = getAllCommissionRules().map((r) => `${esc(r.product)},${r.reward}`);
    return [header, ...lines].join('\r\n');
  }

  initCommissionRules();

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
    applyPendingRuleMigrations,
    applyRulesToData,
    parseRuleCsvText,
    toCsvRuleText,
    getAllCommissionRules,
    setCommissionRules,
    resetCommissionRulesToDefault,
    commissionFor,
    commissionForRecord,
    parseCommissionRows,
    parseCommissionCsvText,
    toCsvCommissionText,
    parseSalesWorkbook,
    parseTabularFile
  };
})();
