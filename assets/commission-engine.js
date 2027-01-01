/**
 * Bộ Tính Hoa Hồng Theo Điểm Số (CHÍNH SÁCH HOA HỒNG BÁN HÀNG — Dịch Vụ OPPO Việt Nam).
 * - Tỷ lệ chuẩn: ≤100% target = 30.000 VNĐ/điểm; >100% target (phần vượt) = 40.000 VNĐ/điểm.
 * - Cộng gộp điểm hợp lệ của tất cả nhóm sản phẩm (Điện thoại, IoT, Phụ kiện...) vào một target tổng điểm.
 * - Tính lần lượt theo thời điểm thực tế hoàn tất bán hàng (trùng giờ giữ nguyên thứ tự hệ thống).
 * - Tách phần trong target (30K) và phần vượt target (40K) TRƯỚC khi chia 60% / 40% khi phối hợp KTV.
 * - Hỗ trợ đầy đủ Mục 6 (CHT có CX / không CX), Mục 7 (Thử việc 30K, KTV độc lập 30K, Hỗ trợ CH khác), Mục 8 (Trả hàng/Hủy đơn).
 */
(function () {
  const DEFAULT_POLICY = {
    version: 2,
    rateInTarget: 30000,
    rateOverTarget: 40000,
    coSellPrimaryShare: 0.6,
    coSellTechShare: 0.4,
    storeHasCx: true,
    includeGcsmEligible: false,
    includeGcsmMdcl: true,
    storeTargetOverride: 0,
    staffProfiles: {},
    orderOverrides: {}
  };

  const ROLE_META = {
    CX: { code: 'CX', label: 'CX (Chuyên viên trải nghiệm)', short: 'CX' },
    CHT: { code: 'CHT', label: 'Store Leader (CHT)', short: 'Store Leader' },
    KTV: { code: 'KTV', label: 'KTV (Kỹ thuật viên)', short: 'KTV' },
    CX_PROBATION: { code: 'CX_PROBATION', label: 'CX thử việc / chưa Target (30K)', short: 'Thử việc' }
  };

  const DEFAULT_STAFF_ROLES = {
    'diep nhu y': 'CHT'
  };

  const getDefaultRole = (staffKey) => DEFAULT_STAFF_ROLES[staffKey] || 'CX';

  const MDCL_FILM_PATTERNS = [
    'mieng dan',
    'kinh cuong luc',
    'cuong luc',
    'protective film',
    'paid film'
  ];

  const AFTER_SALES_MATERIAL_PATTERNS = [
    'op lung',
    'protective case',
    'protective shell',
    'phone case',
    'vat tu hau mai',
    'vat tu',
    'linh kien',
    'sua chua',
    'ep kinh',
    'thay man',
    'thay pin',
    'bao hanh linh kien'
  ];

  const GCSM_ELIGIBLE_SERVICE_PATTERNS = [
    'oppo care',
    'warranty service',
    'extended warranty',
    'screen protection',
    'bao hiem',
    'sac du phong',
    'power bank',
    'powerbank'
  ];

  const normKey = (v) =>
    window.RuleEngine?.normKey
      ? window.RuleEngine.normKey(v)
      : String(v ?? '')
          .normalize('NFD')
          .replace(/[Đđ]/g, 'd')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();

  const normStaff = (v) => normKey(String(v ?? '').replace(/（[^）]*）|\([^)]*\)/g, ' '));
  const toText = (v) => String(v ?? '').trim();
  const toNum = (v) => {
    if (window.RuleEngine?.toNum) return window.RuleEngine.toNum(v);
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const n = parseFloat(String(v ?? '').replace(/,/g, ''));
    return Number.isFinite(n) ? n : 0;
  };
  const roundPts = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

  function resolveStaff(v) {
    const raw = toText(v);
    if (!raw) return 'Chưa xác định';
    return raw.replace(/（[^）]*）|\([^)]*\)/g, '').trim() || 'Chưa xác định';
  }

  function clonePolicy(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const staffProfiles = {};
    if (src.staffProfiles && typeof src.staffProfiles === 'object') {
      Object.entries(src.staffProfiles).forEach(([k, val]) => {
        const cleanKey = normStaff(val?.name || k);
        if (!cleanKey || cleanKey === 'chua xac dinh') return;
        const role = ROLE_META[val?.role] ? val.role : 'CX';
        staffProfiles[cleanKey] = {
          name: resolveStaff(val?.name || k),
          role,
          personalTarget: Math.max(0, Number(val?.personalTarget) || 0)
        };
      });
    }
    const orderOverrides = {};
    if (src.orderOverrides && typeof src.orderOverrides === 'object') {
      Object.entries(src.orderOverrides).forEach(([k, val]) => {
        if (!k || !val || typeof val !== 'object') return;
        const mode = ['AUTO', 'SOLO', 'COSELL', 'EXCLUDE'].includes(val.mode) ? val.mode : 'AUTO';
        orderOverrides[k] = {
          mode,
          coTech: resolveStaff(val.coTech || '') === 'Chưa xác định' ? '' : resolveStaff(val.coTech || ''),
          primaryStaff:
            resolveStaff(val.primaryStaff || '') === 'Chưa xác định' ? '' : resolveStaff(val.primaryStaff || ''),
          crossStore: Boolean(val.crossStore),
          note: toText(val.note)
        };
      });
    }
    return {
      version: 2,
      rateInTarget: Math.max(0, Number(src.rateInTarget ?? DEFAULT_POLICY.rateInTarget) || DEFAULT_POLICY.rateInTarget),
      rateOverTarget: Math.max(
        0,
        Number(src.rateOverTarget ?? DEFAULT_POLICY.rateOverTarget) || DEFAULT_POLICY.rateOverTarget
      ),
      coSellPrimaryShare:
        Number.isFinite(Number(src.coSellPrimaryShare)) && Number(src.coSellPrimaryShare) >= 0 && Number(src.coSellPrimaryShare) <= 1
          ? Number(src.coSellPrimaryShare)
          : DEFAULT_POLICY.coSellPrimaryShare,
      coSellTechShare:
        Number.isFinite(Number(src.coSellTechShare)) && Number(src.coSellTechShare) >= 0 && Number(src.coSellTechShare) <= 1
          ? Number(src.coSellTechShare)
          : DEFAULT_POLICY.coSellTechShare,
      storeHasCx: src.storeHasCx !== undefined ? Boolean(src.storeHasCx) : DEFAULT_POLICY.storeHasCx,
      includeGcsmEligible: Boolean(src.includeGcsmEligible),
      includeGcsmMdcl: src.includeGcsmMdcl !== undefined ? Boolean(src.includeGcsmMdcl) : DEFAULT_POLICY.includeGcsmMdcl,
      storeTargetOverride: Math.max(0, Number(src.storeTargetOverride) || 0),
      staffProfiles,
      orderOverrides
    };
  }

  function getPolicy(data) {
    const srcData = data || window.AppStore?.state?.data;
    return clonePolicy(srcData?.meta?.commissionPolicy);
  }

  function savePolicy(nextPolicy, sync = true) {
    const clean = clonePolicy(nextPolicy);
    const data = window.AppStore?.state?.data;
    if (!data) return clean;
    if (!data.meta || typeof data.meta !== 'object') data.meta = {};
    data.meta.commissionPolicy = clean;
    if (window.AppStore && !window.AppStore.state.workspaceReadOnly) {
      window.AppStore.persistData({ sync });
    }
    return clean;
  }

  function parseTimestampMs(raw) {
    const s = toText(raw);
    if (!s) return 0;
    const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (iso) {
      return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] || 0), +(iso[5] || 0), +(iso[6] || 0));
    }
    const vn = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (vn) {
      return Date.UTC(+vn[3], +vn[2] - 1, +vn[1], +(vn[4] || 0), +(vn[5] || 0), +(vn[6] || 0));
    }
    const parsed = Date.parse(s);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function extractIsoDate(r) {
    const d = toText(r?.date || r?.time);
    const m = d.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    const vn = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (vn) return `${vn[3]}-${String(vn[2]).padStart(2, '0')}-${String(vn[1]).padStart(2, '0')}`;
    return d.slice(0, 10);
  }

  function isGcsmMdclFilm(r) {
    const hay = normKey(
      `${r?.product || ''} ${r?.model || ''} ${r?.ruleType || ''} ${r?.level3 || ''} ${r?.type || ''}`
    );
    if (!hay) return false;
    if (normKey(r?.type) === 'mdcl') return true;
    return MDCL_FILM_PATTERNS.some((p) => hay.includes(p));
  }

  function hasAfterSalesMaterialKeywords(r) {
    if (isGcsmMdclFilm(r)) return true;
    const hay = normKey(
      `${r?.product || ''} ${r?.model || ''} ${r?.ruleType || ''} ${r?.level3 || ''} ${r?.type || ''}`
    );
    if (!hay) return false;
    return AFTER_SALES_MATERIAL_PATTERNS.some((p) => hay.includes(p));
  }

  function isGcsmServiceOrPowerbank(r) {
    const hay = normKey(
      `${r?.product || ''} ${r?.model || ''} ${r?.ruleType || ''} ${r?.level3 || ''} ${r?.sales_type || ''} ${r?.type || ''}`
    );
    if (!hay) return false;
    if (normKey(r?.type) === 'oppo care' || normKey(r?.type) === 'sac du phong') return true;
    return GCSM_ELIGIBLE_SERVICE_PATTERNS.some((p) => hay.includes(p));
  }

  function isReturnRecord(r, src) {
    if (src !== 'CENTER') return toNum(r?.qty) < 0 || toNum(r?.points) < 0;
    const exp = normKey(r?.export_type || '');
    const st = normKey(r?.status || '');
    const eff = window.RuleEngine?.isEffectiveCenter ? window.RuleEngine.isEffectiveCenter(r) : !st || st.includes('hieu luc');
    if (!eff) return false;
    if (exp && /(nhap tra|tra hang|hoan tra|xuat tra)/.test(exp)) return true;
    return toNum(r?.qty) < 0 || toNum(r?.points) < 0;
  }

  /**
   * Kiểm tra tính hợp lệ của 1 dòng đơn hàng theo chính sách hoa hồng điểm.
   */
  function checkEligibility(r, src, policy, override) {
    if (override?.mode === 'EXCLUDE') {
      return { eligible: false, isReturn: false, reason: 'Loại trừ thủ công (Vật tư HM / hủy)' };
    }

    const pLower = toText(r?.product).toLowerCase();
    if (!r?.product || pLower.includes('túi giấy') || normKey(r?.product).includes('tui giay')) {
      return { eligible: false, isReturn: false, reason: 'Túi giấy / không tính hoa hồng' };
    }

    const ret = isReturnRecord(r, src);
    if (ret) {
      return { eligible: false, isReturn: true, reason: 'Nhập trả hàng (không trừ điểm / không trừ hoa hồng)' };
    }

    if (src === 'CENTER') {
      const normalValid = window.RuleEngine?.isCenterSales ? window.RuleEngine.isCenterSales(r) : true;
      if (!normalValid) {
        return { eligible: false, isReturn: false, reason: 'Không phải đơn xuất bán hiệu lực' };
      }
      if (toNum(r?.retail_revenue) <= 0 && toNum(r?.receivable) <= 0) {
        return { eligible: false, isReturn: false, reason: 'Hàng tặng / doanh thu 0đ' };
      }
      const exp = normKey(`${r?.category || ''} ${r?.export_type || ''}`);
      if (exp.includes('vat tu hau mai') || exp.includes('linh kien bao hanh')) {
        return { eligible: false, isReturn: false, reason: 'Vật tư hậu mãi kênh nhà máy (0đ)' };
      }
      const pts = Math.abs(toNum(r?.points));
      if (pts <= 0) {
        return { eligible: false, isReturn: false, reason: 'Sản phẩm không có điểm KPI (0đ)' };
      }
      return { eligible: true, isReturn: false, reason: 'Center SO hợp lệ' };
    }

    // GCSM SO
    const gcsmOk = window.RuleEngine?.isEligibleGcsm ? window.RuleEngine.isEligibleGcsm(r) : normKey(r?.status) === 'completed';
    if (!gcsmOk) {
      return { eligible: false, isReturn: false, reason: 'Đơn GCSM chưa Completed' };
    }
    const amount = toNum(r?.receivable);
    const sales = normKey(r?.sales_type);
    const salesPackage = sales === 'sales package fulfillment';
    if (!ret && !(amount > 0 || toNum(r?.retail_price) > 0 || salesPackage)) {
      return { eligible: false, isReturn: false, reason: 'Hàng tặng / miễn trừ 0đ' };
    }
    if (isGcsmMdclFilm(r)) {
      if (!policy.includeGcsmMdcl) {
        return {
          eligible: false,
          isReturn: false,
          reason: 'MDCL (Miếng dán) đang tắt hoa hồng theo chính sách vật tư HM — bật trong Cấu hình để tính 30K/40K'
        };
      }
      const mdclPts = Math.abs(toNum(r?.points));
      if (mdclPts <= 0) {
        return { eligible: false, isReturn: ret, reason: 'Sản phẩm không có điểm KPI (0đ)' };
      }
      return { eligible: true, isReturn: ret, reason: 'GCSM hợp lệ (MDCL / Miếng dán có phí)' };
    }
    if (hasAfterSalesMaterialKeywords(r)) {
      return {
        eligible: false,
        isReturn: false,
        reason: 'Vật tư hậu mãi nhà máy (Ốp lưng / Linh kiện) — 0đ theo chính sách'
      };
    }
    if (!policy.includeGcsmEligible) {
      return {
        eligible: false,
        isReturn: false,
        reason: 'GCSM SO đang tắt (bật nếu tính OPPO Care / Sạc dự phòng)'
      };
    }
    if (!isGcsmServiceOrPowerbank(r)) {
      return { eligible: false, isReturn: false, reason: 'Không thuộc nhóm OPPO Care / Sạc dự phòng GCSM' };
    }
    const pts = Math.abs(toNum(r?.points));
    if (pts <= 0) {
      return { eligible: false, isReturn: ret, reason: 'Sản phẩm không có điểm KPI (0đ)' };
    }
    return { eligible: true, isReturn: ret, reason: 'GCSM hợp lệ (OPPO Care / Sạc dự phòng)' };
  }

  function getStaffRole(staffName, policy) {
    const key = normStaff(staffName);
    if (!key || key === 'chua xac dinh') return 'CX';
    const prof = policy?.staffProfiles?.[key];
    return prof?.role && ROLE_META[prof.role] ? prof.role : getDefaultRole(key);
  }

  function getStaffProfile(staffName, policy) {
    const key = normStaff(staffName);
    const cleanName = resolveStaff(staffName);
    const saved = key ? policy?.staffProfiles?.[key] : null;
    if (saved) return saved;
    return { name: cleanName, role: getDefaultRole(key), personalTarget: 0 };
  }

  /**
   * Tự động nhận diện Người bán chính & KTV phối hợp (Mục 4 & 5), kết hợp chỉnh tay trên Dashboard.
   */
  function resolveParticipants(r, src, policy, override) {
    const cName = resolveStaff(r?.creator);
    const k1Raw = resolveStaff(r?.kpi_staff_1 || r?.kpi_staff || r?.creator);
    const k2Raw = resolveStaff(r?.kpi_staff_2 || '');
    const valid = (n) => n && n !== 'Chưa xác định';

    let primaryStaff = src === 'CENTER' ? (valid(k1Raw) ? k1Raw : cName) : cName;
    let coTech = '';
    let detectionSource = 'SOLO';

    if (override?.primaryStaff) {
      primaryStaff = override.primaryStaff;
    }

    if (override?.mode === 'SOLO') {
      coTech = '';
      detectionSource = 'MANUAL_SOLO';
    } else if (override?.mode === 'COSELL' && valid(override.coTech)) {
      coTech = override.coTech;
      detectionSource = 'MANUAL_COSELL';
    } else if (src === 'CENTER') {
      const k1Valid = valid(k1Raw);
      const k2Valid = valid(k2Raw);
      const cValid = valid(cName);
      const roleC = cValid ? getStaffRole(cName, policy) : 'CX';
      const roleK1 = k1Valid ? getStaffRole(k1Raw, policy) : 'CX';
      const roleK2 = k2Valid ? getStaffRole(k2Raw, policy) : '';

      // Ưu tiên Name KPI 2 nếu file Center có tách 2 cột KPI
      if (k1Valid && k2Valid && normStaff(k1Raw) !== normStaff(k2Raw)) {
        if (roleK1 === 'KTV' && roleK2 !== 'KTV') {
          primaryStaff = override?.primaryStaff || k2Raw;
          coTech = k1Raw;
        } else {
          primaryStaff = override?.primaryStaff || k1Raw;
          coTech = k2Raw;
        }
        detectionSource = 'CENTER_KPI2';
      } else if (cValid && k1Valid && normStaff(cName) !== normStaff(k1Raw)) {
        // Nếu 1 người là CX/CHT/Thử việc và người kia là KTV -> phối hợp 60/40
        const cIsTech = roleC === 'KTV';
        const k1IsTech = roleK1 === 'KTV';
        if (cIsTech !== k1IsTech) {
          primaryStaff = override?.primaryStaff || (cIsTech ? k1Raw : cName);
          coTech = cIsTech ? cName : k1Raw;
          detectionSource = 'CENTER_CREATOR_KPI1';
        }
      }
    }

    if (normStaff(coTech) === normStaff(primaryStaff)) {
      coTech = '';
    }

    const primaryRole = getStaffRole(primaryStaff, policy);
    // KTV bán độc lập (Mục 7.4) không chia 60/40 với KTV khác
    if (primaryRole === 'KTV') {
      coTech = '';
    }

    const isCoSell = Boolean(valid(coTech) && primaryRole !== 'KTV');
    const isCrossStore = Boolean(override?.crossStore);

    return {
      primaryStaff: valid(primaryStaff) ? primaryStaff : 'Chưa xác định',
      primaryKey: normStaff(primaryStaff),
      primaryRole,
      coTech: isCoSell ? coTech : '',
      coTechKey: isCoSell ? normStaff(coTech) : '',
      isCoSell,
      isCrossStore,
      detectionSource
    };
  }

  /**
   * Tách điểm của 1 đơn hàng thành Phần trong Target (30K) và Phần vượt Target (40K).
   */
  function splitOrderPoints(pts, cumBefore, target, fixed30K) {
    const p = roundPts(pts);
    if (p === 0) return { inTargetPts: 0, overTargetPts: 0 };
    if (fixed30K || !(target > 0)) {
      return { inTargetPts: p, overTargetPts: 0 };
    }
    if (p > 0) {
      const rem = Math.max(0, roundPts(target - cumBefore));
      const inTargetPts = roundPts(Math.min(p, rem));
      const overTargetPts = roundPts(p - inTargetPts);
      return { inTargetPts, overTargetPts };
    }
    // Đơn trả hàng / hoàn nhập điểm theo thứ tự thời gian (p < 0)
    const cumAfter = roundPts(cumBefore + p);
    const overBefore = Math.max(0, roundPts(cumBefore - Math.max(cumAfter, target)));
    const overRet = Math.min(Math.abs(p), overBefore);
    const overTargetPts = roundPts(-overRet);
    const inTargetPts = roundPts(p - overTargetPts);
    return { inTargetPts, overTargetPts };
  }

  function makeOrderKeyFactory() {
    const occMap = new Map();
    return (r, src) => {
      const sig = `${src}::${toText(r?.order_no)}::${toText(r?.time || r?.date)}::${toText(
        r?.product || r?.model
      )}::${normStaff(r?.kpi_staff || r?.creator)}`;
      const occ = (occMap.get(sig) || 0) + 1;
      occMap.set(sig, occ);
      return `${sig}#${occ}`;
    };
  }

  function computeRecordRevenue(r, src) {
    if (src === 'CENTER') {
      if (r && r.receivable !== undefined && r.receivable !== null && r.receivable !== '') {
        return toNum(r.receivable);
      }
      return toNum(r?.retail_revenue);
    }
    return toNum(r?.points) > 0 ? toNum(r?.retail_price || r?.receivable) : 0;
  }

  function createEmptyStaffBucket(key, name, profile) {
    return {
      key,
      name,
      role: profile?.role || getDefaultRole(key),
      personalTarget: Number(profile?.personalTarget) || 0,
      monthlyPoints: 0, // Điểm tích lũy cả tháng tính hoa hồng (dùng tính % Target 30K/40K)
      pointsOwned: 0,   // Điểm tính hoa hồng trong khoảng lọc hiện tại
      centerPoints: 0,  // Điểm tính hoa hồng Center SO
      gcsmPoints: 0,    // Điểm tính hoa hồng GCSM SO
      kpiCenterPoints: 0, // Toàn bộ điểm KPI Center SO (kể cả 0đ HH)
      kpiGcsmPoints: 0,   // Toàn bộ điểm KPI GCSM SO (gồm MDCL, Ốp lưng, Care, SDP...)
      kpiTotalPoints: 0,  // Tổng điểm KPI = kpiCenterPoints + kpiGcsmPoints
      coSellPointsAssisted: 0, // Điểm của các đơn KTV phụ giúp CX/CHT (chỉ hiển thị tham khảo, không cộng kép)
      inTargetPts: 0,
      overTargetPts: 0,
      revenue: 0,
      qty: 0,
      orders: 0,
      eligibleOrders: 0,
      soloOrders: 0,
      coSellPrimaryOrders: 0,
      coSellTechOrders: 0,
      crossStoreOrders: 0,
      soloCommission: 0,
      coSellPrimaryCommission: 0,
      coSellTechCommission: 0,
      totalCommission: 0,
      items: []
    };
  }

  function discoverStaffDirectory({ centerRecords, gcsmRecords, policy, members }) {
    const map = new Map();
    const register = (rawName) => {
      const clean = resolveStaff(rawName);
      const k = normStaff(clean);
      if (!k || k === 'chua xac dinh') return;
      if (!map.has(k)) {
        const prof = policy?.staffProfiles?.[k];
        map.set(k, {
          key: k,
          name: prof?.name || clean,
          role: prof?.role || getDefaultRole(k),
          personalTarget: Number(prof?.personalTarget) || 0
        });
      }
    };

    Object.entries(policy?.staffProfiles || {}).forEach(([k, val]) => {
      register(val?.name || k);
    });
    (centerRecords || []).forEach((r) => {
      register(r.kpi_staff_1 || r.kpi_staff);
      register(r.kpi_staff_2);
      register(r.creator);
    });
    (gcsmRecords || []).forEach((r) => register(r.creator));
    (members || []).forEach((m) => register(m.display_name));

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  /**
   * Tính toàn bộ sổ cái hoa hồng theo đúng thứ tự thời gian thực tế trong từng tháng.
   */
  function computeCommissionLedger(opts = {}) {
    const data = opts.data || window.AppStore?.state?.data || { centerRecords: [], gcsmRecords: [] };
    const centerRecords = Array.isArray(opts.centerRecords) ? opts.centerRecords : data.centerRecords || [];
    const gcsmRecords = Array.isArray(opts.gcsmRecords) ? opts.gcsmRecords : data.gcsmRecords || [];
    const policy = clonePolicy(opts.policy || data.meta?.commissionPolicy);
    const dateFrom = toText(opts.dateFrom);
    const dateTo = toText(opts.dateTo);
    const staffFilter = toText(opts.staffFilter || 'ALL');
    const staffFilterKey = staffFilter && staffFilter !== 'ALL' ? normStaff(staffFilter) : '';
    const defaultStoreTarget = Math.max(0, Number(opts.defaultStoreTarget) || 0);
    const activeMonthFallback = toText(opts.activeMonth) || new Date().toISOString().slice(0, 7);

    const resolveMonthStoreTarget = (ym) => {
      if (policy.storeTargetOverride > 0) return policy.storeTargetOverride;
      if (typeof opts.getStoreTargetForMonth === 'function') {
        const t = Number(opts.getStoreTargetForMonth(ym));
        if (Number.isFinite(t) && t >= 0) return t;
      }
      const mapped = Number(opts.targetsByMonth?.[ym]?.TOTAL);
      if (Number.isFinite(mapped) && mapped > 0) return mapped;
      return defaultStoreTarget;
    };

    const nextKey = makeOrderKeyFactory();
    const rawItems = [];
    let seqCounter = 0;

    const pushRaw = (r, src) => {
      const ret = isReturnRecord(r, src);
      const isSales =
        src === 'CENTER'
          ? window.RuleEngine?.isCenterSales
            ? window.RuleEngine.isCenterSales(r)
            : true
          : window.RuleEngine?.isEligibleGcsm
          ? window.RuleEngine.isEligibleGcsm(r)
          : normKey(r?.status) === 'completed';
      if (ret || !isSales) return;

      const orderKey = nextKey(r, src);
      const override = policy.orderOverrides[orderKey] || null;
      const isoDate = extractIsoDate(r);
      const month = /^\d{4}-\d{2}/.test(isoDate) ? isoDate.slice(0, 7) : activeMonthFallback;
      const tsMs = parseTimestampMs(r?.time || r?.date);
      const seq = seqCounter++;
      const elig = checkEligibility(r, src, policy, override);
      const parts = resolveParticipants(r, src, policy, override);
      const rawPtsSigned = roundPts(elig.isReturn ? -Math.abs(toNum(r?.points)) : toNum(r?.points));
      const rawPts = Math.abs(toNum(r?.points));
      const signedPts = elig.eligible ? (elig.isReturn ? -rawPts : rawPts) : 0;

      rawItems.push({
        orderKey,
        seq,
        tsMs,
        source: src,
        record: r,
        month,
        date: isoDate,
        time: toText(r?.time || isoDate),
        order_no: toText(r?.order_no || '-'),
        product: toText(r?.product || r?.model || 'Chưa rõ'),
        model: toText(r?.model || r?.product || ''),
        type: toText(r?.type || r?.category || '').toUpperCase(),
        qty: toNum(r?.qty),
        revenue: computeRecordRevenue(r, src),
        rawPoints: rawPtsSigned,
        points: roundPts(signedPts),
        eligible: elig.eligible,
        isReturn: elig.isReturn,
        eligReason: elig.reason,
        override,
        ...parts
      });
    };

    centerRecords.forEach((r) => pushRaw(r, 'CENTER'));
    gcsmRecords.forEach((r) => pushRaw(r, 'GCSM'));

    // Nhóm theo từng tháng để cộng dồn lũy kế đúng theo quy định tháng, sắp xếp nghiêm ngặt theo thời gian hoàn tất
    const byMonth = new Map();
    rawItems.forEach((item) => {
      if (!byMonth.has(item.month)) byMonth.set(item.month, []);
      byMonth.get(item.month).push(item);
    });

    const storeCumByMonth = new Map();
    const cxCumByMonth = new Map();
    const allEntries = [];
    let hasReturns = false;

    Array.from(byMonth.keys())
      .sort()
      .forEach((ym) => {
        const items = byMonth.get(ym);
        items.sort((a, b) => (a.tsMs - b.tsMs) || (a.seq - b.seq));
        const storeTarget = resolveMonthStoreTarget(ym);
        let storeCum = 0;
        const cxCum = new Map();

        items.forEach((it) => {
          if (it.isReturn && it.eligible) hasReturns = true;

          if (!it.eligible || it.points === 0) {
            allEntries.push({
              ...it,
              storeTarget,
              targetUsed: 0,
              fixed30K: false,
              calcBucket: 'NONE',
              cumBefore: 0,
              cumAfter: 0,
              inTargetPts: 0,
              overTargetPts: 0,
              totalCommission: 0,
              primaryCommission: 0,
              techCommission: 0,
              ruleLabel: it.eligReason
            });
            return;
          }

          const pts = it.points;
          const profile = getStaffProfile(it.primaryStaff, policy);
          const role = it.primaryRole;
          let calcBucket = 'CX';
          let fixed30K = false;
          let targetUsed = 0;
          let cumBefore = 0;
          let cumAfter = 0;
          let ruleLabel = '';

          if (role === 'KTV') {
            // Mục 7.4: KTV bán độc lập -> cộng vào điểm cửa hàng, cố định 30K/đ, 100% cho KTV
            calcBucket = 'STORE_FIXED_30K';
            fixed30K = true;
            targetUsed = storeTarget;
            cumBefore = storeCum;
            cumAfter = !it.isCrossStore ? roundPts(storeCum + pts) : storeCum;
            if (!it.isCrossStore) storeCum = cumAfter;
            ruleLabel = it.isCrossStore
              ? 'KTV hỗ trợ CH khác (30K cố định • 100% KTV)'
              : 'KTV bán độc lập (30K cố định • 100% KTV)';
          } else if (role === 'CHT') {
            // Mục 6: Cửa hàng trưởng tham gia bán hàng
            if (policy.storeHasCx) {
              // Mục 6.(1): Cửa hàng CÓ CX -> điểm vào cửa hàng (không vào CX nào), cố định 30K dù >100%
              calcBucket = 'STORE_FIXED_30K';
              fixed30K = true;
              targetUsed = storeTarget;
              cumBefore = storeCum;
              cumAfter = !it.isCrossStore ? roundPts(storeCum + pts) : storeCum;
              if (!it.isCrossStore) storeCum = cumAfter;
              ruleLabel = it.isCoSell
                ? 'CHT + KTV (CH có CX → 30K cố định • 60%/40%)'
                : 'CHT độc lập (CH có CX → 30K cố định)';
            } else {
              // Mục 6.(2): Cửa hàng KHÔNG CÓ CX -> tính theo lũy kế & target tổng điểm cửa hàng (30K/40K)
              calcBucket = 'STORE_TIERED';
              targetUsed = storeTarget;
              fixed30K = !(targetUsed > 0);
              cumBefore = storeCum;
              cumAfter = !it.isCrossStore ? roundPts(storeCum + pts) : storeCum;
              if (!it.isCrossStore) storeCum = cumAfter;
              ruleLabel = it.isCoSell
                ? fixed30K
                  ? 'CHT + KTV (CH không CX, chưa Target CH → 30K • 60%/40%)'
                  : 'CHT + KTV (CH không CX → Target CH • 60%/40%)'
                : fixed30K
                ? 'CHT độc lập (CH không CX, chưa Target CH → 30K)'
                : 'CHT độc lập (CH không CX → Target CH)';
            }
          } else if (role === 'CX_PROBATION') {
            // Mục 7.2: CX thử việc / gia nhập giữa tháng chưa giao target -> cố định 30K/đ
            calcBucket = 'CX_FIXED_30K';
            fixed30K = true;
            targetUsed = 0;
            cumBefore = cxCum.get(it.primaryKey) || 0;
            cumAfter = roundPts(cumBefore + pts);
            cxCum.set(it.primaryKey, cumAfter);
            if (!it.isCrossStore) storeCum = roundPts(storeCum + pts);
            ruleLabel = it.isCoSell
              ? 'CX thử việc + KTV (30K cố định • 60%/40%)'
              : 'CX thử việc / chưa giao Target (30K cố định)';
          } else {
            // Mục 2, 3, 4, 5, 7.1, 7.3, 7.5: CX chính thức
            calcBucket = 'CX';
            targetUsed = Number(profile.personalTarget) || 0;
            fixed30K = !(targetUsed > 0);
            cumBefore = cxCum.get(it.primaryKey) || 0;
            cumAfter = roundPts(cumBefore + pts);
            cxCum.set(it.primaryKey, cumAfter);
            if (!it.isCrossStore) {
              // Không cộng trùng điểm khi tổng hợp cá nhân vào cửa hàng
              storeCum = roundPts(storeCum + pts);
            }
            const prefix = it.isCrossStore ? 'CX hỗ trợ CH khác' : it.isCoSell ? 'CX + KTV' : 'CX độc lập';
            ruleLabel = fixed30K
              ? `${prefix} (chưa nhập Target → tạm 30K${it.isCoSell ? ' • 60%/40%' : ''})`
              : `${prefix}${it.isCoSell ? ' (60%/40%)' : ''}`;
          }

          if (it.isReturn) {
            ruleLabel = `Hoàn nhập trả hàng: ${ruleLabel}`;
          }

          const { inTargetPts, overTargetPts } = splitOrderPoints(pts, cumBefore, targetUsed, fixed30K);
          const totalCommission = Math.round(
            inTargetPts * policy.rateInTarget + overTargetPts * policy.rateOverTarget
          );
          const primaryCommission = it.isCoSell
            ? Math.round(totalCommission * policy.coSellPrimaryShare)
            : totalCommission;
          const techCommission = it.isCoSell ? totalCommission - primaryCommission : 0;

          allEntries.push({
            ...it,
            storeTarget,
            targetUsed,
            fixed30K,
            calcBucket,
            cumBefore,
            cumAfter,
            inTargetPts,
            overTargetPts,
            totalCommission,
            primaryCommission,
            techCommission,
            ruleLabel
          });
        });

        storeCumByMonth.set(ym, storeCum);
        cxCumByMonth.set(ym, cxCum);
      });

    // Chốt lũy kế tháng để hiển thị % hoàn thành thật của từng người
    const directory = discoverStaffDirectory({ centerRecords, gcsmRecords, policy, members: opts.members });
    const latestMonth =
      dateTo && /^\d{4}-\d{2}/.test(dateTo)
        ? dateTo.slice(0, 7)
        : allEntries.length
        ? allEntries[allEntries.length - 1].month
        : activeMonthFallback;
    const latestStoreCum = storeCumByMonth.get(latestMonth) || 0;
    const latestStoreTarget = resolveMonthStoreTarget(latestMonth);
    const latestCxCum = cxCumByMonth.get(latestMonth) || new Map();

    // Lọc các đơn hiển thị theo khoảng ngày & nhân viên
    const inDateWindow = (it) => {
      if ((dateFrom || dateTo) && !/^\d{4}-\d{2}-\d{2}$/.test(it.date)) return false;
      if (dateFrom && it.date < dateFrom) return false;
      if (dateTo && it.date > dateTo) return false;
      return true;
    };

    const windowEntries = allEntries.filter(inDateWindow);
    const byOrderKey = new Map();
    allEntries.forEach((it) => byOrderKey.set(it.orderKey, it));

    const staffMap = new Map();
    const ensureStaff = (key, displayName) => {
      if (!key || key === 'chua xac dinh') return null;
      if (!staffMap.has(key)) {
        const prof = getStaffProfile(displayName, policy);
        const bucket = createEmptyStaffBucket(key, prof.name || displayName, prof);
        bucket.monthlyPoints =
          prof.role === 'CHT' && !policy.storeHasCx
            ? latestStoreCum
            : latestCxCum.get(key) || 0;
        if (prof.role === 'CHT' && !policy.storeHasCx) {
          bucket.effectiveTarget = latestStoreTarget;
          bucket.completionRate = latestStoreTarget > 0 ? latestStoreCum / latestStoreTarget : 0;
        } else if (prof.role === 'CX') {
          bucket.effectiveTarget = bucket.personalTarget;
          bucket.completionRate = bucket.personalTarget > 0 ? bucket.monthlyPoints / bucket.personalTarget : 0;
        } else {
          bucket.effectiveTarget = 0;
          bucket.completionRate = 0;
        }
        staffMap.set(key, bucket);
      }
      return staffMap.get(key);
    };

    const totals = {
      totalCommission: 0,
      totalPrimaryCommission: 0,
      totalCoSellCommission: 0,
      soloCount: 0,
      coSellCount: 0,
      crossStoreCount: 0,
      excludedCount: 0,
      totalInTargetPts: 0,
      totalOverTargetPts: 0,
      storeKpiCenterPoints: 0,
      storeKpiGcsmPoints: 0,
      storeKpiTotalPoints: 0
    };

    windowEntries.forEach((it) => {
      const kpiPts = Number(it.rawPoints) || 0;
      if (it.source === 'CENTER') totals.storeKpiCenterPoints = roundPts(totals.storeKpiCenterPoints + kpiPts);
      else totals.storeKpiGcsmPoints = roundPts(totals.storeKpiGcsmPoints + kpiPts);
      totals.storeKpiTotalPoints = roundPts(totals.storeKpiTotalPoints + kpiPts);

      const primaryBucket = ensureStaff(it.primaryKey, it.primaryStaff);
      if (primaryBucket) {
        if (it.source === 'CENTER') primaryBucket.kpiCenterPoints = roundPts(primaryBucket.kpiCenterPoints + kpiPts);
        else primaryBucket.kpiGcsmPoints = roundPts(primaryBucket.kpiGcsmPoints + kpiPts);
        primaryBucket.kpiTotalPoints = roundPts(primaryBucket.kpiTotalPoints + kpiPts);
        primaryBucket.revenue += it.revenue;
        primaryBucket.qty += it.qty;
        primaryBucket.orders++;
      }

      if (!it.eligible || it.points === 0) {
        totals.excludedCount++;
        if (primaryBucket) {
          primaryBucket.items.push({
            ...it,
            recipientRole: 'KPI_ONLY',
            recipientSharePct: 0,
            recipientCommission: 0,
            recipientPoints: 0
          });
        }
        return;
      }

      if (it.isCoSell) totals.coSellCount++;
      else totals.soloCount++;
      if (it.isCrossStore) totals.crossStoreCount++;

      totals.totalCommission += it.totalCommission;
      totals.totalPrimaryCommission += it.primaryCommission;
      totals.totalCoSellCommission += it.techCommission;
      totals.totalInTargetPts = roundPts(totals.totalInTargetPts + it.inTargetPts);
      totals.totalOverTargetPts = roundPts(totals.totalOverTargetPts + it.overTargetPts);

      if (primaryBucket) {
        primaryBucket.pointsOwned = roundPts(primaryBucket.pointsOwned + it.points);
        if (it.source === 'CENTER') primaryBucket.centerPoints = roundPts(primaryBucket.centerPoints + it.points);
        else primaryBucket.gcsmPoints = roundPts(primaryBucket.gcsmPoints + it.points);
        primaryBucket.inTargetPts = roundPts(primaryBucket.inTargetPts + it.inTargetPts);
        primaryBucket.overTargetPts = roundPts(primaryBucket.overTargetPts + it.overTargetPts);
        primaryBucket.eligibleOrders++;
        if (it.isCrossStore) primaryBucket.crossStoreOrders++;
        if (it.isCoSell) {
          primaryBucket.coSellPrimaryOrders++;
          primaryBucket.coSellPrimaryCommission += it.primaryCommission;
        } else {
          primaryBucket.soloOrders++;
          primaryBucket.soloCommission += it.primaryCommission;
        }
        primaryBucket.totalCommission += it.primaryCommission;
        primaryBucket.items.push({
          ...it,
          recipientRole: 'PRIMARY',
          recipientSharePct: it.isCoSell ? policy.coSellPrimaryShare * 100 : 100,
          recipientCommission: it.primaryCommission,
          recipientPoints: it.points
        });
      }

      if (it.isCoSell && it.coTechKey) {
        const techBucket = ensureStaff(it.coTechKey, it.coTech);
        if (techBucket) {
          // KTV nhận 40% hoa hồng từ đơn phối hợp, KHÔNG cộng điểm cá nhân (tránh tính trùng)
          techBucket.coSellPointsAssisted = roundPts(techBucket.coSellPointsAssisted + it.points);
          techBucket.coSellTechOrders++;
          techBucket.eligibleOrders++;
          techBucket.orders++;
          techBucket.coSellTechCommission += it.techCommission;
          techBucket.totalCommission += it.techCommission;
          techBucket.items.push({
            ...it,
            recipientRole: 'CO_TECH',
            recipientSharePct: policy.coSellTechShare * 100,
            recipientCommission: it.techCommission,
            recipientPoints: 0
          });
        }
      }
    });

    const filteredEntries = staffFilterKey
      ? windowEntries.filter((it) => it.primaryKey === staffFilterKey || (it.isCoSell && it.coTechKey === staffFilterKey))
      : windowEntries;

    const allStaffList = Array.from(staffMap.values()).sort(
      (a, b) => b.totalCommission - a.totalCommission || b.kpiTotalPoints - a.kpiTotalPoints || b.revenue - a.revenue
    );
    const staffList = staffFilterKey
      ? allStaffList.filter((s) => s.key === staffFilterKey)
      : allStaffList;

    return {
      policy,
      directory,
      month: latestMonth,
      storeTarget: latestStoreTarget,
      storeCumPoints: latestStoreCum,
      storeKpiCenterPoints: totals.storeKpiCenterPoints,
      storeKpiGcsmPoints: totals.storeKpiGcsmPoints,
      storeKpiTotalPoints: totals.storeKpiTotalPoints,
      hasReturns,
      allEntries,
      windowEntries,
      filteredEntries,
      byOrderKey,
      allStaffList,
      staffList,
      staffMap,
      totals
    };
  }

  window.CommissionEngine = {
    DEFAULT_POLICY,
    ROLE_META,
    normStaff,
    resolveStaff,
    getPolicy,
    savePolicy,
    clonePolicy,
    splitOrderPoints,
    hasAfterSalesMaterialKeywords,
    isReturnRecord,
    discoverStaffDirectory,
    computeCommissionLedger
  };
})();
