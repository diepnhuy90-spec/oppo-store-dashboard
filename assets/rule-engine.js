/**
 * Bộ xử lý chuẩn hóa chuỗi, quy tắc tính điểm (Rule.csv),
 * và đọc file Excel/CSV cho Center SO, GCSM SO, Tồn kho.
 */
(function () {
  const DEFAULT_RULES = [
    // Bảng Rule tính điểm mới (103 sản phẩm chuẩn + các bí danh tương thích đơn cũ)
    ['Find N6', 27, 'PHONE'],
    ['Find X10 Pro Max 16GB+512GB', 22, 'PHONE'],
    ['Find X9 Ultra', 22, 'PHONE'],
    ['OPPO Pad Mini MDE (8GB+256GB)', 21, 'PAD'],
    ['Find X10 12GB+512GB', 14, 'PHONE'],
    ['Find X10 12GB+256GB', 13, 'PHONE'],
    ['Find X9 Pro', 12, 'PHONE'],
    ['OPPO Pad 5 Matte Display Edition', 12, 'PAD'],
    ['OPPO PAD 6 LTE 6GB/128GB', 12, 'PAD'],
    ['OPPO PAD 6 LTE 6+128', 12, 'PAD'],
    ['OPPO PAD 6 WIFI 6GB/128GB', 12, 'PAD'],
    ['OPPO PAD 6 WIFI 6+128', 12, 'PAD'],
    ['OPPO PAD 6 WIFI 4GB/128GB', 11, 'PAD'],
    ['OPPO PAD 6 WIFI 4+128', 11, 'PAD'],
    ['Ống kính Tele OPPO Hasselblad Earth Explorer Kit', 12, 'IOT'],
    ['Find X9s 12GB+256GB', 11, 'PHONE'],
    ['Find X9s 12GB+512GB', 11, 'PHONE'],
    ['OPPO Watch X3 Titan (OWWE261)', 11, 'WATCH'],
    ['OPPO Pad SE Matte Display Edition', 9, 'PAD'],
    ['Reno16 Pro 5G 12GB+256GB', 9, 'PHONE'],
    ['Reno 17 5G 12+256', 8, 'PHONE'],
    ['Reno 17 5G 8+256', 8, 'PHONE'],
    ['Reno17 5G 12GB+256GB', 8, 'PHONE'],
    ['Reno17 5G 8GB+256GB', 8, 'PHONE'],
    ['Reno 17F 5G 8+128', 7, 'PHONE'],
    ['Reno 17F 5G 8+256', 7, 'PHONE'],
    ['Reno17 F 5G 8GB+128GB', 7, 'PHONE'],
    ['Reno17 F 5G 8GB+256GB', 7, 'PHONE'],
    ['OPPO Watch S (OWWE262)', 8, 'WATCH'],
    ['OPPO Watch X2', 8, 'WATCH'],
    ['WATCH 5', 4, 'WATCH'],
    ['OPPO Watch 5', 4, 'WATCH'],
    ['Find X10 Hasselblad Teleconverter Kit', 7, 'IOT'],
    ['Find X10 Pro Max in Luna White Hasselblad Teleconverter Kit', 7, 'IOT'],
    ['Find X10 Pro Max in Titanium Grey Hasselblad Teleconverter Kit', 7, 'IOT'],
    ['OPPO Pad SE 4G', 7, 'PAD'],
    ['Pad Neo 8GB', 7, 'PAD'],
    ['Reno15 Pro 5G 12GB+512GB', 7, 'PHONE'],
    ['Reno16 5G 8GB+256GB', 7, 'PHONE'],
    ['OPPO Pad SE Matte Display Edition Wifi', 6, 'PAD'],
    ['OPPO Pad SE Wifi', 6, 'PAD'],
    ['Pad Neo 6GB', 6, 'PAD'],
    ['Reno15 5G 12GB+256GB', 6, 'PHONE'],
    ['Reno15 5G 8GB+256GB', 6, 'PHONE'],
    ['Reno15 F 5G 12GB+256GB', 6, 'PHONE'],
    ['Reno15 Pro 5G 12GB+256GB', 6, 'PHONE'],
    ['Reno16 F 5G 8GB+128GB', 6, 'PHONE'],
    ['Reno16 F 5G 8GB+256GB', 6, 'PHONE'],
    ['A7 Pro 5G 6GB+256GB', 5, 'PHONE'],
    ['A7 Pro 5G 8GB+256GB', 5, 'PHONE'],
    ['A6 Pro 5G 12GB+256GB', 4, 'PHONE'],
    ['A6 Pro 5G 8GB+256GB', 4, 'PHONE'],
    ['A6 Pro 8GB+256GB', 4, 'PHONE'],
    ['A6t Pro 8GB+128GB', 4, 'PHONE'],
    ['A7 Pro 5G 8GB+128GB', 4, 'PHONE'],
    ['Enco X3s', 4, 'TAI NGHE'],
    ['OPPO Enco Clip2 Open Earbuds', 4, 'TAI NGHE'],
    ['A6 8GB+128GB', 3, 'PHONE'],
    ['A6t 6GB+256GB', 3, 'PHONE'],
    ['A6x 6GB+256GB', 3, 'PHONE'],
    ['Enco Air5', 3, 'TAI NGHE'],
    ['Màn hình điện tử OPPO Bubble', 3, 'IOT'],
    ['Oppo Care 2 屏碎保', 3, 'OPPO CARE'],
    ['Screen Protection Plan-one year', 3, 'OPPO CARE'],
    ['Screen Protection Plan-one year (Giảm 50%)', 1, 'OPPO CARE'],
    ['Extended Warranty Plan -one year', 3, 'OPPO CARE'],
    ['Extended Warranty Plan -one year (Giảm 50%)', 1, 'OPPO CARE'],
    ['A6c 4GB+128GB', 2, 'PHONE'],
    ['A6c 4GB+64GB', 2, 'PHONE'],
    ['A6t 4GB+128GB', 2, 'PHONE'],
    ['A6t 4GB+64GB', 2, 'PHONE'],
    ['A6x 4GB+128GB', 2, 'PHONE'],
    ['A6x 4GB+64GB', 2, 'PHONE'],
    ['Enco Air 2 Pro (W33)', 2, 'TAI NGHE'],
    ['Enco Air 3', 2, 'TAI NGHE'],
    ['Enco Air 4', 2, 'TAI NGHE'],
    ['Enco Air4 Pro', 2, 'TAI NGHE'],
    ['Enco Air5 Pro', 3, 'TAI NGHE'],
    ['Enco Air5s', 3, 'TAI NGHE'],
    ['Enco Buds 2', 2, 'TAI NGHE'],
    ['Enco Buds3', 2, 'TAI NGHE'],
    ['Enco Buds3 Pro', 2, 'TAI NGHE'],
    ['OPPO Enco Buds2 Pro', 2, 'TAI NGHE'],
    ['Sạc dự phòng', 2, 'SẠC DỰ PHÒNG'],
    ['Củ sạc OPPO SUPPERVOOC 45W', 2, 'PHỤ KIỆN'],
    ['Củ sạc OPPO SUPPERVOOC 80W', 2, 'PHỤ KIỆN'],
    ['Củ sạc OPPO SUPERVOOC 45W', 2, 'PHỤ KIỆN'],
    ['Củ sạc OPPO SUPERVOOC 80W', 2, 'PHỤ KIỆN'],
    ['Ốp Lưng Center', 2, 'ỐP LƯNG'],
    ['Ốp lưng bảo vệ RORO JUMP cho OPPO Reno16', 2, 'ỐP LƯNG'],
    ['Ốp lưng bảo vệ RORO JUMP cho OPPO Reno16 F', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH CÚN CON PHÔ MAI OPPO RENO 15', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính GGSHARE cho OPPO Reno 15 F(Magnet)', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính GGSHARE cho OPPO Reno 15 Pro (Magnet)', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH GGSHARE MÈO MASSAGE OPPO FIND X9', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH GGSHARE MÈO MẶT TRĂNG OPPO FIND X9', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH GGSHARE MÈO ĐĨA THAN OPPORENO15PRO', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính GGSHARE Panda Butt OPPO Find X9 Ultra', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính GGSHASRE cho OPPO Reno16 (Magnet)', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính GGSHASRE cho OPPO Reno16 F (Magnet)', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính ROCK Art Collage Series OPPO Find X9 Ultra', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính ROCK cho OPPO Reno 15 F(Magnet)', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính ROCK cho OPPO Reno 15 Pro (Magnet)', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính ROCK cho OPPO Reno16 (Magnet)', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính ROCK cho OPPO Reno16 F (Magnet)', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH ROCK DÒNG GRAFFITI OPPO RENO 15PRO', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH ROCK KỲ NGHỈ DƯỠNG OPPO FIND X9', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH ROCK TRANH GHÉP NGHỆ THUẬT OPPO FIND X9', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính ROCK ULTRASLEEK Transparent OPPO Find X9 Ultra', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính ROCK Undaunted Series OPPO Find X9 Ultra', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính RORO JUMP cho OPPO Reno 15 F(Magnet)', 2, 'ỐP LƯNG'],
    ['Ốp lưng từ tính RORO JUMP cho OPPO Reno16 F (Magnet)', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH ROROJUMP NHIỀU CHỦ ĐỀ OPPO FIND X9', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH THIÊN THẦN TỎA SÁNG OPPO RENO 15', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH TITA HÈ RỰC RỠ OPPO RENO 15', 2, 'ỐP LƯNG'],
    ['ỐP LƯNG TỪ TÍNH TITA VÀ CHÓ LẠP XƯỞNG OPPO RENO 15', 2, 'ỐP LƯNG'],
    ['Cáp Type C SuperVOOC 1m OPPO DL129', 1, 'PHỤ KIỆN'],
    ['GGSHARE Need Coffee Magnetic Protective Case For OPPO Find X10 UNIVERSAL', 1, 'ỐP LƯNG'],
    ['Liquid Silicone Rotatable Stand Protective Case For OPPO Find X10 Rock Gray UNIVERSAL', 1, 'ỐP LƯNG'],
    ['Miếng Dán Cường Lực Reno16 5G/16Pro_K64', 1, 'MDCL'],
    ['Miếng Dán Cường Lực Reno16F_K23', 1, 'MDCL'],
    ['Oppo Care 1', 1, 'OPPO CARE'],
    ['ROCK Rotatable Stand Protective Case Black For OPPO Find X10 Pro Max UNIVERSAL', 1, 'ỐP LƯNG'],
    ['ROCK Rotatable Stand Protective Case White For OPPO Find X10 UNIVERSAL', 1, 'ỐP LƯNG'],
    ['ROCK Soft-Touch Series Magnetic Protective Case Sea Salt Blue For OPPO Find X10 UNIVERSAL', 1, 'ỐP LƯNG'],
    ['ROCK Soft-Touch Series Magnetic Protective Case Space Gray For OPPO Find X10 Pro Max UNIVERSAL', 1, 'ỐP LƯNG'],
    ['Tai nghe Jack 3.5mm OPPO MH135', 1, 'TAI NGHE'],
    ['Tai nghe Type C - MH135-3', 1, 'TAI NGHE'],
    // Bí danh tương thích tên gọi ngắn & nhóm chung GCSM/Center SO
    ['Pad 5', 12, 'PAD'],
    ['OPPO Watch X3', 11, 'WATCH'],
    ['Enco Clip2', 4, 'TAI NGHE'],
    ['OPPO Bubble', 3, 'IOT'],
    ['Enco Air 2 Pro', 2, 'TAI NGHE'],
    ['Pad SE Wifi (4-128)', 6, 'PAD'],
    ['Pad SE Wifi (4-128) Mate', 6, 'PAD'],
    ['Pad SE LTE (4-128)', 7, 'PAD'],
    ['Pad SE LTE (8-256) Mate', 9, 'PAD'],
    ['Miếng dán có phí', 1, 'MDCL'],
    ['Ốp Lưng', 2, 'ỐP LƯNG'],
    ['Oppo Care', 3, 'OPPO CARE'],
    // Model cũ giữ tương thích lịch sử
    ['Find X9 16GB+512GB', 7, 'PHONE'],
    ['Find X9 12+256', 8, 'PHONE'],
    ['A6 Pro 8GB+128GB', 2, 'PHONE'],
    ['A5i 4GB+64GB', 2, 'PHONE'],
    ['Pad 3', 7, 'PAD'],
    ['OPPO Watch X2 Mini', 8, 'WATCH']
  ];

  // Đã chuyển sang tính hoa hồng theo điểm số (assets/commission-engine.js)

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
    },
    {
      id: 'rule-update-20261214',
      syncDefaults: true
    },
    {
      id: 'rule-ext-warranty-1pt-20261214',
      model: 'Extended Warranty Plan -one year',
      points: 1,
      type: 'OPPO CARE'
    },
    {
      id: 'rule-screen-prot-3pt-20261214',
      model: 'Screen Protection Plan-one year',
      points: 3,
      type: 'OPPO CARE'
    },
    {
      id: 'rule-iot-type-20261214',
      syncDefaults: true
    },
    {
      id: 'rule-update-20261226',
      syncDefaults: true
    },
    {
      id: 'rule-update-20261230',
      syncDefaults: true
    },
    {
      id: 'rule-warranty-50pct-20270102',
      syncDefaults: true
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

    const upsertRuleInList = (list, model, points, type) => {
      const targetKey = normKey(model);
      const targetTok = tokenizeRuleKey(model);
      let matched = false;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        if (normKey(r.model) === targetKey || (targetTok && tokenizeRuleKey(r.model) === targetTok)) {
          list[i] = {
            ...r,
            model: normKey(r.model) === targetKey ? model : r.model,
            points,
            type: type || r.type
          };
          matched = true;
        }
      }
      if (!matched) {
        list.push({ model, points, type });
      }
    };

    RULE_MIGRATIONS.forEach((m) => {
      if (applied.includes(m.id)) return;
      if (!currentRules) currentRules = getAllRules().map((r) => ({ ...r }));
      if (m.syncDefaults) {
        DEFAULT_RULES.forEach(([model, points, type]) => {
          upsertRuleInList(currentRules, model, points, type);
        });
      } else {
        upsertRuleInList(currentRules, m.model, m.points, m.type);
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
    if (ruleFor(p)) return p;
    if (n.includes('ốp lưng') || k.includes('op lung') || k.includes('protective case')) return 'Ốp Lưng';
    if (isPowerBankText(p)) return 'Sạc dự phòng';
    if (n.includes('cường lực') || k.includes('cuong luc')) return 'Miếng dán có phí';
    return p;
  }

  function gcsmDashboardGroup(ruleType) {
    const k = normKey(ruleType);
    if (k === 'mieng dan co phi' || k.includes('cuong luc')) return 'MDCL';
    if (k === 'sac du phong') return 'SẠC DỰ PHÒNG';
    if (k === 'oppo care' || k.startsWith('oppo care ') || k.includes('extended warranty') || k.includes('screen protection')) return 'OPPO CARE';
    return '';
  }

  function isWarrantyDiscount50(r) {
    const receivable = toNum(r?.receivable ?? r?.paid_amount);
    const retailPrice = toNum(r?.retail_price);
    if (!(receivable > 0 && retailPrice > 0)) return false;
    const qty = toNum(r?.qty);
    const basePrice = retailPrice * (qty > 1 ? qty : 1);
    if (!(basePrice > 0)) return false;
    return receivable / basePrice <= 0.55;
  }

  function gcsmRuleType(r) {
    const status = normKey(r.status);
    const amount = toNum(r.receivable);
    const sales = normKey(r.sales_type);
    const level = normKey(r.level3);
    const completed = status === 'completed';
    const salesPackage = sales === 'sales package fulfillment';
    if (!completed || !(amount > 0 || (amount === 0 && salesPackage))) return '';
    if (amount > 0 && (sales === 'warranty service' || sales === 'service' || level === 'warranty service')) {
      const prod = `${toText(r.product)} ${toText(r.model)} ${toText(r.level3)} ${toText(r.raw_type || r.type)}`;
      const pk = normKey(prod);
      const hasDiscount50 = isWarrantyDiscount50(r);
      if (pk.includes('extended warranty plan') && (pk.includes('one year') || pk.includes('1 year'))) {
        return hasDiscount50
          ? 'Extended Warranty Plan -one year (Giảm 50%)'
          : 'Extended Warranty Plan -one year';
      }
      if (pk.includes('screen protection plan') && !pk.includes('half year')) {
        return hasDiscount50
          ? 'Screen Protection Plan-one year (Giảm 50%)'
          : 'Screen Protection Plan-one year';
      }
      if (sales === 'warranty service') {
        if (pk.includes('oppo care 1') || /\bcare 1\b/.test(pk)) return 'Oppo Care 1';
        if (pk.includes('oppo care 2') || /\bcare 2\b/.test(pk) || prod.includes('屏碎保')) return 'Oppo Care 2 屏碎保';
        return 'Oppo Care';
      }
    }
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
    if (type && /(nhap tra|tra hang|hoan tra|xuat tra)/.test(type)) return false;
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
          kpi_staff_1: kpi || '',
          kpi_staff_2: toText(
            getField(row, headers, ['Name KPI 2', 'KPI staff 2', 'Nhân viên KPI 2', 'KTV phối hợp', 'Co-seller', 'KTV', 'Technician'])
          ),
          export_type: toText(getField(row, headers, ['Loại xuất', 'Export type'])),
          status: toText(getField(row, headers, ['Trạng thái', 'Status'])),
          model: rule?.model || ruleModel || product,
          type: rule?.type || toText(getField(row, headers, ['Danh mục', 'Category', 'Type', 'Nhóm hàng'])).toUpperCase(),
          points: rule
            ? (Number(rule.points) || 0) * (qtyVal < 0 ? qtyVal : qtyMult)
            : toNum(getField(row, headers, ['Điểm', 'Points']))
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
        const retailPrice = toNum(getField(row, headers, ['Retail price', 'Price']));
        const gcsmQty = toNum(getField(row, headers, ['Quantity', 'Qty']));
        const gcsmMult = gcsmQty > 0 ? gcsmQty : 1;
        const ruleType = gcsmRuleType({
          status: statusValue,
          receivable,
          retail_price: retailPrice,
          qty: gcsmQty,
          sales_type: salesType,
          level3,
          product,
          model,
          raw_type: rawType
        });
        const rule = ruleFor(ruleType);
        const specialGroup = gcsmDashboardGroup(ruleType);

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
          retail_price: retailPrice,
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
    parseSalesWorkbook,
    parseTabularFile
  };
})();
