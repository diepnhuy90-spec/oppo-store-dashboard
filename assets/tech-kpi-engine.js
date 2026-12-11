/**
 * Engine tính toán KPI Kỹ thuật & Dịch vụ (TAT, Squid Game, NPS, Năng suất, TLCĐ, TCNLKT).
 * - Hỗ trợ song song:
 *   1) Nạp file tổng hợp hàng tháng (2026-KPI ... Send.xlsx) -> đọc KPI-SC, KPI-KT, TCNLKT, Service Volume
 *      và tự lọc riêng các dòng chi tiết (TAT, CR, SO, TAT-KS, TLCĐ) cho SC đang chọn.
 *   2) Nạp từng file xuất thô từ GCSM hằng ngày/tuần (TAT / Repair, CR, SO, TAT-KS, TLCĐ, Service Volume, Simple, KL-DL)
 *      -> tự nhận diện loại file, tính lại chính xác các chỉ số theo công thức chuẩn OPPO VN và phát hiện lỗi sớm.
 */
(function () {
  const EXCLUSION_KEYWORDS = ['KKC', 'CLK', 'HLK', 'LHT', 'TVTDV'];
  const DEFAULT_FIND_N_FOLDABLES = [
    'OPPO Find N',
    'OPPO Find N2',
    'OPPO Find N2 Flip',
    'OPPO Find N3',
    'OPPO Find N3 Flip',
    'OPPO Find N5',
    'OPPO Find N6'
  ];
  const DEFAULT_VN_HOLIDAYS = ['2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-04-26', '2026-04-30', '2026-05-01', '2026-09-02'];

  const SUSPECT_WAIT_REGEX = /(cho|chờ|dat|đặt|dat\s*lk|đặt\s*lk|linh\s*kien|linh\s*kiện|phan\s*hoi|phản\s*hồi|nha\s*may|nhà\s*máy|gui\s*log|gửi\s*log|ve\s*nha|về\s*nhà|gui\s*may|gửi\s*máy|hen|hẹn|khach\s*ve|khách\s*về|khong\s*cho|không\s*chờ|giam\s*giu|chờ\s*kh|di\s*cong\s*viec|đi\s*công\s*việc)/i;

  const toText = (v) => (v === null || v === undefined ? '' : String(v).trim());

  function toNum(v, fallback = 0) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
    const raw = toText(v);
    if (!raw || raw === '-' || raw === '#N/A' || raw === '#REF!' || raw === '#VALUE!') return fallback;
    const cleaned = raw.replace(/%/g, '').replace(/,/g, '').trim();
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }

  function toRate(v, fallback = null) {
    const raw = toText(v);
    if (!raw || raw === '-' || raw === '#N/A' || raw === '#REF!') return fallback;
    const hasPct = raw.includes('%');
    const n = toNum(raw, NaN);
    if (!Number.isFinite(n)) return fallback;
    if (hasPct) return n / 100;
    return n > 1.5 ? n / 100 : n;
  }

  function normHeader(v) {
    return toText(v)
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function stripVietnamese(v) {
    return toText(v)
      .normalize('NFD')
      .replace(/[Đđ]/g, 'd')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseDateMs(val) {
    if (val instanceof Date && !Number.isNaN(val.getTime())) return val.getTime();
    if (typeof val === 'number' && val > 20000 && val < 80000) {
      // Excel serial date (UTC-independent local interpretation consistent with GCSM timestamps)
      const wholeDays = Math.floor(val);
      const frac = val - wholeDays;
      const utcEpoch = Date.UTC(1899, 11, 30) + wholeDays * 86400000 + Math.round(frac * 86400000);
      return utcEpoch;
    }
    const s = toText(val);
    if (!s || s === '-') return NaN;
    // Handle YYYY-MM-DD HH:mm:ss or YYYY/MM/DD
    const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (mIso) {
      const y = Number(mIso[1]);
      const mo = Number(mIso[2]) - 1;
      const d = Number(mIso[3]);
      const hh = Number(mIso[4] || 0);
      const mm = Number(mIso[5] || 0);
      const ss = Number(mIso[6] || 0);
      return Date.UTC(y, mo, d, hh, mm, ss);
    }
    // Handle DD/MM/YYYY HH:mm:ss
    const mVn = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (mVn) {
      const d = Number(mVn[1]);
      const mo = Number(mVn[2]) - 1;
      const y = Number(mVn[3]);
      const hh = Number(mVn[4] || 0);
      const mm = Number(mVn[5] || 0);
      const ss = Number(mVn[6] || 0);
      return Date.UTC(y, mo, d, hh, mm, ss);
    }
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : NaN;
  }

  function msToIsoDate(ms) {
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toISOString().slice(0, 10);
  }

  function msToIsoDateTime(ms) {
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  }

  function calcHoursExcludingSundaysAndHolidays(startMs, endMs, holidays = DEFAULT_VN_HOLIDAYS) {
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return NaN;
    const rawHours = (endMs - startMs) / 3600000;
    if (rawHours <= 0) return rawHours;
    const startDayMs = Date.UTC(new Date(startMs).getUTCFullYear(), new Date(startMs).getUTCMonth(), new Date(startMs).getUTCDate());
    const endDayMs = Date.UTC(new Date(endMs).getUTCFullYear(), new Date(endMs).getUTCMonth(), new Date(endMs).getUTCDate());
    if (endDayMs <= startDayMs) return rawHours;

    const holidaySet = new Set(holidays || []);
    let nonWorkingDays = 0;
    for (let dayMs = startDayMs + 86400000; dayMs <= endDayMs; dayMs += 86400000) {
      const dt = new Date(dayMs);
      const iso = dt.toISOString().slice(0, 10);
      if (dt.getUTCDay() === 0 || holidaySet.has(iso)) {
        nonWorkingDays += 1;
      }
    }
    return Math.max(0, rawHours - nonWorkingDays * 24);
  }

  function splitStaff(raw) {
    const s = toText(raw);
    if (!s) return { name: '', code: '' };
    const m = s.match(/^(.+?)[（(]([A-Za-z0-9_-]+)[）)]$/);
    if (m) return { name: m[1].trim(), code: m[2].trim().toUpperCase() };
    return { name: s, code: '' };
  }

  function isFindNFoldable(modelName, extraModels = []) {
    const m = toText(modelName).toLowerCase();
    if (!m) return false;
    const list = [...DEFAULT_FIND_N_FOLDABLES, ...(Array.isArray(extraModels) ? extraModels : [])];
    return list.some((x) => {
      const lx = toText(x).toLowerCase();
      return lx && (m === lx || m.includes(lx));
    });
  }

  function isFindNSeries(modelName, seriesName = '') {
    const combined = `${toText(modelName)} ${toText(seriesName)}`.toLowerCase();
    return combined.includes('find n');
  }

  function hasExclusionTag(remark) {
    const r = toText(remark).toUpperCase();
    if (!r) return false;
    return EXCLUSION_KEYWORDS.some((k) => r.includes(k));
  }

  function isSuspectedMissingTag(remark) {
    const r = toText(remark);
    if (!r || hasExclusionTag(r)) return false;
    return SUSPECT_WAIT_REGEX.test(r) || SUSPECT_WAIT_REGEX.test(stripVietnamese(r));
  }

  function extractScFromOrderNo(orderNo) {
    const m = toText(orderNo).match(/^(VN\d{6})-/i);
    return m ? m[1].toUpperCase() : '';
  }

  function evaluateTcnlkt({ sst = 100, exam = 100, gkm = 100 } = {}) {
    const sstNum = Number(sst);
    const examNum = Number(exam);
    const gkmRaw = Number(gkm);
    const gkmPct = gkmRaw <= 1.5 && gkmRaw >= 0 && String(gkm).trim() !== '' && gkmRaw <= 1 ? gkmRaw * 100 : gkmRaw;

    let sstPts = 0;
    if (sstNum >= 99) sstPts = 100;
    else if (sstNum > 96 && sstNum < 99) sstPts = 90;
    else if (sstNum >= 95 && sstNum <= 97) sstPts = 80;

    const examPts = examNum >= 92 ? 100 : 0;
    const gkmPts = gkmPct >= 95 ? 100 : 0;

    const score = Number((sstPts * 0.4 + examPts * 0.4 + gkmPts * 0.2).toFixed(2));
    const level = score >= 98.5 ? 'Xanh' : score >= 96 ? 'Vàng' : 'Đỏ';

    const risks = [];
    if (gkmPts === 0) risks.push(`Rớt GKM (${gkmPct.toFixed(1)}% < 95%) mất trắng 20 điểm`);
    if (examPts === 0) risks.push(`Rớt Month Exam (${examNum} < 92) mất trắng 40 điểm`);
    else if (examNum < 94) risks.push(`Month Exam (${examNum}) rất sát ngưỡng sàn 92đ`);
    if (sstPts < 100) risks.push(`SST (${sstNum}%) chưa đạt 99% -> bị trừ điểm 6S/SST`);

    return {
      sst: Number.isFinite(sstNum) ? sstNum : 0,
      sstPts,
      exam: Number.isFinite(examNum) ? examNum : 0,
      examPts,
      gkmPct: Number.isFinite(gkmPct) ? gkmPct : 0,
      gkmPts,
      score,
      level,
      risks
    };
  }

  function computeSquidGame({
    tatKs1hTotal = 0,
    tatKs1hPass = 0,
    tatKs5dTotal = 0,
    tatKs5dPass = 0,
    asTotal = 0,
    asPass = 0,
    crTotal = 0,
    crPass = 0,
    soTotal = 0,
    soPass = 0,
    ssTotal = 0,
    ssPass = 0
  }) {
    const ksDen = tatKs1hTotal + tatKs5dTotal;
    const ksNum = tatKs1hPass + tatKs5dPass;
    const tatKs1hRate = tatKs1hTotal > 0 ? tatKs1hPass / tatKs1hTotal : 1;
    const tatKs5dRate = tatKs5dTotal > 0 ? tatKs5dPass / tatKs5dTotal : 1;
    const tatKsTotalRate = ksDen > 0 ? ksNum / ksDen : 1;

    const gcsmDen = asTotal + crTotal + soTotal + ssTotal;
    const gcsmNum = asPass + crPass + soPass + ssPass;
    const gcsmRepairDen = asTotal + crTotal + soTotal;
    const gcsmRepairNum = asPass + crPass + soPass;
    const tatGcsmRate = gcsmDen > 0 ? Math.min(gcsmNum / gcsmDen, 1) : 1;

    const ksBonus = tatKsTotalRate >= 0.96 ? 0.02 : 0;
    let gcsmBonus = 0;
    if (tatKsTotalRate >= 0.96) {
      if (tatGcsmRate >= 0.9) gcsmBonus = 0.03;
      else if (tatGcsmRate >= 0.85) gcsmBonus = 0.02;
    }

    const squidFinal = (Math.min(tatKsTotalRate + ksBonus, 1) + Math.min(tatGcsmRate + gcsmBonus, 1)) / 2;

    const needKs1hFor96 = tatKs1hTotal > 0 && tatKs1hRate < 0.96 ? Math.ceil((0.96 * tatKs1hTotal - tatKs1hPass) / 0.04) : 0;
    const needKs5dFor99 = tatKs5dTotal > 0 && tatKs5dRate < 0.99 ? Math.ceil((0.99 * tatKs5dTotal - tatKs5dPass) / 0.01) : 0;
    const needKsTotalFor96 = ksDen > 0 && tatKsTotalRate < 0.96 ? Math.ceil((0.96 * ksDen - ksNum) / 0.04) : 0;

    return {
      tatKs1hTotal,
      tatKs1hPass,
      tatKs1hRate,
      tatKs5dTotal,
      tatKs5dPass,
      tatKs5dRate,
      tatKsTotalDen: ksDen,
      tatKsTotalNum: ksNum,
      tatKsTotalRate,
      ksBonus,
      asTotal,
      asPass,
      asRate: asTotal > 0 ? asPass / asTotal : 1,
      crTotal,
      crPass,
      crRate: crTotal > 0 ? crPass / crTotal : 1,
      soTotal,
      soPass,
      soRate: soTotal > 0 ? soPass / soTotal : 1,
      ssTotal,
      ssPass,
      ssRate: ssTotal > 0 ? ssPass / ssTotal : 1,
      gcsmTotalDen: gcsmDen,
      gcsmTotalNum: gcsmNum,
      gcsmRepairDen,
      gcsmRepairNum,
      tatGcsmRate,
      gcsmBonus,
      squidFinal,
      needKs1hFor96,
      needKs5dFor99,
      needKsTotalFor96
    };
  }

  // Find header row index in AOA (first 5 rows) matching expected column names
  function findHeaderRow(aoa, requiredAny = []) {
    const maxCheck = Math.min(aoa.length, 6);
    for (let r = 0; r < maxCheck; r++) {
      const row = (aoa[r] || []).map(normHeader);
      if (requiredAny.some((kw) => row.some((h) => h.includes(kw)))) {
        return { rowIdx: r, headers: row, rawHeaders: aoa[r] || [] };
      }
    }
    return { rowIdx: 0, headers: (aoa[0] || []).map(normHeader), rawHeaders: aoa[0] || [] };
  }

  function makeColGetter(headers) {
    const cache = new Map();
    return function col(row, candidates, exact = false) {
      const cacheKey = `${exact ? 'E' : 'P'}:${candidates.join('|')}`;
      let idx = cache.get(cacheKey);
      if (idx === undefined) {
        idx = -1;
        for (const cand of candidates) {
          const nc = cand.toLowerCase();
          const found = headers.findIndex((h) => (exact ? h === nc : h.includes(nc)));
          if (found >= 0) {
            idx = found;
            break;
          }
        }
        cache.set(cacheKey, idx);
      }
      return idx >= 0 && row ? row[idx] : '';
    };
  }

  function detectSheetKind(sheetName, aoa) {
    const s = normHeader(sheetName);
    const headerSlice = aoa.slice(0, 5);
    const topText = headerSlice
      .flat()
      .map(normHeader)
      .join(' | ');
    const exactHeaders = new Set(headerSlice.flat().map(normHeader).filter(Boolean));

    // Ignore secondary non-TAT auxiliary sheets (exchange, reclamation, test, rewards)
    if (s === 'máy đổi' || s === 'may doi' || s === 'máy thu hồi' || s === 'may thu hoi' || s === 'test' || s === 'src-rw') {
      return 'UNKNOWN';
    }
    if (s === 'kpi-sc' || (topText.includes('xếp hạng năng suất') && topText.includes('squid game final tat'))) return 'KPI_SC';
    if (s === 'kpi-kt' || (topText.includes('code kt gcsm') && topText.includes('squid game final tat'))) return 'KPI_KT';
    if (s === 'tcnlkt' || (topText.includes('tcnlkt') && topText.includes('month exam') && topText.includes('gkm'))) return 'TCNLKT';
    if (s === 'hr' || (topText.includes('hr-sc') && topText.includes('hr-tech'))) return 'HR';
    // Check SV Find N & SV Thường BEFORE generic Service Volume
    if (s === 'sv find n' || (s.includes('find n') && topText.includes('real volume'))) return 'SV_FIND_N';
    if (s === 'sv thường' || s === 'sv thuong' || topText.includes('sửa chữa dòng thường')) return 'SV_THUONG';
    if (s === 'service volume' || (exactHeaders.has('engineer code') && exactHeaders.has('film pasting order amount (deduplicate)') && !exactHeaders.has('real volume'))) return 'SERVICE_VOLUME';
    if (s === 'tat-ks' || topText.includes('on-site maintenance duration evaluation')) return 'TAT_KS';
    if (s === 'tlcđ' || s === 'tlcd' || topText.includes('pre-repair diagnostics required') || topText.includes('post repair diagnostics required')) return 'TLCD';
    if (s === 'cr' || topText.includes('order no. of customer relationship maintenance')) return 'CR';
    if (s === 'so' || (exactHeaders.has('sales order no.') && exactHeaders.has('sales product name'))) return 'SO';
    // Check KL-DL BEFORE Simple (KL-DL contains 'Related simplified service order No.')
    if (s === 'kl-dl' || exactHeaders.has('related after-sales work order no.') || (exactHeaders.has('service order no.') && exactHeaders.has('means of service') && !exactHeaders.has('after-sales work order no.'))) return 'KL_DL';
    if (s === 'simple' || exactHeaders.has('simplified service order no.')) return 'SIMPLE';
    if (s === 'tat' || (exactHeaders.has('after-sales work order no.') && (topText.includes('tat-sc') || exactHeaders.has('time of assigning back')) && !exactHeaders.has('reason for exchange'))) return 'TAT';
    if (s === 'repair' || (exactHeaders.has('after-sales work order no.') && exactHeaders.has('phase suspended'))) return 'REPAIR';
    return 'UNKNOWN';
  }

  function colLettersToIdx(letters) {
    let idx = 0;
    const s = toText(letters).toUpperCase();
    for (let i = 0; i < s.length; i++) {
      idx = idx * 26 + (s.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  // Parse KPI-SC (43 non-SRC SCs + 3 SRCs + VN summary row)
  function parseKpiScSheet(aoa) {
    const headerRow = aoa[2] || [];
    const col = makeColGetter(headerRow.map(normHeader));
    const idx = (letter) => colLettersToIdx(letter);

    let national = null;
    const rows = [];
    for (let r = 0; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const scCode = toText(row[idx('B')]);
      const scName = toText(row[idx('C')]);
      if (r === 0 && scName.toUpperCase() === 'VN') {
        national = {
          scCode: 'VN',
          scName: 'Toàn quốc (VN)',
          hrSc: toNum(row[idx('E')]),
          prodOld: toNum(row[idx('F')]),
          prodNew: toNum(row[idx('G')]),
          hrTech: toNum(row[idx('H')]),
          prodPerTech: toNum(row[idx('I')]),
          volTotal: toNum(row[idx('J')]),
          volNoFilm: toNum(row[idx('K')]),
          realVol: toNum(row[idx('S')]),
          repairRegular: toNum(row[idx('Q')]),
          extraRegular: toNum(row[idx('R')]),
          findFold2: toNum(row[idx('O')]),
          cancelCount: toNum(row[idx('T')]),
          cancelRate: toRate(row[idx('U')], 0),
          filmRate: toRate(row[idx('AC')], 0),
          tatGcsmRate: toRate(row[idx('BZ')], 1),
          tatKsRate: toRate(row[idx('BX')], 1),
          squidFinal: toRate(row[idx('CB')], 1),
          npsRate: toRate(row[idx('BW')], 1),
          npsTotal: toNum(row[idx('BT')]),
          npsPromoter: toNum(row[idx('BU')]),
          npsDetractor: toNum(row[idx('BV')]),
          techDmgCount: toNum(row[idx('CC')]),
          techDmgRate: toRate(row[idx('CD')], 0),
          tlcdPreReq: toNum(row[idx('CE')]),
          tlcdPreDone: toNum(row[idx('CF')]),
          tlcdPreRate: toRate(row[idx('CG')], 1),
          tlcdPostReq: toNum(row[idx('CH')]),
          tlcdPostDone: toNum(row[idx('CI')]),
          tlcdPostRate: toRate(row[idx('CJ')], 1)
        };
        continue;
      }
      if (!/^VN\d{6}/i.test(scCode)) continue;
      rows.push({
        isSrc: /src/i.test(scName) || /^VN0010(47|50|51)$/i.test(scCode),
        rank: toNum(row[idx('D')], 0),
        scCode: scCode.toUpperCase(),
        scName,
        hrSc: toNum(row[idx('E')]),
        prodOld: toNum(row[idx('F')]),
        prodNew: toNum(row[idx('G')]),
        hrTech: toNum(row[idx('H')]),
        prodPerTech: toNum(row[idx('I')]),
        volTotal: toNum(row[idx('J')]),
        volNoFilm: toNum(row[idx('K')]),
        soClosed: toNum(row[idx('L')]),
        findSeriesRepair: toNum(row[idx('M')]),
        findFoldRepair: toNum(row[idx('N')]),
        findFold2: toNum(row[idx('O')]),
        straightVol: toNum(row[idx('P')]),
        repairRegular: toNum(row[idx('Q')]),
        extraRegular: toNum(row[idx('R')]),
        realVol: toNum(row[idx('S')]),
        cancelCount: toNum(row[idx('T')]),
        cancelRate: toRate(row[idx('U')], 0),
        userCount: toNum(row[idx('V')]),
        userRate: toRate(row[idx('W')], 0),
        dealerCount: toNum(row[idx('X')]),
        dealerRate: toRate(row[idx('Y')], 0),
        filmCr: toNum(row[idx('Z')]),
        filmSo: toNum(row[idx('AA')]),
        filmMdclSo: toNum(row[idx('AB')]),
        filmRate: toRate(row[idx('AC')], 0),
        soVolTotal: toNum(row[idx('AD')]),
        svTotal: toNum(row[idx('AE')]),
        svAfterSale: toNum(row[idx('AF')]),
        svCr: toNum(row[idx('AG')]),
        svSo: toNum(row[idx('AH')]),
        svSimple: toNum(row[idx('AI')]),
        asTotal: toNum(row[idx('AR')]),
        asPass: toNum(row[idx('AS')]),
        asRate: toRate(row[idx('AT')], 1),
        crTotal: toNum(row[idx('AV')]),
        crPass: toNum(row[idx('AW')]),
        crRate: toRate(row[idx('AX')], 1),
        soTotal: toNum(row[idx('AZ')]),
        soPass: toNum(row[idx('BA')]),
        soRate: toRate(row[idx('BB')], 1),
        ssTotal: toNum(row[idx('BD')]),
        ssPass: toNum(row[idx('BE')]),
        ssRate: toRate(row[idx('BF')], 1),
        gcsmTotalDen: toNum(row[idx('BH')]),
        tatGcsmRate: toRate(row[idx('BZ')], toRate(row[idx('BI')], 1)),
        tatKs1hTotal: toNum(row[idx('BJ')]),
        tatKs1hPass: toNum(row[idx('BK')]),
        tatKs1hNeed: toNum(row[idx('BM')]),
        tatKs1hRate: toRate(row[idx('BN')], 1),
        tatKs5dTotal: toNum(row[idx('BO')]),
        tatKs5dPass: toNum(row[idx('BP')]),
        tatKs5dNeed: toNum(row[idx('BR')]),
        tatKs5dRate: toRate(row[idx('BS')], 1),
        npsTotal: toNum(row[idx('BT')]),
        npsPromoter: toNum(row[idx('BU')]),
        npsDetractor: toNum(row[idx('BV')]),
        npsRate: toRate(row[idx('BW')], 1),
        tatKsTotalRate: toRate(row[idx('BX')], 1),
        ksBonus: toRate(row[idx('BY')], 0),
        gcsmBonus: toRate(row[idx('CA')], 0),
        squidFinal: toRate(row[idx('CB')], 1),
        techDmgCount: toNum(row[idx('CC')]),
        techDmgRate: toRate(row[idx('CD')], 0),
        tlcdPreReq: toNum(row[idx('CE')]),
        tlcdPreDone: toNum(row[idx('CF')]),
        tlcdPreRate: toRate(row[idx('CG')], null),
        tlcdPostReq: toNum(row[idx('CH')]),
        tlcdPostDone: toNum(row[idx('CI')]),
        tlcdPostRate: toRate(row[idx('CJ')], null),
        tlcdPostNeed: toNum(row[idx('CK')])
      });
    }
    return { national, rows, headerUsed: Boolean(col) };
  }

  function parseKpiKtSheet(aoa) {
    const idx = (l) => colLettersToIdx(l);
    const techs = [];
    for (let r = 3; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const scCode = toText(row[idx('A')]).toUpperCase();
      if (!/^VN\d{6}/i.test(scCode)) continue;
      const scName = toText(row[idx('B')]);
      const staffCode = toText(row[idx('C')]).toUpperCase();
      const staffName = toText(row[idx('D')]);
      const realVol = toNum(row[idx('K')]);
      // Skip 4019.5 unassigned formula artifact rows (blank staffCode & staffName)
      const isRollupBlank = !staffCode && !staffName;
      if (isRollupBlank && realVol >= 3000) continue;
      techs.push({
        scCode,
        scName,
        staffCode,
        staffName,
        isRollupBlank,
        findFold2: toNum(row[idx('E')]),
        straightVol: toNum(row[idx('F')]),
        repairRegular: toNum(row[idx('G')]),
        extraRegular: toNum(row[idx('H')]),
        soFindN: toNum(row[idx('I')]),
        soRegular: toNum(row[idx('J')]),
        realVol,
        ks1hTotal: toNum(row[idx('L')]),
        ks1hPass: toNum(row[idx('M')]),
        ks1hNeed: toNum(row[idx('O')]),
        ks1hRate: toRate(row[idx('P')], null),
        ks5dTotal: toNum(row[idx('Q')]),
        ks5dPass: toNum(row[idx('R')]),
        ks5dNeed: toNum(row[idx('T')]),
        ks5dRate: toRate(row[idx('U')], null),
        asTotal: toNum(row[idx('V')]),
        asPass: toNum(row[idx('W')]),
        asRate: toRate(row[idx('X')], 1),
        crTotal: toNum(row[idx('Y')]),
        crPass: toNum(row[idx('Z')]),
        crRate: toRate(row[idx('AA')], 1),
        totalGcsmKl: toNum(row[idx('AB')]),
        soTotal: toNum(row[idx('AC')]),
        soPass: toNum(row[idx('AD')]),
        soRate: toRate(row[idx('AE')], 1),
        ssTotal: toNum(row[idx('AF')]),
        ssPass: toNum(row[idx('AG')]),
        ssRate: toRate(row[idx('AH')], 1),
        tatGcsmRate: toRate(row[idx('AL')], toRate(row[idx('AI')], 1)),
        tatKsRate: toRate(row[idx('AJ')], 1),
        ksBonus: toRate(row[idx('AK')], 0),
        gcsmBonus: toRate(row[idx('AM')], 0),
        squidFinal: toRate(row[idx('AN')], 1)
      });
    }
    return techs;
  }

  function parseTcnlktSheet(aoa) {
    const idx = (l) => colLettersToIdx(l);
    const scMap = new Map();
    const techs = [];
    for (let r = 2; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const scCode = toText(row[idx('B')]).toUpperCase();
      if (!/^VN\d{6}/i.test(scCode)) continue;
      const scName = toText(row[idx('C')]);
      const scEntry = {
        scCode,
        scName,
        sst: toNum(row[idx('D')], null),
        sstPts: toNum(row[idx('E')], 0),
        exam: toNum(row[idx('F')], null),
        examPts: toNum(row[idx('G')], 0),
        gkmPct: toRate(row[idx('H')], 0) * 100,
        gkmPts: toNum(row[idx('I')], 0),
        score: toNum(row[idx('J')], 0),
        level: toText(row[idx('K')]) || 'Đỏ'
      };
      if (!scMap.has(scCode)) scMap.set(scCode, scEntry);

      const staffCode = toText(row[idx('L')]).toUpperCase();
      const staffName = toText(row[idx('N')]);
      if (staffCode || staffName) {
        const reason = toText(row[idx('X')]);
        techs.push({
          scCode,
          scName,
          staffCode,
          centerCode: toText(row[idx('M')]),
          staffName,
          role: toText(row[idx('O')]),
          sst: toNum(row[idx('P')], null),
          sstPts: toNum(row[idx('Q')], 0),
          exam: toNum(row[idx('R')], null),
          examPts: toNum(row[idx('S')], 0),
          gkmPct: toRate(row[idx('T')], 0) * 100,
          gkmPts: toNum(row[idx('U')], 0),
          score: toNum(row[idx('V')], 0),
          level: toText(row[idx('W')]) || (/thai/i.test(reason) ? 'Nghỉ TS' : 'Đỏ'),
          reason
        });
      }
    }
    return { scList: Array.from(scMap.values()), techs };
  }

  function parseServiceVolumeSheet(aoa, isThuong = false, isFindN = false) {
    const { rowIdx, headers } = findHeaderRow(aoa, ['sc code', 'engineer code']);
    const get = makeColGetter(headers);
    const rows = [];
    for (let r = rowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const scCode = toText(get(row, ['sc code'])).toUpperCase();
      if (!/^VN\d{6}/i.test(scCode)) continue;
      rows.push({
        scCode,
        staffCode: toText(get(row, ['engineer code'])).toUpperCase(),
        staffName: toText(get(row, ['engineer name'])),
        soAccept: toNum(get(row, ['service order volume'])),
        repair: toNum(get(row, ['repair'])),
        exchange: toNum(get(row, ['exchange'])),
        returnQty: toNum(get(row, ['return'])),
        inspection: toNum(get(row, ['inspection'])),
        afterSales: toNum(get(row, ['after-sales'])),
        installation: toNum(get(row, ['installation'])),
        asTotal: toNum(get(row, ['after-sales order total'])),
        filmDedup: toNum(get(row, ['film pasting order amount (deduplicate)'])),
        filmRaw: toNum(get(row, ['film pasting order amount (not deduplicate)'])),
        crTotal: toNum(get(row, ['customer relationship maintenance order total'])),
        accessories: toNum(get(row, ['accessories'])),
        protectionPlan: toNum(get(row, ['protection plan'])),
        soTotal: toNum(get(row, ['sales order total'])),
        simpleTotal: toNum(get(row, ['simplified service order'])),
        total: toNum(get(row, ['total'])),
        realVol: toNum(get(row, ['real volume'])),
        repairRegularCol: isThuong ? toNum(get(row, ['sửa chữa dòng thường'])) : 0,
        extraRegularCol: isThuong ? toNum(get(row, ['dịch vụ cộng thêm dòng thường'])) : 0,
        isFindN,
        isThuong
      });
    }
    return rows;
  }

  function parseTatRows(aoa, targetSc = '', isRawRepair = false) {
    const { rowIdx, headers } = findHeaderRow(aoa, ['after-sales work order no']);
    const get = makeColGetter(headers);
    const hasPrecomputedAk = headers.some((h) => h.includes('tat-sc đã loại trừ') || h.includes('tat-sc da loai tru'));
    const hasZeroSuspended = !isRawRepair && aoa.slice(rowIdx + 1, Math.min(aoa.length, rowIdx + 150)).some((r) => {
      const s = toText(get(r, ['suspended', 'phase suspended']));
      return s === '0';
    });

    const records = [];
    const scSet = new Set();
    for (let r = rowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const orderNo = toText(get(row, ['after-sales work order no.']));
      if (!orderNo) continue;
      let scCode = toText(get(row, ['service center code'])).toUpperCase();
      if (!scCode) scCode = extractScFromOrderNo(orderNo);
      if (scCode) scSet.add(scCode);
      if (targetSc && scCode && scCode !== targetSc.toUpperCase()) continue;

      const scName = toText(get(row, ['name of service center']));
      const status = toText(get(row, ['order status', 'status of after-sales work order']));
      const woType = toText(get(row, ['work order type'])) || 'repair';
      const requester = toText(get(row, ['type of requester']));
      const means = toText(get(row, ['means of service']));
      const model = toText(get(row, ['marketing model']));
      const prodCat = toText(get(row, ['product category'])) || 'Mobile phone';
      const suspended = toText(get(row, ['suspended', 'phase suspended']));
      const staffParsed = splitStaff(get(row, ['engineer name']) || get(row, ['creator']));
      const assignBackMs = parseDateMs(get(row, ['time of assigning back']));
      const completeMs = parseDateMs(get(row, ['time for completing order']));
      const createAsMs = parseDateMs(get(row, ['creation time (after-sales work order', 'creation time']));
      const createSoMs = parseDateMs(get(row, ['creation time (service order)']));
      const lockMs = parseDateMs(get(row, ['order locking time']));
      const queueMs = parseDateMs(get(row, ['time to get queue number']));

      const remarkRaw = hasPrecomputedAk
        ? toText(get(row, ['remark & special device tag', 'remark']))
        : [toText(get(row, ['remarks'])), toText(get(row, ['special instructions']))].filter(Boolean).join(' ').trim();

      // Compute working hours (prefer precomputed TAT-SC excluding Sundays & holidays when present)
      let tatScHours = hasPrecomputedAk ? toNum(get(row, ['tat-sc đã loại trừ', 'tat-sc']), NaN) : NaN;
      if (!Number.isFinite(tatScHours)) {
        const isDealer = requester.toLowerCase() === 'dealer';
        const startMs = isDealer
          ? createAsMs
          : Number.isFinite(queueMs)
          ? queueMs
          : Number.isFinite(createSoMs)
          ? createSoMs
          : createAsMs;
        const endMs = isDealer
          ? completeMs
          : Number.isFinite(lockMs)
          ? lockMs
          : Number.isFinite(completeMs)
          ? completeMs
          : assignBackMs;
        tatScHours = calcHoursExcludingSundaysAndHolidays(startMs, endMs);
      }

      const preFlagFindN = toText(get(row, ['hiện 1 là dòng find n']));
      const isFoldFindN = preFlagFindN === '1' || isFindNFoldable(model);
      const isFindNAny = isFindNSeries(model, toText(get(row, ['product series'])));
      const billingType = toText(get(row, ['billing type']));
      const solution1 = toText(get(row, ['solution 1']));
      const causeExt = [
        get(row, ['failure extended field 1']),
        get(row, ['failure extended field 2']),
        get(row, ['failure extended field 3']),
        get(row, ['failure cause 12']),
        get(row, ['failure cause 22'])
      ].map(toText);
      const isTechDamaged = causeExt.some((x) => /repair broken by technician/i.test(x));

      const suspendedOk = isRawRepair
        ? !suspended || suspended === '0'
        : hasZeroSuspended
        ? suspended === '0'
        : !suspended || suspended === '0';

      const assignBackPresent = isRawRepair ? Number.isFinite(completeMs) || status.toLowerCase() === 'completed' : Number.isFinite(assignBackMs) || toText(get(row, ['time of assigning back'])) !== '';

      const dateMs = Number.isFinite(completeMs) ? completeMs : createAsMs;

      records.push({
        serviceOrderNo: toText(get(row, ['service order no.', 'source number'])),
        orderNo,
        scCode,
        scName,
        status,
        woType,
        requester,
        means,
        model,
        prodCat,
        billingType,
        suspended,
        suspendedOk,
        assignBackPresent,
        creator: toText(get(row, ['creator'])),
        engineerName: staffParsed.name,
        engineerCode: staffParsed.code,
        remark: remarkRaw,
        hasExclusion: hasExclusionTag(remarkRaw),
        suspectMissingTag: isSuspectedMissingTag(remarkRaw),
        tatScHours: Number.isFinite(tatScHours) ? Number(tatScHours.toFixed(4)) : null,
        isFoldFindN,
        isFindNAny,
        thresholdHours: isFoldFindN ? 2.0 : 1.05,
        isTechDamaged,
        solution1,
        preReq: toText(get(row, ['pre-repair diagnosis required'])),
        preDone: toText(get(row, ['pre-repair diagnosis done'])),
        preReason: toText(get(row, ['reason for non pre-repair diagnosis'])),
        postReq: toText(get(row, ['post-repair diagnosis required'])),
        postRes: toText(get(row, ['diagnostic result after repair'])),
        date: msToIsoDate(dateMs),
        createdTime: msToIsoDateTime(createAsMs),
        completedTime: msToIsoDateTime(completeMs || lockMs || assignBackMs),
        rawMode: isRawRepair
      });
    }

    return {
      records,
      scList: Array.from(scSet)
    };
  }

  function parseCrRows(aoa, targetSc = '') {
    const { rowIdx, headers } = findHeaderRow(aoa, ['order no. of customer relationship']);
    const get = makeColGetter(headers);
    const hasNoAsCol = headers.some((h) => h.includes('không có phiếu as') || h.includes('khong co phieu as'));
    const hasUniqueCol = headers.some((h) => h.includes('lặp lại') || h.includes('lap lai'));
    const hasRequesterCol = headers.some((h) => h.includes('type of requester'));
    const seenOrders = new Set();
    const records = [];
    const scSet = new Set();

    for (let r = rowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const orderNo = toText(get(row, ['order no. of customer relationship']));
      if (!orderNo) continue;
      let scCode = toText(get(row, ['service center code'])).toUpperCase();
      if (!scCode) scCode = extractScFromOrderNo(orderNo);
      if (scCode) scSet.add(scCode);
      if (targetSc && scCode && scCode !== targetSc.toUpperCase()) continue;

      const repFlag = toText(get(row, ['lặp lại', 'lap lai']));
      const isUnique = hasUniqueCol ? repFlag === '1' : !seenOrders.has(orderNo);
      seenOrders.add(orderNo);

      const createdMs = parseDateMs(get(row, ['created on']));
      const compMs = parseDateMs(get(row, ['completion time']));
      let hours = toNum(get(row, ['thời gian xử lý', 'thoi gian xu ly']), NaN);
      if (!Number.isFinite(hours) && Number.isFinite(createdMs) && Number.isFinite(compMs)) {
        hours = (compMs - createdMs) / 3600000;
      }
      const noAsRaw = toText(get(row, ['không có phiếu as', 'khong co phieu as']));
      const staff = splitStaff(get(row, ['created by']) || get(row, ['operator']));

      records.push({
        orderNo,
        serviceOrderNo: toText(get(row, ['service order no.'])),
        scCode,
        scName: toText(get(row, ['name of service center'])),
        status: toText(get(row, ['status'])),
        prodCat: toText(get(row, ['product category'])) || 'Mobile phone',
        model: toText(get(row, ['marketing model'])),
        materialLevel3: toText(get(row, ['level 3 material classification'])),
        materialName: toText(get(row, ['material name'])),
        requester: toText(get(row, ['type of requester'])),
        means: toText(get(row, ['means of service'])),
        hasRequesterCol,
        isUnique,
        noAsFlag: hasNoAsCol ? noAsRaw === '1' : null,
        hours: Number.isFinite(hours) ? Number(hours.toFixed(4)) : null,
        staffName: staff.name,
        staffCode: staff.code,
        date: msToIsoDate(compMs || createdMs),
        createdTime: msToIsoDateTime(createdMs),
        completedTime: msToIsoDateTime(compMs)
      });
    }
    return { records, scList: Array.from(scSet) };
  }

  function parseSoRows(aoa, targetSc = '') {
    const { rowIdx, headers } = findHeaderRow(aoa, ['sales order no.']);
    const get = makeColGetter(headers);
    const hasNoAsCol = headers.some((h) => h.includes('không có phiếu as') || h.includes('khong co phieu as'));
    const hasUniqueCol = headers.some((h) => h.includes('lặp lại') || h.includes('lap lai'));
    const hasRequesterCol = headers.some((h) => h.includes('type of requester'));
    const seenOrders = new Set();
    const records = [];
    const scSet = new Set();

    for (let r = rowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const orderNo = toText(get(row, ['sales order no.']));
      if (!orderNo) continue;
      let scCode = toText(get(row, ['service center code'])).toUpperCase();
      if (!scCode) scCode = extractScFromOrderNo(orderNo);
      if (scCode) scSet.add(scCode);
      if (targetSc && scCode && scCode !== targetSc.toUpperCase()) continue;

      const repFlag = toText(get(row, ['lặp lại', 'lap lai']));
      const isUnique = hasUniqueCol ? repFlag === '1' : !seenOrders.has(orderNo);
      seenOrders.add(orderNo);

      const createdMs = parseDateMs(get(row, ['created on']));
      const salesMs = parseDateMs(get(row, ['sales time']));
      let hours = toNum(get(row, ['tat so']), NaN);
      if (!Number.isFinite(hours) && Number.isFinite(createdMs) && Number.isFinite(salesMs)) {
        hours = (salesMs - createdMs) / 3600000;
      }

      const noAsRaw = toText(get(row, ['không có phiếu as', 'khong co phieu as']));
      const staff = splitStaff(get(row, ['created by']));

      records.push({
        orderNo,
        serviceOrderNo: toText(get(row, ['phiếu gốc', 'phieu goc'])),
        scCode,
        scName: toText(get(row, ['name of service center'])),
        status: toText(get(row, ['order status'])),
        salesType: toText(get(row, ['sales type'])),
        level3: toText(get(row, ['level 3 material classification'])),
        productName: toText(get(row, ['sales product name'])),
        model: toText(get(row, ['marketing model'])),
        qty: toNum(get(row, ['quantity']), 1),
        requester: toText(get(row, ['type of requester'])),
        means: toText(get(row, ['means of service'])),
        hasRequesterCol,
        isUnique,
        noAsFlag: hasNoAsCol ? noAsRaw === '1' : null,
        hours: Number.isFinite(hours) ? Number(hours.toFixed(4)) : null,
        staffName: staff.name,
        staffCode: staff.code,
        date: msToIsoDate(salesMs || createdMs),
        createdTime: msToIsoDateTime(createdMs),
        completedTime: msToIsoDateTime(salesMs)
      });
    }
    return { records, scList: Array.from(scSet) };
  }

  function parseTatKsRows(aoa, targetSc = '') {
    const { rowIdx, headers } = findHeaderRow(aoa, ['work order id']);
    const get = makeColGetter(headers);
    const hasNotSoCol = headers.some((h) => h.includes('không phải so') || h.includes('khong phai so'));
    const records = [];
    const scSet = new Set();

    for (let r = rowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const orderId = toText(get(row, ['work order id']));
      if (!orderId) continue;
      let scCode = toText(get(row, ['node code'])).toUpperCase();
      if (!scCode) scCode = extractScFromOrderNo(orderId);
      if (scCode) scSet.add(scCode);
      if (targetSc && scCode && scCode !== targetSc.toUpperCase()) continue;

      const eval1h = toText(get(row, ['on-site maintenance duration evaluation ii']));
      const eval1hBinary = toText(get(row, ['on-site maintenance duration evaluation i']));
      const eval5d = toText(get(row, ['evaluation of repair duration']));
      const model = toText(get(row, ['宣传名-1', 'marketing model', 'model series']));
      const series = toText(get(row, ['model series']));
      const scoreVal = toNum(get(row, ['scoring']), NaN);
      const notSoCol = toText(get(row, ['không phải so', 'khong phai so']));
      const isNpsTicket = hasNotSoCol ? notSoCol === '1' : !/SO/i.test(orderId);

      const is1hSurvey = /小时|hour|giờ/i.test(eval1h);
      const is1hPass =
        eval1h === '1小时内' ||
        /within 1/i.test(eval1h) ||
        ((eval1h === '2小时内' || /within 2/i.test(eval1h)) && (/find\s*n/i.test(model) || /find\s*n/i.test(series)));

      const is5dSurvey = /个工|working\s*day|ngày\s*làm/i.test(eval5d);
      const is5dPass = eval5d === '5-8个工作日' || /5[-–]8\s*working/i.test(eval5d);

      const compMs = parseDateMs(get(row, ['service completion time']));

      records.push({
        orderId,
        scCode,
        scName: toText(get(row, ['node name'])),
        channel: toText(get(row, ['channel'])),
        serviceType: toText(get(row, ['service type'])),
        engineerCode: toText(get(row, ['maintenance engineer'])).toUpperCase(),
        creatorCode: toText(get(row, ['agent/ creator id'])).toUpperCase(),
        model,
        series,
        score: Number.isFinite(scoreVal) ? scoreVal : null,
        isNpsTicket,
        feedback: toText(get(row, ['drive factor options(en)', 'drive factor options'])),
        feedbackNote: toText(get(row, ['driving factors notes'])),
        caringNote: toText(get(row, ['proactive and caring service options'])),
        remark: toText(get(row, ['remark'])),
        is1hSurvey,
        is1hPass,
        eval1h,
        eval1hBinary,
        is5dSurvey,
        is5dPass,
        eval5d,
        date: msToIsoDate(compMs),
        completedTime: msToIsoDateTime(compMs)
      });
    }
    return { records, scList: Array.from(scSet) };
  }

  function parseTlcdRows(aoa, targetSc = '') {
    const { rowIdx, headers } = findHeaderRow(aoa, ['repair order no']);
    const get = makeColGetter(headers);
    const records = [];
    const scSet = new Set();

    for (let r = rowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const orderNo = toText(get(row, ['repair order no']));
      if (!orderNo) continue;
      let scCode = toText(get(row, ['sc code'])).toUpperCase();
      if (!scCode) scCode = extractScFromOrderNo(orderNo);
      if (scCode) scSet.add(scCode);
      if (targetSc && scCode && scCode !== targetSc.toUpperCase()) continue;

      const preReq = /^yes$/i.test(toText(get(row, ['pre-repair diagnostics required'])));
      const preDone = /^yes$/i.test(toText(get(row, ['is the pre-repair diagnosis completed'])));
      const postReq = /^yes$/i.test(toText(get(row, ['post repair diagnostics required'])));
      const postDone = /^yes$/i.test(toText(get(row, ['whether the post-repair diagnosis is completed'])));

      records.push({
        orderNo,
        scCode,
        scName: toText(get(row, ['sc name'])),
        model: toText(get(row, ['marketing model'])),
        series: toText(get(row, ['product series'])),
        billingType: toText(get(row, ['billing types'])),
        engineerCode: toText(get(row, ['engineer code'])).toUpperCase(),
        engineerName: toText(get(row, ['engineer'])),
        fault: toText(get(row, ['lv3 fault phenomenon name1', 'lv2 fault phenomenon name1'])),
        solution: toText(get(row, ['solution plan'])),
        preReq,
        preDone,
        preReason: toText(get(row, ['reason for no pre-repair diagnosis'])),
        postReq,
        postDone,
        postReason: toText(get(row, ['cause of abnormal diagnosis after repair'])),
        date: toText(get(row, ['[year-month-day]', '接机时间'])).slice(0, 10)
      });
    }
    return { records, scList: Array.from(scSet) };
  }

  function parseKlDlRows(aoa, targetSc = '') {
    const { rowIdx, headers } = findHeaderRow(aoa, ['service order no']);
    const get = makeColGetter(headers);
    const records = [];
    for (let r = rowIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const soNo = toText(get(row, ['service order no.']));
      if (!soNo) continue;
      const scCode = toText(get(row, ['service center code'])).toUpperCase();
      if (targetSc && scCode && scCode !== targetSc.toUpperCase()) continue;
      records.push({
        serviceOrderNo: soNo,
        scCode,
        requester: toText(get(row, ['type of requester'])),
        means: toText(get(row, ['means of service'])),
        relatedAs: toText(get(row, ['related after-sales work order no.'])),
        relatedCr: toText(get(row, ['related customer relationship'])),
        relatedSo: toText(get(row, ['related sales order no.']))
      });
    }
    return records;
  }

  function detectMonthFromRecords(parsed) {
    const counts = new Map();
    const addDate = (d) => {
      const ym = toText(d).slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) counts.set(ym, (counts.get(ym) || 0) + 1);
    };
    (parsed.tatRows || []).forEach((r) => addDate(r.date));
    (parsed.tatKsRows || []).forEach((r) => addDate(r.date));
    (parsed.crRows || []).forEach((r) => addDate(r.date));
    (parsed.soRows || []).forEach((r) => addDate(r.date));
    (parsed.tlcdRows || []).forEach((r) => addDate(r.date));
    if (!counts.size) return '';
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0];
  }

  // Parse one or more Excel workbooks from File objects
  async function ingestFiles(files, options = {}) {
    if (typeof window.XLSX === 'undefined') {
      throw new Error('Thư viện SheetJS (XLSX) chưa sẵn sàng.');
    }
    const targetSc = toText(options.scCode).toUpperCase();
    const result = {
      filesMeta: [],
      detectedTypes: new Set(),
      detectedMonth: '',
      availableScs: [],
      kpiSc: null,
      kpiKt: null,
      tcnlkt: null,
      serviceVolume: null,
      svFindN: null,
      svThuong: null,
      tatRows: null,
      crRows: null,
      soRows: null,
      tatKsRows: null,
      tlcdRows: null,
      klDlRows: null
    };

    const scMap = new Map();
    const rememberSc = (code, name) => {
      if (!code || !/^VN\d{6}$/i.test(code)) return;
      const c = code.toUpperCase();
      if (!scMap.has(c) || (name && !scMap.get(c))) scMap.set(c, toText(name) || c);
    };

    for (const file of files) {
      const buf = await file.arrayBuffer();
      const wb = window.XLSX.read(new Uint8Array(buf), {
        type: 'array',
        cellStyles: false,
        cellHTML: false,
        cellNF: false,
        bookVBA: false
      });

      const fileKinds = [];
      for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        if (!ws || !ws['!ref']) continue;
        const aoa = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
        if (!aoa || aoa.length < 2) continue;
        const kind = detectSheetKind(sheetName, aoa);
        if (kind === 'UNKNOWN') continue;
        result.detectedTypes.add(kind);
        fileKinds.push(kind);

        if (kind === 'KPI_SC') {
          const parsed = parseKpiScSheet(aoa);
          result.kpiSc = parsed;
          (parsed.rows || []).forEach((r) => rememberSc(r.scCode, r.scName));
        } else if (kind === 'KPI_KT') {
          const techs = parseKpiKtSheet(aoa);
          result.kpiKt = techs;
          techs.forEach((t) => rememberSc(t.scCode, t.scName));
        } else if (kind === 'TCNLKT') {
          const parsed = parseTcnlktSheet(aoa);
          result.tcnlkt = parsed;
          (parsed.scList || []).forEach((s) => rememberSc(s.scCode, s.scName));
        } else if (kind === 'SERVICE_VOLUME') {
          const rows = parseServiceVolumeSheet(aoa, false, false);
          result.serviceVolume = targetSc ? rows.filter((x) => x.scCode === targetSc) : rows;
          rows.forEach((x) => rememberSc(x.scCode, ''));
        } else if (kind === 'SV_FIND_N') {
          const rows = parseServiceVolumeSheet(aoa, false, true);
          result.svFindN = targetSc ? rows.filter((x) => x.scCode === targetSc) : rows;
        } else if (kind === 'SV_THUONG') {
          const rows = parseServiceVolumeSheet(aoa, true, false);
          result.svThuong = targetSc ? rows.filter((x) => x.scCode === targetSc) : rows;
        } else if (kind === 'TAT' || (kind === 'REPAIR' && !result.tatRows)) {
          const parsed = parseTatRows(aoa, targetSc, kind === 'REPAIR');
          const isExactTatSheet = normHeader(sheetName) === 'tat';
          if (!result.tatRows || (kind === 'TAT' && (isExactTatSheet || !result._hasExactTatSheet))) {
            result.tatRows = parsed.records;
            if (isExactTatSheet) result._hasExactTatSheet = true;
          }
          parsed.records.forEach((r) => rememberSc(r.scCode, r.scName));
          parsed.scList.forEach((c) => rememberSc(c, ''));
        } else if (kind === 'CR') {
          const parsed = parseCrRows(aoa, targetSc);
          result.crRows = parsed.records;
          parsed.records.forEach((r) => rememberSc(r.scCode, r.scName));
          parsed.scList.forEach((c) => rememberSc(c, ''));
        } else if (kind === 'SO') {
          const parsed = parseSoRows(aoa, targetSc);
          result.soRows = parsed.records;
          parsed.records.forEach((r) => rememberSc(r.scCode, r.scName));
          parsed.scList.forEach((c) => rememberSc(c, ''));
        } else if (kind === 'TAT_KS') {
          const parsed = parseTatKsRows(aoa, targetSc);
          result.tatKsRows = parsed.records;
          parsed.records.forEach((r) => rememberSc(r.scCode, r.scName));
          parsed.scList.forEach((c) => rememberSc(c, ''));
        } else if (kind === 'TLCD') {
          const parsed = parseTlcdRows(aoa, targetSc);
          result.tlcdRows = parsed.records;
          parsed.records.forEach((r) => rememberSc(r.scCode, r.scName));
          parsed.scList.forEach((c) => rememberSc(c, ''));
        } else if (kind === 'KL_DL') {
          result.klDlRows = parseKlDlRows(aoa, targetSc);
        }
      }

      if (!fileKinds.length) {
        throw new Error(`File "${file.name}" không khớp cấu trúc TAT / CR / SO / TAT-KS / TLCĐ / Service Volume / KPI Send.`);
      }
      result.filesMeta.push({
        name: file.name,
        sizeKb: Math.round(file.size / 1024),
        kinds: Array.from(new Set(fileKinds)),
        uploadedAt: new Date().toISOString()
      });
    }

    result.detectedMonth = detectMonthFromRecords(result);
    result.availableScs = Array.from(scMap.entries())
      .map(([scCode, scName]) => ({ scCode, scName }))
      .sort((a, b) => a.scCode.localeCompare(b.scCode));

    return result;
  }

  // Filter any merged raw store down to selected SC when storing in compact persisted format
  function buildCompactBucket(prevBucket, incoming, selectedSc) {
    const sc = toText(selectedSc || incoming?.availableScs?.[0]?.scCode || 'VN001002').toUpperCase();
    const bucket = prevBucket ? JSON.parse(JSON.stringify(prevBucket)) : {
      scCode: sc,
      sources: {},
      manualTcnlkt: { sst: 100, exam: 92, gkm: 100 },
      hrOverride: { hrSc: null, hrTech: null }
    };
    bucket.scCode = sc;

    const matchSc = (r) => !sc || !r.scCode || r.scCode === sc;

    if (incoming.kpiSc) {
      bucket.kpiSc = incoming.kpiSc; // ~46 summary rows total (tiny)
      bucket.sources.kpiSc = { updatedAt: new Date().toISOString(), count: (incoming.kpiSc.rows || []).length };
    }
    if (incoming.kpiKt) {
      // Keep selected SC's techs + top 15 national/non-SRC summary for rank context
      const scTechs = incoming.kpiKt.filter((t) => t.scCode === sc);
      const rankedPure = incoming.kpiKt
        .filter((t) => !t.isRollupBlank && t.staffCode)
        .sort((a, b) => b.realVol - a.realVol);
      const nonSrcPure = rankedPure.filter((t) => !/^VN0010(47|50|51)$/i.test(t.scCode) && !/src/i.test(t.scName));
      const techRanks = {};
      rankedPure.forEach((t, i) => {
        techRanks[t.staffCode] = { rankAll: i + 1, totalAll: rankedPure.length };
      });
      nonSrcPure.forEach((t, i) => {
        if (techRanks[t.staffCode]) {
          techRanks[t.staffCode].rankNonSrc = i + 1;
          techRanks[t.staffCode].totalNonSrc = nonSrcPure.length;
        }
      });
      bucket.kpiKt = {
        allTechs: incoming.kpiKt,
        scTechs,
        techRanks,
        avgAllRealVol: rankedPure.length ? rankedPure.reduce((s, t) => s + t.realVol, 0) / rankedPure.length : 0,
        avgNonSrcRealVol: nonSrcPure.length ? nonSrcPure.reduce((s, t) => s + t.realVol, 0) / nonSrcPure.length : 0
      };
      bucket.sources.kpiKt = { updatedAt: new Date().toISOString(), count: scTechs.length };
    }
    if (incoming.tcnlkt) {
      const scRow = (incoming.tcnlkt.scList || []).find((s) => s.scCode === sc) || null;
      const scTechs = (incoming.tcnlkt.techs || []).filter((t) => t.scCode === sc);
      const scList = incoming.tcnlkt.scList || [];
      const techsAll = incoming.tcnlkt.techs || [];
      const greenSc = scList.filter((x) => x.level === 'Xanh').length;
      const yellowSc = scList.filter((x) => x.level === 'Vàng').length;
      const redSc = scList.filter((x) => x.level === 'Đỏ').length;
      const activeTechs = techsAll.filter((t) => !/thai/i.test(t.reason || ''));
      bucket.tcnlkt = {
        scList,
        allTechs: techsAll,
        scRow,
        scTechs,
        nationalStats: {
          totalSc: scList.length,
          greenSc,
          yellowSc,
          redSc,
          totalTech: activeTechs.length,
          greenTech: activeTechs.filter((t) => t.level === 'Xanh').length,
          redTech: activeTechs.filter((t) => t.level === 'Đỏ').length
        }
      };
      if (scRow) {
        bucket.manualTcnlkt = {
          sst: scRow.sst ?? 100,
          exam: scRow.exam ?? 92,
          gkm: Number((scRow.gkmPct || 100).toFixed(1)),
          note: (scTechs[0] && scTechs[0].reason) || ''
        };
      }
      bucket.sources.tcnlkt = { updatedAt: new Date().toISOString(), count: scTechs.length };
    }

    if (incoming.serviceVolume) {
      bucket.serviceVolume = incoming.serviceVolume.filter(matchSc);
      bucket.sources.serviceVolume = { updatedAt: new Date().toISOString(), count: bucket.serviceVolume.length };
    }
    if (incoming.svFindN) bucket.svFindN = incoming.svFindN.filter(matchSc);
    if (incoming.svThuong) bucket.svThuong = incoming.svThuong.filter(matchSc);

    if (incoming.tatRows) {
      const filtered = incoming.tatRows.filter(matchSc);
      bucket.tatRows = filtered.slice(0, 2000);
      bucket.sources.tat = { updatedAt: new Date().toISOString(), count: filtered.length };
    }
    if (incoming.crRows) {
      const filtered = incoming.crRows.filter(matchSc);
      bucket.crRows = filtered.slice(0, 2000);
      bucket.sources.cr = { updatedAt: new Date().toISOString(), count: filtered.length };
    }
    if (incoming.soRows) {
      const filtered = incoming.soRows.filter(matchSc);
      bucket.soRows = filtered.slice(0, 2000);
      bucket.sources.so = { updatedAt: new Date().toISOString(), count: filtered.length };
    }
    if (incoming.tatKsRows) {
      const filtered = incoming.tatKsRows.filter(matchSc);
      bucket.tatKsRows = filtered.slice(0, 2000);
      bucket.sources.tatKs = { updatedAt: new Date().toISOString(), count: filtered.length };
    }
    if (incoming.tlcdRows) {
      const filtered = incoming.tlcdRows.filter(matchSc);
      bucket.tlcdRows = filtered.slice(0, 2000);
      bucket.sources.tlcd = { updatedAt: new Date().toISOString(), count: filtered.length };
    }
    if (incoming.klDlRows) {
      const filtered = incoming.klDlRows.filter(matchSc);
      bucket.klDlRows = filtered.slice(0, 2000);
      bucket.sources.klDl = { updatedAt: new Date().toISOString(), count: filtered.length };
    }
    if (incoming.filesMeta && incoming.filesMeta.length) {
      bucket.lastFiles = incoming.filesMeta.map((f) => f.name);
      bucket.updatedAt = new Date().toISOString();
    }

    // Also store SC summary metrics inside bucket.scCode
    if (!bucket.hrOverride && incoming.kpiSc?.rows) {
      const scSummary = incoming.kpiSc.rows.find((x) => x.scCode === sc);
      if (scSummary) {
        bucket.hrOverride = { hrSc: null, hrTech: null };
      }
    }
    return bucket;
  }

  // Recompute complete KPI + Audit from stored bucket (works identically for Send.xlsx AND raw GCSM exports!)
  function computeReport(bucket, options = {}) {
    if (!bucket) return null;
    const sc = toText(options.scCode || bucket.scCode || 'VN001002').toUpperCase();
    const scSummaryFromFile = (bucket.kpiSc?.rows || []).find((r) => r.scCode === sc) || null;
    const national = bucket.kpiSc?.national || null;

    // 1. Audit raw TAT (After-Sales Repair)
    const tatRows = (bucket.tatRows || []).filter((r) => !r.scCode || r.scCode === sc);
    const asSetServiceOrders = new Set(tatRows.map((r) => r.serviceOrderNo).filter(Boolean));
    const klDlBySo = new Map((bucket.klDlRows || []).map((k) => [k.serviceOrderNo, k]));

    const asQualified = tatRows.filter((r) => {
      const isUser = !r.requester || /^user$/i.test(r.requester);
      const isOnsite = !r.means || /^on\s*site$/i.test(r.means);
      const isRepair = !r.woType || /^repair$/i.test(r.woType);
      const isCompleted = /^completed$/i.test(r.status);
      const isMobile = !r.prodCat || /^mobile\s*phone$/i.test(r.prodCat);
      return isUser && isOnsite && isRepair && isCompleted && isMobile && r.suspendedOk && r.assignBackPresent && !r.hasExclusion;
    });

    const asPassList = [];
    const asFailList = [];
    const missingTagCandidates = [];

    asQualified.forEach((r) => {
      const limit = r.isFoldFindN ? 2.0 : 1.05;
      const hrs = r.tatScHours;
      const passed = Number.isFinite(hrs) ? hrs <= limit : true;
      if (passed) {
        asPassList.push(r);
      } else {
        const failObj = {
          kind: 'AS',
          orderNo: r.orderNo,
          model: r.model,
          staff: r.engineerName || r.creator || '—',
          hours: hrs,
          limit,
          overMinutes: Number.isFinite(hrs) ? Math.round((hrs - limit) * 60) : 0,
          remark: r.remark,
          suspectMissingTag: r.suspectMissingTag,
          createdTime: r.createdTime,
          completedTime: r.completedTime
        };
        asFailList.push(failObj);
        if (r.suspectMissingTag) {
          missingTagCandidates.push(failObj);
        }
      }
    });

    // 2. Audit raw CR
    const crRows = (bucket.crRows || []).filter((r) => !r.scCode || r.scCode === sc);
    const crQualified = crRows.filter((r) => {
      const kl = klDlBySo.get(r.serviceOrderNo);
      const requester = r.hasRequesterCol ? r.requester : kl?.requester || 'User';
      const means = r.hasRequesterCol ? r.means : kl?.means || 'On site';
      const noAs = r.noAsFlag !== null ? r.noAsFlag : !r.serviceOrderNo || !asSetServiceOrders.has(r.serviceOrderNo);
      return (
        r.isUnique &&
        noAs &&
        /^completed$/i.test(r.status) &&
        /^mobile\s*phone$/i.test(r.prodCat || 'Mobile phone') &&
        /^user$/i.test(requester) &&
        /^on\s*site$/i.test(means)
      );
    });
    const crFailList = [];
    let crPassCount = 0;
    crQualified.forEach((r) => {
      if (r.hours === null || r.hours < 1.0) {
        crPassCount += 1;
      } else {
        crFailList.push({
          kind: 'CR',
          orderNo: r.orderNo,
          model: r.model || r.materialName,
          staff: r.staffName || '—',
          hours: r.hours,
          limit: 1.0,
          overMinutes: Math.round((r.hours - 1.0) * 60),
          remark: r.materialName,
          suspectMissingTag: false,
          createdTime: r.createdTime,
          completedTime: r.completedTime
        });
      }
    });

    // 3. Audit raw SO
    const soRows = (bucket.soRows || []).filter((r) => !r.scCode || r.scCode === sc);
    const soQualified = soRows.filter((r) => {
      const kl = klDlBySo.get(r.serviceOrderNo);
      const requester = r.hasRequesterCol ? r.requester : kl?.requester || 'User';
      const means = r.hasRequesterCol ? r.means : kl?.means || 'On site';
      const noAs = r.noAsFlag !== null ? r.noAsFlag : !r.serviceOrderNo || !asSetServiceOrders.has(r.serviceOrderNo);
      return r.isUnique && noAs && /^user$/i.test(requester) && /^on\s*site$/i.test(means) && !/^closed$/i.test(r.status);
    });
    const soFailList = [];
    let soPassCount = 0;
    soQualified.forEach((r) => {
      if (r.hours === null || r.hours < 1.0) {
        soPassCount += 1;
      } else {
        soFailList.push({
          kind: 'SO',
          orderNo: r.orderNo,
          model: r.model || r.productName,
          staff: r.staffName || '—',
          hours: r.hours,
          limit: 1.0,
          overMinutes: Math.round((r.hours - 1.0) * 60),
          remark: r.productName,
          suspectMissingTag: false,
          createdTime: r.createdTime,
          completedTime: r.completedTime
        });
      }
    });

    // 4. Audit TAT-KS & NPS
    const ksRows = (bucket.tatKsRows || []).filter((r) => !r.scCode || r.scCode === sc);
    const ks1hRows = ksRows.filter((r) => r.is1hSurvey);
    const ks5dRows = ksRows.filter((r) => r.is5dSurvey);
    const ksNpsRows = ksRows.filter((r) => r.isNpsTicket && r.score !== null);

    const ks1hPassRaw = ks1hRows.filter((r) => r.is1hPass).length;
    const ks5dPassRaw = ks5dRows.filter((r) => r.is5dPass).length;
    const npsPromoterRaw = ksNpsRows.filter((r) => r.score > 8).length;
    const npsDetractorRaw = ksNpsRows.filter((r) => r.score < 7).length;
    const npsOutliers = ksRows
      .filter((r) => (r.is1hSurvey && !r.is1hPass) || (r.is5dSurvey && !r.is5dPass) || (r.score !== null && r.score <= 8))
      .map((r) => ({
        orderId: r.orderId,
        model: r.model,
        score: r.score,
        isNpsTicket: r.isNpsTicket,
        is1hFail: r.is1hSurvey && !r.is1hPass,
        is5dFail: r.is5dSurvey && !r.is5dPass,
        eval1h: r.eval1h,
        eval5d: r.eval5d,
        feedback: r.feedback || r.feedbackNote || '',
        remark: r.remark,
        completedTime: r.completedTime
      }));

    // 5. Audit TLCĐ (from TLCĐ sheet, or fallback to raw Repair diagnostics fields)
    const tlcdRows = (bucket.tlcdRows || []).filter((r) => !r.scCode || r.scCode === sc);
    let tlcdPreReq = 0;
    let tlcdPreDone = 0;
    let tlcdPostReq = 0;
    let tlcdPostDone = 0;
    const tlcdFails = [];

    if (tlcdRows.length) {
      tlcdRows.forEach((r) => {
        if (r.preReq) {
          tlcdPreReq += 1;
          if (r.preDone) tlcdPreDone += 1;
          else {
            tlcdFails.push({
              stage: 'Trước sửa chữa',
              orderNo: r.orderNo,
              model: r.model,
              staff: r.engineerName || r.engineerCode || '—',
              fault: r.fault,
              reason: r.preReason || 'Chưa thực hiện chẩn đoán',
              date: r.date
            });
          }
        }
        if (r.postReq) {
          tlcdPostReq += 1;
          if (r.postDone) tlcdPostDone += 1;
          else {
            tlcdFails.push({
              stage: 'Sau sửa chữa',
              orderNo: r.orderNo,
              model: r.model,
              staff: r.engineerName || r.engineerCode || '—',
              fault: r.fault,
              reason: r.postReason || 'Chưa thực hiện chẩn đoán',
              date: r.date
            });
          }
        }
      });
    } else if (tatRows.length) {
      tatRows.forEach((r) => {
        if (/^y/i.test(r.preReq)) {
          tlcdPreReq += 1;
          if (/^y/i.test(r.preDone)) tlcdPreDone += 1;
          else {
            tlcdFails.push({
              stage: 'Trước sửa chữa',
              orderNo: r.orderNo,
              model: r.model,
              staff: r.engineerName || '—',
              fault: '',
              reason: r.preReason || 'Chưa test',
              date: r.date
            });
          }
        }
        if (/^y/i.test(r.postReq)) {
          tlcdPostReq += 1;
          if (/^y/i.test(r.postRes)) tlcdPostDone += 1;
          else {
            tlcdFails.push({
              stage: 'Sau sửa chữa',
              orderNo: r.orderNo,
              model: r.model,
              staff: r.engineerName || '—',
              fault: '',
              reason: r.postRes || 'Chưa test',
              date: r.date
            });
          }
        }
      });
    }

    // Decide final SC KPI values: prefer exact precomputed KPI-SC if loaded, otherwise computed from raw
    const hasTat = tatRows.length > 0;
    const hasCr = crRows.length > 0;
    const hasSo = soRows.length > 0;
    const hasKs = ksRows.length > 0;

    const tatInput = {
      asTotal: scSummaryFromFile ? scSummaryFromFile.asTotal : asQualified.length,
      asPass: scSummaryFromFile ? scSummaryFromFile.asPass : asPassList.length,
      crTotal: scSummaryFromFile ? scSummaryFromFile.crTotal : crQualified.length,
      crPass: scSummaryFromFile ? scSummaryFromFile.crPass : crPassCount,
      soTotal: scSummaryFromFile ? scSummaryFromFile.soTotal : soQualified.length,
      soPass: scSummaryFromFile ? scSummaryFromFile.soPass : soPassCount,
      ssTotal: scSummaryFromFile ? scSummaryFromFile.ssTotal : 0,
      ssPass: scSummaryFromFile ? scSummaryFromFile.ssPass : 0,
      tatKs1hTotal: scSummaryFromFile ? scSummaryFromFile.tatKs1hTotal : ks1hRows.length,
      tatKs1hPass: scSummaryFromFile ? scSummaryFromFile.tatKs1hPass : ks1hPassRaw,
      tatKs5dTotal: scSummaryFromFile ? scSummaryFromFile.tatKs5dTotal : ks5dRows.length,
      tatKs5dPass: scSummaryFromFile ? scSummaryFromFile.tatKs5dPass : ks5dPassRaw
    };
    const squidActual = computeSquidGame(tatInput);

    // If Send.xlsx was used & raw wasn't, keep scSummary's exact rates
    if (scSummaryFromFile) {
      squidActual.tatKsTotalRate = scSummaryFromFile.tatKsTotalRate;
      squidActual.ksBonus = scSummaryFromFile.ksBonus;
      squidActual.tatGcsmRate = scSummaryFromFile.tatGcsmRate;
      squidActual.gcsmBonus = scSummaryFromFile.gcsmBonus;
      squidActual.squidFinal = scSummaryFromFile.squidFinal;
    }

    // What-if simulation when fixing suspected missing CLK/KKC tags
    const fixedAsTotal = Math.max(0, tatInput.asTotal - missingTagCandidates.length);
    const squidWhatIf = computeSquidGame({
      ...tatInput,
      asTotal: fixedAsTotal
    });

    // NPS
    const npsTotal = scSummaryFromFile ? scSummaryFromFile.npsTotal : ksNpsRows.length;
    const npsPromoter = scSummaryFromFile ? scSummaryFromFile.npsPromoter : npsPromoterRaw;
    const npsDetractor = scSummaryFromFile ? scSummaryFromFile.npsDetractor : npsDetractorRaw;
    const npsRate = scSummaryFromFile
      ? scSummaryFromFile.npsRate
      : npsTotal > 0
      ? (npsPromoter - npsDetractor) / npsTotal
      : 1;

    // TLCĐ summary
    const preReq = scSummaryFromFile ? scSummaryFromFile.tlcdPreReq : tlcdPreReq;
    const preDone = scSummaryFromFile ? scSummaryFromFile.tlcdPreDone : tlcdPreDone;
    const preRate = preReq > 0 ? preDone / preReq : null;
    const postReq = scSummaryFromFile ? scSummaryFromFile.tlcdPostReq : tlcdPostReq;
    const postDone = scSummaryFromFile ? scSummaryFromFile.tlcdPostDone : tlcdPostDone;
    const postRate = postReq > 0 ? postDone / postReq : null;
    const postNeed = postReq > 0 && postRate < 0.9 ? Math.ceil((0.9 * postReq - postDone) / 0.1) : 0;

    // Productivity & Volume
    const svRows = (bucket.serviceVolume || []).filter((r) => r.scCode === sc);
    const svThuongRows = (bucket.svThuong || []).filter((r) => r.scCode === sc);
    const svFindNRows = (bucket.svFindN || []).filter((r) => r.scCode === sc);

    let volTotal = 0;
    let volNoFilm = 0;
    let realVol = 0;
    let findFold2 = 0;
    let repairRegular = 0;
    let extraRegular = 0;
    let filmCount = 0;
    let cancelCount = 0;
    let cancelDen = 0;
    let prodSourceNote = '';

    if (scSummaryFromFile) {
      volTotal = scSummaryFromFile.volTotal;
      volNoFilm = scSummaryFromFile.volNoFilm;
      realVol = scSummaryFromFile.realVol;
      findFold2 = scSummaryFromFile.findFold2;
      repairRegular = scSummaryFromFile.repairRegular;
      extraRegular = scSummaryFromFile.extraRegular;
      filmCount = scSummaryFromFile.filmCr + scSummaryFromFile.filmSo + scSummaryFromFile.filmMdclSo;
      cancelCount = scSummaryFromFile.cancelCount;
      cancelDen = scSummaryFromFile.svAfterSale;
      prodSourceNote = 'Chuẩn báo cáo KPI-SC';
    } else if (svRows.length) {
      volTotal = svRows.reduce((s, r) => s + r.total, 0);
      if (svThuongRows.length || svFindNRows.length) {
        findFold2 = svFindNRows.reduce((s, r) => s + r.realVol, 0);
        const thuongReal = svThuongRows.reduce((s, r) => s + r.realVol, 0);
        repairRegular = svThuongRows.reduce((s, r) => s + (r.repairRegularCol || r.repair + r.exchange + r.returnQty + r.inspection), 0);
        extraRegular = svThuongRows.reduce((s, r) => s + (r.extraRegularCol || Math.max(0, r.realVol - (r.repair + r.exchange + r.returnQty + r.inspection))), 0);
        realVol = findFold2 + thuongReal;
        prodSourceNote = 'Tính từ SV Find N & SV Thường';
      } else {
        repairRegular = svRows.reduce((s, r) => s + r.repair + r.exchange + r.returnQty + r.inspection, 0);
        extraRegular = svRows.reduce((s, r) => s + (r.afterSales + r.installation + r.filmRaw + r.soTotal + r.simpleTotal) * 0.5, 0);
        realVol = repairRegular + extraRegular;
        prodSourceNote = 'Tính từ Service Volume GCSM';
      }
      filmCount =
        crRows.filter((r) => /protective film/i.test(r.materialLevel3) && r.isUnique).length +
        soRows.filter((r) => /protective film|mdcl|cường lực/i.test(`${r.level3} ${r.productName}`)).length;
      volNoFilm = Math.max(0, volTotal - filmCount);
    } else {
      // Compute live estimate from raw TAT/Repair + CR + SO
      const validRepairs = tatRows.filter((r) => /^completed$/i.test(r.status));
      const suspendedRepairs = tatRows.filter((r) => !r.suspendedOk && r.suspended);
      const foldRepairs = validRepairs.filter((r) => r.isFoldFindN).length;
      repairRegular = validRepairs.length - foldRepairs;
      const crExtra = crRows.filter((r) => r.isUnique && /^completed$/i.test(r.status)).length * 0.5;
      const soExtra = soRows.filter((r) => r.isUnique && !/^closed$/i.test(r.status)).length * 0.5;
      findFold2 = foldRepairs * 2;
      extraRegular = crExtra + soExtra;
      realVol = findFold2 + repairRegular + extraRegular;
      filmCount =
        crRows.filter((r) => /protective film/i.test(r.materialLevel3) && r.isUnique).length +
        soRows.filter((r) => /protective film|mdcl|cường lực/i.test(`${r.level3} ${r.productName}`)).length;
      volTotal = validRepairs.length + crRows.filter((r) => r.isUnique).length + soRows.filter((r) => r.isUnique).length;
      volNoFilm = Math.max(0, volTotal - filmCount);
      cancelCount = suspendedRepairs.length;
      cancelDen = validRepairs.length;
      prodSourceNote = 'Ước tính từ phiếu thô Repair/TAT + CR + SO';
    }

    const baseHrSc = scSummaryFromFile ? scSummaryFromFile.hrSc : Math.max(1, (bucket.kpiKt?.scTechs || []).filter((t) => !t.isRollupBlank).length || 1);
    const baseHrTech = scSummaryFromFile ? scSummaryFromFile.hrTech : baseHrSc;
    const hrScUsed = toNum(options.hrScOverride ?? bucket.hrOverride?.hrSc, baseHrSc) || baseHrSc;
    const hrTechUsed = toNum(options.hrTechOverride ?? bucket.hrOverride?.hrTech, baseHrTech) || baseHrTech;
    const prodNew = hrScUsed > 0 ? realVol / hrScUsed : realVol;
    const prodOld = hrScUsed > 0 ? volNoFilm / hrScUsed : volNoFilm;
    const prodPerTech = hrTechUsed > 0 ? realVol / hrTechUsed : realVol;
    const filmRate = scSummaryFromFile ? scSummaryFromFile.filmRate : volTotal > 0 ? filmCount / volTotal : 0;
    const cancelRate = scSummaryFromFile ? scSummaryFromFile.cancelRate : cancelDen > 0 ? cancelCount / cancelDen : 0;
    const techDmgCount = scSummaryFromFile ? scSummaryFromFile.techDmgCount : tatRows.filter((r) => r.isTechDamaged).length;
    const techDmgRate = scSummaryFromFile ? scSummaryFromFile.techDmgRate : cancelDen > 0 ? techDmgCount / cancelDen : 0;

    // Build technician table (prefer KPI-KT + TCNLKT when loaded, else aggregate from raw TAT + CR + SO + Service Volume)
    let technicians = [];
    const tcnScRow = (bucket.tcnlkt?.scList || []).find((s) => s.scCode === sc) || (bucket.tcnlkt?.scRow?.scCode === sc ? bucket.tcnlkt.scRow : null);
    const tcnTechs = (bucket.tcnlkt?.allTechs || bucket.tcnlkt?.scTechs || []).filter((t) => !t.scCode || t.scCode === sc);
    const techRankMap = bucket.kpiKt?.techRanks || {};
    const kpiKtForSc = (bucket.kpiKt?.allTechs || bucket.kpiKt?.scTechs || []).filter((t) => t.scCode === sc);

    if (kpiKtForSc.length) {
      technicians = kpiKtForSc.map((t) => {
        const tcn = tcnTechs.find((x) => x.staffCode === t.staffCode || stripVietnamese(x.staffName) === stripVietnamese(t.staffName));
        const rankInfo = techRankMap[t.staffCode] || null;
        return {
          ...t,
          rankAll: rankInfo?.rankAll || null,
          totalAll: rankInfo?.totalAll || null,
          rankNonSrc: rankInfo?.rankNonSrc || null,
          totalNonSrc: rankInfo?.totalNonSrc || null,
          tcnlktScore: tcn?.score ?? null,
          tcnlktLevel: tcn?.level ?? '',
          tcnlktReason: tcn?.reason ?? ''
        };
      });
    } else {
      // Aggregate from Service Volume + raw TAT + CR + SO + TAT-KS
      const map = new Map();
      const getOrCreate = (rawName, rawCode) => {
        const cleanName = toText(rawName) || toText(rawCode) || 'Chưa gán KTV';
        const key = rawCode && rawCode !== '' ? rawCode.toUpperCase() : stripVietnamese(cleanName) || 'unknown';
        if (!map.has(key)) {
          map.set(key, {
            scCode: sc,
            staffCode: toText(rawCode).toUpperCase(),
            staffName: cleanName,
            isRollupBlank: !rawName && !rawCode,
            findFold2: 0,
            repairRegular: 0,
            extraRegular: 0,
            realVol: 0,
            asTotal: 0,
            asPass: 0,
            crTotal: 0,
            crPass: 0,
            soTotal: 0,
            soPass: 0,
            ks1hTotal: 0,
            ks1hPass: 0,
            ks5dTotal: 0,
            ks5dPass: 0
          });
        }
        return map.get(key);
      };

      if (svRows.length) {
        svRows.forEach((sv) => {
          const item = getOrCreate(sv.staffName, sv.staffCode);
          item.repairRegular += sv.repair + sv.exchange + sv.returnQty + sv.inspection;
          item.extraRegular += (sv.afterSales + sv.installation + sv.filmRaw + sv.soTotal + sv.simpleTotal) * 0.5;
          item.realVol += sv.realVol || sv.repair + sv.exchange + sv.returnQty + sv.inspection + (sv.afterSales + sv.installation + sv.filmRaw + sv.soTotal + sv.simpleTotal) * 0.5;
        });
      } else {
        tatRows
          .filter((r) => /^completed$/i.test(r.status))
          .forEach((r) => {
            const item = getOrCreate(r.engineerName || r.creator, r.engineerCode);
            if (r.isFoldFindN) {
              item.findFold2 += 2;
              item.realVol += 2;
            } else {
              item.repairRegular += 1;
              item.realVol += 1;
            }
          });
        crRows
          .filter((r) => r.isUnique && /^completed$/i.test(r.status))
          .forEach((r) => {
            const item = getOrCreate(r.staffName, r.staffCode);
            item.extraRegular += 0.5;
            item.realVol += 0.5;
          });
        soRows
          .filter((r) => r.isUnique && !/^closed$/i.test(r.status))
          .forEach((r) => {
            const item = getOrCreate(r.staffName, r.staffCode);
            item.extraRegular += 0.5;
            item.realVol += 0.5;
          });
      }

      asQualified.forEach((r) => {
        const item = getOrCreate(r.engineerName || r.creator, r.engineerCode);
        item.asTotal += 1;
        const hrs = r.tatScHours;
        if (!Number.isFinite(hrs) || hrs <= (r.isFoldFindN ? 2.0 : 1.05)) item.asPass += 1;
      });
      crQualified.forEach((r) => {
        const item = getOrCreate(r.staffName, r.staffCode);
        item.crTotal += 1;
        if (r.hours === null || r.hours < 1.0) item.crPass += 1;
      });
      soQualified.forEach((r) => {
        const item = getOrCreate(r.staffName, r.staffCode);
        item.soTotal += 1;
        if (r.hours === null || r.hours < 1.0) item.soPass += 1;
      });
      ksRows.forEach((r) => {
        const item = getOrCreate(r.engineerCode || r.creatorCode, r.engineerCode || r.creatorCode);
        if (r.is1hSurvey) {
          item.ks1hTotal += 1;
          if (r.is1hPass) item.ks1hPass += 1;
        }
        if (r.is5dSurvey) {
          item.ks5dTotal += 1;
          if (r.is5dPass) item.ks5dPass += 1;
        }
      });

      technicians = Array.from(map.values())
        .map((t) => {
          const sq = computeSquidGame({
            tatKs1hTotal: t.ks1hTotal,
            tatKs1hPass: t.ks1hPass,
            tatKs5dTotal: t.ks5dTotal,
            tatKs5dPass: t.ks5dPass,
            asTotal: t.asTotal,
            asPass: t.asPass,
            crTotal: t.crTotal,
            crPass: t.crPass,
            soTotal: t.soTotal,
            soPass: t.soPass
          });
          return {
            ...t,
            asRate: t.asTotal ? t.asPass / t.asTotal : 1,
            crRate: t.crTotal ? t.crPass / t.crTotal : 1,
            soRate: t.soTotal ? t.soPass / t.soTotal : 1,
            tatKsRate: sq.tatKsTotalRate,
            tatGcsmRate: sq.tatGcsmRate,
            squidFinal: sq.squidFinal
          };
        })
        .sort((a, b) => b.realVol - a.realVol);
    }

    // TCNLKT evaluation (merge manual overrides so user can simulate immediately)
    const manualTcn = bucket.manualTcnlkt || { sst: 100, exam: 92, gkm: 100, note: '' };
    const tcnEval = evaluateTcnlkt(manualTcn);

    // Ranking & Mekong Delta peers from KPI-SC if present
    let rankNonSrc = null;
    let rankAll = null;
    let totalNonSrc = 0;
    let totalAll = 0;
    let filmRankNonSrc = null;
    let cancelRankNonSrc = null;
    let leaderboard = [];

    if (bucket.kpiSc?.rows?.length) {
      const allScs = bucket.kpiSc.rows;
      const nonSrc = allScs.filter((r) => !r.isSrc);
      totalAll = allScs.length;
      totalNonSrc = nonSrc.length;

      const sortedAll = [...allScs].sort((a, b) => b.prodNew - a.prodNew);
      const sortedNonSrc = [...nonSrc].sort((a, b) => b.prodNew - a.prodNew);
      const sortedFilm = [...nonSrc].sort((a, b) => b.filmRate - a.filmRate);
      const sortedCancel = [...nonSrc].sort((a, b) => a.cancelRate - b.cancelRate);

      const idxAll = sortedAll.findIndex((x) => x.scCode === sc);
      const idxNonSrc = sortedNonSrc.findIndex((x) => x.scCode === sc);
      const idxFilm = sortedFilm.findIndex((x) => x.scCode === sc);
      const idxCancel = sortedCancel.findIndex((x) => x.scCode === sc);

      rankAll = scSummaryFromFile?.rank || (idxAll >= 0 ? idxAll + 1 : null);
      rankNonSrc = idxNonSrc >= 0 ? idxNonSrc + 1 : null;
      filmRankNonSrc = idxFilm >= 0 ? idxFilm + 1 : null;
      cancelRankNonSrc = idxCancel >= 0 ? idxCancel + 1 : null;

      const tcnScMap = new Map((bucket.tcnlkt?.scList || []).map((x) => [x.scCode, x]));
      leaderboard = sortedAll.map((r, i) => ({
        rankCalc: i + 1,
        ...r,
        tcnlkt: tcnScMap.get(r.scCode) || null
      }));
    }

    const useFileTcn = tcnScRow && !bucket.manualTcnlkt?.userEdited;
    const activeManualTcn = useFileTcn
      ? { sst: tcnScRow.sst ?? 100, exam: tcnScRow.exam ?? 92, gkm: Number((tcnScRow.gkmPct || 100).toFixed(1)), note: tcnTechs[0]?.reason || '' }
      : manualTcn;
    const tcnFinal = options.useManualTcn ? tcnEval : evaluateTcnlkt(activeManualTcn);

    return {
      scCode: sc,
      scName: scSummaryFromFile?.scName || tatRows[0]?.scName || crRows[0]?.scName || soRows[0]?.scName || `OPPO SC ${sc}`,
      hasData: Boolean(scSummaryFromFile || hasTat || hasCr || hasSo || hasKs || tlcdRows.length || svRows.length),
      modeLabel: scSummaryFromFile ? 'Báo cáo tổng hợp + Chi tiết phiếu' : 'Tính tự động từ file xuất GCSM',
      sources: bucket.sources || {},
      lastFiles: bucket.lastFiles || [],
      updatedAt: bucket.updatedAt || '',
      productivity: {
        baseHrSc,
        baseHrTech,
        hrScUsed,
        hrTechUsed,
        volTotal,
        volNoFilm,
        realVol,
        prodNew,
        prodOld,
        prodPerTech,
        findFold2,
        repairRegular,
        extraRegular,
        filmCount,
        filmRate,
        cancelCount,
        cancelRate,
        techDmgCount,
        techDmgRate,
        rankAll,
        totalAll,
        rankNonSrc,
        totalNonSrc,
        filmRankNonSrc,
        cancelRankNonSrc,
        prodSourceNote
      },
      squidActual,
      squidWhatIf,
      nps: {
        total: npsTotal,
        promoter: npsPromoter,
        detractor: npsDetractor,
        passive: Math.max(0, npsTotal - npsPromoter - npsDetractor),
        rate: npsRate
      },
      tlcd: {
        preReq,
        preDone,
        preRate,
        postReq,
        postDone,
        postRate,
        postNeed,
        fails: tlcdFails
      },
      tcnlkt: {
        ...tcnFinal,
        note: (options.useManualTcn ? manualTcn.note : activeManualTcn.note) || (tcnTechs[0]?.reason || ''),
        fileScRow: tcnScRow || null,
        nationalStats: bucket.tcnlkt?.nationalStats || null
      },
      technicians,
      missingTagCandidates,
      tatFails: [...asFailList, ...crFailList, ...soFailList],
      asFailList,
      crFailList,
      soFailList,
      ksOutliers: npsOutliers,
      national,
      leaderboard
    };
  }

  function exportReportToExcel(report, monthKey = '') {
    if (!report || !window.XLSX) return false;
    const wb = window.XLSX.utils.book_new();
    const p = report.productivity;
    const sq = report.squidActual;
    const wi = report.squidWhatIf;

    const summaryRows = [
      { Chi_tieu: 'Mã SC / Tên SC', Gia_tri: `${report.scCode} — ${report.scName}`, Ghi_chu: report.modeLabel },
      { Chi_tieu: 'Kỳ dữ liệu', Gia_tri: monthKey || 'Hiện tại', Ghi_chu: report.lastFiles.join(', ') },
      { Chi_tieu: 'Định biên Hr-SC / Hr-Tech đang tính', Gia_tri: `${p.hrScUsed} / ${p.hrTechUsed}`, Ghi_chu: `File gốc: ${p.baseHrSc}/${p.baseHrTech}` },
      { Chi_tieu: 'Volume Tổng / Không miếng dán', Gia_tri: `${p.volTotal} / ${p.volNoFilm}`, Ghi_chu: `Tỷ lệ miếng dán ${(p.filmRate * 100).toFixed(2)}%` },
      { Chi_tieu: 'Volume Quy Đổi Nhà Máy', Gia_tri: Number(p.realVol.toFixed(2)), Ghi_chu: `Find Gập*2=${p.findFold2} | SC Thường=${p.repairRegular} | DV Cộng Thêm=${p.extraRegular}` },
      { Chi_tieu: 'Năng suất mới / SC', Gia_tri: Number(p.prodNew.toFixed(2)), Ghi_chu: p.rankNonSrc ? `Hạng #${p.rankNonSrc}/${p.totalNonSrc} SC trực tiếp` : p.prodSourceNote },
      { Chi_tieu: 'TAT-GCSM Tổng thể', Gia_tri: `${(sq.tatGcsmRate * 100).toFixed(2)}%`, Ghi_chu: `AS ${sq.asPass}/${sq.asTotal} | CR ${sq.crPass}/${sq.crTotal} | SO ${sq.soPass}/${sq.soTotal}` },
      { Chi_tieu: 'TAT-KS Tổng thể', Gia_tri: `${(sq.tatKsTotalRate * 100).toFixed(2)}%`, Ghi_chu: `1H ${sq.tatKs1hPass}/${sq.tatKs1hTotal} | 5D-8D ${sq.tatKs5dPass}/${sq.tatKs5dTotal}` },
      { Chi_tieu: 'Squid Game Final TAT', Gia_tri: `${(sq.squidFinal * 100).toFixed(2)}%`, Ghi_chu: `Thưởng KS +${(sq.ksBonus * 100).toFixed(0)}% | GCSM +${(sq.gcsmBonus * 100).toFixed(0)}%` },
      { Chi_tieu: 'Giả lập AS 1H nếu gắn chuẩn tag CLK/KKC', Gia_tri: `${(wi.asRate * 100).toFixed(2)}%`, Ghi_chu: `Phát hiện ${report.missingTagCandidates.length} ca nghi quên tag chuẩn` },
      { Chi_tieu: 'NPS', Gia_tri: `${(report.nps.rate * 100).toFixed(2)}%`, Ghi_chu: `${report.nps.promoter}/${report.nps.total} Promoter | ${report.nps.detractor} Detractor` },
      { Chi_tieu: 'TLCĐ Trước / Sau sửa chữa', Gia_tri: `${report.tlcd.preRate !== null ? (report.tlcd.preRate * 100).toFixed(1) + '%' : '—'} / ${report.tlcd.postRate !== null ? (report.tlcd.postRate * 100).toFixed(2) + '%' : '—'}`, Ghi_chu: `Trước ${report.tlcd.preDone}/${report.tlcd.preReq} | Sau ${report.tlcd.postDone}/${report.tlcd.postReq}` },
      { Chi_tieu: 'TCNLKT (Dự kiến / Chấm điểm)', Gia_tri: `${report.tcnlkt.score} (${report.tcnlkt.level})`, Ghi_chu: `SST ${report.tcnlkt.sst}% | Exam ${report.tcnlkt.exam} | GKM ${report.tcnlkt.gkmPct}% | ${report.tcnlkt.note || ''}` }
    ];
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(summaryRows), 'Tong hop SC');

    if (report.technicians.length) {
      const techRows = report.technicians.map((t) => ({
        SC_Code: t.scCode,
        Ma_NV: t.staffCode,
        Ho_Ten: t.staffName || '(Chưa gán KTV)',
        Quy_doi_NM: Number((t.realVol || 0).toFixed(2)),
        Find_Gap_x2: t.findFold2 || 0,
        Sua_chua_Thuong: t.repairRegular || 0,
        DV_Cong_Them_x05: t.extraRegular || 0,
        AS_1H_Dat: `${t.asPass || 0}/${t.asTotal || 0}`,
        CR_1H_Dat: `${t.crPass || 0}/${t.crTotal || 0}`,
        SO_1H_Dat: `${t.soPass || 0}/${t.soTotal || 0}`,
        KS_1H: `${t.ks1hPass || 0}/${t.ks1hTotal || 0}`,
        KS_5D8D: `${t.ks5dPass || 0}/${t.ks5dTotal || 0}`,
        Squid_Final_Pct: `${((t.squidFinal || 0) * 100).toFixed(2)}%`,
        TCNLKT: t.tcnlktScore !== null ? `${t.tcnlktScore} (${t.tcnlktLevel})` : ''
      }));
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(techRows), 'Chi tiet KTV');
    }

    const failRows = report.tatFails.map((f) => ({
      Loai: f.kind,
      Ma_Phieu: f.orderNo,
      Model: f.model,
      Nhan_su: f.staff,
      Thoi_gian_h: f.hours,
      Nguong_h: f.limit,
      Vuot_phut: f.overMinutes,
      Nghi_quen_tag_CLK_KKC: f.suspectMissingTag ? 'CÓ — Nên kiểm tra lại Remark!' : 'Không',
      Remark: f.remark,
      Thoi_gian_tao: f.createdTime,
      Hoan_tat: f.completedTime
    }));
    if (failRows.length) {
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(failRows), 'Phieu rot TAT');
    }

    if (report.ksOutliers.length) {
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(report.ksOutliers), 'Khao sat TAT-KS & NPS');
    }

    if (report.tlcd.fails.length) {
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(report.tlcd.fails), 'Loi TLCD');
    }

    const fileName = `KPI_Ky_Thuat_${report.scCode}_${monthKey || new Date().toISOString().slice(0, 7)}.xlsx`;
    window.XLSX.writeFile(wb, fileName);
    return fileName;
  }

  function buildFromAppGcsmRecords(gcsmRecords, prevBucket, targetSc = 'VN001002') {
    const seen = new Set();
    const sc = toText(targetSc).toUpperCase();
    const soRows = [];
    (gcsmRecords || []).forEach((r) => {
      const orderNo = toText(r.order_no);
      if (!orderNo) return;
      const orderSc = extractScFromOrderNo(orderNo) || sc;
      if (sc && orderSc && orderSc !== sc) return;
      const isUnique = !seen.has(orderNo);
      seen.add(orderNo);
      const createdMs = parseDateMs(r.created_on);
      const salesMs = parseDateMs(r.time || r.date);
      const hours = Number.isFinite(createdMs) && Number.isFinite(salesMs) ? Number(((salesMs - createdMs) / 3600000).toFixed(4)) : null;
      soRows.push({
        orderNo,
        serviceOrderNo: '',
        scCode: orderSc,
        scName: toText(r.shop),
        status: toText(r.status),
        salesType: toText(r.sales_type),
        level3: toText(r.level3),
        productName: toText(r.product),
        model: toText(r.model),
        qty: toNum(r.qty, 1),
        requester: 'User',
        means: 'On site',
        isUnique,
        noAsFlag: true,
        hours,
        staffName: toText(r.creator),
        staffCode: '',
        date: toText(r.date || r.time).slice(0, 10),
        createdTime: toText(r.created_on),
        completedTime: toText(r.time)
      });
    });
    if (!soRows.length) {
      throw new Error('Không tìm thấy giao dịch GCSM SO hợp lệ cho mã SC hiện tại.');
    }
    return buildCompactBucket(
      prevBucket,
      {
        soRows,
        filesMeta: [{ name: 'Đồng bộ từ tab GCSM SO đang mở', sizeKb: 0, kinds: ['SO'] }],
        availableScs: [{ scCode: sc, scName: soRows[0]?.scName || `OPPO SC ${sc}` }]
      },
      sc
    );
  }

  function buildDemoBucket(scCode = 'VN001002') {
    const sc = toText(scCode || 'VN001002').toUpperCase();
    return {
      scCode: sc,
      isDemo: true,
      sources: {
        kpiSc: { count: 1 },
        kpiKt: { count: 1 },
        tcnlkt: { count: 1 },
        tat: { count: 51 },
        cr: { count: 37 },
        so: { count: 146 },
        tatKs: { count: 51 },
        tlcd: { count: 166 }
      },
      lastFiles: ['Mẫu kiểm thử OPPO SC Bạc Liêu T11/2026'],
      updatedAt: new Date().toISOString(),
      hrOverride: { hrSc: null, hrTech: null },
      manualTcnlkt: { sst: 100, exam: 92, gkm: 83, note: 'Không đọc GKM 2320886' },
      kpiSc: {
        national: {
          scCode: 'VN',
          scName: 'Toàn quốc (VN)',
          hrSc: 135,
          prodOld: 179.96,
          prodNew: 209.2,
          hrTech: 98,
          prodPerTech: 247.9,
          volTotal: 34250,
          volNoFilm: 24294,
          realVol: 28242.5,
          cancelRate: 0.042,
          filmRate: 0.2915,
          tatGcsmRate: 0.915,
          tatKsRate: 0.9695,
          squidFinal: 0.9523,
          npsRate: 0.9845,
          tlcdPreRate: 0.784,
          tlcdPostRate: 0.9624
        },
        rows: [
          {
            isSrc: false,
            rank: 26,
            scCode: sc,
            scName: 'Bạc Liêu OPPO SC',
            hrSc: 2,
            prodOld: 134.5,
            prodNew: 175.75,
            hrTech: 2,
            prodPerTech: 175.75,
            volTotal: 528,
            volNoFilm: 269,
            findFold2: 10,
            repairRegular: 187,
            extraRegular: 154.5,
            realVol: 351.5,
            cancelCount: 7,
            cancelRate: 0.0374,
            filmCr: 94,
            filmSo: 89,
            filmMdclSo: 76,
            filmRate: 0.4905,
            svAfterSale: 187,
            asTotal: 51,
            asPass: 46,
            asRate: 46 / 51,
            crTotal: 37,
            crPass: 37,
            crRate: 1,
            soTotal: 146,
            soPass: 145,
            soRate: 145 / 146,
            ssTotal: 0,
            ssPass: 0,
            ssRate: 1,
            tatGcsmRate: 228 / 234,
            tatKs1hTotal: 20,
            tatKs1hPass: 19,
            tatKs1hRate: 0.95,
            tatKs5dTotal: 6,
            tatKs5dPass: 6,
            tatKs5dRate: 1,
            tatKsTotalRate: 25 / 26,
            ksBonus: 0.02,
            gcsmBonus: 0.03,
            squidFinal: (Math.min(25 / 26 + 0.02, 1) + Math.min(228 / 234 + 0.03, 1)) / 2,
            npsTotal: 42,
            npsPromoter: 41,
            npsDetractor: 0,
            npsRate: 41 / 42,
            techDmgCount: 0,
            techDmgRate: 0,
            tlcdPreReq: 5,
            tlcdPreDone: 3,
            tlcdPreRate: 0.6,
            tlcdPostReq: 166,
            tlcdPostDone: 155,
            tlcdPostRate: 155 / 166
          }
        ]
      },
      kpiKt: {
        allTechs: [
          {
            scCode: sc,
            scName: 'Bạc Liêu OPPO SC',
            staffCode: 'D38477725',
            staffName: 'DIỆP NHƯ Ý',
            findFold2: 8,
            straightVol: 225,
            repairRegular: 187,
            extraRegular: 38,
            soFindN: 2,
            soRegular: 73.5,
            realVol: 308.5,
            ks1hTotal: 20,
            ks1hPass: 19,
            ks5dTotal: 6,
            ks5dPass: 6,
            asTotal: 51,
            asPass: 46,
            asRate: 46 / 51,
            crTotal: 37,
            crPass: 37,
            crRate: 1,
            soTotal: 0,
            soPass: 0,
            tatKsRate: 25 / 26,
            tatGcsmRate: 83 / 88,
            squidFinal: 0.9774
          }
        ],
        scTechs: [],
        techRanks: { D38477725: { rankAll: 32, totalAll: 139, rankNonSrc: 19, totalNonSrc: 123 } }
      },
      tcnlkt: {
        scList: [{ scCode: sc, scName: 'OPPO Experience & Service Store Bạc Liêu', sst: 100, exam: 92, gkmPct: 83, score: 80, level: 'Đỏ' }],
        allTechs: [{ scCode: sc, staffCode: 'D38477725', staffName: 'DIỆP NHƯ Ý', role: 'STORE LEADER', sst: 100, exam: 92, gkmPct: 83, score: 80, level: 'Đỏ', reason: 'Không đọc GKM 2320886' }],
        nationalStats: { totalSc: 46, greenSc: 35, yellowSc: 0, redSc: 11, totalTech: 128, greenTech: 111, redTech: 17 }
      },
      tatRows: [
        { orderNo: `${sc}-AS2611120005`, scCode: sc, status: 'Completed', woType: 'repair', requester: 'User', means: 'On site', prodCat: 'Mobile phone', suspendedOk: true, assignBackPresent: true, hasExclusion: false, suspectMissingTag: false, model: 'OPPO Reno8 Z 5G', engineerName: 'DIỆP NHƯ Ý', creator: 'NGUYỄN NHƯ NGỌC (SALE)', tatScHours: 1.0897, isFoldFindN: false, remark: '', createdTime: '2026-11-12 15:20:51', completedTime: '2026-11-12 16:33:59' },
        { orderNo: `${sc}-AS2611140001`, scCode: sc, status: 'Completed', woType: 'repair', requester: 'User', means: 'On site', prodCat: 'Mobile phone', suspendedOk: true, assignBackPresent: true, hasExclusion: false, suspectMissingTag: true, model: 'OPPO A16k', engineerName: 'DIỆP NHƯ Ý', creator: 'DIỆP NHƯ Ý', tatScHours: 1.3522, isFoldFindN: false, remark: 'Model cũ , khách chờ đạt LK, hỗ trợ Miễn PNC', createdTime: '2026-11-14 08:54:17', completedTime: '2026-11-14 16:43:11' },
        { orderNo: `${sc}-AS2611170005`, scCode: sc, status: 'Completed', woType: 'repair', requester: 'User', means: 'On site', prodCat: 'Mobile phone', suspendedOk: true, assignBackPresent: true, hasExclusion: false, suspectMissingTag: true, model: 'OPPO Reno11 F 5G', engineerName: 'DIỆP NHƯ Ý', creator: 'DIỆP NHƯ Ý', tatScHours: 45.2733, isFoldFindN: false, remark: 'Chờ khách phản hồi, Khách hàng chờ đạt LK - Hỗ trợ miễn PNC', createdTime: '2026-11-17 13:07:42', completedTime: '2026-11-20 16:59:12' },
        { orderNo: `${sc}-AS2611230005`, scCode: sc, status: 'Completed', woType: 'repair', requester: 'User', means: 'On site', prodCat: 'Mobile phone', suspendedOk: true, assignBackPresent: true, hasExclusion: false, suspectMissingTag: true, model: 'OPPO A5 Pro 5G', engineerName: 'DIỆP NHƯ Ý', creator: 'DIỆP NHƯ Ý', tatScHours: 76.1831, isFoldFindN: false, remark: 'Đã gửi Log, chờ NM phản hồi. Khách ở xa hỗ trợ mang máy đến nhà cho khách.', createdTime: '2026-11-23 11:35:11', completedTime: '2026-11-26 15:55:13' },
        { orderNo: `${sc}-AS2611250002`, scCode: sc, status: 'Completed', woType: 'repair', requester: 'User', means: 'On site', prodCat: 'Mobile phone', suspendedOk: true, assignBackPresent: true, hasExclusion: false, suspectMissingTag: true, model: 'OPPO A6 Pro', engineerName: 'DIỆP NHƯ Ý', creator: 'DIỆP NHƯ Ý', tatScHours: 52.7317, isFoldFindN: false, remark: 'Khách gửi máy chờ đặt LK, Thay main phụ, BHMR', createdTime: '2026-11-25 09:24:36', completedTime: '2026-11-27 14:58:33' }
      ],
      soRows: [
        { orderNo: `${sc}-SO2611020002`, scCode: sc, status: 'Completed', requester: 'User', means: 'On site', isUnique: true, noAsFlag: true, hours: 1.7528, model: 'OPPO Reno16 F 5G', productName: 'K23 - MDCL Find X8', staffName: 'DIỆP NHƯ Ý', createdTime: '2026-11-02 11:17:48', completedTime: '2026-11-02 13:02:58' }
      ],
      tatKsRows: [
        { orderId: `${sc}-AS2611250002`, scCode: sc, model: 'OPPO A6 Pro', score: 10, isNpsTicket: true, is1hSurvey: true, is1hPass: false, eval1h: '是 (>1H)', feedback: 'Device runs normally | Staff friendly', remark: 'Khách gửi máy chờ đặt LK, Thay main phụ, BHMR', completedTime: '2026-11-27 15:58:33' },
        { orderId: `${sc}-AS2611100005`, scCode: sc, model: 'OPPO Reno7 Z 5G', score: 8, isNpsTicket: true, is1hSurvey: true, is1hPass: true, eval1h: '1小时内', feedback: 'Hope for shorter waiting time and faster repair speed', remark: 'SD KKC (Khách về nhà)', completedTime: '2026-11-10 11:48:25' },
        { orderId: `${sc}-SO2611090007`, scCode: sc, model: 'OPPO Reno16 F 5G', score: 8, isNpsTicket: false, is1hSurvey: false, is1hPass: true, eval1h: '', feedback: 'Hope for more options of screen protector materials', remark: '', completedTime: '2026-11-09 18:21:41' }
      ],
      tlcdRows: [
        { orderNo: `${sc}-AS2611090001`, scCode: sc, model: 'OPPO A54', engineerName: 'DIỆP NHƯ Ý', fault: 'Reboot when using', preReq: true, preDone: false, preReason: '用户未提供密码 (Khách chưa cung cấp MK)', postReq: true, postDone: true, date: '2026-11-09' },
        { orderNo: `${sc}-AS2611110005`, scCode: sc, model: 'OPPO A6t', engineerName: 'DIỆP NHƯ Ý', fault: 'No service for a long time', preReq: true, preDone: false, preReason: '用户未提供密码 (Khách chưa cung cấp MK)', postReq: true, postDone: true, date: '2026-11-11' }
      ]
    };
  }

  window.TechKpiEngine = {
    EXCLUSION_KEYWORDS,
    DEFAULT_FIND_N_FOLDABLES,
    DEFAULT_VN_HOLIDAYS,
    evaluateTcnlkt,
    computeSquidGame,
    ingestFiles,
    buildCompactBucket,
    buildFromAppGcsmRecords,
    buildDemoBucket,
    computeReport,
    exportReportToExcel,
    calcHoursExcludingSundaysAndHolidays,
    hasExclusionTag,
    isSuspectedMissingTag
  };
})();
